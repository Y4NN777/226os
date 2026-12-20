package app

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Y4NN777/Tiseo/src/api/internal/identity/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/identity/repository"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/idempotency"
)

type fakePool struct {
	closed  bool
	pingErr error

	mu     sync.Mutex
	execed []string      // SQL of every Exec, in order
	purged chan struct{} // receives once per purge statement, when non-nil
}

// purgeSQL is the statement of the purge of the stored replies.
const purgeSQL = "DELETE FROM idempotency_keys"

func (f *fakePool) Exec(_ context.Context, sql string, _ ...any) (pgconn.CommandTag, error) {
	f.mu.Lock()
	f.execed = append(f.execed, sql)
	ch := f.purged
	f.mu.Unlock()
	// Several jobs write at the start, in any order: only the purge counts here.
	if ch != nil && strings.Contains(sql, purgeSQL) {
		select {
		case ch <- struct{}{}:
		default:
		}
	}
	return pgconn.NewCommandTag("DELETE 0"), nil
}

func (f *fakePool) QueryRow(context.Context, string, ...any) pgx.Row {
	return errRow{errors.New("no row")}
}

type errRow struct{ err error }

func (e errRow) Scan(...any) error { return e.err }

func (f *fakePool) Query(context.Context, string, ...any) (pgx.Rows, error) {
	return nil, errors.New("query not used")
}

func (f *fakePool) Begin(context.Context) (pgx.Tx, error) {
	return nil, errors.New("tx not used")
}

func (f *fakePool) Ping(context.Context) error { return f.pingErr }
func (f *fakePool) Close()                     { f.closed = true }

func fakeOpener(p *fakePool) poolOpener {
	return func(context.Context, string) (dbPool, error) { return p, nil }
}

func validEnv(t *testing.T) func(string) string {
	t.Helper()
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		t.Fatal(err)
	}
	env := map[string]string{
		"APP_ENV":      "local-dev",
		"API_ADDR":     "127.0.0.1:0",
		"DATABASE_URL": "postgres://u:p@127.0.0.1:1/db",
		"CURSOR_KEY":   base64.StdEncoding.EncodeToString(key),
	}
	return func(k string) string { return env[k] }
}

func TestRunReportsServeFailureAndClosesPool(t *testing.T) {
	var out bytes.Buffer
	pool := &fakePool{}
	fail := func(context.Context, net.Listener, http.Handler, time.Duration) error { return errors.New("boom") }
	code := run(context.Background(), validEnv(t), &out, fail, fakeOpener(pool))
	if code != 1 || !strings.Contains(out.String(), "boom") {
		t.Fatalf("code = %d, log = %s", code, out.String())
	}
	if !pool.closed {
		t.Fatal("pool not closed after serve failure")
	}
}

func TestRunClosesPoolOnGracefulShutdown(t *testing.T) {
	var out bytes.Buffer
	pool := &fakePool{}
	var handler http.Handler
	serve := func(_ context.Context, ln net.Listener, h http.Handler, _ time.Duration) error {
		handler = h
		return ln.Close()
	}
	if code := run(context.Background(), validEnv(t), &out, serve, fakeOpener(pool)); code != 0 {
		t.Fatalf("code = %d, log = %s", code, out.String())
	}
	if !pool.closed {
		t.Fatal("pool not closed on shutdown")
	}
	if handler == nil {
		t.Fatal("router not handed to serve")
	}
}

func TestRunFailsWhenPoolCannotBeOpened(t *testing.T) {
	var out bytes.Buffer
	open := func(context.Context, string) (dbPool, error) { return nil, errors.New("dial postgres://u:p@host") }
	code := run(context.Background(), validEnv(t), &out, nil, open)
	if code != 1 || strings.Contains(out.String(), "postgres://") || !strings.Contains(out.String(), "database pool") {
		t.Fatalf("code = %d, log = %s", code, out.String())
	}
}

func TestNewDepsAlwaysWiresTheIdempotencyStore(t *testing.T) {
	deps := newDeps(&fakePool{})
	if deps.Idempotency == nil || deps.Server == nil || deps.Ready == nil {
		t.Fatalf("incomplete deps: %+v", deps)
	}
}

// run must hand the router a store backed by the pool and start the purge job on it, and the
// purge goroutine must be gone when run returns.
func TestRunWiresTheStoreToThePoolAndStopsThePurgeJob(t *testing.T) {
	var out bytes.Buffer
	pool := &fakePool{purged: make(chan struct{}, 1)}
	serve := func(ctx context.Context, _ net.Listener, _ http.Handler, _ time.Duration) error {
		select {
		case <-pool.purged:
		case <-time.After(10 * time.Second):
			t.Error("the purge job never queried the pool")
		}
		return nil
	}
	if code := run(context.Background(), validEnv(t), &out, serve, fakeOpener(pool)); code != 0 {
		t.Fatalf("code = %d, log = %s", code, out.String())
	}
	pool.mu.Lock()
	defer pool.mu.Unlock()
	if !strings.Contains(strings.Join(pool.execed, "\n"), purgeSQL) || !pool.closed {
		t.Fatalf("execed = %v closed = %v", pool.execed, pool.closed)
	}
}

func TestRunRejectsARepeatedCursorKey(t *testing.T) {
	var out bytes.Buffer
	pool := &fakePool{}
	base := validEnv(t)
	key := base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{'a'}, 32))
	code := run(context.Background(), func(k string) string {
		if k == "CURSOR_KEY" {
			return key
		}
		return base(k)
	}, &out, func(context.Context, net.Listener, http.Handler, time.Duration) error {
		t.Fatal("serve should not be called")
		return nil
	}, fakeOpener(pool))
	if code != 1 || !pool.closed || !strings.Contains(out.String(), "invalid cursor configuration") {
		t.Fatalf("code = %d closed = %v log = %s", code, pool.closed, out.String())
	}
}

func TestStartPurgeStopWaitsForTheJob(t *testing.T) {
	pool := &fakePool{}
	stop := startPurge(context.Background(), idempotency.NewPgStore(pool), slog.New(slog.NewJSONHandler(io.Discard, nil)))
	stop() // returns only once RunPurge has exited
	stop2 := startPurge(t.Context(), idempotency.NewPgStore(pool), slog.New(slog.NewJSONHandler(io.Discard, nil)))
	stop2()
}

func envWith(base func(string) string, k, v string) func(string) string {
	return func(name string) string {
		if name == k {
			return v
		}
		return base(name)
	}
}

func TestRunRefusesABadAppBaseURLWithoutEchoingIt(t *testing.T) {
	var out bytes.Buffer
	pool := &fakePool{}
	code := run(context.Background(), envWith(validEnv(t), "APP_BASE_URL", "https://pw0rd-s3cret@tiseo.example/x?y#z"), &out,
		func(context.Context, net.Listener, http.Handler, time.Duration) error {
			t.Fatal("serve should not be called")
			return nil
		}, fakeOpener(pool))
	if code != 1 || !strings.Contains(out.String(), "APP_BASE_URL") || strings.Contains(out.String(), "pw0rd-s3cret") {
		t.Fatalf("code = %d log = %s", code, out.String())
	}
}

func TestRunStartsWithAValidAppBaseURL(t *testing.T) {
	var out bytes.Buffer
	served := false
	code := run(context.Background(), envWith(validEnv(t), "APP_BASE_URL", "http://127.0.0.1:8088"), &out,
		func(context.Context, net.Listener, http.Handler, time.Duration) error {
			served = true
			return nil
		}, fakeOpener(&fakePool{}))
	if code != 0 || !served {
		t.Fatalf("code = %d served = %v log = %s", code, served, out.String())
	}
}

// Demo seed users are listed in the people directory only in local-dev; staging-test and production-live
// always exclude them, and an unknown value fails closed.
func TestDemoProfilesEnabledOnlyInLocalDev(t *testing.T) {
	for env, want := range map[string]bool{
		"local-dev": true, "staging-test": false, "production-live": false, "": false,
	} {
		if got := demoProfilesEnabled(env); got != want {
			t.Errorf("demoProfilesEnabled(%q) = %v, want %v", env, got, want)
		}
	}
}

func TestStartGitHubImportRunsOnlyWhenEnabled(t *testing.T) {
	logger := slog.New(slog.NewJSONHandler(io.Discard, nil))
	stop := startGitHubImport(t.Context(), false, nil, logger)
	stop() // disabled: a no-op
	// Enabled: the job waits for its start delay (a minute), so stop cancels it before any fetch.
	stop = startGitHubImport(t.Context(), true, repository.New(&fakePool{}), logger)
	stop()
}

type countingErasures struct{ passes atomic.Int32 }

func (c *countingErasures) DueErasures(context.Context, time.Time, int) ([]domain.DueErasure, error) {
	c.passes.Add(1)
	return nil, nil
}

func (c *countingErasures) EraseAccount(context.Context, string, [32]byte, time.Time) (bool, error) {
	return false, nil
}

func (c *countingErasures) PurgeUsernameReservations(context.Context, time.Time) error { return nil }

// Switched off, the job never even looks for an account (ADR-0019).
func TestStartErasureRunsOnlyWhenEnabled(t *testing.T) {
	logger := slog.New(slog.DiscardHandler)
	st := &countingErasures{}
	startErasure(t.Context(), false, st, nil, logger)()
	if st.passes.Load() != 0 {
		t.Fatal("the disabled job ran")
	}
	stop := startErasure(t.Context(), true, st, nil, logger)
	for st.passes.Load() == 0 {
		time.Sleep(time.Millisecond)
	}
	stop()
}

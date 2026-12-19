package moderation

import (
	"context"
	"errors"
	"log/slog"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type fakeDB struct{}

func (fakeDB) Exec(context.Context, string, ...any) (pgconn.CommandTag, error) {
	return pgconn.CommandTag{}, nil
}
func (fakeDB) Query(context.Context, string, ...any) (pgx.Rows, error) { return nil, nil }
func (fakeDB) QueryRow(context.Context, string, ...any) pgx.Row        { return nil }
func (fakeDB) Begin(context.Context) (pgx.Tx, error)                   { return nil, nil }

type allowLimiter struct{}

func (allowLimiter) Hit(context.Context, string, string, int, time.Duration) (bool, time.Duration, error) {
	return true, 0, nil
}

func TestNewHandlerBuildsTheModule(t *testing.T) {
	if NewHandler(fakeDB{}, allowLimiter{}, nil) == nil {
		t.Fatal("nil handler")
	}
}

// The limit on the kept texts is a promise: the job starts without any switch and stops when asked.
func TestStartForgettingStops(t *testing.T) {
	StartForgetting(t.Context(), fakeDB{}, slog.New(slog.DiscardHandler))()
}

type countingStore struct {
	calls int
	stop  context.CancelFunc
}

func (s *countingStore) ForgetTexts(context.Context, time.Time) (int64, error) {
	s.calls++
	if s.calls == 2 {
		s.stop()
		return 3, nil
	}
	return 0, errors.New("db down")
}

// A failure does not end the job: it tries again at the next tick.
func TestForgetKeepsTrying(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	store := &countingStore{stop: cancel}
	forget(ctx, store, time.Millisecond, time.Now, slog.New(slog.DiscardHandler))
	if store.calls != 2 {
		t.Fatalf("%d calls", store.calls)
	}
}

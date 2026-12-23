package notifications

import (
	"context"
	"errors"
	"log/slog"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
)

type fakeDB struct{}

func (fakeDB) Exec(context.Context, string, ...any) (pgconn.CommandTag, error) {
	return pgconn.CommandTag{}, nil
}
func (fakeDB) Query(context.Context, string, ...any) (pgx.Rows, error) { return nil, nil }
func (fakeDB) QueryRow(context.Context, string, ...any) pgx.Row        { return nil }

func TestNewHandler(t *testing.T) {
	c, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	if NewHandler(fakeDB{}, c, nil, nil) == nil {
		t.Fatal("no handler")
	}
}

// How long a line is kept is a promise: the job starts without any switch and stops when asked.
func TestStartForgettingStops(t *testing.T) {
	StartForgetting(t.Context(), fakeDB{}, slog.New(slog.DiscardHandler))()
}

type countingStore struct {
	calls int
	stop  context.CancelFunc
}

func (s *countingStore) Forget(context.Context, time.Time) (int64, error) {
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
	forget(ctx, store, time.Millisecond, slog.New(slog.DiscardHandler))
	if store.calls != 2 {
		t.Fatalf("%d calls", store.calls)
	}
}

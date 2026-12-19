package erasure

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/Y4NN777/226os/src/api/internal/identity/domain"
)

type fakeStore struct {
	mu       sync.Mutex
	due      []string
	listErr  error
	failing  string // an id whose erasure fails
	erased   []string
	passes   int
	hashes   [][32]byte
	purges   int
	purgeErr error
}

// first is a hash that shows which username it was given.
func first(username string) (out [32]byte) {
	copy(out[:], username)
	return out
}

func (f *fakeStore) PurgeUsernameReservations(context.Context, time.Time) error {
	f.purges++
	return f.purgeErr
}

func (f *fakeStore) DueErasures(_ context.Context, _ time.Time, limit int) ([]domain.DueErasure, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.passes++
	var out []domain.DueErasure
	for _, id := range f.due[:min(limit, len(f.due))] {
		out = append(out, domain.DueErasure{UserID: id, Username: "name-" + id})
	}
	return out, f.listErr
}

func (f *fakeStore) EraseAccount(_ context.Context, id string, hash [32]byte, _ time.Time) (bool, error) {
	if id == f.failing {
		return false, errors.New("down")
	}
	f.erased = append(f.erased, id)
	f.hashes = append(f.hashes, hash)
	return id != "cancelled", nil
}

func TestOnce(t *testing.T) {
	var out bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&out, nil))
	st := &fakeStore{due: []string{"a", "broken", "cancelled", "b"}, failing: "broken"}
	Once(t.Context(), st, first, time.Now(), logger)
	if strings.Join(st.erased, ",") != "a,cancelled,b" || st.hashes[0] != first("name-a") || st.purges != 1 || !strings.Contains(out.String(), "due=4 erased=2") {
		t.Fatalf("erased %v, log %s", st.erased, out.String())
	}
	out.Reset()
	Once(t.Context(), &fakeStore{}, first, time.Now(), logger)
	if out.Len() != 0 {
		t.Fatalf("nothing due, log %s", out.String())
	}
	Once(t.Context(), &fakeStore{listErr: errors.New("down")}, first, time.Now(), logger)
	if !strings.Contains(out.String(), "list failed") {
		t.Fatalf("log %s", out.String())
	}
}

// Failing to forget old reservations does not stop an erasure.
func TestOncePurgeFailureDoesNotStopTheErasures(t *testing.T) {
	st := &fakeStore{due: []string{"a"}, purgeErr: errors.New("down")}
	Once(t.Context(), st, first, time.Now(), slog.New(slog.DiscardHandler))
	if len(st.erased) != 1 {
		t.Fatalf("erased %v", st.erased)
	}
}

func TestStartRunsAtOnceThenPeriodically(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		st := &fakeStore{}
		stop := Start(t.Context(), st, first, time.Hour, time.Now, slog.New(slog.DiscardHandler))
		time.Sleep(2*time.Hour + time.Minute)
		stop()
		if st.passes != 3 {
			t.Fatalf("%d passes in two hours, want 3", st.passes)
		}
	})
}

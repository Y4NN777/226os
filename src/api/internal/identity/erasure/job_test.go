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
)

type fakeStore struct {
	mu      sync.Mutex
	due     []string
	listErr error
	failing string // an id whose erasure fails
	erased  []string
	passes  int
}

func (f *fakeStore) DueErasures(_ context.Context, _ time.Time, limit int) ([]string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.passes++
	return f.due[:min(limit, len(f.due))], f.listErr
}

func (f *fakeStore) EraseAccount(_ context.Context, id string, _ time.Time) (bool, error) {
	if id == f.failing {
		return false, errors.New("down")
	}
	f.erased = append(f.erased, id)
	return id != "cancelled", nil
}

func TestOnce(t *testing.T) {
	var out bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&out, nil))
	st := &fakeStore{due: []string{"a", "broken", "cancelled", "b"}, failing: "broken"}
	Once(t.Context(), st, time.Now(), logger)
	if strings.Join(st.erased, ",") != "a,cancelled,b" || !strings.Contains(out.String(), "due=4 erased=2") {
		t.Fatalf("erased %v, log %s", st.erased, out.String())
	}
	out.Reset()
	Once(t.Context(), &fakeStore{}, time.Now(), logger)
	if out.Len() != 0 {
		t.Fatalf("nothing due, log %s", out.String())
	}
	Once(t.Context(), &fakeStore{listErr: errors.New("down")}, time.Now(), logger)
	if !strings.Contains(out.String(), "list failed") {
		t.Fatalf("log %s", out.String())
	}
}

func TestStartRunsAtOnceThenPeriodically(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		st := &fakeStore{}
		stop := Start(t.Context(), st, time.Hour, time.Now, slog.New(slog.DiscardHandler))
		time.Sleep(2*time.Hour + time.Minute)
		stop()
		if st.passes != 3 {
			t.Fatalf("%d passes in two hours, want 3", st.passes)
		}
	})
}

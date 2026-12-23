package service

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/notifications/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

const (
	firstID  = "00000000-0000-7000-8000-0000000000a1"
	secondID = "00000000-0000-7000-8000-0000000000a2"
)

var (
	at      = time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC)
	bob     = subject.Subject{UserID: "bob"}
	errBoom = errors.New("boom")
)

type fakeStore struct {
	items   []domain.Notification
	err     error
	muteErr error
	q       domain.Query
	calls   []string
	muted   domain.Muted
}

func (s *fakeStore) List(_ context.Context, q domain.Query) ([]domain.Notification, error) {
	s.q = q
	s.calls = append(s.calls, "list")
	return s.items, s.err
}

func (s *fakeStore) Unread(_ context.Context, who string) (int, error) {
	s.calls = append(s.calls, "unread "+who)
	return 2, s.err
}

func (s *fakeStore) Read(_ context.Context, who, id string) error {
	s.calls = append(s.calls, "read "+who+" "+id)
	return s.err
}

func (s *fakeStore) ReadAll(_ context.Context, who string, upTo time.Time) error {
	s.calls = append(s.calls, "read all "+who+" "+upTo.Format(time.DateOnly))
	return s.err
}

func (s *fakeStore) Muted(_ context.Context, who string) (domain.Muted, error) {
	s.calls = append(s.calls, "muted "+who)
	return s.muted, s.err
}

func (s *fakeStore) Mute(_ context.Context, who string, changes domain.Muted) error {
	s.calls = append(s.calls, "mute "+who)
	s.muted = changes
	return s.muteErr
}

type limiter struct {
	refuse bool
	err    error
}

func (l limiter) Hit(_ context.Context, scope, who string, limit int, _ time.Duration) (bool, time.Duration, error) {
	return !l.refuse && scope == "write:user" && who == "bob" && limit == 60, time.Minute, l.err
}

func codec(t *testing.T) *cursor.Codec {
	t.Helper()
	c, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func code(err error) apperr.Code {
	var ae *apperr.Error
	if !errors.As(err, &ae) {
		return ""
	}
	return ae.Code
}

func TestEveryUseIsAboutTheCaller(t *testing.T) {
	st := &fakeStore{}
	s := New(st, codec(t), limiter{})
	if n, err := s.Unread(t.Context(), bob); err != nil || n != 2 {
		t.Fatalf("%d %v", n, err)
	}
	if err := errors.Join(s.Read(t.Context(), bob, firstID), s.ReadAll(t.Context(), bob, at)); err != nil {
		t.Fatal(err)
	}
	if got, err := s.Mute(t.Context(), bob, domain.Muted{domain.Answer: true}); err != nil || !got[domain.Answer] {
		t.Fatalf("%v %v", got, err)
	}
	if want := []string{"unread bob", "read bob " + firstID, "read all bob 2026-12-23", "mute bob", "muted bob"}; !reflect.DeepEqual(st.calls, want) {
		t.Fatalf("%v", st.calls)
	}
}

func TestRefusals(t *testing.T) {
	ctx := t.Context()
	reads := map[string]func(*Service, subject.Subject) error{
		"list":   func(s *Service, sub subject.Subject) error { _, err := s.List(ctx, sub, "", nil); return err },
		"unread": func(s *Service, sub subject.Subject) error { _, err := s.Unread(ctx, sub); return err },
		"muted":  func(s *Service, sub subject.Subject) error { _, err := s.Muted(ctx, sub); return err },
	}
	writes := map[string]func(*Service, subject.Subject) error{
		"read":     func(s *Service, sub subject.Subject) error { return s.Read(ctx, sub, firstID) },
		"read all": func(s *Service, sub subject.Subject) error { return s.ReadAll(ctx, sub, at) },
		"mute":     func(s *Service, sub subject.Subject) error { _, err := s.Mute(ctx, sub, nil); return err },
	}
	for _, calls := range []map[string]func(*Service, subject.Subject) error{reads, writes} {
		for name, call := range calls {
			st := &fakeStore{}
			if err := call(New(st, codec(t), limiter{}), subject.Subject{}); code(err) != apperr.CodeUnauthenticated || len(st.calls) != 0 {
				t.Errorf("%s, anonymous: %v", name, err)
			}
			if err := call(New(&fakeStore{err: errBoom}, codec(t), limiter{}), bob); !errors.Is(err, errBoom) {
				t.Errorf("%s, store down: %v", name, err)
			}
		}
	}
	for name, call := range writes {
		if err := call(New(&fakeStore{}, codec(t), limiter{refuse: true}), bob); code(err) != apperr.CodeRateLimited {
			t.Errorf("%s, too many: %v", name, err)
		}
		if err := call(New(&fakeStore{}, codec(t), limiter{err: errBoom}), bob); code(err) != apperr.CodeInternal {
			t.Errorf("%s, limiter down: %v", name, err)
		}
	}
	if err := writes["mute"](New(&fakeStore{muteErr: errBoom}, codec(t), limiter{}), bob); !errors.Is(err, errBoom) {
		t.Errorf("mute: %v", err)
	}
	if err := writes["read"](New(&fakeStore{err: domain.ErrNotFound}, codec(t), limiter{}), bob); code(err) != apperr.CodeNotFound {
		t.Errorf("line of somebody else: %v", err)
	}
}

func TestListPages(t *testing.T) {
	st := &fakeStore{items: []domain.Notification{{ID: firstID, At: at}, {ID: secondID, At: at}}}
	c := codec(t)
	s := New(st, c, limiter{})
	one, many := 1, 51
	page, err := s.List(t.Context(), bob, "", &one)
	if err != nil || len(page.Items) != 1 || page.NextCursor == "" || st.q != (domain.Query{UserID: "bob", Limit: 2}) {
		t.Fatalf("%+v %v %+v", page, err, st.q)
	}
	if last, err := s.List(t.Context(), bob, page.NextCursor, nil); err != nil || last.NextCursor != "" || !st.q.AfterAt.Equal(at) || st.q.AfterID != firstID {
		t.Fatalf("%+v %v %+v", last, err, st.q)
	}
	if _, err := s.List(t.Context(), bob, "", &many); code(err) != apperr.CodeValidation {
		t.Errorf("limit: %v", err)
	}
	if _, err := s.List(t.Context(), subject.Subject{UserID: "carol"}, page.NextCursor, nil); code(err) != apperr.CodeInvalidCursor {
		t.Errorf("somebody else: %v", err)
	}
	for _, p := range []cursor.Payload{{Sort: "yesterday", ID: firstID}, {Sort: at.Format(time.RFC3339Nano), ID: "x"}} {
		p.FilterHash = "notifications:bob"
		if _, err := s.List(t.Context(), bob, c.Encode(p), nil); code(err) != apperr.CodeInvalidCursor {
			t.Errorf("%+v: %v", p, err)
		}
	}
}

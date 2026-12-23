package service

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/follow/domain"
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
	bob     = subject.Subject{UserID: "bob"} // an unverified address is enough
	errBoom = errors.New("boom")
	target  = domain.Target{Kind: domain.Person, Ref: "alice"}
)

type fakeStore struct {
	items []domain.Follow
	err   error
	q     domain.Query
	calls []string
}

func (s *fakeStore) State(_ context.Context, who string, tg domain.Target) (domain.State, error) {
	s.calls = append(s.calls, "state "+who+" "+tg.Ref)
	return domain.State{Following: true}, s.err
}

func (s *fakeStore) Follow(_ context.Context, who string, tg domain.Target) error {
	s.calls = append(s.calls, "follow "+who+" "+tg.Ref)
	return s.err
}

func (s *fakeStore) Unfollow(_ context.Context, who string, tg domain.Target) error {
	s.calls = append(s.calls, "unfollow "+who+" "+tg.Ref)
	return s.err
}

func (s *fakeStore) List(_ context.Context, q domain.Query) ([]domain.Follow, error) {
	s.q = q
	return s.items, s.err
}

type limiter struct {
	refuse bool
	err    error
	hits   int
}

func (l *limiter) Hit(_ context.Context, scope, who string, _ int, _ time.Duration) (bool, time.Duration, error) {
	if scope == "write:user" && who == "bob" {
		l.hits++
	}
	return !l.refuse, time.Minute, l.err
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

func TestFollowStateAndStop(t *testing.T) {
	st, l := &fakeStore{}, &limiter{}
	s := New(st, codec(t), l)
	if err := s.Follow(t.Context(), bob, target); err != nil {
		t.Fatal(err)
	}
	if got, err := s.State(t.Context(), bob, target); err != nil || !got.Following {
		t.Fatalf("%+v %v", got, err)
	}
	if err := s.Unfollow(t.Context(), bob, target); err != nil {
		t.Fatal(err)
	}
	if len(st.calls) != 3 || st.calls[0] != "follow bob alice" || st.calls[1] != "state bob alice" || st.calls[2] != "unfollow bob alice" || l.hits != 2 {
		t.Fatalf("%v, %d hits", st.calls, l.hits)
	}
}

func TestRefusals(t *testing.T) {
	calls := map[string]func(*Service, subject.Subject) error{
		"state": func(s *Service, sub subject.Subject) error {
			_, err := s.State(t.Context(), sub, target)
			return err
		},
		"follow":   func(s *Service, sub subject.Subject) error { return s.Follow(t.Context(), sub, target) },
		"unfollow": func(s *Service, sub subject.Subject) error { return s.Unfollow(t.Context(), sub, target) },
		"list": func(s *Service, sub subject.Subject) error {
			_, err := s.List(t.Context(), sub, "", "", nil)
			return err
		},
	}
	for name, call := range calls {
		st := &fakeStore{}
		if err := call(New(st, codec(t), &limiter{}), subject.Subject{}); code(err) != apperr.CodeUnauthenticated || len(st.calls) != 0 {
			t.Errorf("%s, anonymous: %v", name, err)
		}
		if err := call(New(&fakeStore{err: errBoom}, codec(t), &limiter{}), bob); !errors.Is(err, errBoom) {
			t.Errorf("%s, store down: %v", name, err)
		}
	}
	for _, name := range []string{"follow", "unfollow"} {
		if err := calls[name](New(&fakeStore{}, codec(t), &limiter{refuse: true}), bob); code(err) != apperr.CodeRateLimited {
			t.Errorf("%s, too many: %v", name, err)
		}
		if err := calls[name](New(&fakeStore{}, codec(t), &limiter{err: errBoom}), bob); code(err) != apperr.CodeInternal {
			t.Errorf("%s, limiter down: %v", name, err)
		}
	}
	for err, want := range map[error]apperr.Code{domain.ErrNotFound: apperr.CodeNotFound, domain.ErrOwn: apperr.CodeForbidden} {
		if got := calls["follow"](New(&fakeStore{err: err}, codec(t), &limiter{}), bob); code(got) != want {
			t.Errorf("%v: %v", err, got)
		}
	}
}

func TestListPages(t *testing.T) {
	st := &fakeStore{items: []domain.Follow{{ID: firstID, At: at}, {ID: secondID, At: at}}}
	c := codec(t)
	s := New(st, c, &limiter{})
	one, many := 1, 51
	page, err := s.List(t.Context(), bob, domain.Project, "", &one)
	if err != nil || len(page.Items) != 1 || page.NextCursor == "" || st.q != (domain.Query{FollowerID: "bob", Kind: domain.Project, Limit: 2}) {
		t.Fatalf("%+v %v %+v", page, err, st.q)
	}
	if last, err := s.List(t.Context(), bob, domain.Project, page.NextCursor, nil); err != nil || last.NextCursor != "" || !st.q.AfterAt.Equal(at) || st.q.AfterID != firstID {
		t.Fatalf("%+v %v %+v", last, err, st.q)
	}
	if _, err := s.List(t.Context(), bob, "", "", &many); code(err) != apperr.CodeValidation {
		t.Errorf("limit: %v", err)
	}
	// Not with another filter, nor by somebody else.
	if _, err := s.List(t.Context(), bob, domain.Person, page.NextCursor, nil); code(err) != apperr.CodeInvalidCursor {
		t.Errorf("another filter: %v", err)
	}
	if _, err := s.List(t.Context(), subject.Subject{UserID: "carol"}, domain.Project, page.NextCursor, nil); code(err) != apperr.CodeInvalidCursor {
		t.Errorf("somebody else: %v", err)
	}
	for _, p := range []cursor.Payload{{Sort: "yesterday", ID: firstID}, {Sort: at.Format(time.RFC3339Nano), ID: "x"}} {
		p.FilterHash = "follows:bob:"
		if _, err := s.List(t.Context(), bob, "", c.Encode(p), nil); code(err) != apperr.CodeInvalidCursor {
			t.Errorf("%+v: %v", p, err)
		}
	}
}

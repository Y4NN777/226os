package service

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups/domain"
)

const (
	firstID  = "00000000-0000-7000-8000-0000000000a1"
	secondID = "00000000-0000-7000-8000-0000000000a2"
)

var (
	now     = time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)
	alice   = subject.Subject{UserID: "alice", EmailVerified: true}
	errBoom = errors.New("boom")
)

// fakeStore answers every call with err, and keeps what it was asked.
type fakeStore struct {
	items   []domain.Setup
	err     error
	getErr  error
	q       domain.Query
	viewer  string
	created []domain.NewSetup
	stored  domain.Setup
	updated []domain.NewSetup
	most    int
	deleted []string
	reports []domain.NewReport
}

func (s *fakeStore) List(_ context.Context, q domain.Query) ([]domain.Setup, error) {
	s.q = q
	return s.items, s.err
}

func (s *fakeStore) Get(_ context.Context, id, viewer string) (domain.Setup, error) {
	s.viewer = viewer
	return domain.Setup{ID: id}, s.getErr
}

func (s *fakeStore) Create(_ context.Context, in domain.NewSetup, most int) (string, error) {
	s.created, s.most = append(s.created, in), most
	return firstID, s.err
}

func (s *fakeStore) Update(_ context.Context, _, _ string, change func(domain.Setup) (domain.NewSetup, error)) error {
	if s.err != nil {
		return s.err
	}
	in, err := change(s.stored)
	if err == nil {
		s.updated = append(s.updated, in)
	}
	return err
}

func (s *fakeStore) Delete(_ context.Context, id, authorID string) error {
	s.deleted = append(s.deleted, id+" "+authorID)
	return s.err
}

func (s *fakeStore) Report(_ context.Context, in domain.NewReport) error {
	s.reports = append(s.reports, in)
	return s.err
}

type limiter struct {
	refuse bool
	err    error
	scopes []string
}

func (l *limiter) Hit(_ context.Context, scope, _ string, _ int, _ time.Duration) (bool, time.Duration, error) {
	l.scopes = append(l.scopes, scope)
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

func TestPublish(t *testing.T) {
	st, l := &fakeStore{}, &limiter{}
	got, err := New(st, codec(t), l).Publish(t.Context(), alice, draft())
	if err != nil || got.ID != firstID || len(st.created) != 1 || st.created[0].AuthorID != "alice" || st.most != PerMember || st.viewer != "alice" {
		t.Fatalf("%+v %v %+v", got, err, st)
	}
	if len(l.scopes) != 1 || l.scopes[0] != publishScope {
		t.Fatalf("scopes %v", l.scopes)
	}
	bad := with(func(d *domain.Draft) { d.Title = "" })
	for name, tc := range map[string]struct {
		sub  subject.Subject
		in   domain.Draft
		l    limiter
		want apperr.Code
	}{
		"anonymous":    {in: draft(), want: apperr.CodeUnauthenticated},
		"unverified":   {sub: subject.Subject{UserID: "bob"}, in: draft(), want: apperr.CodeEmailNotVerified},
		"budget":       {sub: alice, in: draft(), l: limiter{refuse: true}, want: apperr.CodeRateLimited},
		"limiter down": {sub: alice, in: draft(), l: limiter{err: errBoom}, want: apperr.CodeInternal},
		"refused":      {sub: alice, in: bad, want: apperr.CodeValidation},
	} {
		st := &fakeStore{}
		if _, err := New(st, codec(t), &tc.l).Publish(t.Context(), tc.sub, tc.in); code(err) != tc.want || len(st.created) != 0 {
			t.Errorf("%s: %v, stored %v", name, err, st.created)
		}
	}
	if _, err := New(&fakeStore{err: domain.ErrTooMany}, codec(t), &limiter{}).Publish(t.Context(), alice, draft()); code(err) != apperr.CodeStateConflict {
		t.Errorf("eleventh: %v", err)
	}
	for name, st := range map[string]*fakeStore{"create": {err: errBoom}, "read": {getErr: errBoom}} {
		if _, err := New(st, codec(t), &limiter{}).Publish(t.Context(), alice, draft()); !errors.Is(err, errBoom) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestGet(t *testing.T) {
	if _, err := New(&fakeStore{getErr: domain.ErrNotFound}, codec(t), nil).Get(t.Context(), subject.Subject{}, firstID); code(err) != apperr.CodeNotFound {
		t.Fatal(err)
	}
}

func TestRemove(t *testing.T) {
	st := &fakeStore{}
	if err := New(st, codec(t), &limiter{}).Remove(t.Context(), alice, firstID); err != nil || len(st.deleted) != 1 || st.deleted[0] != firstID+" alice" {
		t.Fatalf("%v %v", err, st.deleted)
	}
	if err := New(&fakeStore{err: domain.ErrNotFound}, codec(t), &limiter{}).Remove(t.Context(), alice, firstID); code(err) != apperr.CodeNotFound {
		t.Errorf("somebody else's: %v", err)
	}
	for want, tc := range map[apperr.Code]struct {
		sub subject.Subject
		l   limiter
	}{apperr.CodeUnauthenticated: {}, apperr.CodeRateLimited: {sub: alice, l: limiter{refuse: true}}} {
		st := &fakeStore{}
		if err := New(st, codec(t), &tc.l).Remove(t.Context(), tc.sub, firstID); code(err) != want || len(st.deleted) != 0 {
			t.Errorf("%s: %v", want, err)
		}
	}
}

func TestReport(t *testing.T) {
	st := &fakeStore{}
	// An unverified member may report.
	err := New(st, codec(t), &limiter{}).Report(t.Context(), subject.Subject{UserID: "bob"}, firstID, "dangerous", " Un faux\nsite. ")
	if err != nil || len(st.reports) != 1 || st.reports[0] != (domain.NewReport{SetupID: firstID, ReporterID: "bob", Reason: "dangerous", Comment: "Un faux site."}) {
		t.Fatalf("%v %+v", err, st.reports)
	}
	for name, tc := range map[string]struct {
		sub     subject.Subject
		l       limiter
		comment string
		want    apperr.Code
	}{
		"anonymous":    {want: apperr.CodeUnauthenticated},
		"long comment": {sub: alice, comment: strings.Repeat("a", maxComment+1), want: apperr.CodeValidation},
		"budget":       {sub: alice, l: limiter{refuse: true}, want: apperr.CodeRateLimited},
	} {
		st := &fakeStore{}
		if err := New(st, codec(t), &tc.l).Report(t.Context(), tc.sub, firstID, "spam", tc.comment); code(err) != tc.want || len(st.reports) != 0 {
			t.Errorf("%s: %v", name, err)
		}
	}
	for cause, want := range map[error]apperr.Code{
		domain.ErrNotFound: apperr.CodeNotFound, domain.ErrOwnSetup: apperr.CodeForbidden, domain.ErrAlreadyReported: apperr.CodeStateConflict, errBoom: "",
	} {
		if err := New(&fakeStore{err: cause}, codec(t), &limiter{}).Report(t.Context(), alice, firstID, "spam", ""); err == nil || code(err) != want {
			t.Errorf("%v: %v", cause, err)
		}
	}
}

func TestListPages(t *testing.T) {
	st := &fakeStore{items: []domain.Setup{{ID: firstID, CreatedAt: now}, {ID: secondID, CreatedAt: now.Add(-time.Hour)}}}
	svc := New(st, codec(t), &limiter{})
	one, zero := 1, 0
	page, err := svc.List(t.Context(), alice, "bob", "Org/Repo", "", &one)
	if err != nil || len(page.Items) != 1 || page.NextCursor == "" || st.q != (domain.Query{Viewer: "alice", Author: "bob", Repository: "org/repo", Limit: 2}) {
		t.Fatalf("%+v %v %+v", page, err, st.q)
	}
	if _, err := svc.List(t.Context(), alice, "bob", "org/repo", page.NextCursor, nil); err != nil || st.q.AfterID != firstID || !st.q.AfterCreated.Equal(now) {
		t.Fatalf("second page: %v %+v", err, st.q)
	}
	if last, err := svc.List(t.Context(), subject.Subject{}, "", "", "", nil); err != nil || last.NextCursor != "" || len(last.Items) != 2 || st.q.Viewer != "" {
		t.Fatalf("last page: %+v %v", last, err)
	}
	sign := func(sort, id string) string {
		return codec(t).Encode(cursor.Payload{Sort: sort, ID: id, FilterHash: "setups::"})
	}
	for name, token := range map[string]string{
		"other filters": page.NextCursor, "not a date": sign("hier", firstID), "not an uuid": sign(now.Format(time.RFC3339Nano), "x"),
	} {
		if _, err := svc.List(t.Context(), alice, "", "", token, nil); code(err) != apperr.CodeInvalidCursor {
			t.Errorf("%s: %v", name, err)
		}
	}
	if _, err := svc.List(t.Context(), alice, "", "", "", &zero); code(err) != apperr.CodeValidation {
		t.Errorf("limit: %v", err)
	}
	if _, err := New(&fakeStore{err: errBoom}, codec(t), &limiter{}).List(t.Context(), alice, "", "", "", nil); !errors.Is(err, errBoom) {
		t.Errorf("store failure: %v", err)
	}
}

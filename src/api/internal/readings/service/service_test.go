package service

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/Y4NN777/226os/src/api/internal/platform/apperr"
	"github.com/Y4NN777/226os/src/api/internal/platform/cursor"
	"github.com/Y4NN777/226os/src/api/internal/platform/subject"
	"github.com/Y4NN777/226os/src/api/internal/readings/domain"
)

const (
	firstID  = "00000000-0000-7000-8000-0000000000a1"
	secondID = "00000000-0000-7000-8000-0000000000a2"
	reason   = "Une méthode claire pour mesurer avant de changer."
)

var (
	now     = time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)
	alice   = subject.Subject{UserID: "alice", EmailVerified: true}
	errBoom = errors.New("boom")
)

type fakeStore struct {
	items     []domain.Reading
	listErr   error
	getErr    error
	countErr  error
	createErr error
	memberErr error
	deleteErr error
	reportErr error
	recent    int
	member    string

	q       domain.Query
	since   time.Time
	created []domain.NewReading
	deleted []string
	reports []domain.NewReport
}

func (s *fakeStore) List(_ context.Context, q domain.Query) ([]domain.Reading, error) {
	s.q = q
	return s.items, s.listErr
}

func (s *fakeStore) Get(_ context.Context, id string) (domain.Reading, error) {
	return domain.Reading{ID: id}, s.getErr
}

func (s *fakeStore) CountSince(_ context.Context, _ string, since time.Time) (int, error) {
	s.since = since
	return s.recent, s.countErr
}

func (s *fakeStore) Create(_ context.Context, in domain.NewReading) (string, error) {
	if s.createErr != nil {
		return "", s.createErr
	}
	s.created = append(s.created, in)
	return firstID, nil
}

func (s *fakeStore) Member(context.Context, string) (string, error) { return s.member, s.memberErr }

func (s *fakeStore) Delete(_ context.Context, id, _ string) error {
	if s.deleteErr == nil {
		s.deleted = append(s.deleted, id)
	}
	return s.deleteErr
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

func build(t *testing.T, st *fakeStore, l *limiter) *Service {
	t.Helper()
	return New(st, codec(t), l, func() time.Time { return now })
}

func code(err error) apperr.Code {
	var ae *apperr.Error
	if !errors.As(err, &ae) {
		return ""
	}
	return ae.Code
}

func good() domain.NewReading {
	return domain.NewReading{URL: "https://blog.example/a", Title: "Mesurer d’abord", Reason: reason, Lang: "fr", Theme: "data"}
}

func with(f func(*domain.NewReading)) domain.NewReading {
	in := good()
	f(&in)
	return in
}

func TestShareStoresACleanAddressAndTheMembersWords(t *testing.T) {
	st, l := &fakeStore{}, &limiter{}
	in := good()
	in.MemberID = "somebody else" // never taken from the request
	in.URL = "https://Blog.Example/a?utm_source=news&id=3#top"
	in.Title = "  Mesurer\n d’abord\u202e "
	in.Reason = " " + reason + "\x00\t"
	got, err := build(t, st, l).Share(t.Context(), alice, in)
	if err != nil || got.ID != firstID || len(st.created) != 1 {
		t.Fatalf("%+v %v %v", got, err, st.created)
	}
	want := domain.NewReading{MemberID: "alice", URL: "https://blog.example/a?id=3", Title: "Mesurer d’abord", Reason: reason, Lang: "fr", Theme: "data"}
	if st.created[0] != want {
		t.Fatalf("stored %+v", st.created[0])
	}
	if !st.since.Equal(now.Add(-24*time.Hour)) || len(l.scopes) != 1 || l.scopes[0] != shareScope {
		t.Fatalf("since %v, scopes %v", st.since, l.scopes)
	}
}

func TestShareRefusals(t *testing.T) {
	for name, tc := range map[string]struct {
		sub  subject.Subject
		in   domain.NewReading
		st   fakeStore
		l    limiter
		want apperr.Code
	}{
		"anonymous":        {in: good(), want: apperr.CodeUnauthenticated},
		"unverified":       {sub: subject.Subject{UserID: "bob"}, in: good(), want: apperr.CodeEmailNotVerified},
		"http":             {sub: alice, in: with(func(r *domain.NewReading) { r.URL = "http://blog.example/a" }), want: apperr.CodeValidation},
		"ip address":       {sub: alice, in: with(func(r *domain.NewReading) { r.URL = "https://10.0.0.1/a" }), want: apperr.CodeValidation},
		"address too long": {sub: alice, in: with(func(r *domain.NewReading) { r.URL += strings.Repeat("a", maxURL) }), want: apperr.CodeValidation},
		"title of spaces":  {sub: alice, in: with(func(r *domain.NewReading) { r.Title = "     " }), want: apperr.CodeValidation},
		"title too long":   {sub: alice, in: with(func(r *domain.NewReading) { r.Title = strings.Repeat("é", maxTitle+1) }), want: apperr.CodeValidation},
		"reason padded":    {sub: alice, in: with(func(r *domain.NewReading) { r.Reason = "Bien" + strings.Repeat(" ", 30) }), want: apperr.CodeValidation},
		"reason not text":  {sub: alice, in: with(func(r *domain.NewReading) { r.Reason = reason + "\xff" }), want: apperr.CodeValidation},
		"hourly budget":    {sub: alice, in: good(), l: limiter{refuse: true}, want: apperr.CodeRateLimited},
		"limiter down":     {sub: alice, in: good(), l: limiter{err: errBoom}, want: apperr.CodeInternal},
		"sixth of the day": {sub: alice, in: good(), st: fakeStore{recent: PerDay}, want: apperr.CodeRateLimited},
		"already there":    {sub: alice, in: good(), st: fakeStore{createErr: domain.ErrAlreadyShared}, want: apperr.CodeStateConflict},
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := build(t, &tc.st, &tc.l).Share(t.Context(), tc.sub, tc.in); code(err) != tc.want || len(tc.st.created) != 0 {
				t.Fatalf("%v, stored %v", err, tc.st.created)
			}
		})
	}
	for name, st := range map[string]*fakeStore{"count": {countErr: errBoom}, "create": {createErr: errBoom}, "read": {getErr: errBoom}} {
		if _, err := build(t, st, &limiter{}).Share(t.Context(), alice, good()); !errors.Is(err, errBoom) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func (s *fakeStore) Report(_ context.Context, in domain.NewReport) error {
	if s.reportErr == nil {
		s.reports = append(s.reports, in)
	}
	return s.reportErr
}

func TestReport(t *testing.T) {
	st := &fakeStore{member: "bob"}
	unverified := subject.Subject{UserID: "alice"}
	if err := build(t, st, &limiter{}).Report(t.Context(), unverified, firstID, "dangerous", " Un faux\nsite. "); err != nil || len(st.reports) != 1 ||
		st.reports[0] != (domain.NewReport{ReadingID: firstID, ReporterID: "alice", Reason: "dangerous", Comment: "Un faux site."}) {
		t.Fatalf("%v %+v", err, st.reports)
	}
	for name, tc := range map[string]struct {
		sub     subject.Subject
		st      fakeStore
		l       limiter
		comment string
		want    apperr.Code
	}{
		"anonymous":      {st: fakeStore{member: "bob"}, want: apperr.CodeUnauthenticated},
		"their own":      {sub: alice, st: fakeStore{member: "alice"}, want: apperr.CodeForbidden},
		"unknown":        {sub: alice, st: fakeStore{memberErr: domain.ErrNotFound}, want: apperr.CodeNotFound},
		"gone meanwhile": {sub: alice, st: fakeStore{member: "bob", reportErr: domain.ErrNotFound}, want: apperr.CodeNotFound},
		"twice":          {sub: alice, st: fakeStore{member: "bob", reportErr: domain.ErrAlreadyReported}, want: apperr.CodeStateConflict},
		"long comment":   {sub: alice, st: fakeStore{member: "bob"}, comment: strings.Repeat("a", 501), want: apperr.CodeValidation},
		"budget":         {sub: alice, st: fakeStore{member: "bob"}, l: limiter{refuse: true}, want: apperr.CodeRateLimited},
	} {
		if err := build(t, &tc.st, &tc.l).Report(t.Context(), tc.sub, firstID, "spam", tc.comment); code(err) != tc.want || len(tc.st.reports) != 0 {
			t.Errorf("%s: %v", name, err)
		}
	}
	if err := build(t, &fakeStore{memberErr: errBoom}, &limiter{}).Report(t.Context(), alice, firstID, "spam", ""); !errors.Is(err, errBoom) {
		t.Errorf("store failure: %v", err)
	}
}

func TestRemove(t *testing.T) {
	st := &fakeStore{member: "alice"}
	if err := build(t, st, &limiter{}).Remove(t.Context(), alice, firstID); err != nil || len(st.deleted) != 1 {
		t.Fatalf("%v %v", err, st.deleted)
	}
	for name, tc := range map[string]struct {
		sub  subject.Subject
		st   fakeStore
		l    limiter
		want apperr.Code
	}{
		"anonymous":      {st: fakeStore{member: "alice"}, want: apperr.CodeUnauthenticated},
		"somebody else":  {sub: alice, st: fakeStore{member: "bob"}, want: apperr.CodeForbidden},
		"unknown":        {sub: alice, st: fakeStore{memberErr: domain.ErrNotFound}, want: apperr.CodeNotFound},
		"gone meanwhile": {sub: alice, st: fakeStore{member: "alice", deleteErr: domain.ErrNotFound}, want: apperr.CodeNotFound},
		"budget":         {sub: alice, st: fakeStore{member: "alice"}, l: limiter{refuse: true}, want: apperr.CodeRateLimited},
	} {
		if err := build(t, &tc.st, &tc.l).Remove(t.Context(), tc.sub, firstID); code(err) != tc.want || len(tc.st.deleted) != 0 {
			t.Errorf("%s: %v", name, err)
		}
	}
	if err := build(t, &fakeStore{memberErr: errBoom}, &limiter{}).Remove(t.Context(), alice, firstID); !errors.Is(err, errBoom) {
		t.Errorf("store failure: %v", err)
	}
}

func TestListPages(t *testing.T) {
	st := &fakeStore{items: []domain.Reading{{ID: firstID, CreatedAt: now}, {ID: secondID, CreatedAt: now.Add(-time.Hour)}}}
	svc := build(t, st, &limiter{})
	one, zero := 1, 0
	page, err := svc.List(t.Context(), "data", "", &one)
	if err != nil || len(page.Items) != 1 || page.NextCursor == "" || st.q.Limit != 2 || st.q.Theme != "data" {
		t.Fatalf("%+v %v %+v", page, err, st.q)
	}
	if _, err := svc.List(t.Context(), "data", page.NextCursor, nil); err != nil || st.q.AfterID != firstID || !st.q.AfterCreated.Equal(now) {
		t.Fatalf("second page: %v %+v", err, st.q)
	}
	if last, err := svc.List(t.Context(), "", "", nil); err != nil || last.NextCursor != "" || len(last.Items) != 2 {
		t.Fatalf("last page: %+v %v", last, err)
	}
	sign := func(sort, id string) string {
		return codec(t).Encode(cursor.Payload{Sort: sort, ID: id, FilterHash: "readings:"})
	}
	for name, token := range map[string]string{
		"another theme": page.NextCursor, "not a date": sign("hier", firstID), "not an uuid": sign(now.Format(time.RFC3339Nano), "x"),
	} {
		if _, err := svc.List(t.Context(), "", token, nil); code(err) != apperr.CodeInvalidCursor {
			t.Errorf("%s: %v", name, err)
		}
	}
	if _, err := svc.List(t.Context(), "", "", &zero); code(err) != apperr.CodeValidation {
		t.Errorf("limit: %v", err)
	}
	if _, err := build(t, &fakeStore{listErr: errBoom}, &limiter{}).List(t.Context(), "", "", nil); !errors.Is(err, errBoom) {
		t.Errorf("store failure: %v", err)
	}
}

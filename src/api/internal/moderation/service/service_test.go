package service

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/moderation/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

const (
	actorID  = "019a0000-0000-7000-8000-000000000001"
	targetID = "019a0000-0000-7000-8000-000000000002"
)

type fakeStore struct {
	hidden, restored, resolved                           int
	actor, target, kind, reason, requestID, status, note string
	err                                                  error
	report                                               domain.ErrorReport
	listed, decided                                      int
	hide                                                 bool
	reports                                              []domain.NewReport
}

func (f *fakeStore) Report(_ context.Context, in domain.NewReport) error {
	f.reports = append(f.reports, in)
	return f.err
}

func (f *fakeStore) ListReported(_ context.Context, moderator string) ([]domain.ReportedItem, error) {
	f.listed++
	f.actor = moderator
	return []domain.ReportedItem{{ReportID: targetID}}, f.err
}

func (f *fakeStore) DecideReport(_ context.Context, report, moderator string, hide bool, reason, requestID string) error {
	f.decided++
	f.target, f.actor, f.hide, f.reason, f.requestID = report, moderator, hide, reason, requestID
	return f.err
}

func (f *fakeStore) Hide(_ context.Context, kind, target, actor, reason, requestID string) error {
	f.hidden++
	f.kind, f.target, f.actor, f.reason, f.requestID = kind, target, actor, reason, requestID
	return f.err
}
func (f *fakeStore) Restore(_ context.Context, kind, target, actor, reason, requestID string) error {
	f.restored++
	f.kind, f.target, f.actor, f.reason, f.requestID = kind, target, actor, reason, requestID
	return f.err
}
func (f *fakeStore) ResolveReport(_ context.Context, report, actor, status, note, requestID string) (domain.ErrorReport, error) {
	f.resolved++
	f.target, f.actor, f.status, f.note, f.requestID = report, actor, status, note, requestID
	return f.report, f.err
}

type fakeLimiter struct {
	allowed      bool
	retry        time.Duration
	err          error
	hits         int
	scope, value string
	limit        int
	window       time.Duration
}

func (f *fakeLimiter) Hit(_ context.Context, scope, value string, limit int, window time.Duration) (bool, time.Duration, error) {
	f.hits++
	f.scope, f.value, f.limit, f.window = scope, value, limit, window
	return f.allowed, f.retry, f.err
}

func code(t *testing.T, err error, want apperr.Code) *apperr.Error {
	t.Helper()
	var ae *apperr.Error
	if !errors.As(err, &ae) || ae.Code != want {
		t.Fatalf("error %v, want %s", err, want)
	}
	return ae
}

func TestModerationRequiresModeratorBeforeRateLimitOrWrite(t *testing.T) {
	for _, tc := range []struct {
		name string
		sub  subject.Subject
		want apperr.Code
	}{
		{"anonymous", subject.Subject{}, apperr.CodeUnauthenticated},
		{"member", subject.Subject{UserID: actorID, Roles: []string{"member"}}, apperr.CodeForbidden},
	} {
		t.Run(tc.name, func(t *testing.T) {
			st, lim := &fakeStore{}, &fakeLimiter{allowed: true}
			err := New(st, lim).Hide(t.Context(), tc.sub, "question", targetID, "spam", "req-1")
			_ = code(t, err, tc.want)
			if lim.hits != 0 || st.hidden != 0 {
				t.Fatalf("hits %d writes %d", lim.hits, st.hidden)
			}
		})
	}
}

func TestHideRestoreAndResolveUseSharedBudgetAndMapState(t *testing.T) {
	mod := subject.Subject{UserID: actorID, Roles: []string{"moderator"}}
	st := &fakeStore{report: domain.ErrorReport{ID: targetID, ResourceID: actorID, Kind: "outdated", Status: "resolved"}}
	lim := &fakeLimiter{allowed: true}
	svc := New(st, lim)
	if err := svc.Hide(t.Context(), mod, "question", targetID, "spam", "req-1"); err != nil {
		t.Fatal(err)
	}
	if err := svc.Restore(t.Context(), mod, "question", targetID, "appel accepté", "req-2"); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.ResolveReport(t.Context(), mod, targetID, "resolved", "corrigé", "req-3"); err != nil {
		t.Fatal(err)
	}
	if lim.hits != 3 || lim.scope != "write:user" || lim.value != actorID || lim.limit != 60 || lim.window != time.Minute {
		t.Fatalf("limiter %+v", lim)
	}
	if st.hidden != 1 || st.restored != 1 || st.resolved != 1 || st.actor != actorID {
		t.Fatalf("store %+v", st)
	}

	st.err = domain.ErrStateConflict
	_ = code(t, svc.Hide(t.Context(), mod, "question", targetID, "spam", "req-4"), apperr.CodeStateConflict)
	st.err = domain.ErrNotFound
	_ = code(t, svc.Restore(t.Context(), mod, "question", targetID, "spam", "req-5"), apperr.CodeNotFound)
}

func TestModerationRateLimitStopsTheWrite(t *testing.T) {
	st := &fakeStore{}
	lim := &fakeLimiter{allowed: false, retry: 7 * time.Second}
	err := New(st, lim).Hide(t.Context(), subject.Subject{UserID: actorID, Roles: []string{"moderator"}}, "question", targetID, "spam", "req")
	if ae := code(t, err, apperr.CodeRateLimited); ae.RetryAfter != 7*time.Second {
		t.Fatalf("retry %v", ae.RetryAfter)
	}
	if st.hidden != 0 {
		t.Fatal("rate-limited request wrote")
	}
}

func TestModerationFailurePaths(t *testing.T) {
	mod := subject.Subject{UserID: actorID, Roles: []string{"moderator"}}
	storeErr := errors.New("database unavailable")

	lim := &fakeLimiter{allowed: true, err: storeErr}
	_ = code(t, New(&fakeStore{}, lim).Hide(t.Context(), mod, "question", targetID, "spam", "req"), apperr.CodeInternal)

	st := &fakeStore{err: storeErr}
	_ = code(t, New(st, &fakeLimiter{allowed: true}).Restore(t.Context(), mod, "question", targetID, "reason", "req"), apperr.CodeInternal)
	_ = code(t, New(st, &fakeLimiter{allowed: true}).Restore(t.Context(), subject.Subject{UserID: actorID, Roles: []string{"member"}}, "question", targetID, "reason", "req"), apperr.CodeForbidden)

	st.err = domain.ErrStateConflict
	_, err := New(st, &fakeLimiter{allowed: true}).ResolveReport(t.Context(), mod, targetID, "resolved", "note", "req")
	_ = code(t, err, apperr.CodeStateConflict)
	_, err = New(st, &fakeLimiter{allowed: true}).ResolveReport(t.Context(), subject.Subject{}, targetID, "resolved", "note", "req")
	_ = code(t, err, apperr.CodeUnauthenticated)
}

func TestReportedItems(t *testing.T) {
	mod := subject.Subject{UserID: actorID, Roles: []string{"moderator"}}
	st, lim := &fakeStore{}, &fakeLimiter{allowed: true}
	svc := New(st, lim)
	if items, err := svc.ListReported(t.Context(), mod); err != nil || len(items) != 1 || st.actor != actorID || lim.hits != 0 {
		t.Fatalf("%+v %v, %d hits", items, err, lim.hits)
	}
	if err := svc.DecideReport(t.Context(), mod, targetID, true, "publicité", "req"); err != nil || !st.hide || st.target != targetID || st.reason != "publicité" || lim.hits != 1 {
		t.Fatalf("%v %+v", err, st)
	}
	for sub, want := range map[string]apperr.Code{"": apperr.CodeUnauthenticated, actorID: apperr.CodeForbidden} {
		st := &fakeStore{}
		who := subject.Subject{UserID: sub, Roles: []string{"member"}}
		_, err := New(st, lim).ListReported(t.Context(), who)
		_ = code(t, err, want)
		_ = code(t, New(st, lim).DecideReport(t.Context(), who, targetID, false, "motif", "req"), want)
		if st.listed+st.decided != 0 {
			t.Fatalf("%q reached the store", sub)
		}
	}
	st.err = domain.ErrOwnItem
	_ = code(t, svc.DecideReport(t.Context(), mod, targetID, false, "motif", "req"), apperr.CodeForbidden)
	st.err = errors.New("db down")
	_, err := svc.ListReported(t.Context(), mod)
	_ = code(t, err, apperr.CodeInternal)
}

// Any member reports, whatever their role and without a verified address; the ten an hour are shared with messages,
// readings and setups.
func TestReport(t *testing.T) {
	member := subject.Subject{UserID: actorID, Roles: []string{"member"}}
	st, lim := &fakeStore{}, &fakeLimiter{allowed: true}
	svc := New(st, lim)
	report := func(sub subject.Subject, comment string) error {
		return svc.Report(t.Context(), sub, "question", targetID, "spam", comment)
	}
	if err := report(member, "  "+strings.Repeat("é", 500)+"\n"); err != nil {
		t.Fatal(err)
	}
	want := domain.NewReport{Kind: "question", TargetID: targetID, ReporterID: actorID, Reason: "spam", Comment: strings.Repeat("é", 500)}
	if len(st.reports) != 1 || st.reports[0] != want || lim.scope != "report:user" || lim.value != actorID || lim.limit != 10 || lim.window != time.Hour {
		t.Fatalf("%+v %+v", st.reports, lim)
	}
	_ = code(t, report(subject.Subject{}, ""), apperr.CodeUnauthenticated)
	if ae := code(t, report(member, strings.Repeat("é", 501)), apperr.CodeValidation); len(ae.Violations) != 1 || ae.Violations[0].Field != "/comment" {
		t.Fatalf("%+v", ae)
	}
	if lim.hits != 1 || len(st.reports) != 1 {
		t.Fatalf("a refusal counted: %d hits, %d reports", lim.hits, len(st.reports))
	}
	for err, want := range map[error]apperr.Code{
		domain.ErrNotFound: apperr.CodeNotFound, domain.ErrOwnItem: apperr.CodeForbidden,
		domain.ErrAlreadyReported: apperr.CodeStateConflict, errors.New("db down"): apperr.CodeInternal,
	} {
		st.err = err
		_ = code(t, report(member, ""), want)
	}
	lim.allowed, lim.retry = false, time.Minute
	if ae := code(t, report(member, ""), apperr.CodeRateLimited); ae.RetryAfter != time.Minute {
		t.Fatalf("retry %v", ae.RetryAfter)
	}
}

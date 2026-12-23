package repository

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"reflect"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/moderation/domain"
)

const (
	testActor  = "018f0000-0000-7000-8000-000000000001"
	testTarget = "018f0000-0000-7000-8000-000000000002"
)

var errStore = errors.New("db down")

type dbStep struct {
	vals []any
	many [][]any
	none bool // an update that changes nothing
	err  error
}

type fakeDB struct {
	t                     *testing.T
	steps                 []dbStep
	n                     int
	beginErr, commitErr   error
	committed, rolledBack bool
}

func (f *fakeDB) next(kind string) dbStep {
	f.t.Helper()
	if f.n >= len(f.steps) {
		f.t.Fatalf("unexpected %s call %d", kind, f.n+1)
	}
	s := f.steps[f.n]
	f.n++
	return s
}

func (f *fakeDB) Exec(context.Context, string, ...any) (pgconn.CommandTag, error) {
	s := f.next("exec")
	if s.none {
		return pgconn.NewCommandTag("UPDATE 0"), s.err
	}
	return pgconn.NewCommandTag("UPDATE 1"), s.err
}

func (f *fakeDB) Query(context.Context, string, ...any) (pgx.Rows, error) {
	s := f.next("query")
	return &fakeRows{rows: s.many}, s.err
}

type fakeRows struct {
	pgx.Rows
	rows [][]any
	i    int
}

func (r *fakeRows) Next() bool             { r.i++; return r.i <= len(r.rows) }
func (r *fakeRows) Scan(dest ...any) error { return fakeRow{vals: r.rows[r.i-1]}.Scan(dest...) }
func (r *fakeRows) Err() error             { return nil }
func (r *fakeRows) Close()                 {}

func (f *fakeDB) QueryRow(context.Context, string, ...any) pgx.Row {
	s := f.next("query row")
	return fakeRow{vals: s.vals, err: s.err}
}

func (f *fakeDB) Begin(context.Context) (pgx.Tx, error) {
	if f.beginErr != nil {
		return nil, f.beginErr
	}
	return fakeTx{db: f}, nil
}

type fakeTx struct {
	pgx.Tx
	db *fakeDB
}

func (t fakeTx) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	return t.db.Exec(ctx, sql, args...)
}
func (t fakeTx) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	return t.db.Query(ctx, sql, args...)
}
func (t fakeTx) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	return t.db.QueryRow(ctx, sql, args...)
}
func (t fakeTx) Commit(context.Context) error {
	if t.db.commitErr == nil {
		t.db.committed = true
	}
	return t.db.commitErr
}
func (t fakeTx) Rollback(context.Context) error { t.db.rolledBack = true; return nil }

type fakeRow struct {
	vals []any
	err  error
}

func (r fakeRow) Scan(dest ...any) error {
	if r.err != nil {
		return r.err
	}
	if len(dest) != len(r.vals) {
		return fmt.Errorf("scan width %d, want %d", len(dest), len(r.vals))
	}
	for i := range dest {
		reflect.ValueOf(dest[i]).Elem().Set(reflect.ValueOf(r.vals[i]))
	}
	return nil
}

func fake(t *testing.T, steps ...dbStep) *fakeDB { return &fakeDB{t: t, steps: steps} }
func row(vals ...any) dbStep                     { return dbStep{vals: vals} }
func execOK() dbStep                             { return dbStep{} }
func failDB(err error) dbStep                    { return dbStep{err: err} }
func theirs() dbStep                             { return row(false) } // the moderator did not write the item
func pgID(raw string) pgtype.UUID                { return pgtype.UUID{Bytes: uuid.MustParse(raw), Valid: true} }

func TestChangeEveryTargetInBothDirections(t *testing.T) {
	for _, kind := range []string{"question", "answer", "resource", "project", "article", "relation", "reading", "setup", "message"} {
		t.Run(kind+" hide", func(t *testing.T) {
			steps := []dbStep{row(visibleState(kind)), execOK(), execOK()}
			if kind == "answer" {
				steps = append([]dbStep{row(pgID(testTarget))}, steps...)
			}
			steps = append([]dbStep{theirs()}, steps...)
			if kind != "resource" && kind != "relation" { // its open reports are closed too
				steps = append(steps, execOK())
			}
			f := fake(t, steps...)
			if err := New(f).Hide(t.Context(), kind, testTarget, testActor, "spam", "req"); err != nil || !f.committed || f.n != len(steps) {
				t.Fatalf("err=%v committed=%v calls=%d", err, f.committed, f.n)
			}
		})
		t.Run(kind+" restore", func(t *testing.T) {
			steps := []dbStep{row(hiddenState(kind)), execOK(), execOK()}
			if kind == "answer" {
				steps = append([]dbStep{row(pgID(testTarget))}, steps...)
			}
			steps = append([]dbStep{theirs()}, steps...)
			f := fake(t, steps...)
			if err := New(f).Restore(t.Context(), kind, testTarget, testActor, "appel", "req"); err != nil || !f.committed || f.n != len(steps) {
				t.Fatalf("err=%v committed=%v calls=%d", err, f.committed, f.n)
			}
		})
	}
}

func TestChangeFailuresRollback(t *testing.T) {
	tests := []struct {
		name, kind, target, actor string
		steps                     []dbStep
		beginErr, commitErr       error
		want                      error
	}{
		{name: "bad target", kind: "question", target: "bad", actor: testActor},
		{name: "bad actor", kind: "question", target: testTarget, actor: "bad"},
		{name: "begin", kind: "question", target: testTarget, actor: testActor, beginErr: errStore, want: errStore},
		{name: "missing", kind: "question", target: testTarget, actor: testActor, steps: []dbStep{theirs(), failDB(pgx.ErrNoRows)}, want: domain.ErrNotFound},
		{name: "lock", kind: "question", target: testTarget, actor: testActor, steps: []dbStep{theirs(), failDB(errStore)}, want: errStore},
		{name: "answer parent missing", kind: "answer", target: testTarget, actor: testActor, steps: []dbStep{theirs(), failDB(pgx.ErrNoRows)}, want: domain.ErrNotFound},
		{name: "answer parent lock", kind: "answer", target: testTarget, actor: testActor, steps: []dbStep{theirs(), failDB(errStore)}, want: errStore},
		{name: "answer lock", kind: "answer", target: testTarget, actor: testActor, steps: []dbStep{theirs(), row(pgID(testTarget)), failDB(errStore)}, want: errStore},
		{name: "unknown kind", kind: "planet", target: testTarget, actor: testActor, steps: []dbStep{theirs()}, want: domain.ErrNotFound},
		{name: "removed by its author", kind: "message", target: testTarget, actor: testActor, steps: []dbStep{theirs(), row("gone")}, want: domain.ErrStateConflict},
		{name: "close reports", kind: "message", target: testTarget, actor: testActor, steps: []dbStep{theirs(), row("published"), execOK(), failDB(errStore)}, want: errStore},
		{name: "own item", kind: "question", target: testTarget, actor: testActor, steps: []dbStep{row(true)}, want: domain.ErrOwnItem},
		{name: "whose item", kind: "question", target: testTarget, actor: testActor, steps: []dbStep{failDB(errStore)}, want: errStore},
		{name: "wrong state", kind: "question", target: testTarget, actor: testActor, steps: []dbStep{theirs(), row("removed")}, want: domain.ErrStateConflict},
		{name: "update", kind: "question", target: testTarget, actor: testActor, steps: []dbStep{theirs(), row("published"), failDB(errStore)}, want: errStore},
		{name: "audit", kind: "question", target: testTarget, actor: testActor, steps: []dbStep{theirs(), row("published"), execOK(), execOK(), failDB(errStore)}, want: errStore},
		{name: "commit", kind: "question", target: testTarget, actor: testActor, steps: []dbStep{theirs(), row("published"), execOK(), execOK(), execOK()}, commitErr: errStore, want: errStore},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			f := fake(t, tc.steps...)
			f.beginErr, f.commitErr = tc.beginErr, tc.commitErr
			err := New(f).Hide(t.Context(), tc.kind, tc.target, tc.actor, "spam", "req")
			if err == nil || (tc.want != nil && !errors.Is(err, tc.want)) || f.committed {
				t.Fatalf("err=%v want=%v committed=%v", err, tc.want, f.committed)
			}
		})
	}
}

func TestResolveReportFlows(t *testing.T) {
	created := pgtype.Timestamptz{Time: time.Date(2026, 11, 14, 17, 0, 0, 0, time.UTC), Valid: true}
	reportRow := []any{pgID(testTarget), pgID(testActor), "outdated", "received", created}
	resolvedRow := []any{pgID(testTarget), pgID(testActor), "outdated", "resolved", created}
	for _, status := range []string{"resolved", "rejected"} {
		f := fake(t, row(reportRow...), row(resolvedRow...), execOK())
		got, err := New(f).ResolveReport(t.Context(), testTarget, testActor, status, "note", "req")
		if err != nil || got.ID != testTarget || got.ResourceID != testActor || got.Kind != "outdated" || got.CreatedAt != created.Time || !f.committed {
			t.Fatalf("got=%+v err=%v committed=%v", got, err, f.committed)
		}
	}
	tests := []struct {
		name, report, actor string
		steps               []dbStep
		beginErr, commitErr error
		want                error
	}{
		{name: "bad report", report: "bad", actor: testActor},
		{name: "bad actor", report: testTarget, actor: "bad"},
		{name: "begin", report: testTarget, actor: testActor, beginErr: errStore, want: errStore},
		{name: "missing", report: testTarget, actor: testActor, steps: []dbStep{failDB(pgx.ErrNoRows)}, want: domain.ErrNotFound},
		{name: "lock", report: testTarget, actor: testActor, steps: []dbStep{failDB(errStore)}, want: errStore},
		{name: "terminal", report: testTarget, actor: testActor, steps: []dbStep{row(pgID(testTarget), pgID(testActor), "outdated", "resolved", created)}, want: domain.ErrStateConflict},
		{name: "resolve", report: testTarget, actor: testActor, steps: []dbStep{row(reportRow...), failDB(errStore)}, want: errStore},
		{name: "audit", report: testTarget, actor: testActor, steps: []dbStep{row(reportRow...), row(resolvedRow...), failDB(errStore)}, want: errStore},
		{name: "commit", report: testTarget, actor: testActor, steps: []dbStep{row(reportRow...), row(resolvedRow...), execOK()}, commitErr: errStore, want: errStore},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			f := fake(t, tc.steps...)
			f.beginErr, f.commitErr = tc.beginErr, tc.commitErr
			_, err := New(f).ResolveReport(t.Context(), tc.report, tc.actor, "resolved", "note", "req")
			if err == nil || (tc.want != nil && !errors.Is(err, tc.want)) || f.committed {
				t.Fatalf("err=%v want=%v committed=%v", err, tc.want, f.committed)
			}
		})
	}
}

const otherActor = "018f0000-0000-7000-8000-000000000003"

func TestListReportedGroupsTheReportsOfAnItem(t *testing.T) {
	at := time.Date(2026, 12, 19, 9, 0, 0, 0, time.UTC)
	stamp := pgtype.Timestamptz{Time: at, Valid: true}
	line := func(id, kind, target, reason, comment string, total int32, body, state string) []any {
		return []any{pgID(id), kind, pgID(target), reason, comment, stamp, total, body, state}
	}
	f := fake(t, dbStep{many: [][]any{
		line(testActor, "message", testTarget, "spam", "Encore.", 2, "Achetez", "visible"),
		line(otherActor, "message", testTarget, "other", "", 2, "Achetez", "visible"),
		line(testTarget, "reading", otherActor, "dangerous", "", 1, "", "gone"),
	}})
	got, err := New(f).ListReported(t.Context(), testActor)
	want := []domain.ReportedItem{
		{ReportID: testActor, TargetType: "message", TargetID: testTarget, Text: "Achetez", State: "visible", Count: 2, Reports: []domain.ReportedReason{
			{Reason: "spam", Comment: "Encore.", CreatedAt: at}, {Reason: "other", CreatedAt: at},
		}},
		{ReportID: testTarget, TargetType: "reading", TargetID: otherActor, State: "gone", Count: 1, Reports: []domain.ReportedReason{{Reason: "dangerous", CreatedAt: at}}},
	}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("%+v %v", got, err)
	}
	if _, err := New(fake(t, failDB(errStore))).ListReported(t.Context(), testActor); !errors.Is(err, errStore) {
		t.Fatalf("store: %v", err)
	}
	if _, err := New(fake(t)).ListReported(t.Context(), "bad"); err == nil {
		t.Fatal("bad moderator accepted")
	}
}

func TestDecideReport(t *testing.T) {
	report := func(status string) dbStep { return row("message", pgID(testTarget), pgID(otherActor), status) }
	tests := []struct {
		name          string
		report, actor string
		hide          bool
		steps         []dbStep
		want          error
		ok            bool
	}{
		{name: "hide", hide: true, steps: []dbStep{report("open"), theirs(), row("published"), execOK(), execOK(), execOK()}, ok: true},
		{name: "dismiss", steps: []dbStep{report("open"), execOK(), execOK()}, ok: true},
		{name: "bad report", report: "bad"},
		{name: "bad actor", actor: "bad"},
		{name: "unknown", steps: []dbStep{failDB(pgx.ErrNoRows)}, want: domain.ErrNotFound},
		{name: "read", steps: []dbStep{failDB(errStore)}, want: errStore},
		{name: "own item", actor: otherActor, steps: []dbStep{report("open")}, want: domain.ErrOwnItem},
		{name: "already decided", steps: []dbStep{report("upheld")}, want: domain.ErrStateConflict},
		{name: "hide what its author removed", hide: true, steps: []dbStep{report("open"), theirs(), row("gone")}, want: domain.ErrStateConflict},
		{name: "hide what no longer exists", hide: true, steps: []dbStep{report("open"), theirs(), failDB(pgx.ErrNoRows)}, want: domain.ErrStateConflict},
		{name: "dismissed while hiding", hide: true, steps: []dbStep{report("open"), theirs(), row("published"), execOK(), {none: true}, execOK()}, want: domain.ErrStateConflict},
		{name: "hide fails", hide: true, steps: []dbStep{report("open"), theirs(), failDB(errStore)}, want: errStore},
		{name: "another moderator was faster", steps: []dbStep{report("open"), {none: true}}, want: domain.ErrStateConflict},
		{name: "close", steps: []dbStep{report("open"), failDB(errStore)}, want: errStore},
		{name: "audit", steps: []dbStep{report("open"), execOK(), failDB(errStore)}, want: errStore},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			f := fake(t, tc.steps...)
			id, actor := cmp.Or(tc.report, testActor), cmp.Or(tc.actor, testActor)
			err := New(f).DecideReport(t.Context(), id, actor, tc.hide, "motif", "req")
			if (err == nil) != tc.ok || (tc.want != nil && !errors.Is(err, tc.want)) || f.committed != tc.ok || f.n != len(tc.steps) {
				t.Fatalf("err=%v want=%v committed=%v calls=%d", err, tc.want, f.committed, f.n)
			}
		})
	}
}

func TestReport(t *testing.T) {
	in := domain.NewReport{Kind: "question", TargetID: testTarget, ReporterID: testActor, Reason: "spam", Comment: "Encore."}
	for name, tc := range map[string]struct {
		step dbStep
		want error
	}{
		"created":  {row(true, false, true), nil},
		"unknown":  {row(false, false, false), domain.ErrNotFound},
		"own item": {row(true, true, false), domain.ErrOwnItem},
		"twice":    {row(true, false, false), domain.ErrAlreadyReported},
		"store":    {failDB(errStore), errStore},
	} {
		if err := New(fake(t, tc.step)).Report(t.Context(), in); !errors.Is(err, tc.want) {
			t.Errorf("%s: %v, want %v", name, err, tc.want)
		}
	}
	for name, change := range map[string]func(*domain.NewReport){
		"target": func(r *domain.NewReport) { r.TargetID = "bad" }, "reporter": func(r *domain.NewReport) { r.ReporterID = "bad" },
	} {
		bad := in
		change(&bad)
		if err := New(fake(t)).Report(t.Context(), bad); err == nil {
			t.Errorf("bad %s accepted", name)
		}
	}
}

func TestForgetTexts(t *testing.T) {
	if n, err := New(fake(t, execOK())).ForgetTexts(t.Context(), time.Now()); err != nil || n != 1 {
		t.Fatalf("%d %v", n, err)
	}
	if _, err := New(fake(t, failDB(errStore))).ForgetTexts(t.Context(), time.Now()); !errors.Is(err, errStore) {
		t.Fatalf("store: %v", err)
	}
}

func TestRequiredIDAndIDString(t *testing.T) {
	id, err := requiredID(testTarget)
	if err != nil || idString(id) != testTarget {
		t.Fatalf("id=%+v err=%v", id, err)
	}
}

func visibleState(kind string) string {
	if kind == "relation" {
		return "active"
	}
	return "published"
}
func hiddenState(kind string) string {
	if kind == "relation" {
		return "hidden"
	}
	return "removed"
}

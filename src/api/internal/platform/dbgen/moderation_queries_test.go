package dbgen_test

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
)

func TestModerationGeneratedQueries(t *testing.T) {
	id := pgtype.UUID{Bytes: [16]byte{1}, Valid: true}
	actor := pgtype.UUID{Bytes: [16]byte{2}, Valid: true}
	created := pgtype.Timestamptz{Time: time.Date(2026, 11, 14, 17, 0, 0, 0, time.UTC), Valid: true}

	for _, tc := range []struct {
		name string
		call func(*dbgen.Queries) error
	}{
		{"hide answer", func(q *dbgen.Queries) error { return q.HideModerationAnswer(t.Context(), id) }},
		{"hide article", func(q *dbgen.Queries) error { return q.HideModerationArticle(t.Context(), id) }},
		{"hide project", func(q *dbgen.Queries) error { return q.HideModerationProject(t.Context(), id) }},
		{"hide question", func(q *dbgen.Queries) error { return q.HideModerationQuestion(t.Context(), id) }},
		{"hide relation", func(q *dbgen.Queries) error { return q.HideModerationRelation(t.Context(), id) }},
		{"hide resource", func(q *dbgen.Queries) error { return q.HideModerationResource(t.Context(), id) }},
		{"hide message", func(q *dbgen.Queries) error { return q.HideModerationMessage(t.Context(), id) }},
		{"restore message", func(q *dbgen.Queries) error { return q.RestoreModerationMessage(t.Context(), id) }},
		{"restore answer", func(q *dbgen.Queries) error { return q.RestoreModerationAnswer(t.Context(), id) }},
		{"restore article", func(q *dbgen.Queries) error { return q.RestoreModerationArticle(t.Context(), id) }},
		{"restore project", func(q *dbgen.Queries) error { return q.RestoreModerationProject(t.Context(), id) }},
		{"restore question", func(q *dbgen.Queries) error { return q.RestoreModerationQuestion(t.Context(), id) }},
		{"restore relation", func(q *dbgen.Queries) error { return q.RestoreModerationRelation(t.Context(), id) }},
		{"restore resource", func(q *dbgen.Queries) error { return q.RestoreModerationResource(t.Context(), id) }},
		{"audit", func(q *dbgen.Queries) error {
			return q.InsertModerationAudit(t.Context(), dbgen.InsertModerationAuditParams{ActorID: actor, Action: "question.hide", TargetType: pgtype.Text{String: "question", Valid: true}, TargetID: id, Reason: "spam", RequestID: "req"})
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			db := &fakeDB{}
			if err := tc.call(dbgen.New(db)); err != nil || len(db.calls) != 1 {
				t.Fatalf("err=%v calls=%d", err, len(db.calls))
			}
		})
	}

	for _, tc := range []struct {
		name string
		call func(*dbgen.Queries) (string, error)
	}{
		{"lock answer", func(q *dbgen.Queries) (string, error) { return q.LockModerationAnswer(t.Context(), id) }},
		{"lock article", func(q *dbgen.Queries) (string, error) { return q.LockModerationArticle(t.Context(), id) }},
		{"lock message", func(q *dbgen.Queries) (string, error) { return q.LockModerationMessage(t.Context(), id) }},
		{"lock project", func(q *dbgen.Queries) (string, error) { return q.LockModerationProject(t.Context(), id) }},
		{"lock question", func(q *dbgen.Queries) (string, error) { return q.LockModerationQuestion(t.Context(), id) }},
		{"lock relation", func(q *dbgen.Queries) (string, error) { return q.LockModerationRelation(t.Context(), id) }},
		{"lock resource", func(q *dbgen.Queries) (string, error) { return q.LockModerationResource(t.Context(), id) }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			db := &fakeDB{rowVals: []any{"published"}}
			got, err := tc.call(dbgen.New(db))
			if err != nil || got != "published" || len(db.calls) != 1 {
				t.Fatalf("got=%q err=%v calls=%d", got, err, len(db.calls))
			}
		})
	}

	db := &fakeDB{rowVals: []any{id}}
	if got, err := dbgen.New(db).LockModerationAnswerQuestion(t.Context(), id); err != nil || got != id || len(db.calls) != 1 {
		t.Fatalf("answer question lock=%v err=%v calls=%d", got, err, len(db.calls))
	}

	reportVals := []any{id, actor, "outdated", "received", created}
	db = &fakeDB{rowVals: reportVals}
	locked, err := dbgen.New(db).LockModerationErrorReport(t.Context(), id)
	if err != nil || locked.ID != id || locked.ResourceID != actor || locked.Kind != "outdated" {
		t.Fatalf("locked=%+v err=%v", locked, err)
	}
	db = &fakeDB{rowVals: []any{id, actor, "outdated", "resolved", created}}
	resolved, err := dbgen.New(db).ResolveModerationErrorReport(t.Context(), dbgen.ResolveModerationErrorReportParams{ID: id, ActorID: actor, Status: "resolved"})
	if err != nil || resolved.ID != id || resolved.Status != "resolved" {
		t.Fatalf("resolved=%+v err=%v", resolved, err)
	}
}

// Contract test for the queue of reported items (ADR-0021). Behaviour on real PostgreSQL is in
// pgtest/content_reports_integration_test.go.
func TestContentReportQueries(t *testing.T) {
	ctx, boom := t.Context(), errors.New("boom")
	id, moderator := pgtype.UUID{Bytes: [16]byte{1}, Valid: true}, pgtype.UUID{Bytes: [16]byte{2}, Valid: true}
	ts := pgtype.Timestamptz{Time: time.Date(2026, 12, 19, 9, 0, 0, 0, time.UTC), Valid: true}

	db := &fakeDB{many: [][]any{{id, "message", id, "spam", "", ts, int32(1), "Achetez", "visible"}}}
	rows, err := dbgen.New(db).ListOpenContentReports(ctx, dbgen.ListOpenContentReportsParams{ModeratorID: moderator, RowLimit: 50})
	if err != nil || len(rows) != 1 || rows[0].Body != "Achetez" || rows[0].State != "visible" {
		t.Fatalf("ListOpenContentReports = %+v, %v", rows, err)
	}
	assertCall(t, db, "c.author_id <> $1::uuid", []any{moderator, int32(50)})
	for step, db := range map[string]*fakeDB{
		"query": {manyErr: boom}, "scan": {scanErr: boom, many: [][]any{nil}}, "rows": {rowsErr: boom},
	} {
		if _, err := dbgen.New(db).ListOpenContentReports(ctx, dbgen.ListOpenContentReportsParams{}); err == nil {
			t.Errorf("expected a %s error", step)
		}
	}

	db = &fakeDB{rowVals: []any{true}}
	if own, err := dbgen.New(db).ModerationItemIsOwn(ctx, dbgen.ModerationItemIsOwnParams{ID: id, ActorID: moderator}); err != nil || !own {
		t.Fatalf("ModerationItemIsOwn = %t, %v", own, err)
	}
	assertCall(t, db, "x.owner_id = $2::uuid", []any{id, moderator})

	db = &fakeDB{rowVals: []any{true, false, true}}
	reported, err := dbgen.New(db).ReportContent(ctx, dbgen.ReportContentParams{Kind: "question", TargetID: id, ReporterID: moderator, Reason: "spam", Comment: "Encore."})
	if err != nil || reported != (dbgen.ReportContentRow{Found: true, Created: true}) {
		t.Fatalf("ReportContent = %+v, %v", reported, err)
	}
	assertCall(t, db, "ON CONFLICT (reporter_id, target_type, target_id) DO NOTHING", []any{moderator, "question", id, "spam", "Encore."})

	db = &fakeDB{rowVals: []any{"message", id, moderator, "open"}}
	if got, err := dbgen.New(db).GetContentReport(ctx, id); err != nil || got != (dbgen.GetContentReportRow{TargetType: "message", TargetID: id, AuthorID: moderator, Status: "open"}) {
		t.Fatalf("GetContentReport = %+v, %v", got, err)
	}

	for fragment, run := range map[string]func(*dbgen.Queries) (int64, error){
		"AND status = 'open'": func(q *dbgen.Queries) (int64, error) {
			return q.CloseContentReports(ctx, dbgen.CloseContentReportsParams{Status: "dismissed", ActorID: moderator, TargetType: "message", TargetID: id})
		},
		"interval '90 days' OR handled_at": func(q *dbgen.Queries) (int64, error) { return q.ForgetReportTexts(ctx, ts) },
	} {
		db := &fakeDB{}
		if _, err := run(dbgen.New(db)); err != nil || !strings.Contains(db.calls[0].sql, fragment) {
			t.Errorf("%s: %v", fragment, err)
		}
		if _, err := run(dbgen.New(&fakeDB{execErr: boom})); !errors.Is(err, boom) {
			t.Errorf("%s error: %v", fragment, err)
		}
	}
}

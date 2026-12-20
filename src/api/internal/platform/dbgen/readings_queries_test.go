package dbgen_test

import (
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
)

// Contract test for db/queries/readings.sql and the moderation of a reading (ADR-0020). Behaviour on real PostgreSQL is
// in pgtest/readings_integration_test.go.
func TestReadingsQueries(t *testing.T) {
	ctx := t.Context()
	boom := errors.New("boom")
	ts := pgtype.Timestamptz{Time: time.Date(2026, 12, 18, 9, 0, 0, 0, time.UTC), Valid: true}
	id, member := pgtype.UUID{Bytes: [16]byte{1}, Valid: true}, pgtype.UUID{Bytes: [16]byte{2}, Valid: true}
	theme := pgtype.Text{String: "data", Valid: true}

	db := &fakeDB{many: [][]any{{id, "u", "Titre", "Raison", "fr", "data", ts, member, "alice", "Alice", "BF"}}}
	rows, err := dbgen.New(db).ListSharedReadings(ctx, dbgen.ListSharedReadingsParams{Theme: theme, OnlyID: id, AfterCreated: ts, AfterID: id, RowLimit: 21})
	if err != nil || len(rows) != 1 || rows[0].MemberID != member || rows[0].Country != "BF" || rows[0].Reason != "Raison" {
		t.Fatalf("ListSharedReadings = %+v, %v", rows, err)
	}
	assertCall(t, db, "JOIN bylines b ON b.user_id = r.member_id", []any{theme, id, ts, id, int32(21)})
	for step, db := range map[string]*fakeDB{
		"query": {manyErr: boom}, "scan": {scanErr: boom, many: [][]any{nil}}, "rows": {rowsErr: boom},
	} {
		if _, err := dbgen.New(db).ListSharedReadings(ctx, dbgen.ListSharedReadingsParams{}); err == nil {
			t.Errorf("expected a %s error", step)
		}
	}

	db = &fakeDB{rowVals: []any{int32(2)}}
	if n, err := dbgen.New(db).CountRecentReadings(ctx, dbgen.CountRecentReadingsParams{MemberID: member, Since: ts}); err != nil || n != 2 {
		t.Fatalf("CountRecentReadings = %d, %v", n, err)
	}
	assertCall(t, db, "WHERE member_id = $1 AND created_at >= $2", []any{member, ts})

	db = &fakeDB{rowVals: []any{id}}
	in := dbgen.InsertSharedReadingParams{MemberID: member, Url: "u", Title: "t", Reason: "r", Language: "fr", Theme: "data"}
	if got, err := dbgen.New(db).InsertSharedReading(ctx, in); err != nil || got != id {
		t.Fatalf("InsertSharedReading = %v, %v", got, err)
	}
	assertCall(t, db, "ON CONFLICT (url) DO NOTHING", []any{member, "u", "t", "r", "fr", "data"})

	db = &fakeDB{rowVals: []any{member}}
	if got, err := dbgen.New(db).SharedReadingMember(ctx, id); err != nil || got != member {
		t.Fatalf("SharedReadingMember = %v, %v", got, err)
	}
	assertCall(t, db, "status = 'published'", []any{id})

	db = &fakeDB{}
	if _, err := dbgen.New(db).DeleteSharedReading(ctx, dbgen.DeleteSharedReadingParams{ID: id, MemberID: member}); err != nil {
		t.Fatal(err)
	}
	assertCall(t, db, "AND member_id = $2 AND status = 'published'", []any{id, member})
	if _, err := dbgen.New(&fakeDB{execErr: boom}).DeleteSharedReading(ctx, dbgen.DeleteSharedReadingParams{}); err == nil {
		t.Error("expected an exec error")
	}

	db = &fakeDB{rowVals: []any{true, true}}
	if got, err := dbgen.New(db).ReportReading(ctx, dbgen.ReportReadingParams{ReadingID: id, ReporterID: member, Reason: "spam", Comment: "c"}); err != nil || !got.Found || !got.Created {
		t.Fatalf("ReportReading = %+v, %v", got, err)
	}
	assertCall(t, db, "ON CONFLICT (reporter_id, target_type, target_id) DO NOTHING", []any{id, member, "spam", "c"})

	db = &fakeDB{rowVals: []any{"published"}}
	if state, err := dbgen.New(db).LockModerationReading(ctx, id); err != nil || state != "published" {
		t.Fatalf("LockModerationReading = %q, %v", state, err)
	}
	for fragment, run := range map[string]func(*dbgen.Queries) error{
		"status = 'removed', removed_at = now()":  func(q *dbgen.Queries) error { return q.HideModerationReading(ctx, id) },
		"status = 'published', removed_at = NULL": func(q *dbgen.Queries) error { return q.RestoreModerationReading(ctx, id) },
	} {
		db := &fakeDB{}
		if err := run(dbgen.New(db)); err != nil {
			t.Fatal(err)
		}
		assertCall(t, db, fragment, []any{id})
	}
}

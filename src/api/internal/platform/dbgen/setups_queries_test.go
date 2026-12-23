package dbgen_test

import (
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
)

// Contract test for db/queries/setups.sql and the moderation of a setup (ADR-0023). Behaviour on real PostgreSQL is in
// pgtest/setups_integration_test.go.
func TestSetupsQueries(t *testing.T) {
	ctx := t.Context()
	boom := errors.New("boom")
	ts := pgtype.Timestamptz{Time: time.Date(2026, 12, 18, 9, 0, 0, 0, time.UTC), Valid: true}
	id, member := pgtype.UUID{Bytes: [16]byte{1}, Valid: true}, pgtype.UUID{Bytes: [16]byte{2}, Valid: true}
	text := pgtype.Text{String: "x", Valid: true}
	list := []string{"x"}
	one := int32(1)
	cloth := pgtype.Int2{Int16: 14, Valid: true}

	db := &fakeDB{many: [][]any{{id, "t", "s", list, list, list, "l", "files", "u", one, ts, member, "alice", "Alice", true, "everyone", "BF", one, one, one, one, one, int32(6), cloth, text}}}
	rows, err := dbgen.New(db).ListSetups(ctx, dbgen.ListSetupsParams{ViewerID: member, Author: text, Repository: text, OnlyID: id, AfterCreated: ts, AfterID: id, RowLimit: 21})
	if err != nil || len(rows) != 1 || rows[0].AuthorID != member || rows[0].Commands != 6 || !rows[0].AuthorHidden || rows[0].OwnVisibility != "everyone" || rows[0].CoverVariant != cloth || rows[0].CoverFamily != text {
		t.Fatalf("ListSetups = %+v, %v", rows, err)
	}
	assertCall(t, db, "u.status = 'active'", []any{member, text, text, id, ts, id, int32(21)})
	db = &fakeDB{many: [][]any{{"a.md", "other", "c"}}}
	if rows, err := dbgen.New(db).ListSetupFiles(ctx, id); err != nil || len(rows) != 1 || rows[0].Content != "c" {
		t.Fatalf("ListSetupFiles = %+v, %v", rows, err)
	}
	assertCall(t, db, "ORDER BY position", []any{id})
	for step, db := range map[string]*fakeDB{
		"query": {manyErr: boom}, "scan": {scanErr: boom, many: [][]any{nil}}, "rows": {rowsErr: boom},
	} {
		if _, err := dbgen.New(db).ListSetups(ctx, dbgen.ListSetupsParams{}); err == nil {
			t.Errorf("ListSetups: expected a %s error", step)
		}
		if _, err := dbgen.New(db).ListSetupFiles(ctx, id); err == nil {
			t.Errorf("ListSetupFiles: expected a %s error", step)
		}
	}

	db = &fakeDB{rowVals: []any{id}}
	in := dbgen.InsertSetupParams{
		Paths: list, Kinds: list, Contents: list, AuthorID: member, Title: "t", Summary: "s", Professions: list, Tools: list, Steps: list,
		Lesson: "l", Source: "files", GithubUrl: "u", CoverVariant: cloth, CoverFamily: text, Visibility: "profile", MaxSetups: 10,
	}
	if got, err := dbgen.New(db).InsertSetup(ctx, in); err != nil || got != id {
		t.Fatalf("InsertSetup = %v, %v", got, err)
	}
	assertCall(t, db, "INSERT INTO setup_files", []any{list, list, list, member, "t", "s", list, list, list, "l", "files", "u", cloth, text, "profile", int32(10)})

	db = &fakeDB{rowVals: []any{"t", "s", list, list, list, "l", "files", "u", int32(2), cloth, text, "everyone"}}
	if got, err := dbgen.New(db).LockSetup(ctx, dbgen.LockSetupParams{ID: id, AuthorID: member}); err != nil || got.FileCount != 2 || got.CoverFamily != text {
		t.Fatalf("LockSetup = %+v, %v", got, err)
	}
	assertCall(t, db, "status = 'published'\nFOR UPDATE", []any{id, member})
	db = &fakeDB{}
	if err := dbgen.New(db).UpdateSetup(ctx, dbgen.UpdateSetupParams{
		Title: "t", Summary: "s", Professions: list, Tools: list, Steps: list, Lesson: "l", Source: "files", GithubUrl: "u", KeepFiles: true,
		Contents: list, CoverVariant: cloth, CoverFamily: text, Visibility: "everyone", ID: id,
	}); err != nil {
		t.Fatal(err)
	}
	assertCall(t, db, "UPDATE setups SET", []any{"t", "s", list, list, list, "l", "files", "u", true, list, cloth, text, "everyone", id})
	db = &fakeDB{}
	if err := dbgen.New(db).DeleteSetupFiles(ctx, id); err != nil {
		t.Fatal(err)
	}
	assertCall(t, db, "DELETE FROM setup_files", []any{id})
	db = &fakeDB{}
	if err := dbgen.New(db).InsertSetupFiles(ctx, dbgen.InsertSetupFilesParams{SetupID: id, Paths: list, Kinds: list, Contents: list}); err != nil {
		t.Fatal(err)
	}
	assertCall(t, db, "INSERT INTO setup_files", []any{id, list, list, list})

	db = &fakeDB{}
	if _, err := dbgen.New(db).DeleteSetup(ctx, dbgen.DeleteSetupParams{ID: id, AuthorID: member}); err != nil {
		t.Fatal(err)
	}
	assertCall(t, db, "AND author_id = $2 AND status = 'published'", []any{id, member})
	if _, err := dbgen.New(&fakeDB{execErr: boom}).DeleteSetup(ctx, dbgen.DeleteSetupParams{}); err == nil {
		t.Error("expected an exec error")
	}

	db = &fakeDB{rowVals: []any{true, false, true}}
	if got, err := dbgen.New(db).ReportSetup(ctx, dbgen.ReportSetupParams{SetupID: id, ReporterID: member, Reason: "spam", Comment: "c"}); err != nil || !got.Found || got.Own || !got.Created {
		t.Fatalf("ReportSetup = %+v, %v", got, err)
	}
	assertCall(t, db, "ON CONFLICT (reporter_id, target_type, target_id) DO NOTHING", []any{member, id, "spam", "c"})

	db = &fakeDB{rowVals: []any{"published"}}
	if state, err := dbgen.New(db).LockModerationSetup(ctx, id); err != nil || state != "published" {
		t.Fatalf("LockModerationSetup = %q, %v", state, err)
	}
	for fragment, run := range map[string]func(*dbgen.Queries) error{
		"status = 'removed', removed_at = now()":  func(q *dbgen.Queries) error { return q.HideModerationSetup(ctx, id) },
		"status = 'published', removed_at = NULL": func(q *dbgen.Queries) error { return q.RestoreModerationSetup(ctx, id) },
	} {
		db := &fakeDB{}
		if err := run(dbgen.New(db)); err != nil {
			t.Fatal(err)
		}
		assertCall(t, db, fragment, []any{id})
	}
}

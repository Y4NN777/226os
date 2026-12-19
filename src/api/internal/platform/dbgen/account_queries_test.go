package dbgen_test

import (
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/226os/src/api/internal/platform/dbgen"
)

// Contract test for the account queries (db/queries/account.sql, ADR-0019). Behaviour is in
// pgtest/account_integration_test.go.
func TestAccountQueries(t *testing.T) {
	ctx := t.Context()
	boom := errors.New("boom")
	id := pgtype.UUID{Bytes: [16]byte{1}, Valid: true}
	ts := pgtype.Timestamptz{Time: time.Date(2026, 12, 19, 0, 0, 0, 0, time.UTC), Valid: true}

	for name, q := range map[string]struct {
		call func(*fakeDB) (int64, error)
		sql  string
		args []any
	}{
		"CloseAccount": {func(db *fakeDB) (int64, error) {
			return dbgen.New(db).CloseAccount(ctx, dbgen.CloseAccountParams{EraseAfter: ts, Now: ts, ID: id})
		}, "SET status = 'closing'", []any{ts, ts, id}},
		"ReopenAccount": {func(db *fakeDB) (int64, error) {
			return dbgen.New(db).ReopenAccount(ctx, dbgen.ReopenAccountParams{Now: ts, ID: id})
		}, "AND status = 'closing'", []any{ts, id}},
		"EraseAccount": {func(db *fakeDB) (int64, error) {
			return dbgen.New(db).EraseAccount(ctx, dbgen.EraseAccountParams{Now: ts, ID: id})
		}, "u.status = 'closing' AND u.erase_after <=", []any{ts, id}},
	} {
		db := &fakeDB{}
		if n, err := q.call(db); err != nil || n != 3 { // the fake answers "DELETE 3"
			t.Fatalf("%s = %d, %v", name, n, err)
		}
		assertCall(t, db, q.sql, q.args)
		if _, err := q.call(&fakeDB{execErr: boom}); !errors.Is(err, boom) {
			t.Fatalf("%s: %v", name, err)
		}
	}

	db := &fakeDB{many: [][]any{{id}}}
	if ids, err := dbgen.New(db).DueErasures(ctx, dbgen.DueErasuresParams{Now: ts, RowLimit: 50}); err != nil || len(ids) != 1 || ids[0] != id {
		t.Fatalf("DueErasures = %v, %v", ids, err)
	}
	assertCall(t, db, "ORDER BY erase_after, id", []any{ts, int32(50)})
	db = &fakeDB{many: [][]any{{"question", id, ts, []byte(`{}`)}}}
	if rows, err := dbgen.New(db).ExportEntries(ctx, dbgen.ExportEntriesParams{ID: id, RowLimit: 9}); err != nil || len(rows) != 1 || rows[0].Kind != "question" || string(rows[0].Data) != `{}` {
		t.Fatalf("ExportEntries = %v, %v", rows, err)
	}
	assertCall(t, db, "ORDER BY e.created_at, e.kind, e.id", []any{id, int32(9)})
	for name, call := range map[string]func(*fakeDB) error{
		"DueErasures": func(db *fakeDB) error {
			_, err := dbgen.New(db).DueErasures(ctx, dbgen.DueErasuresParams{})
			return err
		},
		"ExportEntries": func(db *fakeDB) error {
			_, err := dbgen.New(db).ExportEntries(ctx, dbgen.ExportEntriesParams{})
			return err
		},
	} {
		for stage, db := range map[string]*fakeDB{
			"query": {manyErr: boom}, "scan": {scanErr: boom, many: [][]any{nil}}, "rows": {rowsErr: boom},
		} {
			if err := call(db); err == nil {
				t.Fatalf("%s: expected the %s error", name, stage)
			}
		}
	}
}

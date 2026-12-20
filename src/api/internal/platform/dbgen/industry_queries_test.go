package dbgen_test

import (
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
)

// Contract test for db/queries/industry.sql (ADR-0020): SQL sent, bind order, scan order and every error path.
// Behaviour on real PostgreSQL is in pgtest/industry_integration_test.go.
func TestIndustryQueries(t *testing.T) {
	ctx := t.Context()
	boom := errors.New("boom")
	ts := pgtype.Timestamptz{Time: time.Date(2026, 12, 18, 9, 0, 0, 0, time.UTC), Valid: true}
	id := pgtype.UUID{Bytes: [16]byte{1}, Valid: true}
	keys := []string{"go"}

	db := &fakeDB{many: [][]any{{id, "https://go.dev/a", "Titre", "go", ts}}}
	links, err := dbgen.New(db).ListIndustryLinks(ctx, dbgen.ListIndustryLinksParams{Sources: keys, Since: ts, AfterPublished: ts, AfterID: id, RowLimit: 21})
	if err != nil || len(links) != 1 || links[0].ID != id || links[0].Title != "Titre" || links[0].PublishedAt != ts {
		t.Fatalf("ListIndustryLinks = %+v, %v", links, err)
	}
	assertCall(t, db, "ORDER BY published_at DESC, id DESC", []any{keys, ts, ts, id, int32(21)})

	db = &fakeDB{many: [][]any{{"go"}}}
	if got, err := dbgen.New(db).IndustrySourcesWithLinks(ctx, dbgen.IndustrySourcesWithLinksParams{Sources: keys, Since: ts}); err != nil || len(got) != 1 || got[0] != "go" {
		t.Fatalf("IndustrySourcesWithLinks = %v, %v", got, err)
	}
	assertCall(t, db, "SELECT DISTINCT source FROM industry_links", []any{keys, ts})
	for name, list := range map[string]func(*dbgen.Queries) error{
		"links": func(q *dbgen.Queries) error {
			_, err := q.ListIndustryLinks(ctx, dbgen.ListIndustryLinksParams{})
			return err
		},
		"sources": func(q *dbgen.Queries) error {
			_, err := q.IndustrySourcesWithLinks(ctx, dbgen.IndustrySourcesWithLinksParams{})
			return err
		},
	} {
		for step, db := range map[string]*fakeDB{
			"query": {manyErr: boom}, "scan": {scanErr: boom, many: [][]any{nil}}, "rows": {rowsErr: boom},
		} {
			if err := list(dbgen.New(db)); err == nil {
				t.Errorf("%s: expected a %s error", name, step)
			}
		}
	}

	db = &fakeDB{rowVals: []any{"e", "m"}}
	if got, err := dbgen.New(db).ClaimIndustrySource(ctx, dbgen.ClaimIndustrySourceParams{Source: "go", TriedAt: ts, NotAfter: ts}); err != nil || got.Etag != "e" || got.LastModified != "m" {
		t.Fatalf("ClaimIndustrySource = %+v, %v", got, err)
	}
	assertCall(t, db, "WHERE s.tried_at <= $3", []any{"go", ts, ts})

	for name, tc := range map[string]struct {
		run  func(*dbgen.Queries) error
		sql  string
		args []any
	}{
		"save": {
			func(q *dbgen.Queries) error {
				return q.SaveIndustryValidators(ctx, dbgen.SaveIndustryValidatorsParams{Source: "go", Etag: "e", LastModified: "m"})
			}, "UPDATE industry_sources SET etag = $2, last_modified = $3", []any{"go", "e", "m"},
		},
		"upsert": {
			func(q *dbgen.Queries) error {
				return q.UpsertIndustryLink(ctx, dbgen.UpsertIndustryLinkParams{Url: "u", Title: "t", Source: "go", PublishedAt: ts})
			}, "ON CONFLICT (url) DO UPDATE", []any{"u", "t", "go", ts},
		},
		"withdrawn": {
			func(q *dbgen.Queries) error {
				return q.DeleteWithdrawnIndustryLinks(ctx, dbgen.DeleteWithdrawnIndustryLinksParams{Source: "go", Oldest: ts, Kept: keys})
			}, "NOT url = ANY($3::text[])", []any{"go", ts, keys},
		},
		"expire": {
			func(q *dbgen.Queries) error {
				return q.ExpireIndustryLinks(ctx, dbgen.ExpireIndustryLinksParams{Before: ts, Sources: keys})
			}, "DELETE FROM industry_links WHERE published_at < $1", []any{ts, keys},
		},
	} {
		db := &fakeDB{}
		if err := tc.run(dbgen.New(db)); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		assertCall(t, db, tc.sql, tc.args)
	}
}

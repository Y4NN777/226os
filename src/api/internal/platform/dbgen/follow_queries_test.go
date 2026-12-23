package dbgen_test

import (
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
)

// Contract test for the follows (issue #410). Behaviour on real PostgreSQL is in pgtest/follow_integration_test.go.
func TestFollowQueries(t *testing.T) {
	ctx, boom := t.Context(), errors.New("boom")
	id, who := pgtype.UUID{Bytes: [16]byte{1}, Valid: true}, pgtype.UUID{Bytes: [16]byte{2}, Valid: true}
	ts := pgtype.Timestamptz{Time: time.Date(2026, 12, 23, 9, 0, 0, 0, time.UTC), Valid: true}

	db := &fakeDB{rowVals: []any{true}}
	if own, err := dbgen.New(db).FollowProject(ctx, dbgen.FollowProjectParams{ProjectID: id, FollowerID: who}); err != nil || !own {
		t.Fatalf("FollowProject = %t, %v", own, err)
	}
	assertCall(t, db, "l.owner_id <> $1::uuid", []any{who, id})
	db = &fakeDB{rowVals: []any{true}}
	if own, err := dbgen.New(db).FollowPerson(ctx, dbgen.FollowPersonParams{Username: "alice", FollowerID: who}); err != nil || !own {
		t.Fatalf("FollowPerson = %t, %v", own, err)
	}
	assertCall(t, db, "p.profile_visibility IN ('public','members')", []any{who, "alice", false})

	db = &fakeDB{rowVals: []any{true, int32(3)}}
	if got, err := dbgen.New(db).ProjectFollowState(ctx, dbgen.ProjectFollowStateParams{FollowerID: who, ProjectID: id}); err != nil || got != (dbgen.ProjectFollowStateRow{Following: true, Followers: 3}) {
		t.Fatalf("ProjectFollowState = %+v, %v", got, err)
	}
	db = &fakeDB{rowVals: []any{true}}
	if got, err := dbgen.New(db).PersonFollowState(ctx, dbgen.PersonFollowStateParams{FollowerID: who, Username: "alice"}); err != nil || !got {
		t.Fatalf("PersonFollowState = %t, %v", got, err)
	}

	for fragment, run := range map[string]func(*dbgen.Queries) error{
		"project_id = $2::uuid": func(q *dbgen.Queries) error {
			return q.UnfollowProject(ctx, dbgen.UnfollowProjectParams{FollowerID: who, ProjectID: id})
		},
		"f.person_id = p.user_id": func(q *dbgen.Queries) error {
			return q.UnfollowPerson(ctx, dbgen.UnfollowPersonParams{FollowerID: who, Username: "alice"})
		},
	} {
		db := &fakeDB{}
		if err := run(dbgen.New(db)); err != nil {
			t.Fatal(err)
		}
		assertCall(t, db, fragment, db.calls[0].args)
	}

	db = &fakeDB{many: [][]any{{id, ts, true, id, "Projet", "Résumé", who, "", ""}}}
	rows, err := dbgen.New(db).ListFollows(ctx, dbgen.ListFollowsParams{FollowerID: who, RowLimit: 21})
	if err != nil || len(rows) != 1 || rows[0].Name != "Projet" || !rows[0].IsProject {
		t.Fatalf("ListFollows = %+v, %v", rows, err)
	}
	for step, db := range map[string]*fakeDB{
		"query": {manyErr: boom}, "scan": {scanErr: boom, many: [][]any{nil}}, "rows": {rowsErr: boom},
	} {
		if _, err := dbgen.New(db).ListFollows(ctx, dbgen.ListFollowsParams{}); err == nil {
			t.Errorf("expected a %s error", step)
		}
	}
}

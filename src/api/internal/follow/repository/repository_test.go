package repository

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/follow/domain"
)

const (
	followID  = "00000000-0000-7000-8000-0000000000f1"
	projectID = "00000000-0000-7000-8000-0000000000a1"
	aliceID   = "00000000-0000-7000-8000-0000000000b1"
	bobID     = "00000000-0000-7000-8000-0000000000b2"
)

var (
	errDB   = errors.New("db down")
	at      = time.Date(2026, 12, 23, 9, 0, 0, 0, time.UTC)
	project = domain.Target{Kind: domain.Project, Ref: projectID}
	person  = domain.Target{Kind: domain.Person, Ref: "alice"}
)

func id(raw string) pgtype.UUID { return pgtype.UUID{Bytes: uuid.MustParse(raw), Valid: true} }

func stamp(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

// fakeDB answers every call with the same rows, or err.
type fakeDB struct {
	rows [][]any
	err  error
	args []any
}

func (f *fakeDB) Exec(_ context.Context, _ string, args ...any) (pgconn.CommandTag, error) {
	f.args = args
	return pgconn.NewCommandTag("DELETE 0"), f.err
}

func (f *fakeDB) Query(_ context.Context, _ string, args ...any) (pgx.Rows, error) {
	f.args = args
	if f.err != nil {
		return nil, f.err
	}
	return &fakeRows{rows: f.rows}, nil
}

func (f *fakeDB) QueryRow(_ context.Context, _ string, args ...any) pgx.Row {
	f.args = args
	if f.err != nil {
		return fakeRow{err: f.err}
	}
	if len(f.rows) == 0 {
		return fakeRow{err: pgx.ErrNoRows}
	}
	return fakeRow{vals: f.rows[0]}
}

type fakeRow struct {
	vals []any
	err  error
}

func (r fakeRow) Scan(dest ...any) error {
	if r.err != nil {
		return r.err
	}
	for i := range dest {
		reflect.ValueOf(dest[i]).Elem().Set(reflect.ValueOf(r.vals[i]))
	}
	return nil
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

func TestState(t *testing.T) {
	got, err := New(&fakeDB{rows: [][]any{{true, int32(3)}}}, false).State(t.Context(), bobID, project)
	if err != nil || !got.Following || got.Followers == nil || *got.Followers != 3 {
		t.Fatalf("project: %+v %v", got, err)
	}
	// No number for a person.
	db := &fakeDB{rows: [][]any{{true}}}
	got, err = New(db, true).State(t.Context(), bobID, person)
	if err != nil || !got.Following || got.Followers != nil {
		t.Fatalf("person: %+v %v", got, err)
	}
	if !reflect.DeepEqual(db.args, []any{id(bobID), "alice", true}) {
		t.Fatalf("args %v", db.args)
	}
}

func TestFollow(t *testing.T) {
	for _, target := range []domain.Target{project, person} {
		if err := New(&fakeDB{rows: [][]any{{false}}}, false).Follow(t.Context(), bobID, target); err != nil {
			t.Errorf("%s: %v", target.Kind, err)
		}
		if err := New(&fakeDB{rows: [][]any{{true}}}, false).Follow(t.Context(), bobID, target); !errors.Is(err, domain.ErrOwn) {
			t.Errorf("own %s: %v", target.Kind, err)
		}
		if err := New(&fakeDB{}, false).Follow(t.Context(), bobID, target); !errors.Is(err, domain.ErrNotFound) {
			t.Errorf("closed %s: %v", target.Kind, err)
		}
		if err := New(&fakeDB{}, false).Unfollow(t.Context(), bobID, target); err != nil {
			t.Errorf("unfollow %s: %v", target.Kind, err)
		}
	}
}

func TestList(t *testing.T) {
	db := &fakeDB{rows: [][]any{
		{id(followID), stamp(at), true, id(projectID), "Projet", "Résumé", id(followID), "", ""},
		{id(followID), stamp(at), false, id(followID), "", "", id(aliceID), "alice", "Alice"},
	}}
	got, err := New(db, true).List(t.Context(), domain.Query{FollowerID: bobID, Kind: domain.Project, AfterAt: at, AfterID: followID, Limit: 21})
	want := []domain.Follow{
		{ID: followID, Kind: domain.Project, At: at, ProjectID: projectID, Name: "Projet", Summary: "Résumé"},
		{ID: followID, Kind: domain.Person, At: at, PersonID: aliceID, Username: "alice", DisplayName: "Alice"},
	}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("%+v %v", got, err)
	}
	if !reflect.DeepEqual(db.args, []any{true, id(bobID), pgtype.Text{String: "project", Valid: true}, stamp(at), id(followID), int32(21)}) {
		t.Fatalf("args %v", db.args)
	}
}

func TestBadIdsAndFailures(t *testing.T) {
	for name, call := range map[string]func(r *Repository, who string, target domain.Target) error{
		"state": func(r *Repository, who string, target domain.Target) error {
			_, err := r.State(t.Context(), who, target)
			return err
		},
		"follow": func(r *Repository, who string, target domain.Target) error { return r.Follow(t.Context(), who, target) },
		"unfollow": func(r *Repository, who string, target domain.Target) error {
			return r.Unfollow(t.Context(), who, target)
		},
		"list": func(r *Repository, who string, _ domain.Target) error {
			_, err := r.List(t.Context(), domain.Query{FollowerID: who})
			return err
		},
	} {
		if err := call(New(&fakeDB{err: errDB}, false), bobID, project); !errors.Is(err, errDB) {
			t.Errorf("%s: %v", name, err)
		}
		if err := call(New(&fakeDB{}, false), "x", project); err == nil || errors.Is(err, domain.ErrNotFound) {
			t.Errorf("%s with a bad follower: %v", name, err)
		}
		if name == "list" {
			continue
		}
		if err := call(New(&fakeDB{}, false), bobID, domain.Target{Kind: domain.Project, Ref: "x"}); err == nil || errors.Is(err, domain.ErrNotFound) {
			t.Errorf("%s with a bad project: %v", name, err)
		}
	}
	if _, err := New(&fakeDB{}, false).List(t.Context(), domain.Query{FollowerID: bobID, AfterAt: at, AfterID: "x"}); err == nil {
		t.Error("a bad position is accepted")
	}
}

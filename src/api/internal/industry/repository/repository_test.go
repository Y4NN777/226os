package repository

import (
	"context"
	"errors"
	"reflect"
	"slices"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/226os/src/api/internal/industry/domain"
)

const linkID = "00000000-0000-7000-8000-0000000000a1"

var (
	errDB = errors.New("db down")
	at    = time.Date(2026, 12, 18, 9, 0, 0, 0, time.UTC)
)

// fakeDB answers every call with the same rows, and fails the call number failAt (1 is the first).
type fakeDB struct {
	rows      [][]any
	failAt    int
	commitErr error
	n         int
	args      [][]any
	committed bool
}

func (f *fakeDB) call(args []any) error {
	f.n++
	f.args = append(f.args, args)
	if f.n == f.failAt {
		return errDB
	}
	return nil
}

func (f *fakeDB) Exec(_ context.Context, _ string, args ...any) (pgconn.CommandTag, error) {
	return pgconn.CommandTag{}, f.call(args)
}

func (f *fakeDB) Query(_ context.Context, _ string, args ...any) (pgx.Rows, error) {
	if err := f.call(args); err != nil {
		return nil, err
	}
	return &fakeRows{rows: f.rows}, nil
}

func (f *fakeDB) QueryRow(_ context.Context, _ string, args ...any) pgx.Row {
	if err := f.call(args); err != nil {
		return fakeRow{err: err}
	}
	if len(f.rows) == 0 {
		return fakeRow{err: pgx.ErrNoRows}
	}
	return fakeRow{vals: f.rows[0]}
}

func (f *fakeDB) Begin(context.Context) (pgx.Tx, error) { return fakeTx{db: f}, nil }

type fakeTx struct {
	pgx.Tx
	db *fakeDB
}

func (t fakeTx) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	return t.db.Exec(ctx, sql, args...)
}

func (t fakeTx) Commit(context.Context) error {
	t.db.committed = t.db.commitErr == nil
	return t.db.commitErr
}
func (t fakeTx) Rollback(context.Context) error { return nil }

type fakeRow struct {
	vals []any
	err  error
}

func (r fakeRow) Scan(dest ...any) error {
	for i := range dest {
		if r.err != nil {
			return r.err
		}
		reflect.ValueOf(dest[i]).Elem().Set(reflect.ValueOf(r.vals[i]))
	}
	return r.err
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

func stamp(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

func TestListMapsRowsAndThePosition(t *testing.T) {
	id := pgtype.UUID{Bytes: uuid.MustParse(linkID), Valid: true}
	db := &fakeDB{rows: [][]any{{id, "https://go.dev/a", "Titre", "go", stamp(at)}}}
	got, err := New(db).List(t.Context(), domain.LinkQuery{Sources: []string{"go"}, Since: at, AfterPublished: at, AfterID: linkID, Limit: 21})
	want := domain.Link{ID: linkID, URL: "https://go.dev/a", Title: "Titre", Source: "go", PublishedAt: at}
	if err != nil || !slices.Equal(got, []domain.Link{want}) {
		t.Fatalf("%+v %v", got, err)
	}
	if !reflect.DeepEqual(db.args[0], []any{[]string{"go"}, stamp(at), stamp(at), id, int32(21)}) {
		t.Fatalf("args %v", db.args[0])
	}
	db = &fakeDB{}
	if _, err := New(db).List(t.Context(), domain.LinkQuery{Since: at, Limit: 1}); err != nil || db.args[0][2] != (pgtype.Timestamptz{}) {
		t.Fatalf("first page: %v %v", db.args, err)
	}
	if _, err := New(&fakeDB{}).List(t.Context(), domain.LinkQuery{AfterPublished: at, AfterID: "x"}); err == nil {
		t.Fatal("a bad id must fail")
	}
}

func TestClaim(t *testing.T) {
	v, ok, err := New(&fakeDB{rows: [][]any{{"e", "m"}}}).Claim(t.Context(), "go", at, at)
	if err != nil || !ok || v != (domain.Validators{ETag: "e", LastModified: "m"}) {
		t.Fatalf("%+v %v %v", v, ok, err)
	}
	if _, ok, err := New(&fakeDB{}).Claim(t.Context(), "go", at, at); ok || err != nil {
		t.Fatalf("tried too recently: %v %v", ok, err)
	}
}

func TestReplaceIsOneTransaction(t *testing.T) {
	links := []domain.Link{{URL: "https://go.dev/a", Title: "A", PublishedAt: at}}
	run := func(db *fakeDB) error {
		return New(db).Replace(t.Context(), "go", links, at, domain.Validators{ETag: "e", LastModified: "m"})
	}
	db := &fakeDB{}
	if err := run(db); err != nil || !db.committed || db.n != 3 {
		t.Fatalf("%v %+v", err, db)
	}
	if !reflect.DeepEqual(db.args[1], []any{"go", stamp(at), []string{"https://go.dev/a"}}) {
		t.Fatalf("withdrawn args %v", db.args[1])
	}
	for step := 1; step <= 3; step++ {
		db := &fakeDB{failAt: step}
		if err := run(db); !errors.Is(err, errDB) || db.committed {
			t.Errorf("step %d: %v, committed %v", step, err, db.committed)
		}
	}
	if err := run(&fakeDB{commitErr: errDB}); !errors.Is(err, errDB) {
		t.Errorf("commit: %v", err)
	}
}

func TestReadsAndExpiry(t *testing.T) {
	got, err := New(&fakeDB{rows: [][]any{{"go"}}}).SourcesWithLinks(t.Context(), []string{"go", "rust"}, at)
	if err != nil || !slices.Equal(got, []string{"go"}) {
		t.Fatalf("%v %v", got, err)
	}
	if err := New(&fakeDB{}).Expire(t.Context(), at, []string{"go"}); err != nil {
		t.Fatal(err)
	}
	for name, call := range map[string]func(*Repository) error{
		"list":    func(r *Repository) error { _, err := r.List(t.Context(), domain.LinkQuery{}); return err },
		"sources": func(r *Repository) error { _, err := r.SourcesWithLinks(t.Context(), nil, at); return err },
		"claim":   func(r *Repository) error { _, _, err := r.Claim(t.Context(), "go", at, at); return err },
		"expire":  func(r *Repository) error { return r.Expire(t.Context(), at, nil) },
	} {
		if err := call(New(&fakeDB{failAt: 1})); !errors.Is(err, errDB) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

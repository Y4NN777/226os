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

	"github.com/Y4NN777/226os/src/api/internal/readings/domain"
)

const (
	readingID = "00000000-0000-7000-8000-0000000000a1"
	memberID  = "00000000-0000-7000-8000-0000000000b1"
)

var (
	errDB = errors.New("db down")
	at    = time.Date(2026, 12, 18, 9, 0, 0, 0, time.UTC)
)

func id(raw string) pgtype.UUID { return pgtype.UUID{Bytes: uuid.MustParse(raw), Valid: true} }

func stamp(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

// fakeDB answers every call with the same rows, or err.
type fakeDB struct {
	rows     [][]any
	affected string
	err      error
	args     []any
}

func (f *fakeDB) Exec(_ context.Context, _ string, args ...any) (pgconn.CommandTag, error) {
	f.args = args
	return pgconn.NewCommandTag("DELETE " + f.affected), f.err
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

func TestListAndGet(t *testing.T) {
	row := []any{id(readingID), "https://blog.example/a", "Titre", "Raison", "fr", "data", stamp(at), id(memberID), "alice", "Alice", "BF"}
	want := domain.Reading{
		ID: readingID, URL: "https://blog.example/a", Title: "Titre", Reason: "Raison", Lang: "fr", Theme: "data", CreatedAt: at,
		SharedBy: domain.Person{ID: memberID, Username: "alice", DisplayName: "Alice", Country: "BF"},
	}
	db := &fakeDB{rows: [][]any{row}}
	got, err := New(db).List(t.Context(), domain.Query{Theme: "data", AfterCreated: at, AfterID: readingID, Limit: 21})
	if err != nil || len(got) != 1 || got[0] != want {
		t.Fatalf("%+v %v", got, err)
	}
	if !reflect.DeepEqual(db.args, []any{pgtype.Text{String: "data", Valid: true}, pgtype.UUID{}, stamp(at), id(readingID), int32(21)}) {
		t.Fatalf("args %v", db.args)
	}
	if one, err := New(db).Get(t.Context(), readingID); err != nil || one != want || db.args[1] != id(readingID) {
		t.Fatalf("%+v %v", one, err)
	}
	if _, err := New(&fakeDB{}).Get(t.Context(), readingID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("unknown: %v", err)
	}
}

func TestWrites(t *testing.T) {
	if n, err := New(&fakeDB{rows: [][]any{{int32(3)}}}).CountSince(t.Context(), memberID, at); err != nil || n != 3 {
		t.Fatalf("count %d %v", n, err)
	}
	if got, err := New(&fakeDB{rows: [][]any{{id(readingID)}}}).Create(t.Context(), domain.NewReading{MemberID: memberID}); err != nil || got != readingID {
		t.Fatalf("create %s %v", got, err)
	}
	if _, err := New(&fakeDB{}).Create(t.Context(), domain.NewReading{MemberID: memberID}); !errors.Is(err, domain.ErrAlreadyShared) {
		t.Fatalf("same address: %v", err)
	}
	if got, err := New(&fakeDB{rows: [][]any{{id(memberID)}}}).Member(t.Context(), readingID); err != nil || got != memberID {
		t.Fatalf("member %s %v", got, err)
	}
	if _, err := New(&fakeDB{}).Member(t.Context(), readingID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("no member: %v", err)
	}
	if err := New(&fakeDB{affected: "1"}).Delete(t.Context(), readingID, memberID); err != nil {
		t.Fatal(err)
	}
	if err := New(&fakeDB{affected: "0"}).Delete(t.Context(), readingID, memberID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("nothing deleted: %v", err)
	}
}

func TestReport(t *testing.T) {
	in := domain.NewReport{ReadingID: readingID, ReporterID: memberID, Reason: "spam", Comment: "Encore."}
	db := &fakeDB{rows: [][]any{{true, true}}}
	if err := New(db).Report(t.Context(), in); err != nil || !reflect.DeepEqual(db.args, []any{id(readingID), id(memberID), "spam", "Encore."}) {
		t.Fatalf("%v %v", err, db.args)
	}
	if err := New(&fakeDB{rows: [][]any{{false, false}}}).Report(t.Context(), in); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("gone: %v", err)
	}
	if err := New(&fakeDB{rows: [][]any{{true, false}}}).Report(t.Context(), in); !errors.Is(err, domain.ErrAlreadyReported) {
		t.Fatalf("twice: %v", err)
	}
	in.ReporterID = "x"
	if err := New(&fakeDB{}).Report(t.Context(), in); err == nil {
		t.Fatal("bad reporter accepted")
	}
}

func TestBadIdsAndFailures(t *testing.T) {
	calls := map[string]func(r *Repository, reading, member string) error{
		"list": func(r *Repository, reading, _ string) error {
			_, err := r.List(t.Context(), domain.Query{AfterCreated: at, AfterID: reading})
			return err
		},
		"get": func(r *Repository, reading, _ string) error {
			_, err := r.Get(t.Context(), reading)
			return err
		},
		"count": func(r *Repository, _, member string) error {
			_, err := r.CountSince(t.Context(), member, at)
			return err
		},
		"create": func(r *Repository, _, member string) error {
			_, err := r.Create(t.Context(), domain.NewReading{MemberID: member})
			return err
		},
		"member": func(r *Repository, reading, _ string) error {
			_, err := r.Member(t.Context(), reading)
			return err
		},
		"report": func(r *Repository, reading, member string) error {
			return r.Report(t.Context(), domain.NewReport{ReadingID: reading, ReporterID: member})
		},
		"delete": func(r *Repository, reading, member string) error { return r.Delete(t.Context(), reading, member) },
	}
	for name, call := range calls {
		if err := call(New(&fakeDB{err: errDB}), readingID, memberID); !errors.Is(err, errDB) {
			t.Errorf("%s: %v", name, err)
		}
		if err := call(New(&fakeDB{}), "x", "x"); err == nil || errors.Is(err, domain.ErrNotFound) {
			t.Errorf("%s with a bad id: %v", name, err)
		}
	}
	if err := New(&fakeDB{}).Delete(t.Context(), readingID, "x"); err == nil || errors.Is(err, domain.ErrNotFound) {
		t.Errorf("bad member: %v", err)
	}
}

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

	"github.com/Y4NN777/Tiseo/src/api/internal/notifications/domain"
)

const (
	lineID     = "00000000-0000-7000-8000-0000000000f1"
	questionID = "00000000-0000-7000-8000-0000000000a1"
	bobID      = "00000000-0000-7000-8000-0000000000b2"
)

var (
	errDB = errors.New("db down")
	at    = time.Date(2026, 12, 23, 9, 0, 0, 0, time.UTC)
)

func id(raw string) pgtype.UUID { return pgtype.UUID{Bytes: uuid.MustParse(raw), Valid: true} }

// fakeDB answers every call with the same rows, or err.
type fakeDB struct {
	rows [][]any
	tag  string
	err  error
	args []any
}

func (f *fakeDB) Exec(_ context.Context, _ string, args ...any) (pgconn.CommandTag, error) {
	f.args = args
	return pgconn.NewCommandTag(f.tag), f.err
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

func TestList(t *testing.T) {
	db := &fakeDB{rows: [][]any{{id(lineID), "answer", stamp(at), true, "Une question", int32(3), id(questionID), pgtype.UUID{}, pgtype.UUID{}}}}
	got, err := New(db).List(t.Context(), domain.Query{UserID: bobID, AfterAt: at, AfterID: lineID, Limit: 21})
	want := []domain.Notification{{ID: lineID, Kind: domain.Answer, Title: "Une question", Events: 3, Read: true, At: at, QuestionID: questionID}}
	if err != nil || !reflect.DeepEqual(got, want) || !reflect.DeepEqual(db.args, []any{id(bobID), stamp(at), id(lineID), int32(21)}) {
		t.Fatalf("%+v %v %v", got, err, db.args)
	}
}

func TestCountAndRead(t *testing.T) {
	if n, err := New(&fakeDB{rows: [][]any{{int32(4)}}}).Unread(t.Context(), bobID); err != nil || n != 4 {
		t.Fatalf("%d %v", n, err)
	}
	if err := New(&fakeDB{tag: "UPDATE 1"}).Read(t.Context(), bobID, lineID); err != nil {
		t.Fatal(err)
	}
	if err := New(&fakeDB{tag: "UPDATE 0"}).Read(t.Context(), bobID, lineID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("a line of somebody else: %v", err)
	}
	db := &fakeDB{}
	if err := New(db).ReadAll(t.Context(), bobID, at); err != nil || !reflect.DeepEqual(db.args, []any{id(bobID), stamp(at)}) {
		t.Fatalf("%v %v", err, db.args)
	}
	if n, err := New(&fakeDB{tag: "DELETE 2"}).Forget(t.Context(), at); err != nil || n != 2 {
		t.Fatalf("%d %v", n, err)
	}
}

func TestMuted(t *testing.T) {
	got, err := New(&fakeDB{rows: [][]any{{"answer"}}}).Muted(t.Context(), bobID)
	if err != nil || !reflect.DeepEqual(got, domain.Muted{domain.Answer: true}) {
		t.Fatalf("%v %v", got, err)
	}
	db := &fakeDB{}
	if err := New(db).Mute(t.Context(), bobID, domain.Muted{domain.Answer: true, domain.FollowedNeed: false}); err != nil ||
		!reflect.DeepEqual(db.args, []any{id(bobID), []string{"answer"}, []string{"followed_need"}}) {
		t.Fatalf("%v %v", err, db.args)
	}
}

func TestBadIdsAndFailures(t *testing.T) {
	ctx := t.Context()
	for name, call := range map[string]func(r *Repository, who string) error{
		"list":     func(r *Repository, who string) error { _, err := r.List(ctx, domain.Query{UserID: who}); return err },
		"unread":   func(r *Repository, who string) error { _, err := r.Unread(ctx, who); return err },
		"read":     func(r *Repository, who string) error { return r.Read(ctx, who, lineID) },
		"read all": func(r *Repository, who string) error { return r.ReadAll(ctx, who, at) },
		"muted":    func(r *Repository, who string) error { _, err := r.Muted(ctx, who); return err },
		"mute":     func(r *Repository, who string) error { return r.Mute(ctx, who, nil) },
	} {
		if err := call(New(&fakeDB{err: errDB}), bobID); !errors.Is(err, errDB) {
			t.Errorf("%s: %v", name, err)
		}
		if err := call(New(&fakeDB{}), "x"); err == nil {
			t.Errorf("%s accepts a bad member", name)
		}
	}
	if _, err := New(&fakeDB{err: errDB}).Forget(ctx, at); !errors.Is(err, errDB) {
		t.Errorf("forget: %v", err)
	}
	if err := New(&fakeDB{}).Read(ctx, bobID, "x"); err == nil {
		t.Error("a bad line is accepted")
	}
	if _, err := New(&fakeDB{}).List(ctx, domain.Query{UserID: bobID, AfterAt: at, AfterID: "x"}); err == nil {
		t.Error("a bad position is accepted")
	}
}

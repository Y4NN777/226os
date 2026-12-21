package repository

import (
	"context"
	"errors"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cover"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups/domain"
)

const (
	setupID  = "00000000-0000-7000-8000-0000000000a1"
	memberID = "00000000-0000-7000-8000-0000000000b1"
)

var (
	errDB = errors.New("db down")
	at    = time.Date(2026, 12, 18, 9, 0, 0, 0, time.UTC)
)

func id(raw string) pgtype.UUID { return pgtype.UUID{Bytes: uuid.MustParse(raw), Valid: true} }

func stamp(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

// fakeDB answers every call with the same rows, or err; the files of a setup have their own.
type fakeDB struct {
	rows     [][]any
	files    [][]any
	affected string
	err      error
	filesErr error
	args     []any
	// failOn names the one statement of a transaction that fails, "begin" and "commit" included; ran lists them all.
	failOn string
	ran    []string
}

type fakeTx struct {
	pgx.Tx
	db *fakeDB
}

func (f *fakeDB) step(sql string) error {
	name := sql
	if _, after, ok := strings.Cut(sql, "name: "); ok {
		name, _, _ = strings.Cut(after, " ")
	}
	f.ran = append(f.ran, name)
	if name == f.failOn {
		return errDB
	}
	return nil
}

func (f *fakeDB) Begin(context.Context) (pgx.Tx, error) { return fakeTx{db: f}, f.step("begin") }

func (t fakeTx) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	if err := t.db.step(sql); err != nil {
		return pgconn.CommandTag{}, err
	}
	return t.db.Exec(ctx, sql, args...)
}

func (t fakeTx) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	if err := t.db.step(sql); err != nil {
		return fakeRow{err: err}
	}
	return t.db.QueryRow(ctx, sql, args...)
}

func (t fakeTx) Commit(context.Context) error   { return t.db.step("commit") }
func (t fakeTx) Rollback(context.Context) error { return nil }

func (f *fakeDB) Exec(_ context.Context, _ string, args ...any) (pgconn.CommandTag, error) {
	f.args = args
	return pgconn.NewCommandTag("DELETE " + f.affected), f.err
}

func (f *fakeDB) Query(_ context.Context, sql string, args ...any) (pgx.Rows, error) {
	if strings.Contains(sql, "name: ListSetupFiles") {
		return &fakeRows{rows: f.files}, f.filesErr
	}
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
	row := []any{
		id(setupID), "Titre", "Résumé", []string{"data"}, []string{"Cursor"}, []string{"Un", "Deux"}, "Leçon", "files", "https://github.com/org/repo",
		int32(7), stamp(at), id(memberID), "alice", "Alice", true, "everyone", "BF", int32(1), int32(2), int32(3), int32(4), int32(5), int32(6),
		pgtype.Int2{Int16: 14, Valid: true}, pgtype.Text{String: "data", Valid: true},
	}
	want := domain.Setup{
		ID: setupID, Title: "Titre", Summary: "Résumé", Professions: []string{"data"}, Tools: []string{"Cursor"}, Steps: []string{"Un", "Deux"},
		Lesson: "Leçon", Source: domain.SourceFiles, GitHubURL: "https://github.com/org/repo", FileCount: 7, CreatedAt: at,
		Visibility: domain.VisibilityEveryone,
		Author:     domain.Person{ID: memberID, Username: "alice", DisplayName: "Alice", Country: "BF", Private: true},
		Pieces:     domain.Pieces{Agents: 1, Skills: 2, Rules: 3, Hooks: 4, MCP: 5, Commands: 6},
		Cover:      &cover.Cover{Variant: 14, Family: "data"},
	}
	db := &fakeDB{rows: [][]any{row}, files: [][]any{{"AGENTS.md", "rules", "Un test d’abord."}}}
	got, err := New(db).List(t.Context(), domain.Query{Viewer: memberID, Author: "alice", Repository: "org/repo", AfterCreated: at, AfterID: setupID, Limit: 21})
	if err != nil || len(got) != 1 || !reflect.DeepEqual(got[0], want) {
		t.Fatalf("%+v %v", got, err)
	}
	text := func(s string) pgtype.Text { return pgtype.Text{String: s, Valid: true} }
	if !reflect.DeepEqual(db.args, []any{id(memberID), text("alice"), text("org/repo"), pgtype.UUID{}, stamp(at), id(setupID), int32(21)}) {
		t.Fatalf("args %v", db.args)
	}
	want.Files = []domain.File{{Path: "AGENTS.md", Kind: domain.KindRules, Content: "Un test d’abord."}}
	// A visitor is NULL, not an id that could match somebody.
	if one, err := New(db).Get(t.Context(), setupID, ""); err != nil || !reflect.DeepEqual(one, want) || db.args[0] != (pgtype.UUID{}) || db.args[3] != id(setupID) {
		t.Fatalf("%+v %v %v", one, err, db.args)
	}
	if _, err := New(&fakeDB{}).Get(t.Context(), setupID, memberID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("unknown: %v", err)
	}
	if _, err := New(&fakeDB{rows: [][]any{row}, filesErr: errDB}).Get(t.Context(), setupID, ""); !errors.Is(err, errDB) {
		t.Fatalf("files: %v", err)
	}
}

func TestCreate(t *testing.T) {
	in := domain.NewSetup{
		AuthorID: memberID, Title: "t", Summary: "s", Lesson: "l", GitHubURL: "u", Professions: []string{"web"}, Tools: []string{"Codex CLI"},
		Cover: &cover.Cover{Variant: 3}, Visibility: domain.VisibilityEveryone,
		Source: domain.SourceFiles, Files: []domain.File{{Path: "a.md", Kind: domain.KindOther, Content: "1"}, {Path: "AGENTS.md", Kind: domain.KindRules, Content: "2"}},
	}
	db := &fakeDB{rows: [][]any{{id(setupID)}}}
	if got, err := New(db).Create(t.Context(), in, 10); err != nil || got != setupID {
		t.Fatalf("create %s %v", got, err)
	}
	if want := []any{
		[]string{"a.md", "AGENTS.md"}, []string{"other", "rules"}, []string{"1", "2"}, id(memberID), "t", "s", []string{"web"}, []string{"Codex CLI"},
		[]string{}, "l", "files", "u", pgtype.Int2{Int16: 3, Valid: true}, pgtype.Text{}, "everyone", int32(10),
	}; !reflect.DeepEqual(db.args, want) {
		t.Fatalf("args %#v", db.args)
	}
	if _, err := New(&fakeDB{}).Create(t.Context(), in, 10); !errors.Is(err, domain.ErrTooMany) {
		t.Fatalf("too many: %v", err)
	}
}

func TestUpdate(t *testing.T) {
	locked := [][]any{{
		"Titre", "Résumé", []string{"data"}, []string{"Cursor"}, []string{"Un"}, "Leçon", "files", "https://github.com/org/repo", int32(2),
		pgtype.Int2{Int16: 3, Valid: true}, pgtype.Text{}, "everyone",
	}}
	before := domain.Setup{
		ID: setupID, Title: "Titre", Summary: "Résumé", Professions: []string{"data"}, Tools: []string{"Cursor"}, Steps: []string{"Un"}, Lesson: "Leçon",
		Source: domain.SourceFiles, GitHubURL: "https://github.com/org/repo", FileCount: 2, Cover: &cover.Cover{Variant: 3}, Visibility: domain.VisibilityEveryone,
	}
	become := func(in domain.NewSetup) func(domain.Setup) (domain.NewSetup, error) {
		return func(got domain.Setup) (domain.NewSetup, error) {
			if !reflect.DeepEqual(got, before) {
				t.Errorf("before the change: %+v", got)
			}
			return in, nil
		}
	}
	db := &fakeDB{rows: locked}
	if err := New(db).Update(t.Context(), setupID, memberID, become(domain.NewSetup{KeepFiles: true})); err != nil ||
		!slices.Equal(db.ran, []string{"begin", "LockSetup", "UpdateSetup", "commit"}) {
		t.Fatalf("files kept: %v %v", err, db.ran)
	}
	replaced := domain.NewSetup{Files: []domain.File{{Path: "a.md", Kind: domain.KindOther, Content: "1"}}}
	all := []string{"begin", "LockSetup", "UpdateSetup", "DeleteSetupFiles", "InsertSetupFiles", "commit"}
	db = &fakeDB{rows: locked}
	if err := New(db).Update(t.Context(), setupID, memberID, become(replaced)); err != nil || !slices.Equal(db.ran, all) ||
		!reflect.DeepEqual(db.args, []any{id(setupID), []string{"a.md"}, []string{"other"}, []string{"1"}}) {
		t.Fatalf("files replaced: %v %v %v", err, db.ran, db.args)
	}
	for i, step := range all {
		db := &fakeDB{rows: locked, failOn: step}
		if err := New(db).Update(t.Context(), setupID, memberID, become(replaced)); !errors.Is(err, errDB) || !slices.Equal(db.ran, all[:i+1]) {
			t.Errorf("%s fails: %v %v", step, err, db.ran)
		}
	}
	refused := errors.New("refused")
	db = &fakeDB{rows: locked}
	if err := New(db).Update(t.Context(), setupID, memberID, func(domain.Setup) (domain.NewSetup, error) { return domain.NewSetup{}, refused }); !errors.Is(err, refused) || slices.Contains(db.ran, "UpdateSetup") {
		t.Fatalf("a refused change: %v %v", err, db.ran)
	}
	if err := New(&fakeDB{}).Update(t.Context(), setupID, memberID, nil); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("not theirs: %v", err)
	}
	for _, ids := range [][2]string{{"x", memberID}, {setupID, "x"}} {
		if err := New(&fakeDB{}).Update(t.Context(), ids[0], ids[1], nil); err == nil || errors.Is(err, domain.ErrNotFound) {
			t.Errorf("%v: %v", ids, err)
		}
	}
}

func TestDeleteAndReport(t *testing.T) {
	if err := New(&fakeDB{affected: "1"}).Delete(t.Context(), setupID, memberID); err != nil {
		t.Fatal(err)
	}
	if err := New(&fakeDB{affected: "0"}).Delete(t.Context(), setupID, memberID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("nothing deleted: %v", err)
	}
	in := domain.NewReport{SetupID: setupID, ReporterID: memberID, Reason: "spam", Comment: "Encore."}
	db := &fakeDB{rows: [][]any{{true, false, true}}}
	if err := New(db).Report(t.Context(), in); err != nil || !reflect.DeepEqual(db.args, []any{id(memberID), id(setupID), "spam", "Encore."}) {
		t.Fatalf("%v %v", err, db.args)
	}
	for want, row := range map[error][]any{
		domain.ErrNotFound: {false, false, false}, domain.ErrOwnSetup: {true, true, false}, domain.ErrAlreadyReported: {true, false, false},
	} {
		if err := New(&fakeDB{rows: [][]any{row}}).Report(t.Context(), in); !errors.Is(err, want) {
			t.Errorf("%v: %v", want, err)
		}
	}
}

func TestBadIdsAndFailures(t *testing.T) {
	calls := map[string]func(r *Repository, setup, member string) error{
		"list viewer": func(r *Repository, _, member string) error {
			_, err := r.List(t.Context(), domain.Query{Viewer: member})
			return err
		},
		"list cursor": func(r *Repository, setup, _ string) error {
			_, err := r.List(t.Context(), domain.Query{AfterCreated: at, AfterID: setup})
			return err
		},
		"get": func(r *Repository, setup, _ string) error {
			_, err := r.Get(t.Context(), setup, "")
			return err
		},
		"get viewer": func(r *Repository, _, member string) error {
			_, err := r.Get(t.Context(), setupID, member)
			return err
		},
		"create": func(r *Repository, _, member string) error {
			_, err := r.Create(t.Context(), domain.NewSetup{AuthorID: member}, 10)
			return err
		},
		"delete":        func(r *Repository, setup, _ string) error { return r.Delete(t.Context(), setup, memberID) },
		"delete author": func(r *Repository, _, member string) error { return r.Delete(t.Context(), setupID, member) },
		"report": func(r *Repository, setup, _ string) error {
			return r.Report(t.Context(), domain.NewReport{SetupID: setup, ReporterID: memberID})
		},
		"report reporter": func(r *Repository, _, member string) error {
			return r.Report(t.Context(), domain.NewReport{SetupID: setupID, ReporterID: member})
		},
	}
	for name, call := range calls {
		if err := call(New(&fakeDB{err: errDB}), setupID, memberID); !errors.Is(err, errDB) {
			t.Errorf("%s: %v", name, err)
		}
		if err := call(New(&fakeDB{}), "x", "x"); err == nil || errors.Is(err, domain.ErrNotFound) {
			t.Errorf("%s with a bad id: %v", name, err)
		}
	}
}

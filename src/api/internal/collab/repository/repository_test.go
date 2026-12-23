package repository

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/collab/domain"
)

const (
	projID  = "00000000-0000-7000-8000-0000000000a1"
	chanID  = "00000000-0000-7000-8000-0000000000c1"
	needID  = "00000000-0000-7000-8000-0000000000d1"
	msgID   = "00000000-0000-7000-8000-0000000000e1"
	aliceID = "00000000-0000-7000-8000-0000000000b1"
	bobID   = "00000000-0000-7000-8000-0000000000b2"
)

var (
	errDB = errors.New("db down")
	when  = time.Date(2026, 12, 19, 9, 0, 0, 0, time.UTC)
)

func uid(s string) pgtype.UUID { return pgtype.UUID{Bytes: uuid.MustParse(s), Valid: true} }

func ts() pgtype.Timestamptz { return pgtype.Timestamptz{Time: when, Valid: true} }

// step answers one statement: rows, an error, or an affected-row count.
type step struct {
	rows [][]any
	err  error
	n    int
}

type fakeDB struct {
	t                   *testing.T
	steps               []step
	args                [][]any
	beginErr, commitErr error
	committed           bool
}

func db(t *testing.T, steps ...step) *fakeDB { return &fakeDB{t: t, steps: steps} }

func (f *fakeDB) next(args []any) step {
	f.t.Helper()
	if len(f.steps) == 0 {
		f.t.Fatal("unexpected statement")
	}
	s := f.steps[0]
	f.steps, f.args = f.steps[1:], append(f.args, args)
	return s
}

func (f *fakeDB) Exec(_ context.Context, _ string, args ...any) (pgconn.CommandTag, error) {
	s := f.next(args)
	return pgconn.NewCommandTag(fmt.Sprintf("UPDATE %d", s.n)), s.err
}

func (f *fakeDB) Query(_ context.Context, _ string, args ...any) (pgx.Rows, error) {
	s := f.next(args)
	return &fakeRows{rows: s.rows}, s.err
}

func (f *fakeDB) QueryRow(_ context.Context, _ string, args ...any) pgx.Row {
	s := f.next(args)
	if s.err == nil && len(s.rows) == 0 {
		s.err = pgx.ErrNoRows
	}
	return fakeRow(s)
}

func (f *fakeDB) Begin(context.Context) (pgx.Tx, error) { return fakeTx{db: f}, f.beginErr }

type fakeTx struct {
	pgx.Tx
	db *fakeDB
}

func (t fakeTx) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	return t.db.Exec(ctx, sql, args...)
}

func (t fakeTx) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	return t.db.Query(ctx, sql, args...)
}

func (t fakeTx) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	return t.db.QueryRow(ctx, sql, args...)
}

func (t fakeTx) Commit(context.Context) error {
	t.db.committed = t.db.commitErr == nil
	return t.db.commitErr
}

func (fakeTx) Rollback(context.Context) error { return nil }

type fakeRow step

func (r fakeRow) Scan(dest ...any) error {
	if r.err != nil {
		return r.err
	}
	return scan(dest, r.rows[0])
}

type fakeRows struct {
	pgx.Rows
	rows [][]any
	i    int
}

func (r *fakeRows) Close()     {}
func (r *fakeRows) Err() error { return nil }
func (r *fakeRows) Next() bool { r.i++; return r.i <= len(r.rows) }
func (r *fakeRows) Scan(dest ...any) error {
	return scan(dest, r.rows[r.i-1])
}

func scan(dest, vals []any) error {
	if len(dest) != len(vals) {
		return fmt.Errorf("%d columns, %d destinations", len(vals), len(dest))
	}
	for i := range dest {
		reflect.ValueOf(dest[i]).Elem().Set(reflect.ValueOf(vals[i]))
	}
	return nil
}

func row(v ...any) step { return step{rows: [][]any{v}} }

var (
	noTime     = pgtype.Timestamptz{}
	accessRow  = row(uid(projID), "custom", "team", false, uid(aliceID), "public", true)
	lockRow    = row(uid(chanID), uid(bobID), true)
	refRow     = row(uid(chanID), uid(bobID))
	channelRow = row(uid(chanID), uid(projID), "need", "Docs", uid(needID), "open", "members", ts(), noTime, ts())
	wantAccess = domain.ChannelAccess{
		ProjectAccess: domain.ProjectAccess{OwnerID: aliceID, Visibility: "public", IsMember: true},
		ProjectID:     projID, Kind: "custom", Audience: "team",
	}
)

func wantChannel() domain.Channel {
	last := when
	return domain.Channel{
		ID: chanID, ProjectID: projID, Kind: "need", Name: "Docs", Audience: "members",
		NeedID: needID, NeedStatus: "open", CreatedAt: when, LastMessageAt: &last,
	}
}

func TestReads(t *testing.T) {
	ctx := t.Context()
	if a, err := New(db(t, row(uid(aliceID), "public", true))).Project(ctx, projID, bobID); err != nil || a != wantAccess.ProjectAccess {
		t.Fatalf("project %+v %v", a, err)
	}
	f := db(t, accessRow)
	if a, err := New(f).Channel(ctx, chanID, ""); err != nil || a != wantAccess || f.args[0][0].(pgtype.UUID).Valid {
		t.Fatalf("channel, anonymous caller %+v %v %v", a, err, f.args)
	}
	if c, err := New(db(t, channelRow)).GetChannel(ctx, chanID); err != nil || !reflect.DeepEqual(c, wantChannel()) {
		t.Fatalf("get channel %+v %v", c, err)
	}
	if c, err := New(db(t, channelRow)).ListChannels(ctx, projID, true, false); err != nil || !reflect.DeepEqual(c, []domain.Channel{wantChannel()}) {
		t.Fatalf("channels %+v %v", c, err)
	}
	talk := row(uid(chanID), uid(projID), "discussion", "", pgtype.UUID{}, "", "members", ts(), noTime, noTime)
	if c, err := New(db(t, talk)).GetChannel(ctx, chanID); err != nil || c.NeedID != "" || c.LastMessageAt != nil {
		t.Fatalf("a channel without need or message %+v %v", c, err)
	}
	want := domain.Message{ID: msgID, ChannelID: chanID, Body: "Bonjour", Role: "member", CreatedAt: when, Hidden: true, Author: domain.Person{ID: bobID, Username: "bob", DisplayName: "Bob"}}
	f = db(t, row(uid(msgID), uid(chanID), uid(bobID), "bob", "Bob", "Bonjour", ts(), true, "member", false))
	if m, err := New(f).ListMessages(ctx, domain.MessageQuery{ChannelID: chanID, AfterCreated: &when, AfterID: msgID, Limit: 31}); err != nil || !reflect.DeepEqual(m, []domain.Message{want}) {
		t.Fatalf("messages %+v %v", m, err)
	}
	f = db(t, row(uid(projID), uid(bobID), "bob", "Bob", "member", false, ts(), "Docs", int32(1), false))
	if m, err := New(f).ListMembers(ctx, projID, bobID, true); err != nil || !reflect.DeepEqual(m, []domain.Member{{Person: want.Author, Role: "member", NeedTitle: "Docs", JoinedAt: when}}) {
		t.Fatalf("members %+v %v", m, err)
	}
	f = db(t, row(uid(projID), uid(aliceID), "alice", "Alice", "owner", true, ts(), "", int32(0), true))
	if m, err := New(f).ListMembers(ctx, projID, "", false); err != nil || len(m) != 1 || m[0].Person != (domain.Person{Private: true}) {
		t.Fatalf("hidden owner %+v %v", m, err)
	}
	if n, err := New(db(t, row("bob"))).Username(ctx, bobID); err != nil || n != "bob" {
		t.Fatalf("username %q %v", n, err)
	}
}

func TestWrites(t *testing.T) {
	ctx := t.Context()
	if id, err := New(db(t, row(uid(chanID)))).CreateChannel(ctx, domain.NewChannel{ProjectID: projID, CreatedBy: aliceID, Name: "Mobile", Audience: "team"}); err != nil || id != chanID {
		t.Fatalf("create channel %q %v", id, err)
	}
	name, yes := "Web", true
	f := db(t, step{n: 1})
	if err := New(f).UpdateChannel(ctx, chanID, domain.ChannelPatch{Name: &name, Archived: &yes}); err != nil {
		t.Fatal(err)
	}
	f = db(t, row(uid(msgID)), step{n: 1})
	if id, err := New(f).CreateMessage(ctx, chanID, bobID, "Bonjour"); err != nil || id != msgID || !f.committed ||
		!reflect.DeepEqual(f.args[1], []any{"project_message", uid(chanID), uid(bobID)}) {
		t.Fatalf("create message %q %v %v", id, err, f.args)
	}
	var seen domain.MessageAccess
	f = db(t, lockRow, accessRow, step{n: 1})
	err := New(f).RemoveMessage(ctx, msgID, bobID, func(a domain.MessageAccess) error { seen = a; return nil })
	if err != nil || !f.committed || seen != (domain.MessageAccess{ChannelAccess: wantAccess, AuthorID: bobID, Hidden: true}) {
		t.Fatalf("remove message %v %+v", err, seen)
	}
	if m, err := New(db(t, refRow, accessRow)).Message(ctx, msgID, aliceID); err != nil || m != (domain.MessageAccess{ChannelAccess: wantAccess, AuthorID: bobID}) {
		t.Fatalf("message %+v %v", m, err)
	}
	f = db(t, row(true, true))
	if err := New(f).ReportMessage(ctx, domain.NewReport{MessageID: msgID, ReporterID: aliceID, Reason: "spam", Comment: "Encore."}); err != nil ||
		!reflect.DeepEqual(f.args[0], []any{uid(msgID), uid(aliceID), "spam", "Encore."}) {
		t.Fatalf("report message %v %v", err, f.args)
	}
	if err := New(db(t, step{n: 1})).SetListed(ctx, projID, bobID, false); err != nil {
		t.Fatal(err)
	}
	if err := New(db(t, step{n: 1})).RemoveMember(ctx, projID, "bob"); err != nil {
		t.Fatal(err)
	}
}

func TestFailuresAreMapped(t *testing.T) {
	ctx := t.Context()
	errDeny := errors.New("denied")
	taken := &pgconn.PgError{Code: "23505", ConstraintName: nameUnique}
	allow := func(domain.MessageAccess) error { return nil }
	down := step{err: errDB}
	create := func(r *Repository) error {
		_, err := r.CreateChannel(ctx, domain.NewChannel{ProjectID: projID, CreatedBy: aliceID})
		return err
	}
	post := func(r *Repository) error { _, err := r.CreateMessage(ctx, chanID, bobID, "a"); return err }
	remove := func(r *Repository) error { return r.RemoveMessage(ctx, msgID, bobID, allow) }
	message := func(r *Repository) error { _, err := r.Message(ctx, msgID, aliceID); return err }
	report := func(r *Repository) error {
		return r.ReportMessage(ctx, domain.NewReport{MessageID: msgID, ReporterID: aliceID})
	}
	tests := []struct {
		name string
		f    *fakeDB
		call func(*Repository) error
		want error
	}{
		{"project missing", db(t, step{}), func(r *Repository) error { _, err := r.Project(ctx, projID, ""); return err }, domain.ErrNotFound},
		{"project id", db(t), func(r *Repository) error { _, err := r.Project(ctx, "", ""); return err }, nil},
		{"channel missing", db(t, step{}), func(r *Repository) error { _, err := r.Channel(ctx, chanID, bobID); return err }, domain.ErrNotFound},
		{"channel id", db(t), func(r *Repository) error { _, err := r.Channel(ctx, "x", ""); return err }, nil},
		{"list channels", db(t, down), func(r *Repository) error { _, err := r.ListChannels(ctx, projID, false, false); return err }, errDB},
		{"list channels id", db(t), func(r *Repository) error { _, err := r.ListChannels(ctx, "x", false, false); return err }, nil},
		{"get channel", db(t, down), func(r *Repository) error { _, err := r.GetChannel(ctx, chanID); return err }, errDB},
		{"get channel id", db(t), func(r *Repository) error { _, err := r.GetChannel(ctx, "x"); return err }, nil},
		{"twenty channels", db(t, step{}), create, domain.ErrTooManyChannels},
		{"name taken", db(t, step{err: taken}), create, domain.ErrNameTaken},
		{"create channel id", db(t), func(r *Repository) error { _, err := r.CreateChannel(ctx, domain.NewChannel{}); return err }, nil},
		{"rename to a taken name", db(t, step{err: taken}), func(r *Repository) error { return r.UpdateChannel(ctx, chanID, domain.ChannelPatch{}) }, domain.ErrNameTaken},
		{"update channel id", db(t), func(r *Repository) error { return r.UpdateChannel(ctx, "x", domain.ChannelPatch{}) }, nil},
		{"list messages", db(t, down), func(r *Repository) error {
			_, err := r.ListMessages(ctx, domain.MessageQuery{ChannelID: chanID})
			return err
		}, errDB},
		{"list messages id", db(t), func(r *Repository) error {
			_, err := r.ListMessages(ctx, domain.MessageQuery{ChannelID: chanID, AfterID: "x"})
			return err
		}, nil},
		{"create message", db(t, down), post, errDB},
		{"create message begin", &fakeDB{t: t, beginErr: errDB}, post, errDB},
		{"notify message", db(t, row(uid(msgID)), down), post, errDB},
		{"create message commit", &fakeDB{t: t, steps: []step{row(uid(msgID)), {n: 1}}, commitErr: errDB}, post, errDB},
		{"create message id", db(t), func(r *Repository) error { _, err := r.CreateMessage(ctx, "x", bobID, "a"); return err }, nil},
		{"remove id", db(t), func(r *Repository) error { return r.RemoveMessage(ctx, "x", bobID, allow) }, nil},
		{"remove begin", &fakeDB{t: t, beginErr: errDB}, remove, errDB},
		{"message missing", db(t, step{}), remove, domain.ErrNotFound},
		{"its channel", db(t, lockRow, down), remove, errDB},
		{"denied", db(t, lockRow, accessRow), func(r *Repository) error {
			return r.RemoveMessage(ctx, msgID, bobID, func(domain.MessageAccess) error { return errDeny })
		}, errDeny},
		{"remove", db(t, lockRow, accessRow, down), remove, errDB},
		{"remove commit", &fakeDB{t: t, steps: []step{lockRow, accessRow, {n: 1}}, commitErr: errDB}, remove, errDB},
		{"reported message missing", db(t, step{}), message, domain.ErrNotFound},
		{"reported message channel", db(t, refRow, down), message, errDB},
		{"reported message id", db(t), func(r *Repository) error { _, err := r.Message(ctx, "x", aliceID); return err }, nil},
		{"report", db(t, down), report, errDB},
		{"report something gone", db(t, row(false, false)), report, domain.ErrNotFound},
		{"report twice", db(t, row(true, false)), report, domain.ErrAlreadyReported},
		{"report id", db(t), func(r *Repository) error { return r.ReportMessage(ctx, domain.NewReport{MessageID: "x"}) }, nil},
		{"list members", db(t, down), func(r *Repository) error { _, err := r.ListMembers(ctx, projID, "", false); return err }, errDB},
		{"list members id", db(t), func(r *Repository) error { _, err := r.ListMembers(ctx, "x", "", false); return err }, nil},
		{"not in the team", db(t, step{}), func(r *Repository) error { return r.SetListed(ctx, projID, bobID, true) }, domain.ErrNotFound},
		{"set listed", db(t, down), func(r *Repository) error { return r.SetListed(ctx, projID, bobID, true) }, errDB},
		{"set listed id", db(t), func(r *Repository) error { return r.SetListed(ctx, projID, "x", true) }, nil},
		{"remove member id", db(t), func(r *Repository) error { return r.RemoveMember(ctx, "x", "bob") }, nil},
		{"username missing", db(t, step{}), func(r *Repository) error { _, err := r.Username(ctx, bobID); return err }, domain.ErrNotFound},
		{"username id", db(t), func(r *Repository) error { _, err := r.Username(ctx, "x"); return err }, nil},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := tc.call(New(tc.f))
			if err == nil || (tc.want != nil && !errors.Is(err, tc.want)) || tc.f.committed {
				t.Fatalf("err %v, want %v", err, tc.want)
			}
		})
	}
}

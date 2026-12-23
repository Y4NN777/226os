package dbgen_test

import (
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
)

// Contract test for the queries of db/queries/collab.sql: the rule each statement carries, its bind
// order, its scan order and every error path. Behaviour on real PostgreSQL is in
// pgtest/collab_integration_test.go.
func TestCollabQueries(t *testing.T) {
	ctx := t.Context()
	id := pgtype.UUID{Bytes: [16]byte{1}, Valid: true}
	other := pgtype.UUID{Bytes: [16]byte{2}, Valid: true}
	ts := pgtype.Timestamptz{Time: time.Unix(10, 0).UTC(), Valid: true}
	text := pgtype.Text{String: "team", Valid: true}
	channel := []any{id, other, "custom", "Mobile", pgtype.UUID{}, "", "team", ts, pgtype.Timestamptz{}, ts}

	one := []struct {
		name, sql string
		row       []any
		args      []any
		call      func(*dbgen.Queries) (any, error)
		want      any
	}{
		{"CollabProject", "p.status = 'published'", []any{id, "public", true}, []any{other, id}, func(q *dbgen.Queries) (any, error) {
			return q.CollabProject(ctx, dbgen.CollabProjectParams{ViewerID: other, ProjectID: id})
		}, dbgen.CollabProjectRow{OwnerID: id, Visibility: "public", IsMember: true}},
		{"ChannelAccess", "p.status = 'published'", []any{id, "custom", "team", false, other, "public", true}, []any{other, id}, func(q *dbgen.Queries) (any, error) {
			return q.ChannelAccess(ctx, dbgen.ChannelAccessParams{ViewerID: other, ChannelID: id})
		}, dbgen.ChannelAccessRow{ProjectID: id, Kind: "custom", Audience: "team", OwnerID: other, Visibility: "public", IsMember: true}},
		{"GetChannel", "WHERE c.id = $1::uuid", channel, []any{id}, func(q *dbgen.Queries) (any, error) { return q.GetChannel(ctx, id) },
			dbgen.GetChannelRow{ID: id, ProjectID: other, Kind: "custom", Name: "Mobile", Audience: "team", CreatedAt: ts, LastMessageAt: ts}},
		{"InsertChannel", "< 20", []any{id}, []any{other, "Mobile", "team", id}, func(q *dbgen.Queries) (any, error) {
			return q.InsertChannel(ctx, dbgen.InsertChannelParams{ProjectID: other, Name: "Mobile", Audience: "team", CreatedBy: id})
		}, id},
		{"InsertMessage", "INSERT INTO channel_messages", []any{id}, []any{other, id, "Bonjour"}, func(q *dbgen.Queries) (any, error) {
			return q.InsertMessage(ctx, dbgen.InsertMessageParams{ChannelID: other, AuthorID: id, BodyMd: "Bonjour"})
		}, id},
		{"LockMessage", "FOR UPDATE", []any{other, id, true}, []any{id}, func(q *dbgen.Queries) (any, error) { return q.LockMessage(ctx, id) },
			dbgen.LockMessageRow{ChannelID: other, AuthorID: id, Hidden: true}},
		{"GetMessageRef", "m.removed_at IS NULL AND m.hidden_at IS NULL", []any{other, id}, []any{id}, func(q *dbgen.Queries) (any, error) { return q.GetMessageRef(ctx, id) },
			dbgen.GetMessageRefRow{ChannelID: other, AuthorID: id}},
		{"ReportMessage", "ON CONFLICT (reporter_id, target_type, target_id) DO NOTHING", []any{true, false}, []any{id, other, "spam", "Encore."}, func(q *dbgen.Queries) (any, error) {
			return q.ReportMessage(ctx, dbgen.ReportMessageParams{MessageID: id, ReporterID: other, Reason: "spam", Comment: "Encore."})
		}, dbgen.ReportMessageRow{Found: true}},
		{"MemberUsername", "SELECT username", []any{"bob"}, []any{id}, func(q *dbgen.Queries) (any, error) { return q.MemberUsername(ctx, id) }, "bob"},
	}
	boom := errors.New("boom")
	for _, tc := range one {
		db := &fakeDB{rowVals: tc.row}
		if got, err := tc.call(dbgen.New(db)); err != nil || got != tc.want {
			t.Fatalf("%s = %+v, %v", tc.name, got, err)
		}
		assertCall(t, db, tc.sql, tc.args)
		if _, err := tc.call(dbgen.New(&fakeDB{rowErr: boom})); !errors.Is(err, boom) {
			t.Fatalf("%s err = %v", tc.name, err)
		}
	}

	yes := pgtype.Bool{Bool: true, Valid: true}
	writes := []struct {
		name, sql string
		args      []any
		call      func(*dbgen.Queries) error
	}{
		{"EnsureChannels", "ON CONFLICT DO NOTHING", []any{id}, func(q *dbgen.Queries) error { return q.EnsureChannels(ctx, id) }},
		{"UpdateChannel", "kind <> 'custom'", []any{text, text, yes, id}, func(q *dbgen.Queries) error {
			return q.UpdateChannel(ctx, dbgen.UpdateChannelParams{Audience: text, Name: text, Archived: yes, ChannelID: id})
		}},
		{"RemoveMessage", "THEN NULL ELSE body_md", []any{other, id}, func(q *dbgen.Queries) error {
			return q.RemoveMessage(ctx, dbgen.RemoveMessageParams{ActorID: other, MessageID: id})
		}},
		{"JoinProject", "ON CONFLICT (project_id, user_id) DO NOTHING", []any{id}, func(q *dbgen.Queries) error { return q.JoinProject(ctx, id) }},
		{"SetMemberListed", "SET listed", []any{true, id, other}, func(q *dbgen.Queries) error {
			_, err := q.SetMemberListed(ctx, dbgen.SetMemberListedParams{Listed: true, ProjectID: id, UserID: other})
			return err
		}},
		{"RemoveMember", "pr.username = $2::text", []any{id, "bob"}, func(q *dbgen.Queries) error {
			_, err := q.RemoveMember(ctx, dbgen.RemoveMemberParams{ProjectID: id, Username: "bob"})
			return err
		}},
	}
	for _, tc := range writes {
		db := &fakeDB{}
		if err := tc.call(dbgen.New(db)); err != nil {
			t.Fatalf("%s: %v", tc.name, err)
		}
		assertCall(t, db, tc.sql, tc.args)
		if err := tc.call(dbgen.New(&fakeDB{execErr: boom})); !errors.Is(err, boom) {
			t.Fatalf("%s err = %v", tc.name, err)
		}
	}

	lists := []struct {
		name, sql string
		row       []any
		args      []any
		call      func(*dbgen.Queries) (int, error)
	}{
		{"ListChannels", "c.audience = 'public'", channel, []any{id, true, false}, func(q *dbgen.Queries) (int, error) {
			rows, err := q.ListChannels(ctx, dbgen.ListChannelsParams{ProjectID: id, SignedIn: true, InTeam: false})
			return len(rows), err
		}},
		{"ListMessages", "m.hidden_at IS NULL OR m.author_id = $2::uuid", []any{id, other, id, "bob", "Bob", "Bonjour", ts, true, "member", false}, []any{true, id, other, id, ts, id, int32(31)}, func(q *dbgen.Queries) (int, error) {
			rows, err := q.ListMessages(ctx, dbgen.ListMessagesParams{InTeam: true, ChannelID: other, ViewerID: id, OnlyID: id, AfterCreated: ts, AfterID: id, RowLimit: 31})
			return len(rows), err
		}},
		{"ListMembers", "m.listed OR", []any{other, id, "bob", "Bob", "member", true, ts, "Docs", int32(1), false}, []any{id, []pgtype.UUID{other}, true, true, int32(4)}, func(q *dbgen.Queries) (int, error) {
			rows, err := q.ListMembers(ctx, dbgen.ListMembersParams{ProjectIds: []pgtype.UUID{other}, InTeam: true, OpenProfilesOnly: true, ViewerID: id, PerProject: 4})
			return len(rows), err
		}},
	}
	for _, tc := range lists {
		db := &fakeDB{many: [][]any{tc.row}}
		if n, err := tc.call(dbgen.New(db)); err != nil || n != 1 {
			t.Fatalf("%s = %d, %v", tc.name, n, err)
		}
		assertCall(t, db, tc.sql, tc.args)
		for path, broken := range map[string]*fakeDB{
			"query": {manyErr: boom}, "scan": {scanErr: boom, many: [][]any{nil}}, "rows": {rowsErr: boom},
		} {
			if _, err := tc.call(dbgen.New(broken)); err == nil {
				t.Fatalf("%s: expected the %s error", tc.name, path)
			}
		}
	}
}

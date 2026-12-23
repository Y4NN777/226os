package service

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/collab/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

const (
	aliceID = "00000000-0000-7000-8000-0000000000b1"
	bobID   = "00000000-0000-7000-8000-0000000000b2"
	msgID   = "00000000-0000-7000-8000-0000000000e1"
)

var (
	errDB   = errors.New("db down")
	alice   = subject.Subject{UserID: aliceID, EmailVerified: true}
	bob     = subject.Subject{UserID: bobID, EmailVerified: true}
	unverif = subject.Subject{UserID: bobID}
	anon    = subject.Subject{}
	at      = time.Date(2026, 12, 19, 9, 0, 0, 0, time.UTC)
)

// store is a scripted Store: errs names the method that fails, calls records the writes.
type store struct {
	access    domain.ChannelAccess
	errs      map[string]error
	calls     []string
	channels  []domain.Channel
	messages  []domain.Message
	members   []domain.Member
	username  string
	author    string
	concealed bool
	report    domain.NewReport
	signedIn  bool
	inTeam    bool
	viewerID  string
	query     domain.MessageQuery
	created   domain.NewChannel
	patch     domain.ChannelPatch
}

func (f *store) write(name string) error {
	if f.errs[name] == nil {
		f.calls = append(f.calls, name)
	}
	return f.errs[name]
}

func (f *store) Project(context.Context, string, string) (domain.ProjectAccess, error) {
	return f.access.ProjectAccess, f.errs["Project"]
}

func (f *store) Channel(context.Context, string, string) (domain.ChannelAccess, error) {
	return f.access, f.errs["Channel"]
}

func (f *store) ListChannels(_ context.Context, _ string, signedIn, inTeam bool) ([]domain.Channel, error) {
	f.signedIn, f.inTeam = signedIn, inTeam
	return f.channels, f.errs["ListChannels"]
}

func (f *store) GetChannel(context.Context, string) (domain.Channel, error) {
	return domain.Channel{ID: "c1", Kind: "custom", Audience: "team"}, f.errs["GetChannel"]
}

func (f *store) CreateChannel(_ context.Context, in domain.NewChannel) (string, error) {
	f.created = in
	return "c1", f.write("CreateChannel")
}

func (f *store) UpdateChannel(_ context.Context, _ string, p domain.ChannelPatch) error {
	f.patch = p
	return f.write("UpdateChannel")
}

func (f *store) ListMessages(_ context.Context, q domain.MessageQuery) ([]domain.Message, error) {
	f.query = q
	return f.messages, f.errs["ListMessages"]
}

func (f *store) CreateMessage(context.Context, string, string, string) (string, error) {
	return msgID, f.write("CreateMessage")
}

func (f *store) RemoveMessage(_ context.Context, _, _ string, authorize func(domain.MessageAccess) error) error {
	if err := authorize(domain.MessageAccess{ChannelAccess: f.access, AuthorID: f.author, Hidden: f.concealed}); err != nil {
		return err
	}
	return f.write("RemoveMessage")
}

func (f *store) Message(context.Context, string, string) (domain.MessageAccess, error) {
	return domain.MessageAccess{ChannelAccess: f.access, AuthorID: f.author}, f.errs["Message"]
}

func (f *store) ReportMessage(_ context.Context, in domain.NewReport) error {
	f.report = in
	return f.write("ReportMessage")
}

func (f *store) ListMembers(_ context.Context, _, viewerID string, inTeam bool) ([]domain.Member, error) {
	f.viewerID, f.inTeam = viewerID, inTeam
	return f.members, f.errs["ListMembers"]
}

func (f *store) SetListed(context.Context, string, string, bool) error { return f.write("SetListed") }

func (f *store) RemoveMember(context.Context, string, string) error { return f.write("RemoveMember") }

func (f *store) Username(context.Context, string) (string, error) {
	return f.username, f.errs["Username"]
}

// limiter denies or fails one scope.
type limiter struct {
	scope string
	err   error
}

func (l limiter) Hit(_ context.Context, scope, _ string, _ int, _ time.Duration) (bool, time.Duration, error) {
	if scope != l.scope {
		return true, 0, nil
	}
	return false, time.Second, l.err
}

func channel(visibility, kind, audience string, member, archived bool) domain.ChannelAccess {
	return domain.ChannelAccess{
		ProjectAccess: domain.ProjectAccess{OwnerID: aliceID, Visibility: visibility, IsMember: member},
		Kind:          kind, Audience: audience, Archived: archived,
	}
}

var (
	open          = channel("public", "custom", "members", false, false)
	team          = channel("public", "custom", "team", false, false)
	hidden        = channel("private", "custom", "public", false, false)
	announcements = channel("public", "announcements", "public", false, false)
)

func codec(t *testing.T) *cursor.Codec {
	t.Helper()
	c, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	return c
}

// refused runs call for each case and checks the code and that nothing was written.
type refusal struct {
	name string
	sub  subject.Subject
	st   store
	lim  limiter
	want apperr.Code
}

func refuse(t *testing.T, cases []refusal, call func(*Service, subject.Subject) error) {
	t.Helper()
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := call(New(&tc.st, codec(t), tc.lim), tc.sub)
			var ae *apperr.Error
			if !errors.As(err, &ae) || ae.Code != tc.want {
				t.Fatalf("err %v, want %s", err, tc.want)
			}
			if len(tc.st.calls) > 0 && tc.want != apperr.CodeInternal && tc.want != apperr.CodeNotFound {
				t.Fatalf("written: %v", tc.st.calls)
			}
		})
	}
}

func failing(name string) map[string]error { return map[string]error{name: errDB} }

func TestListChannelsSaysWhoTheCallerIs(t *testing.T) {
	archived := at
	for _, tc := range []struct {
		name             string
		sub              subject.Subject
		member           bool
		signedIn, inTeam bool
		write            []bool
	}{
		{"anonymous", anon, false, false, false, []bool{false, false, false}},
		{"member account", bob, false, true, false, []bool{false, true, false}},
		{"in the team", bob, true, true, true, []bool{false, true, false}},
		{"owner", alice, false, true, true, []bool{true, true, false}},
	} {
		st := &store{access: open, channels: []domain.Channel{
			{Kind: "announcements", Audience: "public"}, {Kind: "discussion", Audience: "members"}, {Kind: "custom", Audience: "members", ArchivedAt: &archived},
		}}
		st.access.IsMember = tc.member
		got, err := New(st, codec(t), limiter{}).ListChannels(t.Context(), tc.sub, "p")
		if err != nil || st.signedIn != tc.signedIn || st.inTeam != tc.inTeam {
			t.Fatalf("%s: %v signed in %t in team %t", tc.name, err, st.signedIn, st.inTeam)
		}
		if w := []bool{got[0].CanWrite, got[1].CanWrite, got[2].CanWrite}; !slices.Equal(w, tc.write) {
			t.Fatalf("%s: can write %v, want %v", tc.name, w, tc.write)
		}
	}
	refuse(t, []refusal{
		{name: "missing", st: store{errs: map[string]error{"Project": domain.ErrNotFound}}, want: apperr.CodeNotFound},
		{name: "private project", sub: bob, st: store{access: hidden}, want: apperr.CodeNotFound},
		{name: "store", st: store{access: open, errs: failing("ListChannels")}, want: apperr.CodeInternal},
	}, func(s *Service, sub subject.Subject) error {
		_, err := s.ListChannels(t.Context(), sub, "p")
		return err
	})
}

func TestCreateChannel(t *testing.T) {
	st := &store{access: open}
	c, err := New(st, codec(t), limiter{}).CreateChannel(t.Context(), alice, "p", "  Application mobile ", "team")
	if err != nil || !c.CanWrite || st.created != (domain.NewChannel{ProjectID: "p", Name: "Application mobile", Audience: "team", CreatedBy: aliceID}) {
		t.Fatalf("%+v %v %+v", c, err, st.created)
	}
	create := func(name string) func(*Service, subject.Subject) error {
		return func(s *Service, sub subject.Subject) error {
			_, err := s.CreateChannel(t.Context(), sub, "p", name, "team")
			return err
		}
	}
	refuse(t, []refusal{
		{name: "anonymous", sub: anon, want: apperr.CodeUnauthenticated},
		{name: "unverified", sub: unverif, want: apperr.CodeEmailNotVerified},
		{name: "not the owner", sub: bob, st: store{access: open}, want: apperr.CodeForbidden},
		{name: "private project of someone else", sub: bob, st: store{access: hidden}, want: apperr.CodeNotFound},
		{name: "rate limited", sub: alice, st: store{access: open}, lim: limiter{scope: writeScope}, want: apperr.CodeRateLimited},
		{name: "limiter down", sub: alice, st: store{access: open}, lim: limiter{scope: writeScope, err: errDB}, want: apperr.CodeInternal},
		{name: "name taken", sub: alice, st: store{access: open, errs: map[string]error{"CreateChannel": domain.ErrNameTaken}}, want: apperr.CodeStateConflict},
		{name: "too many", sub: alice, st: store{access: open, errs: map[string]error{"CreateChannel": domain.ErrTooManyChannels}}, want: apperr.CodeStateConflict},
		{name: "reread", sub: alice, st: store{access: open, errs: failing("GetChannel")}, want: apperr.CodeInternal},
	}, create("Mobile"))
	refuse(t, []refusal{{name: "blank name", sub: alice, st: store{access: open}, want: apperr.CodeValidation}}, create("   "))
	refuse(t, []refusal{{name: "one letter", sub: alice, st: store{access: open}, want: apperr.CodeValidation}}, create(" a "))
}

func TestUpdateChannel(t *testing.T) {
	name, blank, audience, yes := " Mobile ", "  ", "team", true
	st := &store{access: open}
	if _, err := New(st, codec(t), limiter{}).UpdateChannel(t.Context(), alice, "c", domain.ChannelPatch{Name: &name, Audience: &audience}); err != nil || *st.patch.Name != "Mobile" || *st.patch.Audience != "team" {
		t.Fatalf("%v %+v", err, st.patch)
	}
	update := func(p domain.ChannelPatch) func(*Service, subject.Subject) error {
		return func(s *Service, sub subject.Subject) error {
			_, err := s.UpdateChannel(t.Context(), sub, "c", p)
			return err
		}
	}
	refuse(t, []refusal{
		{name: "anonymous", sub: anon, want: apperr.CodeUnauthenticated},
		{name: "hidden channel", sub: bob, st: store{access: team}, want: apperr.CodeNotFound},
		{name: "not the owner", sub: bob, st: store{access: open}, want: apperr.CodeForbidden},
		{name: "rate limited", sub: alice, st: store{access: open}, lim: limiter{scope: writeScope}, want: apperr.CodeRateLimited},
		{name: "store", sub: alice, st: store{access: open, errs: failing("UpdateChannel")}, want: apperr.CodeInternal},
	}, update(domain.ChannelPatch{Audience: &audience}))
	refuse(t, []refusal{{name: "blank name", sub: alice, st: store{access: open}, want: apperr.CodeValidation}}, update(domain.ChannelPatch{Name: &blank}))
	refuse(t, []refusal{{name: "rename announcements", sub: alice, st: store{access: announcements}, want: apperr.CodeStateConflict}}, update(domain.ChannelPatch{Name: &name}))
	refuse(t, []refusal{{name: "archive announcements", sub: alice, st: store{access: announcements}, want: apperr.CodeStateConflict}}, update(domain.ChannelPatch{Archived: &yes}))
}

func TestListMessagesPages(t *testing.T) {
	two, st := 1, &store{access: open, messages: []domain.Message{{ID: msgID, CreatedAt: at}, {ID: "older", CreatedAt: at.Add(-time.Hour)}}}
	svc := New(st, codec(t), limiter{})
	page, err := svc.ListMessages(t.Context(), bob, "c", "", &two)
	if err != nil || len(page.Items) != 1 || page.NextCursor == "" || st.query.Limit != 2 || st.query.InTeam {
		t.Fatalf("%+v %v %+v", page, err, st.query)
	}
	st.messages = st.messages[1:]
	page, err = svc.ListMessages(t.Context(), bob, "c", page.NextCursor, nil)
	if err != nil || page.NextCursor != "" || st.query.AfterID != msgID || !st.query.AfterCreated.Equal(at) || st.query.Limit != defaultLimit+1 {
		t.Fatalf("%+v %v %+v", page, err, st.query)
	}
	list := func(token string, limit *int) func(*Service, subject.Subject) error {
		return func(s *Service, sub subject.Subject) error {
			_, err := s.ListMessages(t.Context(), sub, "c", token, limit)
			return err
		}
	}
	zero, big := 0, 51
	refuse(t, []refusal{{name: "limit 0", sub: bob, st: store{access: open}, want: apperr.CodeValidation}}, list("", &zero))
	refuse(t, []refusal{{name: "limit 51", sub: bob, st: store{access: open}, want: apperr.CodeValidation}}, list("", &big))
	refuse(t, []refusal{
		{name: "members only", sub: anon, st: store{access: open}, want: apperr.CodeNotFound},
		{name: "team only", sub: bob, st: store{access: team}, want: apperr.CodeNotFound},
		{name: "missing", sub: bob, st: store{errs: map[string]error{"Channel": domain.ErrNotFound}}, want: apperr.CodeNotFound},
		{name: "store", sub: bob, st: store{access: open, errs: failing("ListMessages")}, want: apperr.CodeInternal},
	}, list("", nil))
	c := codec(t)
	for name, token := range map[string]string{
		"garbage": "x",
		"channel": c.Encode(cursor.Payload{Sort: at.Format(time.RFC3339Nano), ID: msgID, FilterHash: "message:other"}),
		"date":    c.Encode(cursor.Payload{Sort: "x", ID: msgID, FilterHash: "message:c"}),
		"id":      c.Encode(cursor.Payload{Sort: at.Format(time.RFC3339Nano), ID: "x", FilterHash: "message:c"}),
	} {
		refuse(t, []refusal{{name: "cursor " + name, sub: bob, st: store{access: open}, want: apperr.CodeInvalidCursor}}, list(token, nil))
	}
}

func TestCreateMessage(t *testing.T) {
	st := &store{access: open, messages: []domain.Message{{ID: msgID}}}
	m, err := New(st, codec(t), limiter{}).CreateMessage(t.Context(), bob, "c", "Bonjour")
	if err != nil || m.ID != msgID || st.query.OnlyID != msgID {
		t.Fatalf("%+v %v", m, err)
	}
	write := func(body string) func(*Service, subject.Subject) error {
		return func(s *Service, sub subject.Subject) error {
			_, err := s.CreateMessage(t.Context(), sub, "c", body)
			return err
		}
	}
	refuse(t, []refusal{
		{name: "anonymous", sub: anon, want: apperr.CodeUnauthenticated},
		{name: "unverified", sub: unverif, want: apperr.CodeEmailNotVerified},
		{name: "team only", sub: bob, st: store{access: team}, want: apperr.CodeNotFound},
		{name: "announcements", sub: bob, st: store{access: announcements}, want: apperr.CodeForbidden},
		{name: "archived", sub: alice, st: store{access: channel("public", "custom", "members", false, true)}, want: apperr.CodeStateConflict},
		{name: "write budget", sub: bob, st: store{access: open}, lim: limiter{scope: writeScope}, want: apperr.CodeRateLimited},
		{name: "message budget", sub: bob, st: store{access: open}, lim: limiter{scope: messageScope}, want: apperr.CodeRateLimited},
		{name: "store", sub: bob, st: store{access: open, errs: failing("CreateMessage")}, want: apperr.CodeInternal},
		{name: "removed at once", sub: bob, st: store{access: open}, want: apperr.CodeNotFound},
	}, write("Bonjour"))
	refuse(t, []refusal{{name: "reread", sub: bob, st: store{access: open, errs: failing("ListMessages")}, want: apperr.CodeInternal}}, write("Bonjour"))
	for _, body := range []string{"  \n", "a\x00", "\xff"} {
		refuse(t, []refusal{{name: "unusable text", sub: bob, st: store{access: open}, want: apperr.CodeValidation}}, write(body))
	}
}

func TestRemoveMessage(t *testing.T) {
	remove := func(s *Service, sub subject.Subject) error { return s.RemoveMessage(t.Context(), sub, msgID) }
	for name, tc := range map[string]struct {
		sub    subject.Subject
		access domain.ChannelAccess
	}{"author": {bob, open}, "author who left the team": {bob, team}, "owner": {alice, team}} {
		st := &store{access: tc.access, author: bobID}
		if err := remove(New(st, codec(t), limiter{}), tc.sub); err != nil || len(st.calls) != 1 {
			t.Fatalf("%s: %v", name, err)
		}
	}
	refuse(t, []refusal{
		{name: "anonymous", sub: anon, want: apperr.CodeUnauthenticated},
		{name: "someone else", sub: bob, st: store{access: open, author: aliceID}, want: apperr.CodeForbidden},
		{name: "owner, hidden by a moderator", sub: alice, st: store{access: open, author: bobID, concealed: true}, want: apperr.CodeNotFound},
		{name: "someone else, hidden channel", sub: bob, st: store{access: team, author: aliceID}, want: apperr.CodeNotFound},
		{name: "rate limited", sub: bob, lim: limiter{scope: writeScope}, want: apperr.CodeRateLimited},
		{name: "store", sub: alice, st: store{access: open, errs: failing("RemoveMessage")}, want: apperr.CodeInternal},
	}, remove)
}

func TestReportMessage(t *testing.T) {
	report := func(s *Service, sub subject.Subject) error {
		return s.ReportMessage(t.Context(), sub, msgID, "spam", "  Trois fois ce matin. ")
	}
	for name, sub := range map[string]subject.Subject{"member": bob, "unverified member": unverif} {
		st := &store{access: open, author: aliceID}
		want := domain.NewReport{MessageID: msgID, ReporterID: bobID, Reason: "spam", Comment: "Trois fois ce matin."}
		if err := report(New(st, codec(t), limiter{}), sub); err != nil || st.report != want {
			t.Fatalf("%s: %v %+v", name, err, st.report)
		}
	}
	refuse(t, []refusal{
		{name: "anonymous", sub: anon, st: store{access: open}, want: apperr.CodeUnauthenticated},
		{name: "own message", sub: bob, st: store{access: open, author: bobID}, want: apperr.CodeForbidden},
		{name: "team channel", sub: bob, st: store{access: team, author: aliceID}, want: apperr.CodeNotFound},
		{name: "private project", sub: bob, st: store{access: hidden, author: aliceID}, want: apperr.CodeNotFound},
		{name: "unknown, removed or hidden", sub: bob, st: store{errs: map[string]error{"Message": domain.ErrNotFound}}, want: apperr.CodeNotFound},
		{name: "twice", sub: bob, st: store{access: open, author: aliceID, errs: map[string]error{"ReportMessage": domain.ErrAlreadyReported}}, want: apperr.CodeStateConflict},
		{name: "rate limited", sub: bob, st: store{access: open, author: aliceID}, lim: limiter{scope: reportScope}, want: apperr.CodeRateLimited},
		{name: "limiter down", sub: bob, st: store{access: open, author: aliceID}, lim: limiter{scope: reportScope, err: errDB}, want: apperr.CodeInternal},
	}, report)
	refuse(t, []refusal{{name: "blank comment", sub: bob, st: store{access: open, author: aliceID}, want: apperr.CodeValidation}},
		func(s *Service, sub subject.Subject) error {
			return s.ReportMessage(t.Context(), sub, msgID, "spam", "   ")
		})
}

// Only the caller's own hidden messages come back, so the store must know who asks.
func TestListMessagesSaysWhoAsks(t *testing.T) {
	st := &store{access: open}
	if _, err := New(st, codec(t), limiter{}).ListMessages(t.Context(), bob, "c", "", nil); err != nil || st.query.ViewerID != bobID {
		t.Fatalf("%v %+v", err, st.query)
	}
}

func TestListMembersHidesWhoChoseIt(t *testing.T) {
	for _, tc := range []struct {
		sub    subject.Subject
		member bool
		want   bool
	}{{anon, false, false}, {bob, false, false}, {bob, true, true}, {alice, false, true}} {
		st := &store{access: open, members: []domain.Member{{Role: "owner"}}}
		st.access.IsMember = tc.member
		if got, err := New(st, codec(t), limiter{}).ListMembers(t.Context(), tc.sub, "p"); err != nil || len(got) != 1 || st.inTeam != tc.want || st.viewerID != tc.sub.UserID {
			t.Fatalf("%+v: %v in team %t", tc, err, st.inTeam)
		}
	}
	refuse(t, []refusal{
		{name: "private project", sub: bob, st: store{access: hidden}, want: apperr.CodeNotFound},
		{name: "store", st: store{access: open, errs: failing("ListMembers")}, want: apperr.CodeInternal},
	}, func(s *Service, sub subject.Subject) error {
		_, err := s.ListMembers(t.Context(), sub, "p")
		return err
	})
}

func TestSetListed(t *testing.T) {
	set := func(s *Service, sub subject.Subject) error { return s.SetListed(t.Context(), sub, "p", false) }
	st := &store{access: open}
	if err := set(New(st, codec(t), limiter{}), bob); err != nil || len(st.calls) != 1 {
		t.Fatal(err)
	}
	refuse(t, []refusal{
		{name: "anonymous", sub: anon, want: apperr.CodeUnauthenticated},
		{name: "private project", sub: bob, st: store{access: hidden}, want: apperr.CodeNotFound},
		{name: "rate limited", sub: bob, st: store{access: open}, lim: limiter{scope: writeScope}, want: apperr.CodeRateLimited},
		{name: "not in the team", sub: bob, st: store{access: open, errs: map[string]error{"SetListed": domain.ErrNotFound}}, want: apperr.CodeNotFound},
	}, set)
}

func TestRemoveMember(t *testing.T) {
	remove := func(s *Service, sub subject.Subject) error { return s.RemoveMember(t.Context(), sub, "p", "bob") }
	for name, sub := range map[string]subject.Subject{"owner": alice, "oneself": bob} {
		st := &store{access: open, username: "bob"}
		if err := remove(New(st, codec(t), limiter{}), sub); err != nil || len(st.calls) != 1 {
			t.Fatalf("%s: %v", name, err)
		}
	}
	refuse(t, []refusal{
		{name: "anonymous", sub: anon, want: apperr.CodeUnauthenticated},
		{name: "private project", sub: bob, st: store{access: hidden}, want: apperr.CodeNotFound},
		{name: "someone else", sub: bob, st: store{access: open, username: "charlie"}, want: apperr.CodeForbidden},
		{name: "username", sub: bob, st: store{access: open, errs: failing("Username")}, want: apperr.CodeInternal},
		{name: "rate limited", sub: alice, st: store{access: open}, lim: limiter{scope: writeScope}, want: apperr.CodeRateLimited},
		{name: "not in the team", sub: alice, st: store{access: open, errs: map[string]error{"RemoveMember": domain.ErrNotFound}}, want: apperr.CodeNotFound},
	}, remove)
}

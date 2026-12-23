package transport

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/collab/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/collab/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

const (
	id      = "00000000-0000-7000-8000-0000000000a1"
	aliceID = "00000000-0000-7000-8000-0000000000b1"
	bobID   = "00000000-0000-7000-8000-0000000000b2"
)

var (
	alice = subject.Subject{UserID: aliceID, EmailVerified: true}
	bob   = subject.Subject{UserID: bobID, EmailVerified: true}
	// moderator is an outsider here: the role opens no project (AUTHORIZATION_MATRIX).
	moderator = subject.Subject{UserID: bobID, EmailVerified: true, Roles: []string{"moderator"}}
	unverif   = subject.Subject{UserID: bobID}
	anon      = subject.Subject{}
	when      = time.Date(2026, 12, 19, 10, 0, 0, 0, time.FixedZone("+01", 3600))
	resource  = uuid.MustParse(id)
)

// store answers every read with one scripted row and records the writes.
type store struct {
	visibility, kind, audience string
	member                     bool
	err                        error
	writes                     int
}

func (f *store) access() domain.ChannelAccess {
	return domain.ChannelAccess{
		ProjectAccess: domain.ProjectAccess{OwnerID: aliceID, Visibility: f.visibility, IsMember: f.member}, Kind: f.kind, Audience: f.audience,
	}
}

func (f *store) write() error { f.writes++; return f.err }

func (f *store) channel() domain.Channel {
	at := when
	return domain.Channel{ID: id, ProjectID: id, Kind: f.kind, Name: "Docs", Audience: f.audience, NeedID: id, NeedStatus: "open", CreatedAt: when, LastMessageAt: &at}
}

func (f *store) Project(context.Context, string, string) (domain.ProjectAccess, error) {
	return f.access().ProjectAccess, nil
}

func (f *store) Channel(context.Context, string, string) (domain.ChannelAccess, error) {
	return f.access(), nil
}

func (f *store) ListChannels(context.Context, string, bool, bool) ([]domain.Channel, error) {
	return []domain.Channel{f.channel(), {ID: id, ProjectID: id, Kind: "discussion", Audience: "members"}}, f.err
}

func (f *store) GetChannel(context.Context, string) (domain.Channel, error) { return f.channel(), nil }

func (f *store) CreateChannel(context.Context, domain.NewChannel) (string, error) {
	return id, f.write()
}

func (f *store) UpdateChannel(context.Context, string, domain.ChannelPatch) error { return f.write() }

func (f *store) ListMessages(_ context.Context, q domain.MessageQuery) ([]domain.Message, error) {
	m := domain.Message{ID: id, ChannelID: id, Body: "Bonjour", Role: "owner", CreatedAt: when, Author: domain.Person{ID: aliceID, Username: "alice", DisplayName: "Alice"}}
	plain := m
	plain.Role, plain.Hidden = "", true
	return []domain.Message{m, plain}[:min(2, q.Limit)], f.err
}

func (f *store) CreateMessage(context.Context, string, string, string) (string, error) {
	return id, f.write()
}

func (f *store) RemoveMessage(_ context.Context, _, _ string, authorize func(domain.MessageAccess) error) error {
	if err := authorize(domain.MessageAccess{ChannelAccess: f.access(), AuthorID: aliceID}); err != nil {
		return err
	}
	return f.write()
}

func (f *store) Message(context.Context, string, string) (domain.MessageAccess, error) {
	return domain.MessageAccess{ChannelAccess: f.access(), AuthorID: aliceID}, nil
}

func (f *store) ReportMessage(context.Context, domain.NewReport) error { return f.write() }

func (f *store) ListMembers(context.Context, string, string, bool) ([]domain.Member, error) {
	return []domain.Member{{Person: domain.Person{ID: aliceID, Username: "alice", DisplayName: "Alice"}, Role: "owner", Listed: true, JoinedAt: when}, {Person: domain.Person{Private: true}, Role: "owner", JoinedAt: when}}, f.err
}

func (f *store) SetListed(context.Context, string, string, bool) error { return f.write() }

func (f *store) RemoveMember(context.Context, string, string) error { return f.write() }

func (f *store) Username(context.Context, string) (string, error) { return "bob", nil }

type allow struct{}

func (allow) Hit(context.Context, string, string, int, time.Duration) (bool, time.Duration, error) {
	return true, 0, nil
}

type call struct {
	method, path, body string
	serve              func(*Handler, http.ResponseWriter, *http.Request)
}

var (
	listChannels = call{http.MethodGet, "/api/v1/projects/{projectId}/channels", "", func(h *Handler, w http.ResponseWriter, r *http.Request) { h.ListProjectChannels(w, r, resource) }}
	openChannel  = call{http.MethodPost, "/api/v1/projects/{projectId}/channels", `{"name":"Mobile","audience":"team"}`, func(h *Handler, w http.ResponseWriter, r *http.Request) { h.CreateProjectChannel(w, r, resource) }}
	update       = call{http.MethodPatch, "/api/v1/channels/{channelId}", `{"audience":"team"}`, func(h *Handler, w http.ResponseWriter, r *http.Request) { h.UpdateChannel(w, r, resource) }}
	write        = call{http.MethodPost, "/api/v1/channels/{channelId}/messages", `{"body":"Bonjour"}`, func(h *Handler, w http.ResponseWriter, r *http.Request) {
		h.CreateChannelMessage(w, r, resource, apigen.CreateChannelMessageParams{})
	}}
	remove      = call{http.MethodDelete, "/api/v1/channel-messages/{messageId}", "", func(h *Handler, w http.ResponseWriter, r *http.Request) { h.RemoveChannelMessage(w, r, resource) }}
	report      = call{http.MethodPost, "/api/v1/channel-messages/{messageId}/reports", `{"reason":"spam","comment":"Encore."}`, func(h *Handler, w http.ResponseWriter, r *http.Request) { h.ReportChannelMessage(w, r, resource) }}
	listMembers = call{http.MethodGet, "/api/v1/projects/{projectId}/members", "", func(h *Handler, w http.ResponseWriter, r *http.Request) { h.ListProjectMembers(w, r, resource) }}
	choose      = call{http.MethodPatch, "/api/v1/projects/{projectId}/members/me", `{"listed":false}`, func(h *Handler, w http.ResponseWriter, r *http.Request) { h.UpdateMyMembership(w, r, resource) }}
	expel       = call{http.MethodDelete, "/api/v1/projects/{projectId}/members/{username}", "", func(h *Handler, w http.ResponseWriter, r *http.Request) {
		h.RemoveProjectMember(w, r, resource, "carol")
	}}
)

func messages(p apigen.ListChannelMessagesParams) call {
	return call{http.MethodGet, "/api/v1/channels/{channelId}/messages", "", func(h *Handler, w http.ResponseWriter, r *http.Request) { h.ListChannelMessages(w, r, resource, p) }}
}

func send(t *testing.T, st *store, sub subject.Subject, c call, body string) *httptest.ResponseRecorder {
	t.Helper()
	codec, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequestWithContext(subject.With(t.Context(), sub), c.method, strings.ReplaceAll(c.path, "{projectId}", id), strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	c.serve(New(service.New(st, codec, allow{}), nil), rec, r)
	return rec
}

func public(kind, audience string) *store {
	return &store{visibility: "public", kind: kind, audience: audience}
}

func decode[T any](t *testing.T, rec *httptest.ResponseRecorder, want int) T {
	t.Helper()
	var v T
	if rec.Code != want {
		t.Fatalf("status %d, want %d: %s", rec.Code, want, rec.Body.String())
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
		t.Fatal(err)
	}
	return v
}

func TestReadsOnTheWire(t *testing.T) {
	channels := decode[apigen.ChannelList](t, send(t, public("need", "public"), bob, listChannels, ""), http.StatusOK).Items
	if len(channels) != 2 || channels[0].NeedId == nil || *channels[0].NeedStatus != "open" || !channels[0].CanWrite ||
		channels[0].LastMessageAt.Location() != time.UTC || channels[1].NeedId != nil || channels[1].LastMessageAt != nil {
		t.Fatalf("%+v", channels)
	}
	one := 1
	page := decode[apigen.ChannelMessagePage](t, send(t, public("custom", "members"), bob, messages(apigen.ListChannelMessagesParams{Limit: &one}), ""), http.StatusOK)
	if len(page.Items) != 1 || page.NextCursor == nil || *page.Items[0].AuthorRole != "owner" || page.Items[0].CreatedAt.Location() != time.UTC {
		t.Fatalf("%+v", page)
	}
	page = decode[apigen.ChannelMessagePage](t, send(t, public("custom", "members"), bob, messages(apigen.ListChannelMessagesParams{Cursor: page.NextCursor}), ""), http.StatusOK)
	if len(page.Items) != 2 || page.NextCursor != nil || page.Items[1].AuthorRole != nil || page.Items[0].Hidden != nil || !*page.Items[1].Hidden {
		t.Fatalf("%+v", page)
	}
	team := decode[apigen.ProjectMemberList](t, send(t, public("custom", "members"), anon, listMembers, ""), http.StatusOK).Items
	if len(team) != 2 || team[0].Member.Username != "alice" || team[0].Role != "owner" ||
		team[1].Member.Private == nil || !*team[1].Member.Private {
		t.Fatalf("%+v", team)
	}
}

func TestWritesOnTheWire(t *testing.T) {
	st := public("custom", "members")
	if c := decode[apigen.Channel](t, send(t, st, alice, openChannel, openChannel.body), http.StatusCreated); c.Audience != "members" || !c.CanWrite {
		t.Fatalf("%+v", c)
	}
	decode[apigen.Channel](t, send(t, st, alice, update, update.body), http.StatusOK)
	if m := decode[apigen.ChannelMessage](t, send(t, st, bob, write, write.body), http.StatusCreated); m.Body != "Bonjour" {
		t.Fatalf("%+v", m)
	}
	for _, c := range []call{remove, choose, expel} {
		if rec := send(t, st, alice, c, c.body); rec.Code != http.StatusNoContent || rec.Body.Len() != 0 {
			t.Fatalf("%s %s: %d", c.method, c.path, rec.Code)
		}
	}
	if st.writes != 6 {
		t.Fatalf("%d writes", st.writes)
	}
	for _, body := range []string{report.body, `{"reason":"other"}`} {
		if rec := send(t, st, unverif, report, body); rec.Code != http.StatusNoContent || rec.Body.Len() != 0 {
			t.Fatalf("report: %d", rec.Code)
		}
	}
	st.writes = 6
	// Nobody writes a field the contract does not name, the author included.
	for _, c := range []call{openChannel, update, write, choose, report} {
		if rec := send(t, st, alice, c, `{"author_id":"`+bobID+`"}`); rec.Code < 400 || rec.Code > 499 || st.writes != 6 {
			t.Fatalf("%s: %d", c.path, rec.Code)
		}
	}
}

func TestStoreFailuresAreNotDescribed(t *testing.T) {
	for _, c := range []call{listChannels, messages(apigen.ListChannelMessagesParams{}), listMembers} {
		st := public("custom", "members")
		st.err = errors.New("password in the connection string")
		if rec := send(t, st, alice, c, c.body); rec.Code != http.StatusInternalServerError || strings.Contains(rec.Body.String(), "password") {
			t.Fatalf("%s: %d %s", c.path, rec.Code, rec.Body.String())
		}
	}
}

type denial struct {
	name string
	sub  subject.Subject
	st   *store
	want int
}

// denied checks the refusals of one operation and that nothing was written.
func denied(t *testing.T, c call, cases []denial) {
	t.Helper()
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if rec := send(t, tc.st, tc.sub, c, c.body); rec.Code != tc.want || tc.st.writes != 0 {
				t.Fatalf("%s %s: %d, want %d; %d writes", c.method, c.path, rec.Code, tc.want, tc.st.writes)
			}
		})
	}
}

func private() *store { return &store{visibility: "private", kind: "custom", audience: "public"} }

// Negative authz for POST /api/v1/projects/{projectId}/channels (owner only).
func TestAuthzCreateProjectChannelNonOwner(t *testing.T) {
	denied(t, openChannel, []denial{
		{"anonymous", anon, public("custom", "team"), http.StatusUnauthorized},
		{"unverified", unverif, public("custom", "team"), http.StatusForbidden},
		{"someone else", bob, public("custom", "team"), http.StatusForbidden},
		{"moderator", moderator, public("custom", "team"), http.StatusForbidden},
		{"private project", bob, private(), http.StatusNotFound},
	})
}

// Negative authz for POST /api/v1/channel-messages/{messageId}/reports (a member who can read it, not its author).
func TestAuthzReportChannelMessageAnonymous(t *testing.T) {
	denied(t, report, []denial{
		{"anonymous", anon, public("custom", "public"), http.StatusUnauthorized},
		{"its author", alice, public("custom", "public"), http.StatusForbidden},
		{"team channel", bob, public("custom", "team"), http.StatusNotFound},
		{"team channel, moderator", moderator, public("custom", "team"), http.StatusNotFound},
		{"private project", bob, private(), http.StatusNotFound},
	})
}

// Negative authz for PATCH /api/v1/channels/{channelId} (owner only).
func TestAuthzUpdateChannelNonOwner(t *testing.T) {
	denied(t, update, []denial{
		{"anonymous", anon, public("custom", "public"), http.StatusUnauthorized},
		{"someone else", bob, public("custom", "public"), http.StatusForbidden},
		{"team channel", bob, public("custom", "team"), http.StatusNotFound},
		{"private project", moderator, private(), http.StatusNotFound},
	})
}

// Negative authz for POST /api/v1/channels/{channelId}/messages (verified member who may read it).
func TestAuthzCreateChannelMessageAnonymous(t *testing.T) {
	denied(t, write, []denial{
		{"anonymous", anon, public("discussion", "public"), http.StatusUnauthorized},
		{"unverified", unverif, public("discussion", "public"), http.StatusForbidden},
		{"announcements", bob, public("announcements", "public"), http.StatusForbidden},
		{"team channel", moderator, public("custom", "team"), http.StatusNotFound},
		{"private project", bob, private(), http.StatusNotFound},
	})
}

// Negative authz for DELETE /api/v1/channel-messages/{messageId} (author or project owner).
func TestAuthzRemoveChannelMessageNonAuthor(t *testing.T) {
	denied(t, remove, []denial{
		{"anonymous", anon, public("discussion", "public"), http.StatusUnauthorized},
		{"someone else", bob, public("discussion", "public"), http.StatusForbidden},
		{"moderator", moderator, public("discussion", "public"), http.StatusForbidden},
		{"team channel", bob, public("custom", "team"), http.StatusNotFound},
	})
}

// Negative authz for PATCH /api/v1/projects/{projectId}/members/me (the member only).
func TestAuthzUpdateMyMembershipAnonymous(t *testing.T) {
	denied(t, choose, []denial{
		{"anonymous", anon, public("custom", "team"), http.StatusUnauthorized},
		{"private project", bob, private(), http.StatusNotFound},
	})
}

// Negative authz for DELETE /api/v1/projects/{projectId}/members/{username} (owner, or oneself).
func TestAuthzRemoveProjectMemberNonOwner(t *testing.T) {
	denied(t, expel, []denial{
		{"anonymous", anon, public("custom", "team"), http.StatusUnauthorized},
		{"someone else", bob, public("custom", "team"), http.StatusForbidden},
		{"private project", bob, private(), http.StatusNotFound},
	})
}

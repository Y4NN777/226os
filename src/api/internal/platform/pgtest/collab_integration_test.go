//go:build integration

package pgtest

import (
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"

	builddomain "github.com/Y4NN777/Tiseo/src/api/internal/build/domain"
	buildrepository "github.com/Y4NN777/Tiseo/src/api/internal/build/repository"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
)

// US-COLLAB-001 (ADR-0017) on the production router over a migrated database: default channels, the
// audience rule for every kind of caller, joining through an accepted application, and what a member
// keeps private.

func (s *s2Stack) channels(t *testing.T, m *member, project apigen.Project) map[apigen.ChannelKind]apigen.Channel {
	t.Helper()
	rec := s.read(t, m, "/api/v1/projects/"+project.Id.String()+"/channels")
	if rec.Code != http.StatusOK {
		t.Fatalf("channels %d %s", rec.Code, rec.Body.String())
	}
	out := map[apigen.ChannelKind]apigen.Channel{}
	for _, c := range decodeAs[apigen.ChannelList](t, rec).Items {
		out[c.Kind] = c
	}
	return out
}

func kinds(m map[apigen.ChannelKind]apigen.Channel) string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, string(k))
	}
	slices.Sort(out)
	return strings.Join(out, " ")
}

func (s *s2Stack) post(t *testing.T, m *member, channel apigen.Channel, text string) *httptest.ResponseRecorder {
	t.Helper()
	return s.write(t, m, http.MethodPost, "/api/v1/channels/"+channel.Id.String()+"/messages", `{"body":"`+text+`"}`, nil)
}

func status(t *testing.T, what string, rec *httptest.ResponseRecorder, want int) {
	t.Helper()
	if rec.Code != want {
		t.Fatalf("%s: %d, want %d: %s", what, rec.Code, want, rec.Body.String())
	}
}

func TestCollabChannelsFollowTheirAudience(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob, carol := s.signIn(t, "col-alice", true, 201), s.signIn(t, "col-bob", true, 202), s.signIn(t, "col-carol", true, 203)
	p := s.createProject(t, &alice, "https://github.com/alice/channels", "public")
	n := s.need(t, &alice, p)

	// A new project and a new need come with their channels; each caller sees their own part.
	status(t, "open a team channel", s.write(t, &alice, http.MethodPost, "/api/v1/projects/"+p.Id.String()+"/channels", `{"name":"Mobile","audience":"team"}`, nil), http.StatusCreated)
	for who, tc := range map[string]struct {
		m    *member
		want string
	}{"visitor": {nil, "announcements"}, "carol": {&carol, "announcements discussion need"}, "alice": {&alice, "announcements custom discussion need"}} {
		if got := kinds(s.channels(t, tc.m, p)); got != tc.want {
			t.Fatalf("%s sees %q, want %q", who, got, tc.want)
		}
	}
	all := s.channels(t, &alice, p)

	// Joining opens the team channel, and nothing else opens it.
	status(t, "carol reads the team channel", s.read(t, &carol, "/api/v1/channels/"+all["custom"].Id.String()+"/messages"), http.StatusNotFound)
	status(t, "carol writes in it", s.post(t, &carol, all["custom"], "x"), http.StatusNotFound)
	app := decodeAs[apigen.Application](t, s.apply(t, &bob, n, nil))
	status(t, "bob before the decision", s.post(t, &bob, all["custom"], "x"), http.StatusNotFound)
	status(t, "accept", s.decide(t, &alice, app.Id.String(), "accepted"), http.StatusOK)
	status(t, "bob in the team", s.post(t, &bob, all["custom"], "Bonjour"), http.StatusCreated)

	// Announcements are written by the owner and read by everyone; a visitor writes nowhere.
	status(t, "bob announces", s.post(t, &bob, all["announcements"], "x"), http.StatusForbidden)
	status(t, "alice announces", s.post(t, &alice, all["announcements"], "Ouvert"), http.StatusCreated)
	status(t, "a visitor writes", s.post(t, nil, all["announcements"], "x"), http.StatusUnauthorized)
	page := decodeAs[apigen.ChannelMessagePage](t, s.read(t, nil, "/api/v1/channels/"+all["announcements"].Id.String()+"/messages"))
	if len(page.Items) != 1 || page.Items[0].Body != "Ouvert" || *page.Items[0].AuthorRole != "owner" {
		t.Fatalf("announcements %+v", page)
	}

	// The owner narrows the discussion: carol loses it, and cannot tell it exists.
	status(t, "carol discusses", s.post(t, &carol, all["discussion"], "Une idée"), http.StatusCreated)
	status(t, "carol changes the audience", s.write(t, &carol, http.MethodPatch, "/api/v1/channels/"+all["discussion"].Id.String(), `{"audience":"public"}`, nil), http.StatusForbidden)
	status(t, "alice narrows", s.write(t, &alice, http.MethodPatch, "/api/v1/channels/"+all["discussion"].Id.String(), `{"audience":"team"}`, nil), http.StatusOK)
	status(t, "carol reads it", s.read(t, &carol, "/api/v1/channels/"+all["discussion"].Id.String()+"/messages"), http.StatusNotFound)

	// A project turned private closes everything to everyone but its owner.
	status(t, "private", s.write(t, &alice, http.MethodPatch, "/api/v1/projects/"+p.Id.String(), `{"visibility":"private"}`, nil), http.StatusOK)
	for _, m := range []*member{nil, &bob, &carol} {
		status(t, "channels of a private project", s.read(t, m, "/api/v1/projects/"+p.Id.String()+"/channels"), http.StatusNotFound)
		status(t, "its announcements", s.read(t, m, "/api/v1/channels/"+all["announcements"].Id.String()+"/messages"), http.StatusNotFound)
		status(t, "its team", s.read(t, m, "/api/v1/projects/"+p.Id.String()+"/members"), http.StatusNotFound)
	}
}

func TestCollabMessagesBelongToTheirAuthor(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob, carol := s.signIn(t, "msg-alice", true, 204), s.signIn(t, "msg-bob", true, 205), s.signIn(t, "msg-carol", true, 206)
	p := s.createProject(t, &alice, "https://github.com/alice/messages", "public")
	talk := s.channels(t, &alice, p)["discussion"]
	send := func(m *member, text string) string {
		rec := s.post(t, m, talk, text)
		status(t, "send", rec, http.StatusCreated)
		return "/api/v1/channel-messages/" + decodeAs[apigen.ChannelMessage](t, rec).Id.String()
	}
	mine, other := send(&bob, "secret-de-bob"), send(&bob, "encore")

	status(t, "carol removes bob's", s.write(t, &carol, http.MethodDelete, mine, "", nil), http.StatusForbidden)
	status(t, "bob removes his", s.write(t, &bob, http.MethodDelete, mine, "", nil), http.StatusNoContent)
	status(t, "twice", s.write(t, &bob, http.MethodDelete, mine, "", nil), http.StatusNotFound)
	status(t, "the owner removes the other", s.write(t, &alice, http.MethodDelete, other, "", nil), http.StatusNoContent)
	if page := decodeAs[apigen.ChannelMessagePage](t, s.read(t, &bob, "/api/v1/channels/"+talk.Id.String()+"/messages")); len(page.Items) != 0 {
		t.Fatalf("removed messages are still read: %+v", page)
	}
	// Taking a message back erases its text; the one the owner removed is kept for moderation.
	var kept, erased int
	if err := s.conn.QueryRow(t.Context(), `SELECT count(*) FILTER (WHERE body_md IS NOT NULL), count(*) FILTER (WHERE body_md IS NULL) FROM channel_messages`).Scan(&kept, &erased); err != nil {
		t.Fatal(err)
	}
	if kept != 1 || erased != 1 {
		t.Fatalf("kept %d, erased %d", kept, erased)
	}
	// The pages walk every message once, newest first.
	for _, text := range []string{"un", "deux", "trois"} {
		send(&bob, text)
	}
	var seen []string
	for path, next := "/api/v1/channels/"+talk.Id.String()+"/messages?limit=2", ""; ; {
		page := decodeAs[apigen.ChannelMessagePage](t, s.read(t, &bob, path+next))
		for _, m := range page.Items {
			seen = append(seen, m.Body)
		}
		if page.NextCursor == nil {
			break
		}
		next = "&cursor=" + *page.NextCursor
	}
	if strings.Join(seen, " ") != "trois deux un" {
		t.Fatalf("pages %v", seen)
	}
}

func TestCollabMembersChooseToBeListed(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob, carol := s.signIn(t, "team-alice", true, 207), s.signIn(t, "team-bob", true, 208), s.signIn(t, "team-carol", true, 209)
	p := s.createProject(t, &alice, "https://github.com/alice/team", "public")
	app := decodeAs[apigen.Application](t, s.apply(t, &bob, s.need(t, &alice, p), nil))
	status(t, "accept", s.decide(t, &alice, app.Id.String(), "accepted"), http.StatusOK)
	team := "/api/v1/projects/" + p.Id.String() + "/members"
	size := func(m *member) int { return len(decodeAs[apigen.ProjectMemberList](t, s.read(t, m, team)).Items) }
	if size(nil) != 2 || size(&alice) != 2 {
		t.Fatal("bob is not in the team")
	}
	talk := s.channels(t, &alice, p)["discussion"]
	status(t, "bob talks", s.post(t, &bob, talk, "Bonjour"), http.StatusCreated)
	role := func(m *member) *apigen.TeamRole {
		return decodeAs[apigen.ChannelMessagePage](t, s.read(t, m, "/api/v1/channels/"+talk.Id.String()+"/messages")).Items[0].AuthorRole
	}
	if role(&carol) == nil {
		t.Fatal("carol does not see bob's role")
	}

	// Unlisted, bob disappears from the team and from his own byline, except for the team.
	status(t, "carol has no choice to make", s.write(t, &carol, http.MethodPatch, team+"/me", `{"listed":false}`, nil), http.StatusNotFound)
	status(t, "bob hides", s.write(t, &bob, http.MethodPatch, team+"/me", `{"listed":false}`, nil), http.StatusNoContent)
	if size(nil) != 1 || size(&carol) != 1 || size(&bob) != 2 || size(&alice) != 2 {
		t.Fatalf("visitor %d, carol %d, bob %d, alice %d", size(nil), size(&carol), size(&bob), size(&alice))
	}
	if role(&carol) != nil || role(&alice) == nil {
		t.Fatal("the role of an unlisted member leaks, or the team lost it")
	}

	var name string
	if err := s.conn.QueryRow(t.Context(), `SELECT username FROM profiles WHERE user_id = (SELECT user_id FROM project_members)`).Scan(&name); err != nil {
		t.Fatal(err)
	}
	status(t, "carol removes bob", s.write(t, &carol, http.MethodDelete, team+"/"+name, "", nil), http.StatusForbidden)
	status(t, "bob leaves", s.write(t, &bob, http.MethodDelete, team+"/"+name, "", nil), http.StatusNoContent)
	status(t, "alice removes bob again", s.write(t, &alice, http.MethodDelete, team+"/"+name, "", nil), http.StatusNotFound)
	if size(&alice) != 1 {
		t.Fatal("bob is still in the team")
	}
}

// The faces on a project card (Project.team): listed by their own choice, with a profile the caller may open, never an
// account that is leaving. The count follows the same rule, so it never gives a hidden member away.
func TestProjectCardTeam(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice := s.signIn(t, "card-alice", true, 121)
	viewer := s.signIn(t, "card-viewer", true, 122)
	p := s.createProject(t, &alice, "https://github.com/alice/card", "public")
	path := "/api/v1/projects/" + p.Id.String()
	people := map[string]member{}
	for i, name := range []string{"card-one", "card-members", "card-private", "card-hidden", "card-leaving", "card-two", "card-three", "card-four"} {
		m := s.signIn(t, name, true, 123+i)
		people[name] = m
		if _, err := s.conn.Exec(t.Context(), `INSERT INTO project_members (project_id, user_id, listed, joined_at) VALUES ($1, $2, $3, now() + $4 * interval '1 minute')`,
			p.Id.String(), m.id, name != "card-hidden", i); err != nil {
			t.Fatal(err)
		}
	}
	for _, sql := range []string{
		`UPDATE profiles SET profile_visibility = 'members' WHERE username = 'card-members'`,
		`UPDATE profiles SET profile_visibility = 'private' WHERE username = 'card-private'`,
		`UPDATE users SET status = 'closing', erase_after = now() + interval '1 day' WHERE email = 'card-leaving@example.com'`,
	} {
		if _, err := s.conn.Exec(t.Context(), sql); err != nil {
			t.Fatal(err)
		}
	}
	private, hidden := people["card-private"], people["card-hidden"]
	for name, tc := range map[string]struct {
		who   *member
		team  string
		count int
	}{
		"anonymous":          {nil, "card-one card-two card-three", 4},
		"member":             {&viewer, "card-one card-members card-two", 5},
		"owner":              {&alice, "card-one card-members card-two", 5},
		"the private member": {&private, "card-one card-members card-private", 6},
		"the hidden member":  {&hidden, "card-one card-members card-two", 5}, // a card is what others see
	} {
		one := decodeAs[apigen.Project](t, s.read(t, tc.who, path))
		page := decodeAs[apigen.ProjectPage](t, s.read(t, tc.who, "/api/v1/projects?owner=card-alice"))
		for _, got := range []apigen.Project{one, page.Items[0]} {
			var names []string
			for _, r := range *got.Team {
				names = append(names, r.Username)
			}
			if strings.Join(names, " ") != tc.team || *got.TeamCount != tc.count || got.Summary == nil || *got.Summary == "" {
				t.Errorf("%s: team %v of %d, want %s of %d", name, names, *got.TeamCount, tc.team, tc.count)
			}
		}
	}
}

// A page of projects costs the same number of statements whatever its length: the teams come with one query. The plan
// of that query is logged as evidence.
func TestProjectListReadsTheTeamsOnce(t *testing.T) {
	ctx := t.Context()
	s := newBuildStack(t, &fakeGitHub{})
	alice := s.signIn(t, "plan-alice", true, 141)
	for _, step := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users (email) SELECT 'plan-' || g || '@example.org' FROM generate_series(1, 300) g`, nil},
		{`INSERT INTO profiles (user_id, username, display_name) SELECT id, split_part(email, '@', 1), 'P' FROM users WHERE email LIKE 'plan-%@example.org'`, nil},
		{`INSERT INTO projects (owner_id, name, summary, language, github_url) SELECT $1, 'P' || g, 'S', 'fr', 'https://github.com/plan/p' || g FROM generate_series(1, 200) g`, []any{alice.id}},
		{`INSERT INTO project_members (project_id, user_id) SELECT p.id, u.id FROM projects p CROSS JOIN (SELECT id FROM users WHERE email LIKE 'plan-%@example.org' ORDER BY id LIMIT 15) u`, nil},
		{`ANALYZE`, nil},
	} {
		if _, err := s.conn.Exec(ctx, step.sql, step.args...); err != nil {
			t.Fatalf("%v: %s", err, step.sql)
		}
	}
	rec := &recordingDB{db: s.pool}
	repo := buildrepository.New(beginRecorder{rec, s.pool})
	counts := map[int]int{}
	for _, limit := range []int{2, 51} {
		rec.reset()
		list, err := repo.ListProjects(ctx, builddomain.ProjectQuery{Sort: builddomain.SortUpdated, Limit: limit})
		if err != nil || len(list) != limit || len(list[0].Team) != 3 || list[0].TeamCount != 15 {
			t.Fatalf("limit %d: %d projects, %v", limit, len(list), err)
		}
		counts[limit] = len(rec.calls)
	}
	if counts[2] != counts[51] {
		t.Fatalf("statements by page length %v", counts)
	}
	last := rec.calls[len(rec.calls)-1]
	if !strings.Contains(last.sql, "ListMembers") {
		t.Fatalf("last statement %s", last.sql)
	}
	rows, err := s.conn.Query(ctx, "EXPLAIN (ANALYZE, BUFFERS) "+last.sql, last.args...)
	if err != nil {
		t.Fatal(err)
	}
	plan, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("teams of 51 projects, %d statements a page:\n%s", counts[51], strings.Join(plan, "\n"))
}

//go:build integration

package pgtest

import (
	"net/http"
	"strings"
	"testing"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
)

// Following a project or a person (issue #410), through the router.

const followsPath = "/api/v1/me/follows"

func (s *s2Stack) follow(t *testing.T, m *member, path string) int {
	t.Helper()
	return s.write(t, m, http.MethodPut, path+"/follow", "", nil).Code
}

func (s *s2Stack) unfollow(t *testing.T, m *member, path string) int {
	t.Helper()
	return s.write(t, m, http.MethodDelete, path+"/follow", "", nil).Code
}

func (s *s2Stack) follows(t *testing.T, m *member, query string) apigen.FollowPage {
	t.Helper()
	rec := s.read(t, m, followsPath+query)
	status(t, "follows", rec, http.StatusOK)
	return decodeAs[apigen.FollowPage](t, rec)
}

func (s *s2Stack) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := s.pool.Exec(t.Context(), sql, args...); err != nil {
		t.Fatal(err)
	}
}

func TestFollowAndStop(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob, carol := s.signIn(t, "fo-alice", true, 1), s.signIn(t, "fo-bob", false, 2), s.signIn(t, "fo-carol", true, 3)
	id := s.createProject(t, &alice, "https://github.com/alice/fo", "public").Id.String()
	project, person := "/api/v1/projects/"+id, "/api/v1/profiles/fo-alice"
	state := func(m *member, path string) apigen.FollowState {
		t.Helper()
		rec := s.read(t, m, path+"/follow")
		status(t, "state", rec, http.StatusOK)
		return decodeAs[apigen.FollowState](t, rec)
	}
	if got := state(&bob, project); got.Following || got.Followers == nil || *got.Followers != 0 {
		t.Fatalf("before: %+v", got)
	}
	// An unverified member may follow: it publishes nothing. Twice is once.
	for range 2 {
		if a, b := s.follow(t, &bob, project), s.follow(t, &bob, person); a != http.StatusNoContent || b != http.StatusNoContent {
			t.Fatalf("follow: %d %d", a, b)
		}
	}
	if got := s.follow(t, &carol, project); got != http.StatusNoContent {
		t.Fatalf("carol: %d", got)
	}
	if got := state(&bob, project); !got.Following || *got.Followers != 2 {
		t.Fatalf("project: %+v", got)
	}
	// There is no number for a person: it would tell them that somebody does.
	if got := state(&bob, person); !got.Following || got.Followers != nil {
		t.Fatalf("person: %+v", got)
	}
	if got := state(&alice, person); got.Following || got.Followers != nil {
		t.Fatalf("alice on herself: %+v", got)
	}
	// A suspended account no longer counts.
	s.exec(t, `UPDATE users SET status = 'suspended' WHERE id = $1`, carol.id)
	if got := state(&bob, project); *got.Followers != 1 {
		t.Fatalf("with a suspended follower: %d", *got.Followers)
	}

	page := s.follows(t, &bob, "")
	if len(page.Items) != 2 || page.NextCursor != nil {
		t.Fatalf("%+v", page)
	}
	// Latest first: the person, then the project.
	who, what := page.Items[0], page.Items[1]
	if who.Kind != "person" || who.Person == nil || who.Person.Username != "fo-alice" || who.Project != nil ||
		what.Kind != "project" || what.Project == nil || what.Project.Id.String() != id || what.Project.Summary == "" || what.Person != nil {
		t.Fatalf("%+v %+v", who, what)
	}
	if got := s.follows(t, &bob, "?kind=project"); len(got.Items) != 1 || got.Items[0].Kind != "project" {
		t.Fatalf("projects only: %+v", got)
	}
	first := s.follows(t, &bob, "?limit=1")
	if len(first.Items) != 1 || first.NextCursor == nil {
		t.Fatalf("first page: %+v", first)
	}
	if got := s.follows(t, &bob, "?limit=1&cursor="+*first.NextCursor); len(got.Items) != 1 || got.Items[0].Kind != "project" || got.NextCursor != nil {
		t.Fatalf("second page: %+v", got)
	}
	status(t, "cursor of another list", s.read(t, &bob, followsPath+"?kind=person&cursor="+*first.NextCursor), http.StatusBadRequest)

	for range 2 {
		if a, b := s.unfollow(t, &bob, project), s.unfollow(t, &bob, person); a != http.StatusNoContent || b != http.StatusNoContent {
			t.Fatalf("unfollow: %d %d", a, b)
		}
	}
	if got := s.follows(t, &bob, ""); len(got.Items) != 0 {
		t.Fatalf("after: %+v", got)
	}
}

func TestFollowRefusals(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "fr-alice", true, 11), s.signIn(t, "fr-bob", true, 12)
	hidden := s.signIn(t, "fr-hidden", true, 13)
	s.exec(t, `UPDATE profiles SET profile_visibility = 'private' WHERE user_id = $1`, hidden.id)
	s.signIn(t, "fr-demo", true, 14)
	s.exec(t, `UPDATE users SET provenance = 'demo' WHERE id = (SELECT user_id FROM profiles WHERE username = 'fr-demo')`)
	public := "/api/v1/projects/" + s.createProject(t, &alice, "https://github.com/alice/fr", "public").Id.String()
	private := "/api/v1/projects/" + s.createProject(t, &alice, "https://github.com/alice/fr-secret", "private").Id.String()
	const people = "/api/v1/profiles/"
	for name, tc := range map[string]struct {
		m    *member
		path string
		want int
	}{
		"anonymous, project":      {nil, public, http.StatusUnauthorized},
		"anonymous, person":       {nil, people + "fr-alice", http.StatusUnauthorized},
		"own project":             {&alice, public, http.StatusForbidden},
		"own private project":     {&alice, private, http.StatusForbidden},
		"oneself":                 {&bob, people + "fr-bob", http.StatusForbidden},
		"oneself, private":        {&hidden, people + "fr-hidden", http.StatusForbidden},
		"private project":         {&bob, private, http.StatusNotFound},
		"unknown project":         {&bob, "/api/v1/projects/" + idp + "0000000000ff", http.StatusNotFound},
		"private profile":         {&bob, people + "fr-hidden", http.StatusNotFound},
		"demo account, elsewhere": {&bob, people + "fr-demo", http.StatusNotFound},
		"unknown person":          {&bob, people + "fr-nobody", http.StatusNotFound},
	} {
		if got := s.follow(t, tc.m, tc.path); got != tc.want {
			t.Errorf("%s: %d, want %d", name, got, tc.want)
		}
		if tc.want != http.StatusForbidden {
			if got := s.read(t, tc.m, tc.path+"/follow").Code; got != tc.want {
				t.Errorf("%s, state: %d, want %d", name, got, tc.want)
			}
		}
	}
	status(t, "anonymous list", s.read(t, nil, followsPath), http.StatusUnauthorized)
	status(t, "no CSRF token", s.write(t, &bob, http.MethodPut, public+"/follow", "", map[string]string{"X-CSRF-Token": "x"}), http.StatusForbidden)
	status(t, "unknown kind", s.read(t, &bob, followsPath+"?kind=team"), http.StatusUnprocessableEntity)
	// Stopping says the same thing about what is hidden and what does not exist.
	for _, path := range []string{private, people + "fr-hidden", people + "fr-nobody"} {
		if got := s.unfollow(t, &bob, path); got != http.StatusNoContent {
			t.Errorf("unfollow %s: %d", path, got)
		}
	}
	if got := s.unfollow(t, nil, public); got != http.StatusUnauthorized {
		t.Errorf("anonymous unfollow: %d", got)
	}
	var n int
	if err := s.pool.QueryRow(t.Context(), `SELECT count(*) FROM follows`).Scan(&n); err != nil || n != 0 {
		t.Fatalf("%d follows stored, %v", n, err)
	}
}

// What closes after it was followed leaves the list, and comes back with it.
func TestFollowsListOnlyWhatStillOpens(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "fc-alice", true, 21), s.signIn(t, "fc-bob", true, 22)
	id := s.createProject(t, &alice, "https://github.com/alice/fc", "public").Id.String()
	s.follow(t, &bob, "/api/v1/projects/"+id)
	s.follow(t, &bob, "/api/v1/profiles/fc-alice")
	for name, tc := range map[string]struct{ close, open, id string }{
		"private project":  {`UPDATE projects SET visibility = 'private' WHERE id = $1`, `UPDATE projects SET visibility = 'public' WHERE id = $1`, id},
		"hidden project":   {`UPDATE projects SET status = 'removed', removed_at = now() WHERE id = $1`, `UPDATE projects SET status = 'published', removed_at = NULL WHERE id = $1`, id},
		"private profile":  {`UPDATE profiles SET profile_visibility = 'private' WHERE user_id = $1`, `UPDATE profiles SET profile_visibility = 'members' WHERE user_id = $1`, alice.id},
		"suspended person": {`UPDATE users SET status = 'suspended' WHERE id = $1`, `UPDATE users SET status = 'active' WHERE id = $1`, alice.id},
		"demo person":      {`UPDATE users SET provenance = 'demo' WHERE id = $1`, `UPDATE users SET provenance = 'live' WHERE id = $1`, alice.id},
	} {
		s.exec(t, tc.close, tc.id)
		if got := s.follows(t, &bob, ""); len(got.Items) != 1 {
			t.Errorf("%s: %d left, want 1", name, len(got.Items))
		}
		s.exec(t, tc.open, tc.id)
		if got := s.follows(t, &bob, ""); len(got.Items) != 2 {
			t.Errorf("%s, open again: %d, want 2", name, len(got.Items))
		}
	}
}

// Who follows is told to nobody: not to the person, not in their file, not to a moderator.
func TestNobodyLearnsWhoFollows(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "fp-alice", true, 31), s.signIn(t, "fp-bob", true, 32)
	mod := s.moderator(t, "fp-mod", 33)
	id := s.createProject(t, &alice, "https://github.com/alice/fp", "public").Id.String()
	s.follow(t, &bob, "/api/v1/projects/"+id)
	s.follow(t, &bob, "/api/v1/profiles/fp-alice")
	for _, m := range []*member{&alice, &mod} {
		for _, path := range []string{"/api/v1/projects/" + id, "/api/v1/projects/" + id + "/follow", "/api/v1/profiles/fp-alice", "/api/v1/profiles/fp-alice/follow", followsPath, "/api/v1/me/export"} {
			rec := s.read(t, m, path)
			status(t, path, rec, http.StatusOK)
			if body := rec.Body.String(); strings.Contains(body, "fp-bob") || strings.Contains(body, bob.id) {
				t.Errorf("%s names the follower: %s", path, body)
			}
		}
	}
	// The follower's own file holds their follows, and does not name the person.
	body := s.read(t, &bob, "/api/v1/me/export").Body.String()
	if strings.Count(body, `"kind":"follow"`) != 2 || !strings.Contains(body, id) || strings.Contains(body, "fp-alice") || strings.Contains(body, alice.id) {
		t.Fatalf("export: %s", body)
	}
}

//go:build integration

package pgtest

import (
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
)

// The signature of a project follows the getProfile rule: whoever may not open the profile of its owner gets neither a
// name, nor a pseudonym, nor an identifier, on the list, the page, the team and the messages of the owner. The project
// itself stays readable, also while its owner is suspended.
func TestProjectOwnerFollowsTheProfile(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	olga := s.signIn(t, "own-olga", true, 151)
	bob := s.signIn(t, "own-bob", true, 152)
	first := s.createProject(t, &olga, "https://github.com/org/first", "public").Id.String()
	second := s.createProject(t, &olga, "https://github.com/org/second", "public").Id.String()
	if _, err := s.conn.Exec(t.Context(), `INSERT INTO project_members (project_id, user_id) VALUES ($1, $2)`, first, bob.id); err != nil {
		t.Fatal(err)
	}
	var channel string
	for _, c := range decodeAs[apigen.ChannelList](t, s.read(t, &olga, "/api/v1/projects/"+first+"/channels")).Items {
		if c.Kind == "announcements" {
			channel = "/api/v1/channels/" + c.Id.String() + "/messages"
		}
	}
	if rec := s.write(t, &olga, http.MethodPost, channel, `{"body":"Bienvenue"}`, nil); rec.Code != http.StatusCreated {
		t.Fatalf("announcement: %d %s", rec.Code, rec.Body.String())
	}

	paths := []string{"/api/v1/projects?limit=50", "/api/v1/projects/" + first, "/api/v1/projects/" + first + "/members", channel}
	check := func(name string, who *member, signed bool) {
		t.Helper()
		var refs []apigen.AuthorRef
		for _, path := range paths {
			rec := s.read(t, who, path)
			if rec.Code != http.StatusOK {
				t.Fatalf("%s %s: %d %s", name, path, rec.Code, rec.Body.String())
			}
			body := rec.Body.String()
			if !signed && (strings.Contains(body, "own-olga") || strings.Contains(body, olga.id)) {
				t.Errorf("%s: %s names the owner: %s", name, path, body)
			}
			if rec.Header().Get("Cache-Control") != "private, no-cache" {
				t.Errorf("%s: %s depends on the caller and may be cached", name, path)
			}
		}
		owned := 0
		for _, p := range decodeAs[apigen.ProjectPage](t, s.read(t, who, paths[0])).Items {
			if id := p.Id.String(); id == first || id == second {
				owned++
				refs = append(refs, p.Owner)
			}
		}
		if owned != 2 {
			t.Errorf("%s: %d projects of the owner listed, want 2", name, owned)
		}
		refs = append(refs, decodeAs[apigen.Project](t, s.read(t, who, paths[1])).Owner)
		team := decodeAs[apigen.ProjectMemberList](t, s.read(t, who, paths[2])).Items
		if len(team) != 2 || team[0].Role != "owner" || team[1].Member.Username != "own-bob" {
			t.Fatalf("%s: team %+v", name, team)
		}
		message := decodeAs[apigen.ChannelMessagePage](t, s.read(t, who, channel)).Items[0]
		if message.AuthorRole == nil || *message.AuthorRole != "owner" || message.Body != "Bienvenue" {
			t.Fatalf("%s: message %+v", name, message)
		}
		for _, ref := range append(refs, team[0].Member, message.Author) {
			hidden := ref.Private != nil && *ref.Private && ref.Id == uuid.Nil
			if hidden == signed || (signed && (ref.Username != "own-olga" || ref.Id.String() != olga.id)) {
				t.Errorf("%s: signed %+v, want signed=%t", name, ref, signed)
			}
		}
	}

	check("public, visitor", nil, true)
	s.setProfileVisibility(t, "own-olga", "members")
	check("members, visitor", nil, false)
	check("members, member", &bob, true)
	s.setProfileVisibility(t, "own-olga", "private")
	check("private, visitor", nil, false)
	check("private, somebody of the team", &bob, false)
	check("private, the owner", &olga, true)
	// The filter answers a hidden pseudonym as an unknown one.
	assertPage(t, s, &bob, "/api/v1/projects?owner=own-olga")
	assertPage(t, s, &bob, "/api/v1/projects?owner=private-account")

	s.setProfileVisibility(t, "own-olga", "public")
	s.suspend(t, "own-olga")
	check("suspended, visitor", nil, false)
	check("suspended, member", &bob, false)

	// An account that is leaving keeps the words of every deleted account.
	if _, err := s.conn.Exec(t.Context(), `UPDATE users SET status = 'closing', erase_after = now() + interval '1 day' WHERE id = $1`, olga.id); err != nil {
		t.Fatal(err)
	}
	if o := decodeAs[apigen.Project](t, s.read(t, &bob, paths[1])).Owner; o.Deleted == nil || !*o.Deleted || o.Private != nil {
		t.Errorf("closing: %+v", o)
	}
}

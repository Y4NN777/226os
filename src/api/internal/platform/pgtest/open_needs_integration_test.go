//go:build integration

package pgtest

import (
	"net/http"
	"strings"
	"testing"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
)

// openNeeds is what the tests read of a page of listOpenNeeds.
type openNeeds struct {
	Items []struct {
		Need    apigen.ContributionNeed `json:"need"`
		Project struct {
			ID      string  `json:"id"`
			Name    string  `json:"name"`
			Country *string `json:"country_code"`
			Cover   *struct {
				Variant int `json:"variant"`
			} `json:"cover"`
		} `json:"project"`
	} `json:"items"`
	NextCursor *string `json:"next_cursor"`
}

func (p openNeeds) titles() string {
	out := make([]string, len(p.Items))
	for i, it := range p.Items {
		out[i] = it.Need.Title
	}
	return strings.Join(out, " ")
}

// The open needs of every public project, newest first (#409). One of a private or removed project is listed for
// nobody, its owner included, and neither is one that is no longer open.
func TestOpenNeedsOfAllPublicProjects(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice := s.signIn(t, "open-alice", true, 141)
	bob := s.signIn(t, "open-bob", true, 142)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := s.conn.Exec(t.Context(), sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`UPDATE contribution_needs SET status = 'closed', closed_at = now()`) // what the seed left open
	add := func(p apigen.Project, body string) apigen.ContributionNeed {
		t.Helper()
		rec := s.write(t, &alice, http.MethodPost, "/api/v1/projects/"+p.Id.String()+"/contribution-needs", body, nil)
		if rec.Code != http.StatusCreated {
			t.Fatalf("need %d %s", rec.Code, rec.Body)
		}
		return decodeAs[apigen.ContributionNeed](t, rec)
	}
	need := func(title, skill, more string) string {
		return `{"title":"` + title + `","description":"Une aide.","lang":"fr","skills":["` + skill + `"]` + more + `}`
	}
	pay := s.createProject(t, &alice, "https://github.com/alice/pay", "public")
	health := s.createProject(t, &alice, "https://github.com/alice/health", "public")
	secret := s.createProject(t, &alice, "https://github.com/alice/secret", "private")
	gone := s.createProject(t, &alice, "https://github.com/alice/gone", "public")
	exec(`UPDATE projects SET country_code = 'BF', cover_variant = 14, cover_family = 'data' WHERE id = $1`, pay.Id.String())
	exec(`UPDATE projects SET country_code = 'SN' WHERE id = $1`, health.Id.String())
	first := add(pay, need("premier", "go", `,"level":"advanced","time_commitment":"lt2"`))
	add(health, need("deuxieme", "postgresql", `,"level":"beginner","time_commitment":"2to5"`))
	add(pay, need("troisieme", "go", ""))
	add(secret, need("prive", "go", ""))
	add(gone, need("retire", "go", ""))
	filled := add(pay, need("pourvu", "go", ""))
	exec(`UPDATE projects SET status = 'removed', removed_at = now() WHERE id = $1`, gone.Id.String())
	exec(`UPDATE contribution_needs SET status = 'filled', closed_at = now() WHERE id = $1`, filled.Id.String())

	const path = "/api/v1/contribution-needs"
	read := func(m *member, query string) openNeeds {
		t.Helper()
		rec := s.read(t, m, path+query)
		if rec.Code != http.StatusOK {
			t.Fatalf("GET %s%s: %d %s", path, query, rec.Code, rec.Body)
		}
		return decodeAs[openNeeds](t, rec)
	}
	for name, who := range map[string]*member{"anonymous": nil, "another member": &bob, "the owner": &alice} {
		if got := read(who, "").titles(); got != "troisieme deuxieme premier" {
			t.Errorf("%s: %q", name, got)
		}
	}
	for query, want := range map[string]string{
		"?skill=go":                 "troisieme premier",
		"?skill=absent":             "",
		"?country=SN":               "deuxieme",
		"?time=lt2":                 "premier",
		"?level=advanced":           "premier",
		"?level=beginner":           "deuxieme", // the level the database gives by default is not a level that was asked
		"?skill=go&country=SN":      "",
		"?skill=go&level=advanced":  "premier",
		"?time=2to5&level=beginner": "deuxieme",
	} {
		if got := read(nil, query).titles(); got != want {
			t.Errorf("%s: %q, want %q", query, got, want)
		}
	}

	// The project comes with its need; the cover only when its owner chose one.
	all := read(nil, "").Items
	if p := all[2].Project; p.ID != pay.Id.String() || p.Name != "Pay" || p.Country == nil || *p.Country != "BF" || p.Cover == nil || p.Cover.Variant != 14 {
		t.Errorf("project %+v", p)
	}
	if all[1].Project.Cover != nil || all[2].Need.Skills[0] != "go" || string(*all[2].Need.TimeCommitment) != "lt2" {
		t.Errorf("items %+v", all)
	}

	// A hidden skill is neither shown nor searchable.
	exec(`UPDATE tags SET status = 'hidden' WHERE slug = 'postgresql'`)
	if got := read(nil, "").Items[1].Need.Skills; len(got) != 0 || read(nil, "?skill=postgresql").titles() != "" {
		t.Errorf("hidden skill %v", got)
	}

	// Two needs of the same instant still page one after the other, and a cursor keeps its filters.
	exec(`UPDATE contribution_needs SET created_at = '2026-12-01T00:00:00Z' WHERE status = 'open'`)
	seen, query := map[string]bool{}, "?limit=1"
	for range 5 {
		page := read(nil, query)
		for _, it := range page.Items {
			if seen[it.Need.Title] {
				t.Fatalf("%s twice", it.Need.Title)
			}
			seen[it.Need.Title] = true
		}
		if page.NextCursor == nil {
			break
		}
		query = "?limit=1&cursor=" + *page.NextCursor
	}
	if len(seen) != 3 {
		t.Fatalf("pages gave %v", seen)
	}
	next := *read(nil, "?limit=1").NextCursor
	assertProblem(t, s.read(t, nil, path+"?limit=1&skill=go&cursor="+next), http.StatusBadRequest, "INVALID_CURSOR")

	// One's own application only.
	if rec := s.write(t, &bob, http.MethodPost, path+"/"+first.Id.String()+"/applications", `{"message":"Je peux aider."}`, nil); rec.Code != http.StatusCreated {
		t.Fatalf("application %d %s", rec.Code, rec.Body)
	}
	for name, tc := range map[string]struct {
		who  *member
		want bool
	}{"anonymous": {nil, false}, "applicant": {&bob, true}, "owner": {&alice, false}} {
		if got := read(tc.who, "?time=lt2").Items[0].Need.ViewerApplication; (got != nil) != tc.want {
			t.Errorf("%s: application %+v", name, got)
		}
	}
}

// member=true keeps the projects whose team the caller is in (#409): nobody can ask it about somebody else, and it opens
// no private project.
func TestListProjectsOfMyTeams(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice := s.signIn(t, "team-alice", true, 143)
	bob := s.signIn(t, "team-bob", true, 144)
	carol := s.signIn(t, "team-carol", true, 145)
	open := s.createProject(t, &alice, "https://github.com/alice/team", "public")
	secret := s.createProject(t, &alice, "https://github.com/alice/team-secret", "private")
	s.createProject(t, &alice, "https://github.com/alice/alone", "public")
	for _, p := range []apigen.Project{open, secret} {
		if _, err := s.conn.Exec(t.Context(), `INSERT INTO project_members (project_id, user_id, listed) VALUES ($1, $2, false)`, p.Id.String(), bob.id); err != nil {
			t.Fatal(err)
		}
	}
	for name, tc := range map[string]struct {
		who   *member
		query string
		want  string
	}{
		"the member, unlisted":      {&bob, "?member=true", open.Id.String()},
		"another member":            {&carol, "?member=true", ""},
		"the owner is not a member": {&alice, "?member=true", ""},
		"anonymous":                 {nil, "?member=true", ""},
		"with another filter":       {&bob, "?member=true&technology=absent", ""},
	} {
		page := decodeAs[apigen.ProjectPage](t, s.read(t, tc.who, "/api/v1/projects"+tc.query))
		want := 0
		if tc.want != "" {
			want = 1
		}
		if got := strings.Join(projectIDs(page), ","); got != tc.want || page.Total != want {
			t.Errorf("%s: %q of %d, want %q", name, got, page.Total, tc.want)
		}
	}
	if page := decodeAs[apigen.ProjectPage](t, s.read(t, &bob, "/api/v1/projects?owner=team-alice")); page.Total != 2 {
		t.Errorf("without the filter: %d projects", page.Total)
	}
}

//go:build integration

package pgtest

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Y4NN777/226os/src/api/internal/platform/apigen"
	"github.com/Y4NN777/226os/src/api/internal/platform/cover"
)

// coverText is a cover in one word: variant, then family.
func coverText(c *apigen.Cover) string {
	if c == nil {
		return "none"
	}
	got := cover.FromJSON(c)
	return fmt.Sprintf("%d %s", got.Variant, got.Family)
}

// badCovers are refused by the contract, wherever a cover is sent.
var badCovers = []string{
	`{"variant":-1}`, `{"variant":1000}`, `{"variant":1.5}`, `{"family":"data"}`, `{}`, `[]`, `"data"`,
	`{"variant":1,"family":"salmon"}`, `{"variant":1,"url":"https://evil.example/a.png"}`,
}

func TestSetupCover(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice := s.signIn(t, "cov-set", true, 185)
	for title, tc := range map[string]struct {
		cover any
		want  string
	}{"Une façon sans couverture": {nil, "none"}, "Une façon avec couverture": {map[string]any{"variant": 7, "family": "security"}, "7 security"}} {
		made := s.publishSetup(t, &alice, map[string]any{"title": title, "cover": tc.cover})
		if got := coverText(decodeAs[apigen.Setup](t, s.read(t, nil, setupsPath+"/"+made.Id.String())).Cover); got != tc.want {
			t.Errorf("%s: %s", title, got)
		}
		for _, item := range decodeAs[apigen.SetupPage](t, s.read(t, nil, setupsPath)).Items {
			if got := coverText(item.Cover); item.Id == made.Id && got != tc.want {
				t.Errorf("%s in the list: %s", title, got)
			}
		}
	}
	for _, bad := range badCovers {
		assertProblem(t, s.write(t, &alice, http.MethodPost, setupsPath, setupBody(t, map[string]any{"cover": json.RawMessage(bad)}), nil),
			http.StatusUnprocessableEntity, "VALIDATION_ERROR")
	}
}

func TestArticleCover(t *testing.T) {
	s := newS2Stack(t.Context(), t, nil)
	alice := s.signIn(t, "cov-art", true, 184)
	body := func(cover string) string { return strings.Replace(articleJSON("published", ""), "{", "{"+cover, 1) }
	for sent, want := range map[string]string{"": "none", `"cover":{"variant":0,"family":"agents"},`: "0 agents"} {
		rec := s.publish(t, &alice, body(sent), nil)
		status(t, "publish", rec, http.StatusCreated)
		id := decodeAs[apigen.Article](t, rec).Id
		if got := coverText(decodeAs[apigen.Article](t, s.read(t, nil, "/api/v1/learn/articles/"+id.String())).Cover); got != want {
			t.Errorf("page: %s, want %s", got, want)
		}
		for _, a := range decodeAs[apigen.ArticlePage](t, s.read(t, nil, "/api/v1/learn/articles")).Items {
			if got := coverText(a.Cover); a.Id == id && got != want {
				t.Errorf("list: %s, want %s", got, want)
			}
		}
	}
	for _, bad := range badCovers {
		assertProblem(t, s.publish(t, &alice, body(`"cover":`+bad+`,`), nil), http.StatusUnprocessableEntity, "VALIDATION_ERROR")
	}
}

func TestProjectCover(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob, mod := s.signIn(t, "cov-alice", true, 181), s.signIn(t, "cov-bob", true, 182), s.moderator(t, "cov-mod", 183)
	plain := s.createProject(t, &alice, "https://github.com/alice/plain", "public")
	if got := coverText(plain.Cover); got != "none" {
		t.Fatalf("without a choice: %s", got)
	}
	rec := s.write(t, &alice, http.MethodPost, "/api/v1/projects",
		projectBody("https://github.com/alice/chosen", "public", `"cover":{"variant":14,"family":"data"}`), nil)
	status(t, "create", rec, http.StatusCreated)
	chosen := decodeAs[apigen.Project](t, rec)
	path := "/api/v1/projects/" + chosen.Id.String()

	check := func(want string) {
		t.Helper()
		if got := coverText(decodeAs[apigen.Project](t, s.read(t, nil, path)).Cover); got != want {
			t.Errorf("page: %s, want %s", got, want)
		}
		for _, p := range decodeAs[apigen.ProjectPage](t, s.read(t, nil, "/api/v1/projects?owner=cov-alice")).Items {
			if got := coverText(p.Cover); p.Id == chosen.Id && got != want || p.Id == plain.Id && got != "none" {
				t.Errorf("list, %s: %s", p.Name, got)
			}
		}
	}
	check("14 data")
	status(t, "another field", s.write(t, &alice, http.MethodPatch, path, `{"stage":"active"}`, nil), http.StatusOK)
	check("14 data")
	// A new choice replaces the old one whole: the family does not stay behind.
	status(t, "replace", s.write(t, &alice, http.MethodPatch, path, `{"cover":{"variant":999}}`, nil), http.StatusOK)
	check("999 ")

	take := `{"cover":{"variant":1}}`
	status(t, "anonymous", s.write(t, nil, http.MethodPatch, path, take, nil), http.StatusUnauthorized)
	status(t, "another member", s.write(t, &bob, http.MethodPatch, path, take, nil), http.StatusForbidden)
	status(t, "a moderator", s.write(t, &mod, http.MethodPatch, path, take, nil), http.StatusForbidden)
	for _, bad := range badCovers {
		assertProblem(t, s.write(t, &alice, http.MethodPatch, path, `{"cover":`+bad+`}`, nil), http.StatusUnprocessableEntity, "VALIDATION_ERROR")
	}
	check("999 ")
	status(t, "back to no choice", s.write(t, &alice, http.MethodPatch, path, `{"cover":null}`, nil), http.StatusOK)
	check("none")
}

// The database holds the bounds of a chosen cover on the three kinds of content that have one, and the same families as
// the contract.
func TestCoverConstraints(t *testing.T) {
	conn := migratedDB(t.Context(), t)
	if _, err := conn.Exec(t.Context(), fixtureGraph); err != nil {
		t.Fatal(err)
	}
	for _, table := range []string{"projects", "learn_articles", "setups"} {
		var rows, chosen int
		if err := conn.QueryRow(t.Context(), `SELECT count(*), count(cover_variant) + count(cover_family) FROM `+table).Scan(&rows, &chosen); err != nil || rows == 0 || chosen != 0 {
			t.Fatalf("%s: %d rows, %d chosen covers before anybody chose, %v", table, rows, chosen, err)
		}
		for cover, accepted := range map[string]bool{
			"0, NULL": true, "999, NULL": true, "NULL, NULL": true, "-1, NULL": false, "1000, NULL": false,
			"3, 'salmon'": false, "3, ''": false, "NULL, 'data'": false,
		} {
			_, err := conn.Exec(t.Context(), fmt.Sprintf(`UPDATE %s SET (cover_variant, cover_family) = (SELECT v::smallint, f FROM (VALUES (%s)) AS c (v, f))`, table, cover))
			if accepted != (err == nil) || err != nil && !strings.Contains(err.Error(), table+"_cover_ck") {
				t.Errorf("%s (%s): %v", table, cover, err)
			}
		}
		for _, family := range []string{
			"payment", "messaging", "maps", "api", "security", "code", "agents", "field", "data", "blockchain", "devices", "infrastructure",
		} {
			if _, err := conn.Exec(t.Context(), `UPDATE `+table+` SET cover_variant = 3, cover_family = $1`, family); err != nil {
				t.Errorf("%s, %s: %v", table, family, err)
			}
		}
	}
}

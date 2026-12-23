//go:build integration

package pgtest

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
)

// cardHit is what the tests read of a hit: its tags and its cover, on top of its title.
type cardHit struct {
	Title string    `json:"title"`
	Tags  *[]string `json:"tags"`
	Cover *struct {
		Variant int     `json:"variant"`
		Family  *string `json:"family"`
	} `json:"cover"`
}

// A hit carries its first three active tags, in the order of the lists, and the cover its author chose (#406). A tag
// that a moderator hid never leaves the server, and the page of results costs one statement more, whatever its length.
func TestSearchHitsCarryTheirTagsAndCover(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 60*time.Second)
	defer cancel()
	e := newSearchEnv(ctx, t)
	u, p := sid(sUser), sid(sProvider)
	var tags, links []string
	for i, slug := range []string{"zz-delta", "zz-alpha", "zz-secret", "zz-gamma", "zz-beta"} {
		status := "active"
		if slug == "zz-secret" {
			status = "hidden"
		}
		tags = append(tags, fmt.Sprintf(`('%s', '%s', '%s', '%s', '%s')`, sid(800+i), slug, slug, status, u))
		links = append(links, fmt.Sprintf(`('%%[1]s', '%s')`, sid(800+i)))
	}
	all := strings.Join(links, ",")
	e.exec(ctx, t,
		`INSERT INTO tags (id, slug, label, status, created_by) VALUES `+strings.Join(tags, ","),
		fmt.Sprintf(`INSERT INTO questions (id, author_id, title, body_md, language) VALUES
		  ('%s', '%s', 'Girafe question', 'x', 'fr'), ('%s', '%s', 'Girafe sans étiquette', 'x', 'fr'),
		  ('%s', '%s', 'Girafe au secret', 'x', 'fr')`, sid(810), u, sid(811), u, sid(812), u),
		fmt.Sprintf(`INSERT INTO resources (id, provider_id, category_code, type, slug, name, summary, summary_language, created_by) VALUES
		  ('%s', '%s', 'mobile-money', 'api', 'girafe', 'Girafe API', 'x', 'fr', '%s')`, sid(820), p, u),
		fmt.Sprintf(`INSERT INTO projects (id, owner_id, name, summary, language, visibility, cover_variant, cover_family) VALUES
		  ('%s', '%s', 'Girafe projet', 'x', 'fr', 'public', 0, NULL)`, sid(830), u),
		fmt.Sprintf(`INSERT INTO learn_articles (id, author_id, kind, title, body_md, language, level, status, published_at, cover_variant, cover_family) VALUES
		  ('%s', '%s', 'article', 'Girafe article', 'x', 'fr', 'beginner', 'published', now(), 14, 'data')`, sid(840), u),
		fmt.Sprintf(`INSERT INTO question_tags VALUES `+all, sid(810)),
		fmt.Sprintf(`INSERT INTO question_tags VALUES ('%s', '%s')`, sid(812), sid(802)),
		fmt.Sprintf(`INSERT INTO resource_tags VALUES `+all, sid(820)),
		fmt.Sprintf(`INSERT INTO project_tags VALUES `+all, sid(830)),
		fmt.Sprintf(`INSERT INTO learn_article_tags VALUES `+all, sid(840)),
	)
	read := func(q string) (map[string]cardHit, int) {
		t.Helper()
		e.recorder.reset()
		_, rec := e.search(ctx, t, apigen.SearchParams{Q: q})
		if rec.Code != http.StatusOK || strings.Contains(rec.Body.String(), "zz-secret") {
			t.Fatalf("%d %s", rec.Code, rec.Body)
		}
		var body struct {
			Groups map[string]struct {
				Items []cardHit `json:"items"`
			} `json:"groups"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		hits := map[string]cardHit{}
		for _, g := range body.Groups {
			for _, h := range g.Items {
				hits[h.Title] = h
			}
		}
		return hits, len(e.recorder.calls)
	}
	hits, statements := read("girafe")
	if len(hits) != 6 {
		t.Fatalf("hits %+v", hits)
	}
	for title, want := range map[string]string{
		"Girafe question": "zz-alpha zz-beta zz-delta", "Girafe API": "zz-alpha zz-beta zz-delta",
		"Girafe projet": "zz-alpha zz-beta zz-delta", "Girafe article": "zz-alpha zz-beta zz-delta",
		"Girafe sans étiquette": "", "Girafe au secret": "",
	} {
		h := hits[title]
		if h.Tags == nil {
			t.Errorf("%s: no tags in the answer", title)
			continue
		}
		if got := strings.Join(*h.Tags, " "); got != want {
			t.Errorf("%s: tags %q, want %q", title, got, want)
		}
		if chosen := title == "Girafe projet" || title == "Girafe article"; (h.Cover != nil) != chosen {
			t.Errorf("%s: cover %+v", title, h.Cover)
		}
	}
	if c := hits["Girafe projet"].Cover; c != nil && (c.Variant != 0 || c.Family != nil) {
		t.Errorf("project cover %+v", c)
	}
	if c := hits["Girafe article"].Cover; c != nil && (c.Variant != 14 || c.Family == nil || *c.Family != "data") {
		t.Errorf("article cover %+v", c)
	}
	// Four groups: full text, then tag matches, then one statement for the tags and covers of the whole page.
	if statements != 9 {
		t.Errorf("%d statements for a page of %d hits, want 9", statements, len(hits))
	}
}

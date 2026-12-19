//go:build integration

package pgtest

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Y4NN777/226os/src/api/internal/platform/apigen"
)

// Full text never reads tags: content tagged « webhooks » whose text does not say the word is still found,
// after the text hits, with the same visibility rules and filters.
func TestSearchFindsContentByItsTag(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 60*time.Second)
	defer cancel()
	e := newSearchEnv(ctx, t)
	u, p, gp := sid(sUser), sid(sProvider), sid(sGoneProv)
	tag, hidden := sid(700), sid(701)
	e.exec(ctx, t,
		fmt.Sprintf(`INSERT INTO tags (id, slug, label, status, created_by) VALUES
		  ('%s', 'webhooks', 'Webhooks', 'active', '%s'), ('%s', 'masquee', 'Masquée', 'hidden', '%s')
		  ON CONFLICT (slug) DO UPDATE SET id = EXCLUDED.id, created_by = EXCLUDED.created_by`, tag, u, hidden, u),
		fmt.Sprintf(`INSERT INTO questions (id, author_id, title, body_md, language, country_code) VALUES
		  ('%s', '%s', 'Un webhook arrive deux fois', 'x', 'fr', 'CI'),
		  ('%s', '%s', 'Faut-il garder le corps brut ?', 'x', 'fr', 'CI'),
		  ('%s', '%s', 'Question retirée', 'x', 'fr', 'CI')`, sid(600), u, sid(601), u, sid(602), u),
		fmt.Sprintf(`UPDATE questions SET status = 'removed', removed_at = now() WHERE id = '%s'`, sid(602)),
		fmt.Sprintf(`INSERT INTO resources (id, provider_id, category_code, type, slug, name, summary, summary_language, created_by) VALUES
		  ('%s', '%s', 'mobile-money', 'api', 'tag-ok', 'API visible', 'x', 'fr', '%s'),
		  ('%s', '%s', 'mobile-money', 'api', 'tag-gone', 'API retirée', 'x', 'fr', '%s')`, sid(610), p, u, sid(611), gp, u),
		fmt.Sprintf(`INSERT INTO projects (id, owner_id, name, summary, language, visibility, country_code) VALUES
		  ('%s', '%s', 'Projet ouvert', 'x', 'fr', 'public', 'CI'),
		  ('%s', '%s', 'Projet privé', 'x', 'fr', 'private', 'CI')`, sid(620), u, sid(621), u),
		fmt.Sprintf(`INSERT INTO learn_articles (id, author_id, kind, title, body_md, language, level, status, published_at) VALUES
		  ('%s', '%s', 'article', 'Article en ligne', 'x', 'fr', 'beginner', 'published', now()),
		  ('%s', '%s', 'article', 'Brouillon', 'x', 'fr', 'beginner', 'draft', NULL)`, sid(630), u, sid(631), u),
		fmt.Sprintf(`INSERT INTO question_tags SELECT id, '%s' FROM questions WHERE id IN ('%s','%s','%s')`, tag, sid(600), sid(601), sid(602)),
		fmt.Sprintf(`INSERT INTO question_tags VALUES ('%s', '%s')`, sid(601), hidden),
		fmt.Sprintf(`INSERT INTO resource_tags VALUES ('%s', '%s'), ('%s', '%s')`, sid(610), tag, sid(611), tag),
		fmt.Sprintf(`INSERT INTO project_tags VALUES ('%s', '%s'), ('%s', '%s')`, sid(620), tag, sid(621), tag),
		fmt.Sprintf(`INSERT INTO learn_article_tags VALUES ('%s', '%s'), ('%s', '%s')`, sid(630), tag, sid(631), tag),
	)
	want := map[string][]string{"questions": {sid(600), sid(601)}, "resources": {sid(610)}, "projects": {sid(620)}, "learn": {sid(630)}}
	res, rec := e.search(ctx, t, apigen.SearchParams{Q: "webhook"})
	if rec.Code != http.StatusOK {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
	got := map[string][]string{
		"questions": ids(res.Groups.Questions), "resources": ids(res.Groups.Resources),
		"projects": ids(res.Groups.Projects), "learn": ids(res.Groups.Learn),
	}
	for group, w := range want {
		if !slices.Equal(got[group], w) {
			t.Errorf("%s = %v, want exactly %v (the text hit first; removed, private, draft and provider-removed rows never appear)", group, got[group], w)
		}
	}

	// Filters apply; a hidden tag, a negation and an unrelated word name nothing.
	gh := "GH"
	res, _ = e.search(ctx, t, apigen.SearchParams{Q: "webhook", Country: &gh})
	if len(res.Groups.Questions.Items) != 0 || len(res.Groups.Projects.Items) != 0 {
		t.Errorf("country GH: questions %v projects %v", ids(res.Groups.Questions), ids(res.Groups.Projects))
	}
	for _, q := range []string{"masquee", "-webhook", "signature"} {
		res, _ = e.search(ctx, t, apigen.SearchParams{Q: q})
		if n := len(res.Groups.Questions.Items); n != 0 {
			t.Errorf("%q matched %v", q, titlesOf(res.Groups.Questions))
		}
	}
}

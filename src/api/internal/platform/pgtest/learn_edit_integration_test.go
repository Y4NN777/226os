//go:build integration

package pgtest

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	solverepo "github.com/Y4NN777/Tiseo/src/api/internal/solve/repository"
)

const learnArticles = "/api/v1/learn/articles/"

// published creates an article of m and returns it with its address and its entity tag.
func (s *s2Stack) published(t *testing.T, m *member, status string) (article apigen.Article, path, tag string) {
	t.Helper()
	rec := s.publish(t, m, articleJSON(status, "payments"), nil)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create %d %s", rec.Code, rec.Body.String())
	}
	article = decodeAs[apigen.Article](t, rec)
	path = learnArticles + article.Id.String()
	read := s.read(t, m, path)
	if tag = read.Header().Get("ETag"); read.Code != http.StatusOK || tag == "" {
		t.Fatalf("read %d, ETag %q", read.Code, tag)
	}
	return article, path, tag
}

// US-LEARN-001: the author corrects an article with the checks of its creation, and two editions never overwrite
// each other.
func TestLearnAuthorEditsAnArticle(t *testing.T) {
	s := newS2Stack(t.Context(), t, nil)
	alice := s.signIn(t, "learn-edit-a", true, 51)
	created, path, tag := s.published(t, &alice, "published")

	rec := s.write(t, &alice, http.MethodPatch, path, `{"type":"experiment","title":"Mesurer Mobile Money","summary":"",
		"body_md":"# Mesure\r\n","tags":["mesure"],"cover":{"variant":14,"family":"data"}}`, map[string]string{"If-Match": tag})
	if rec.Code != http.StatusOK {
		t.Fatalf("edit %d %s", rec.Code, rec.Body.String())
	}
	got := decodeAs[apigen.Article](t, rec)
	if got.Type != "experiment" || got.Title != "Mesurer Mobile Money" || got.Summary != "" || got.BodyMd != "# Mesure\r\n" ||
		len(got.Tags) != 1 || got.Tags[0] != "mesure" || got.Cover == nil || got.Cover.Variant != 14 {
		t.Fatalf("edited %+v", got)
	}
	if !got.UpdatedAt.After(created.UpdatedAt) || !got.PublishedAt.Equal(*created.PublishedAt) || got.Lang != created.Lang || got.Level != created.Level {
		t.Fatalf("dates %v %v, lang %s, level %s", got.UpdatedAt, got.PublishedAt, got.Lang, got.Level)
	}
	next := rec.Header().Get("ETag")
	if next == "" || next == tag || s.read(t, nil, path).Header().Get("ETag") != next {
		t.Fatalf("ETag %q after %q", next, tag)
	}

	// The second of two editions made from the same reading is refused, and so is one that does not say what it read.
	assertProblem(t, s.write(t, &alice, http.MethodPatch, path, `{"title":"Autre titre"}`, map[string]string{"If-Match": tag}), http.StatusPreconditionFailed, "PRECONDITION_FAILED")
	assertProblem(t, s.write(t, &alice, http.MethodPatch, path, `{"title":"Autre titre"}`, nil), http.StatusPreconditionRequired, "PRECONDITION_REQUIRED")
	for name, body := range map[string]string{
		"nothing": `{}`, "blank title": `{"title":"      "}`, "short title": `{"title":"abc"}`, "no tag": `{"tags":[]}`,
		"unknown type": `{"type":"series"}`, "language": `{"lang":"en"}`, "status": `{"status":"draft"}`,
	} {
		if rec := s.write(t, &alice, http.MethodPatch, path, body, map[string]string{"If-Match": next}); rec.Code != http.StatusUnprocessableEntity && rec.Code != http.StatusBadRequest {
			t.Errorf("%s: %d %s", name, rec.Code, rec.Body.String())
		}
	}
	if after := decodeAs[apigen.Article](t, s.read(t, nil, path)); after.Title != got.Title || !after.UpdatedAt.Equal(got.UpdatedAt) {
		t.Fatalf("a refused edition wrote: %+v", after)
	}

	// No cover again, and nothing else moves.
	rec = s.write(t, &alice, http.MethodPatch, path, `{"cover":null}`, map[string]string{"If-Match": next})
	if last := decodeAs[apigen.Article](t, rec); rec.Code != http.StatusOK || last.Cover != nil || last.Title != got.Title || len(last.Tags) != 1 {
		t.Fatalf("cover %d %s", rec.Code, rec.Body.String())
	}
}

// Negative authz of PATCH and DELETE /learn/articles/{articleId}: only the author, and nobody learns more from it.
func TestLearnEditAndRemovalAuthorization(t *testing.T) {
	s := newS2Stack(t.Context(), t, nil)
	alice := s.signIn(t, "learn-own-a", true, 52)
	bob := s.signIn(t, "learn-own-b", true, 53)
	mod := s.moderator(t, "learn-own-mod", 54)
	unverified := s.signIn(t, "learn-own-u", false, 55)
	_, path, tag := s.published(t, &alice, "published")
	_, draft, draftTag := s.published(t, &unverified, "draft")
	match := map[string]string{"If-Match": tag}

	for _, method := range []string{http.MethodPatch, http.MethodDelete} {
		body := ""
		if method == http.MethodPatch {
			body = `{"title":"Titre d'un autre"}`
		}
		assertProblem(t, s.write(t, nil, method, path, body, match), http.StatusUnauthorized, "UNAUTHENTICATED")
		assertProblem(t, s.write(t, &alice, method, path, body, map[string]string{"If-Match": tag, "X-CSRF-Token": "wrong"}), http.StatusForbidden, "CSRF_FAILED")
		assertProblem(t, s.write(t, &unverified, method, draft, body, map[string]string{"If-Match": draftTag}), http.StatusForbidden, "EMAIL_NOT_VERIFIED")
		unknown := assertProblem(t, s.write(t, &bob, method, learnArticles+"019a0000-0000-7000-8000-00000000ffff", body, match), http.StatusNotFound, "NOT_FOUND")
		for _, m := range []*member{&bob, &mod} {
			for _, headers := range []map[string]string{match, {"If-Match": `"stale"`}} {
				if p := assertProblem(t, s.write(t, m, method, path, body, headers), http.StatusNotFound, "NOT_FOUND"); p["detail"] != unknown["detail"] {
					t.Fatalf("%s: %v, want the answer of an unknown article", method, p["detail"])
				}
			}
		}
	}
	if rec := s.read(t, nil, path); rec.Code != http.StatusOK || rec.Header().Get("ETag") != tag {
		t.Fatalf("a refused call wrote: %d %s", rec.Code, rec.Body.String())
	}
}

// What a moderator hid does not come back through its author, and a restore gives it back as it was.
func TestLearnHiddenArticleCannotBeEdited(t *testing.T) {
	s := newS2Stack(t.Context(), t, nil)
	alice := s.signIn(t, "learn-hid-a", true, 56)
	mod := s.moderator(t, "learn-hid-mod", 57)
	article, path, tag := s.published(t, &alice, "published")
	moderate := "/api/v1/moderation/article/" + article.Id.String()
	status(t, "hide", s.write(t, &mod, http.MethodPost, moderate+"/hide", `{"reason":"spam"}`, nil), http.StatusNoContent)

	match := map[string]string{"If-Match": tag}
	assertProblem(t, s.write(t, &alice, http.MethodPatch, path, `{"title":"Je reviens"}`, match), http.StatusNotFound, "NOT_FOUND")
	assertProblem(t, s.write(t, &alice, http.MethodDelete, path, "", nil), http.StatusNotFound, "NOT_FOUND")
	assertProblem(t, s.read(t, &alice, path), http.StatusNotFound, "NOT_FOUND")

	status(t, "restore", s.write(t, &mod, http.MethodPost, moderate+"/restore", `{"reason":"appel"}`, nil), http.StatusNoContent)
	if got := decodeAs[apigen.Article](t, s.read(t, nil, path)); got.Title != article.Title {
		t.Fatalf("restored %+v", got)
	}
}

// Removed by its author: gone for everybody, the question that linked it still opens, and no moderator brings it back.
func TestLearnAuthorRemovesAnArticle(t *testing.T) {
	s := newS2Stack(t.Context(), t, nil)
	alice := s.signIn(t, "learn-rm-a", true, 58)
	mod := s.moderator(t, "learn-rm-mod", 59)
	article, path, _ := s.published(t, &alice, "published")
	id := article.Id.String()
	const question = "019a0000-0000-7000-8000-0000000e0001"
	if _, err := s.conn.Exec(t.Context(), `INSERT INTO questions (id, author_id, title, body_md, language) VALUES ('`+question+`', '`+alice.id+`', 'Comment encaisser', 'Texte', 'fr');
		INSERT INTO content_relations (source_type, src_question_id, target_type, tgt_article_id, created_by) VALUES ('question', '`+question+`', 'article', '`+id+`', '`+alice.id+`');
		INSERT INTO content_relations (source_type, src_question_id, target_type, tgt_resource_id, created_by) VALUES ('question', '`+question+`', 'resource', '`+catAlpha+`', '`+alice.id+`')`); err != nil {
		t.Fatal(err)
	}
	related := func() []string {
		q, err := solverepo.New(s.pool).GetQuestion(t.Context(), question, "")
		if err != nil {
			t.Fatal(err)
		}
		titles := make([]string, len(q.Related))
		for i, l := range q.Related {
			titles[i] = l.Title
		}
		return titles
	}
	if got := related(); len(got) != 2 {
		t.Fatalf("links before the removal: %v", got)
	}

	status(t, "remove", s.write(t, &alice, http.MethodDelete, path, "", nil), http.StatusNoContent)
	for name, m := range map[string]*member{"anonymous": nil, "author": &alice, "moderator": &mod} {
		if rec := s.read(t, m, path); rec.Code != http.StatusNotFound {
			t.Errorf("%s still reads it: %d", name, rec.Code)
		}
	}
	for _, list := range []string{"/api/v1/learn/articles", "/api/v1/search?q=mobile"} {
		if rec := s.read(t, nil, list); rec.Code != http.StatusOK || strings.Contains(rec.Body.String(), id) {
			t.Errorf("%s: %d %s", list, rec.Code, rec.Body.String())
		}
	}
	if got := related(); !slices.Equal(got, []string{"Alpha Pay"}) {
		t.Fatalf("links after the removal: %v", got)
	}
	assertProblem(t, s.write(t, &alice, http.MethodDelete, path, "", nil), http.StatusNotFound, "NOT_FOUND")
	assertProblem(t, s.write(t, &mod, http.MethodPost, "/api/v1/moderation/article/"+id+"/restore", `{"reason":"erreur"}`, nil), http.StatusConflict, "STATE_CONFLICT")
	assertProblem(t, s.read(t, nil, path), http.StatusNotFound, "NOT_FOUND")
}

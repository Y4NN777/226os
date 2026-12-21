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

	"github.com/Y4NN777/Tiseo/src/api/internal/learn/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/learn/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cover"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

const (
	userID    = "00000000-0000-7000-8000-0000000000a1"
	articleID = "00000000-0000-7000-8000-0000000000b1"
	seriesID  = "00000000-0000-7000-8000-0000000000c1"
	lessonID  = "00000000-0000-7000-8000-0000000000c2"
	qID       = "00000000-0000-7000-8000-0000000000d1"
)

var when = time.Date(2026, 11, 13, 10, 0, 0, 0, time.FixedZone("x", 3600))

type fakeStore struct {
	articles []domain.ArticleSummary
	article  domain.Article
	series   []domain.SeriesSummary
	one      domain.Series
	err      error
	created  []domain.NewArticle
	patches  []domain.ArticlePatch
	removed  int
}

func (f *fakeStore) UpdateArticle(_ context.Context, _, author string, p domain.ArticlePatch, guard func(domain.Article) error) (domain.Article, error) {
	if author != f.article.Author.ID {
		return domain.Article{}, domain.ErrNotFound
	}
	if err := guard(f.article); err != nil {
		return domain.Article{}, err
	}
	f.patches = append(f.patches, p)
	return f.article, nil
}

func (f *fakeStore) RemoveArticle(_ context.Context, _, author string) error {
	if author != f.article.Author.ID {
		return domain.ErrNotFound
	}
	f.removed++
	return nil
}

func (f *fakeStore) ListArticles(context.Context, domain.ArticleQuery) ([]domain.ArticleSummary, error) {
	return f.articles, f.err
}

func (f *fakeStore) GetArticle(context.Context, string, string) (domain.Article, error) {
	return f.article, f.err
}

func (f *fakeStore) CreateArticle(_ context.Context, in domain.NewArticle) (string, error) {
	f.created = append(f.created, in)
	return articleID, f.err
}

func (f *fakeStore) ListSeries(context.Context, domain.SeriesQuery) ([]domain.SeriesSummary, error) {
	return f.series, f.err
}

func (f *fakeStore) GetSeries(context.Context, string) (domain.Series, error) { return f.one, f.err }

// The counts are the number of scripted rows, so the encoder is seen copying them.
func (f *fakeStore) CountArticles(context.Context, domain.ArticleQuery) (int, error) {
	return len(f.articles), nil
}

func (f *fakeStore) CountSeries(context.Context, domain.SeriesQuery) (int, error) {
	return len(f.series), nil
}

type allowAll struct{}

func (allowAll) Hit(context.Context, string, string, int, time.Duration) (bool, time.Duration, error) {
	return true, 0, nil
}

func handler(t *testing.T, st *fakeStore) *Handler {
	t.Helper()
	c, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	return New(service.New(st, c, allowAll{}), nil)
}

var alice = domain.Author{ID: userID, Username: "alice", DisplayName: "Alice", Country: "BF"}

func article() domain.Article {
	at := when
	return domain.Article{
		ID: articleID, Kind: "tutorial", Title: "Intégrer Mobile Money", Summary: "", BodyMD: "# Étape\n<b>brut</b>\n",
		Lang: "fr", Level: "beginner", Status: "published", Tags: []string{"api"}, Author: alice,
		Related:     []domain.Link{{Type: "question", ID: qID, Title: "Q ?", Lang: "fr"}, {Type: "project", ID: qID, Title: "P"}},
		PublishedAt: &at, UpdatedAt: when,
	}
}

func decode[T any](t *testing.T, rec *httptest.ResponseRecorder) T {
	t.Helper()
	var v T
	if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
		t.Fatalf("%v: %s", err, rec.Body.String())
	}
	return v
}

func get(t *testing.T, sub subject.Subject) *http.Request {
	t.Helper()
	return httptest.NewRequestWithContext(subject.With(t.Context(), sub), http.MethodGet, "/", nil)
}

func TestListLearnArticlesEncodesThePage(t *testing.T) {
	st := &fakeStore{articles: []domain.ArticleSummary{
		{ID: articleID, Kind: "article", Title: "Titre", Lang: "en", Level: "advanced", Tags: []string{}, Author: domain.Author{ID: userID, Username: "bob", DisplayName: "Bob"}, PublishedAt: when},
		{ID: qID, Kind: "article", Title: "Autre", Lang: "en", Level: "advanced", Tags: []string{}, Author: alice, PublishedAt: when},
	}}
	rec := httptest.NewRecorder()
	typ, level, lang := apigen.ArticleType("article"), apigen.Level("advanced"), apigen.Lang("en")
	limit := 1
	handler(t, st).ListLearnArticles(rec, get(t, subject.Subject{}), apigen.ListLearnArticlesParams{Type: &typ, Level: &level, Lang: &lang, Limit: &limit})
	page := decode[apigen.ArticlePage](t, rec)
	if rec.Code != http.StatusOK || len(page.Items) != 1 || page.NextCursor == nil || page.Total != len(st.articles) {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
	if it := page.Items[0]; it.Author.Country != nil || it.PublishedAt.Location() != time.UTC || it.Title != "Titre" {
		t.Fatalf("item %+v", it)
	}
}

func TestListLearnArticlesLastPageHasNullCursor(t *testing.T) {
	rec := httptest.NewRecorder()
	handler(t, &fakeStore{}).ListLearnArticles(rec, get(t, subject.Subject{}), apigen.ListLearnArticlesParams{})
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"next_cursor":null`) || !strings.Contains(rec.Body.String(), `"items":[]`) {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
}

func TestListLearnArticlesErrors(t *testing.T) {
	rec := httptest.NewRecorder()
	bad := "garbage"
	handler(t, &fakeStore{}).ListLearnArticles(rec, get(t, subject.Subject{}), apigen.ListLearnArticlesParams{Cursor: &bad})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("cursor %d", rec.Code)
	}
	rec = httptest.NewRecorder()
	handler(t, &fakeStore{err: errors.New("pg: secret detail")}).ListLearnArticles(rec, get(t, subject.Subject{}), apigen.ListLearnArticlesParams{})
	if rec.Code != http.StatusInternalServerError || strings.Contains(rec.Body.String(), "secret") {
		t.Fatalf("store %d %s", rec.Code, rec.Body.String())
	}
}

func TestGetLearnArticleReturnsTheOriginalBody(t *testing.T) {
	rec := httptest.NewRecorder()
	handler(t, &fakeStore{article: article()}).GetLearnArticle(rec, get(t, subject.Subject{}), uuid.MustParse(articleID))
	a := decode[apigen.Article](t, rec)
	if rec.Code != http.StatusOK || a.BodyMd != "# Étape\n<b>brut</b>\n" || a.Lang != "fr" || a.PublishedAt == nil {
		t.Fatalf("%d %+v", rec.Code, a)
	}
	if len(a.Related) != 2 || a.Related[0].Lang == nil || a.Related[1].Lang != nil || a.Author.Country == nil || *a.Author.Country != "BF" {
		t.Fatalf("related %+v author %+v", a.Related, a.Author)
	}
}

func TestGetLearnArticleDraftAndNotFound(t *testing.T) {
	draft := article()
	draft.PublishedAt, draft.Status = nil, "draft"
	rec := httptest.NewRecorder()
	handler(t, &fakeStore{article: draft}).GetLearnArticle(rec, get(t, subject.Subject{UserID: userID}), uuid.MustParse(articleID))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"published_at":null`) {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
	rec = httptest.NewRecorder()
	handler(t, &fakeStore{err: domain.ErrNotFound}).GetLearnArticle(rec, get(t, subject.Subject{}), uuid.MustParse(articleID))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("%d", rec.Code)
	}
}

const createBody = `{"type":"tutorial","title":"Intégrer Mobile Money","body_md":"# Étape\n","lang":"fr","level":"beginner",` +
	`"tags":["api"],"summary":"Court","topic":"payments","status":"published","links":[{"type":"question","id":"` + qID + `"}]}`

func post(t *testing.T, h *Handler, sub subject.Subject, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequestWithContext(subject.With(t.Context(), sub), http.MethodPost, "/api/v1/learn/articles", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.CreateLearnArticle(rec, req, apigen.CreateLearnArticleParams{})
	return rec
}

// The cover is stored as chosen, given back by the page and the list, and left out when there is none.
func TestArticleCoverOnTheWire(t *testing.T) {
	chosen := cover.Cover{Variant: 14, Family: "data"}
	a := article()
	a.Cover = &chosen
	st := &fakeStore{article: a, articles: []domain.ArticleSummary{
		{ID: articleID, Title: "Choisie", Author: alice, Cover: &chosen}, {ID: qID, Title: "Par défaut", Author: alice},
	}}
	rec := post(t, handler(t, st), subject.Subject{UserID: userID, EmailVerified: true}, strings.Replace(createBody, "{", `{"cover":{"variant":14,"family":"data"},`, 1))
	if rec.Code != http.StatusCreated || *st.created[0].Cover != chosen || !strings.Contains(rec.Body.String(), `"cover":{"family":"data","variant":14}`) {
		t.Fatalf("create %d %s", rec.Code, rec.Body)
	}
	rec = httptest.NewRecorder()
	handler(t, st).ListLearnArticles(rec, get(t, subject.Subject{}), apigen.ListLearnArticlesParams{})
	if page := decode[apigen.ArticlePage](t, rec); page.Items[0].Cover == nil || page.Items[0].Cover.Variant != 14 || strings.Count(rec.Body.String(), `"cover"`) != 1 {
		t.Fatalf("list %s", rec.Body)
	}
}

func TestCreateLearnArticleAnswers201WithLocation(t *testing.T) {
	st := &fakeStore{article: article()}
	rec := post(t, handler(t, st), subject.Subject{UserID: userID, EmailVerified: true}, createBody)
	if rec.Code != http.StatusCreated || rec.Header().Get("Location") != "/api/v1/learn/articles/"+articleID {
		t.Fatalf("%d %q %s", rec.Code, rec.Header().Get("Location"), rec.Body.String())
	}
	in := st.created[0]
	if in.AuthorID != userID || in.Topic != "payments" || in.Summary != "Court" || len(in.Links) != 1 || in.Links[0].ID != qID {
		t.Fatalf("created %+v", in)
	}
}

func TestCreateLearnArticleRejectsUnknownFields(t *testing.T) {
	st := &fakeStore{}
	rec := post(t, handler(t, st), subject.Subject{UserID: userID, EmailVerified: true}, `{"author_id":"`+userID+`"}`)
	if rec.Code < 400 || rec.Code >= 500 || len(st.created) != 0 {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
}

// Negative authz for POST /api/v1/learn/articles (AUTHORIZATION_MATRIX, allow: member; publishing
// needs a verified email): anonymous callers get 401 (even for a draft), unverified members 403 when
// publishing, and nothing is created.
func TestAuthzCreateLearnArticleAnonymous(t *testing.T) {
	draft := strings.Replace(createBody, `"status":"published"`, `"status":"draft"`, 1)
	cases := []struct {
		name   string
		sub    subject.Subject
		body   string
		status int
	}{
		{"anonymous publish", subject.Subject{}, createBody, http.StatusUnauthorized},
		{"anonymous draft", subject.Subject{}, draft, http.StatusUnauthorized},
		{"member without a verified email publishing", subject.Subject{UserID: userID}, createBody, http.StatusForbidden},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			st := &fakeStore{}
			req := httptest.NewRequestWithContext(subject.With(t.Context(), tc.sub), http.MethodPost, "/api/v1/learn/articles", strings.NewReader(tc.body))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			handler(t, st).CreateLearnArticle(rec, req, apigen.CreateLearnArticleParams{})
			if rec.Code != tc.status || len(st.created) != 0 {
				t.Fatalf("status %d, created %d; want %d and nothing created", rec.Code, len(st.created), tc.status)
			}
		})
	}
}

func TestListTrainingSeriesEncodesThePage(t *testing.T) {
	st := &fakeStore{series: []domain.SeriesSummary{{ID: seriesID, Title: "Formation", Summary: "S", Lang: "fr", Level: "beginner", Author: alice, LessonCount: 3, PublishedAt: when}}}
	topic, level, lang := "ai", apigen.Level("beginner"), apigen.Lang("fr")
	rec := httptest.NewRecorder()
	handler(t, st).ListTrainingSeries(rec, get(t, subject.Subject{}), apigen.ListTrainingSeriesParams{Topic: &topic, Level: &level, Lang: &lang})
	page := decode[apigen.SeriesPage](t, rec)
	if rec.Code != http.StatusOK || len(page.Items) != 1 || page.Items[0].LessonCount != 3 || page.Items[0].Tags == nil || page.NextCursor != nil || page.Total != 1 {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
	rec = httptest.NewRecorder()
	limit := 0
	handler(t, st).ListTrainingSeries(rec, get(t, subject.Subject{}), apigen.ListTrainingSeriesParams{Limit: &limit})
	if rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("limit %d", rec.Code)
	}
}

func TestGetTrainingSeriesHasLessonsAndNoProgress(t *testing.T) {
	st := &fakeStore{one: domain.Series{ID: seriesID, Title: "Formation", Summary: "S", Lang: "fr", Level: "beginner", Author: alice,
		Lessons: []domain.Lesson{{ID: lessonID, Title: "Leçon 1", ArticleID: articleID, Position: 1}}, PublishedAt: when}}
	rec := httptest.NewRecorder()
	handler(t, st).GetTrainingSeries(rec, get(t, subject.Subject{UserID: userID}), uuid.MustParse(seriesID))
	s := decode[apigen.TrainingSeries](t, rec)
	if rec.Code != http.StatusOK || len(s.Lessons) != 1 || s.Lessons[0].ArticleId.String() != articleID || s.Related == nil || s.Tags == nil {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), "my_progress") {
		t.Fatal("my_progress served before C3")
	}
	rec = httptest.NewRecorder()
	handler(t, &fakeStore{err: domain.ErrNotFound}).GetTrainingSeries(rec, get(t, subject.Subject{}), uuid.MustParse(seriesID))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("%d", rec.Code)
	}
}

func TestNewHandlerWithNilLogger(t *testing.T) {
	if New(nil, nil).logger == nil {
		t.Fatal("nil logger")
	}
}

const otherID = "00000000-0000-7000-8000-0000000000a2"

func changeRequest(t *testing.T, sub subject.Subject, method, body, ifMatch string) *http.Request {
	t.Helper()
	r := httptest.NewRequestWithContext(subject.With(t.Context(), sub), method, "/api/v1/learn/articles/"+articleID, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	if ifMatch != "" {
		r.Header.Set("If-Match", ifMatch)
	}
	return r
}

func edit(t *testing.T, h *Handler, sub subject.Subject, body, ifMatch string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	h.UpdateLearnArticle(rec, changeRequest(t, sub, http.MethodPatch, body, ifMatch), uuid.MustParse(articleID), apigen.UpdateLearnArticleParams{})
	return rec
}

func TestUpdateLearnArticleReadsAMergePatch(t *testing.T) {
	st := &fakeStore{article: article()}
	h := handler(t, st)
	owner := subject.Subject{UserID: userID, EmailVerified: true}
	read := httptest.NewRecorder()
	h.GetLearnArticle(read, get(t, owner), uuid.MustParse(articleID))
	tag := read.Header().Get("ETag")

	rec := edit(t, h, owner, `{"type":"experiment","title":"Autre titre","summary":"","body_md":"x","tags":["go"],"cover":{"variant":3}}`, tag)
	if rec.Code != http.StatusOK || rec.Header().Get("ETag") != tag || !decode[apigen.Article](t, rec).UpdatedAt.Equal(when) {
		t.Fatalf("%d %q %s", rec.Code, rec.Header().Get("ETag"), rec.Body.String())
	}
	if p := st.patches[0]; *p.Kind != "experiment" || *p.Title != "Autre titre" || *p.Summary != "" || *p.BodyMD != "x" || (*p.Tags)[0] != "go" || p.Cover.Cover.Variant != 3 {
		t.Fatalf("patch %+v", p)
	}
	edit(t, h, owner, `{"cover":null}`, tag)
	edit(t, h, owner, `{"title":"Autre titre"}`, tag)
	if p := st.patches[1]; !p.Cover.Present || p.Cover.Cover != nil || p.Title != nil {
		t.Fatalf("null cover %+v", p)
	}
	if st.patches[2].Cover.Present {
		t.Fatal("an absent cover is a change")
	}
	for name, tc := range map[string]struct {
		body, tag string
		want      int
	}{
		"no If-Match":   {`{"title":"Autre titre"}`, "", http.StatusPreconditionRequired},
		"stale":         {`{"title":"Autre titre"}`, `"stale"`, http.StatusPreconditionFailed},
		"unknown field": {`{"lang":"en"}`, tag, http.StatusUnprocessableEntity},
	} {
		if rec := edit(t, h, owner, tc.body, tc.tag); rec.Code != tc.want {
			t.Errorf("%s: %d %s", name, rec.Code, rec.Body.String())
		}
	}
	if len(st.patches) != 3 {
		t.Fatal("a refused edition wrote")
	}
}

// The callers who cannot change an article. Whoever is not its author gets the answer of an unknown article.
var (
	unverifiedAuthor = subject.Subject{UserID: userID}
	otherMember      = subject.Subject{UserID: otherID, EmailVerified: true}
	moderator        = subject.Subject{UserID: otherID, EmailVerified: true, Roles: []string{"moderator"}}
)

// Negative authz for PATCH /api/v1/learn/articles/{articleId} (AUTHORIZATION_MATRIX, allow: author), whatever the tag says.
func TestAuthzUpdateLearnArticleOthers(t *testing.T) {
	for name, tc := range map[string]struct {
		sub    subject.Subject
		status int
	}{
		"anonymous":                  {subject.Subject{}, http.StatusUnauthorized},
		"author, email not verified": {unverifiedAuthor, http.StatusForbidden},
		"other member":               {otherMember, http.StatusNotFound},
		"moderator":                  {moderator, http.StatusNotFound},
	} {
		t.Run(name, func(t *testing.T) {
			st := &fakeStore{article: article()}
			for _, tag := range []string{service.ETag(st.article), `"stale"`, ""} {
				rec := httptest.NewRecorder()
				r := changeRequest(t, tc.sub, http.MethodPatch, `{"title":"Autre titre"}`, tag)
				handler(t, st).UpdateLearnArticle(rec, r, uuid.MustParse(articleID), apigen.UpdateLearnArticleParams{})
				if rec.Code != tc.status || len(st.patches) != 0 {
					t.Fatalf("If-Match %q: %d %s", tag, rec.Code, rec.Body.String())
				}
			}
		})
	}
}

// Negative authz for DELETE /api/v1/learn/articles/{articleId} (AUTHORIZATION_MATRIX, allow: author).
func TestAuthzDeleteLearnArticleOthers(t *testing.T) {
	st := &fakeStore{article: article()}
	remove := func(sub subject.Subject) int {
		rec := httptest.NewRecorder()
		handler(t, st).DeleteLearnArticle(rec, changeRequest(t, sub, http.MethodDelete, "", ""), uuid.MustParse(articleID))
		return rec.Code
	}
	for name, tc := range map[string]struct {
		sub    subject.Subject
		status int
	}{
		"anonymous":                  {subject.Subject{}, http.StatusUnauthorized},
		"author, email not verified": {unverifiedAuthor, http.StatusForbidden},
		"other member":               {otherMember, http.StatusNotFound},
		"moderator":                  {moderator, http.StatusNotFound},
	} {
		if code := remove(tc.sub); code != tc.status || st.removed != 0 {
			t.Errorf("%s: %d, removed %d", name, code, st.removed)
		}
	}
	if code := remove(subject.Subject{UserID: userID, EmailVerified: true}); code != http.StatusNoContent || st.removed != 1 {
		t.Fatalf("author: %d", code)
	}
}

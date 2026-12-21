package service

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/learn/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cover"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

const (
	aliceID   = "00000000-0000-7000-8000-0000000000a1"
	articleID = "00000000-0000-7000-8000-0000000000b1"
	seriesID  = "00000000-0000-7000-8000-0000000000c1"
	targetID  = "00000000-0000-7000-8000-0000000000d1"
)

var (
	alice      = subject.Subject{UserID: aliceID, EmailVerified: true}
	unverified = subject.Subject{UserID: aliceID}
	anonymous  = subject.Subject{}
	when       = time.Date(2026, 11, 13, 9, 30, 0, 123456789, time.UTC)
	errDB      = errors.New("db down")
)

type fakeStore struct {
	articles    []domain.ArticleSummary
	series      []domain.SeriesSummary
	article     domain.Article
	oneSeries   domain.Series
	listErr     error
	getErr      error
	createErr   error
	seriesErr   error
	created     *domain.NewArticle
	lastQuery   domain.ArticleQuery
	lastSeriesQ domain.SeriesQuery
	viewer      string

	patch   *domain.ArticlePatch
	locked  domain.Article
	owner   string
	removed string
	editErr error

	total           int
	countErr        error
	countedArticles domain.ArticleQuery
	countedSeries   domain.SeriesQuery
}

func (f *fakeStore) ListArticles(_ context.Context, q domain.ArticleQuery) ([]domain.ArticleSummary, error) {
	f.lastQuery = q
	return f.articles, f.listErr
}

func (f *fakeStore) GetArticle(_ context.Context, _, viewer string) (domain.Article, error) {
	f.viewer = viewer
	return f.article, f.getErr
}

func (f *fakeStore) CreateArticle(_ context.Context, in domain.NewArticle) (string, error) {
	f.created = &in
	return articleID, f.createErr
}

func (f *fakeStore) UpdateArticle(_ context.Context, _, author string, p domain.ArticlePatch, guard func(domain.Article) error) (domain.Article, error) {
	f.owner = author
	if f.editErr != nil {
		return domain.Article{}, f.editErr
	}
	if err := guard(f.locked); err != nil {
		return domain.Article{}, err
	}
	f.patch = &p
	return f.article, nil
}

func (f *fakeStore) RemoveArticle(_ context.Context, id, author string) error {
	f.owner, f.removed = author, id
	return f.editErr
}

func (f *fakeStore) ListSeries(_ context.Context, q domain.SeriesQuery) ([]domain.SeriesSummary, error) {
	f.lastSeriesQ = q
	return f.series, f.listErr
}

func (f *fakeStore) GetSeries(context.Context, string) (domain.Series, error) {
	return f.oneSeries, f.seriesErr
}

func (f *fakeStore) CountArticles(_ context.Context, q domain.ArticleQuery) (int, error) {
	f.countedArticles = q
	return f.total, f.countErr
}

func (f *fakeStore) CountSeries(_ context.Context, q domain.SeriesQuery) (int, error) {
	f.countedSeries = q
	return f.total, f.countErr
}

// total counts with the page filters and no cursor; a count failure fails the page.
func TestListTotals(t *testing.T) {
	st := &fakeStore{
		articles: []domain.ArticleSummary{{ID: articleID, PublishedAt: when}, {ID: articleID, PublishedAt: when}},
		series:   []domain.SeriesSummary{{ID: seriesID, PublishedAt: when}, {ID: seriesID, PublishedAt: when}},
		total:    6,
	}
	svc := New(st, codec(t), &fakeLimiter{allow: true})
	one := 1
	areq := ArticleListRequest{Type: ptr("tutorial"), Limit: &one}
	page, err := svc.ListArticles(t.Context(), areq)
	if err != nil || page.Total != 6 || st.countedArticles.Kind != "tutorial" || st.countedArticles.Limit != 0 {
		t.Fatalf("articles %+v %v %+v", page, err, st.countedArticles)
	}
	areq.Cursor = page.NextCursor
	if _, err := svc.ListArticles(t.Context(), areq); err != nil || st.countedArticles.AfterPublished != nil || st.countedArticles.AfterID != "" {
		t.Fatalf("articles page 2 %v %+v", err, st.countedArticles)
	}
	sreq := SeriesListRequest{Topic: ptr("payments"), Limit: &one}
	spage, err := svc.ListSeries(t.Context(), sreq)
	if err != nil || spage.Total != 6 || st.countedSeries.Topic != "payments" || st.countedSeries.Limit != 0 {
		t.Fatalf("series %+v %v %+v", spage, err, st.countedSeries)
	}
	sreq.Cursor = spage.NextCursor
	if _, err := svc.ListSeries(t.Context(), sreq); err != nil || st.countedSeries.AfterPublished != nil || st.countedSeries.AfterID != "" {
		t.Fatalf("series page 2 %v %+v", err, st.countedSeries)
	}
	failing := New(&fakeStore{countErr: errDB}, codec(t), &fakeLimiter{allow: true})
	if _, err := failing.ListArticles(t.Context(), ArticleListRequest{}); !errors.Is(err, errDB) {
		t.Fatalf("articles err %v", err)
	}
	if _, err := failing.ListSeries(t.Context(), SeriesListRequest{}); !errors.Is(err, errDB) {
		t.Fatalf("series err %v", err)
	}
}

type fakeLimiter struct {
	allow  bool
	err    error
	hits   int
	scope  string
	value  string
	limit  int
	window time.Duration
}

func (l *fakeLimiter) Hit(_ context.Context, scope, value string, limit int, window time.Duration) (bool, time.Duration, error) {
	l.hits++
	l.scope, l.value, l.limit, l.window = scope, value, limit, window
	return l.allow, 7 * time.Second, l.err
}

func codec(t *testing.T) *cursor.Codec {
	t.Helper()
	c, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func newSvc(t *testing.T, st *fakeStore, lim *fakeLimiter) *Service {
	t.Helper()
	if lim == nil {
		lim = &fakeLimiter{allow: true}
	}
	return New(st, codec(t), lim)
}

func ptr[T any](v T) *T { return &v }

func code(err error) apperr.Code {
	var ae *apperr.Error
	if errors.As(err, &ae) {
		return ae.Code
	}
	return ""
}

func summaries(n int) []domain.ArticleSummary {
	out := make([]domain.ArticleSummary, n)
	for i := range out {
		out[i] = domain.ArticleSummary{ID: "00000000-0000-7000-8000-00000000010" + string(rune('0'+i)), PublishedAt: when.Add(-time.Duration(i) * time.Hour)}
	}
	return out
}

func TestListArticlesPagesWithASignedCursor(t *testing.T) {
	st := &fakeStore{articles: summaries(3)}
	svc := newSvc(t, st, nil)
	page, err := svc.ListArticles(t.Context(), ArticleListRequest{Topic: ptr("payments"), Limit: ptr(2)})
	if err != nil || len(page.Items) != 2 || page.NextCursor == "" {
		t.Fatalf("page %+v, %v", page, err)
	}
	if st.lastQuery.Limit != 3 || st.lastQuery.Topic != "payments" || st.lastQuery.AfterPublished != nil {
		t.Fatalf("query %+v", st.lastQuery)
	}
	st.articles = summaries(1)
	next, err := svc.ListArticles(t.Context(), ArticleListRequest{Topic: ptr("payments"), Limit: ptr(2), Cursor: page.NextCursor})
	if err != nil || next.NextCursor != "" || len(next.Items) != 1 {
		t.Fatalf("next %+v, %v", next, err)
	}
	if st.lastQuery.AfterID != page.Items[1].ID || !st.lastQuery.AfterPublished.Equal(page.Items[1].PublishedAt) {
		t.Fatalf("keyset %+v", st.lastQuery)
	}
}

func TestListLearnArticlesAnonymousQueryUsesSearchBudget(t *testing.T) {
	lim := &fakeLimiter{allow: false}
	_, err := newSvc(t, &fakeStore{}, lim).ListArticles(t.Context(), ArticleListRequest{
		Q: ptr("paiement"), Anonymous: true, ClientIP: "198.51.100.0/24",
	})
	var ae *apperr.Error
	if !errors.As(err, &ae) || ae.Code != apperr.CodeRateLimited || ae.RetryAfter != 7*time.Second {
		t.Fatalf("err = %v", err)
	}
	if lim.hits != 1 || lim.scope != "search:ip" || lim.value != "198.51.100.0/24" || lim.limit != 60 || lim.window != time.Minute {
		t.Fatalf("limiter = %+v", lim)
	}
}

func TestListArticlesRejectsACursorOfOtherFilters(t *testing.T) {
	st := &fakeStore{articles: summaries(3)}
	svc := newSvc(t, st, nil)
	page, err := svc.ListArticles(t.Context(), ArticleListRequest{Limit: ptr(1)})
	if err != nil {
		t.Fatal(err)
	}
	_, err = svc.ListArticles(t.Context(), ArticleListRequest{Level: ptr("advanced"), Cursor: page.NextCursor})
	if code(err) != apperr.CodeInvalidCursor {
		t.Fatalf("err %v", err)
	}
}

func TestListArticlesRejectsBadCursorPayloads(t *testing.T) {
	c := codec(t)
	hash := articleHash(domain.ArticleQuery{})
	for name, p := range map[string]cursor.Payload{
		"bad id":   {Sort: when.Format(time.RFC3339Nano), ID: "nope", FilterHash: hash},
		"bad time": {Sort: "yesterday", ID: articleID, FilterHash: hash},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := newSvc(t, &fakeStore{}, nil).ListArticles(t.Context(), ArticleListRequest{Cursor: c.Encode(p)})
			if code(err) != apperr.CodeInvalidCursor {
				t.Fatalf("err %v", err)
			}
		})
	}
}

func TestListArticlesValidatesInput(t *testing.T) {
	for name, req := range map[string]ArticleListRequest{
		"empty q":      {Q: ptr("")},
		"long q":       {Q: ptr(strings.Repeat("a", 201))},
		"nul q":        {Q: ptr("a\x00b")},
		"invalid utf8": {Q: ptr("\xff")},
		"limit 0":      {Limit: ptr(0)},
		"limit 51":     {Limit: ptr(51)},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := newSvc(t, &fakeStore{}, nil).ListArticles(t.Context(), req)
			if code(err) != apperr.CodeValidation {
				t.Fatalf("err %v", err)
			}
		})
	}
}

func TestListArticlesPassesFiltersAndStoreErrors(t *testing.T) {
	st := &fakeStore{listErr: errDB}
	_, err := newSvc(t, st, nil).ListArticles(t.Context(), ArticleListRequest{
		Q: ptr("mobile money"), Type: ptr("tutorial"), Level: ptr("beginner"), Lang: ptr("fr"),
	})
	if !errors.Is(err, errDB) {
		t.Fatalf("err %v", err)
	}
	q := st.lastQuery
	if q.Q != "mobile money" || q.Kind != "tutorial" || q.Level != "beginner" || q.Lang != "fr" || q.Limit != 21 {
		t.Fatalf("query %+v", q)
	}
}

func TestListArticlesEmptyPageHasNoNilItems(t *testing.T) {
	page, err := newSvc(t, &fakeStore{}, nil).ListArticles(t.Context(), ArticleListRequest{})
	if err != nil || page.Items == nil || len(page.Items) != 0 {
		t.Fatalf("page %+v, %v", page, err)
	}
}

func TestGetArticlePassesTheViewer(t *testing.T) {
	st := &fakeStore{article: domain.Article{ID: articleID}}
	svc := newSvc(t, st, nil)
	if _, err := svc.GetArticle(t.Context(), anonymous, articleID); err != nil || st.viewer != "" {
		t.Fatalf("anonymous viewer %q, %v", st.viewer, err)
	}
	if _, err := svc.GetArticle(t.Context(), alice, articleID); err != nil || st.viewer != aliceID {
		t.Fatalf("member viewer %q, %v", st.viewer, err)
	}
}

func TestGetArticleNotFoundIsOneProblem(t *testing.T) {
	_, err := newSvc(t, &fakeStore{getErr: domain.ErrNotFound}, nil).GetArticle(t.Context(), alice, articleID)
	if code(err) != apperr.CodeNotFound {
		t.Fatalf("err %v", err)
	}
	_, err = newSvc(t, &fakeStore{getErr: errDB}, nil).GetArticle(t.Context(), alice, articleID)
	if code(err) != apperr.CodeInternal {
		t.Fatalf("err %v", err)
	}
}

func goodCreate() CreateRequest {
	return CreateRequest{
		Kind: "tutorial", Title: "  Intégrer Mobile Money  ", BodyMD: "# Étape 1\n\n  texte d'origine  \n",
		Lang: "fr", Level: "beginner", Tags: []string{"mobile-money", "api", "mobile-money"},
		Links: []domain.LinkRef{{Type: "question", ID: targetID}, {Type: "question", ID: targetID}},
	}
}

func TestCreatePublishesAndKeepsTheOriginalText(t *testing.T) {
	st := &fakeStore{article: domain.Article{ID: articleID, Status: "published"}}
	lim := &fakeLimiter{allow: true}
	got, err := newSvc(t, st, lim).CreateArticle(t.Context(), alice, goodCreate())
	if err != nil || got.ID != articleID {
		t.Fatalf("got %+v, %v", got, err)
	}
	c := st.created
	if c.AuthorID != aliceID || c.Status != domain.StatusPublished {
		t.Fatalf("created %+v", c)
	}
	if c.Title != goodCreate().Title || c.BodyMD != goodCreate().BodyMD {
		t.Fatalf("text altered: %q %q", c.Title, c.BodyMD)
	}
	if strings.Join(c.Tags, ",") != "mobile-money,api" || len(c.Links) != 1 {
		t.Fatalf("dedupe tags %v links %v", c.Tags, c.Links)
	}
	if st.viewer != aliceID || lim.hits != 1 || lim.scope != "write:user" {
		t.Fatalf("viewer %q hits %d scope %q", st.viewer, lim.hits, lim.scope)
	}
}

func TestCreateCarriesOptionalFields(t *testing.T) {
	st := &fakeStore{}
	req := goodCreate()
	req.Summary, req.Topic, req.Status = ptr("Résumé"), ptr("payments"), ptr("draft")
	if _, err := newSvc(t, st, nil).CreateArticle(t.Context(), unverified, req); err != nil {
		t.Fatal(err)
	}
	if st.created.Summary != "Résumé" || st.created.Topic != "payments" || st.created.Status != domain.StatusDraft {
		t.Fatalf("created %+v", st.created)
	}
}

func TestCreateAuthorization(t *testing.T) {
	tests := []struct {
		name string
		sub  subject.Subject
		stat *string
		want apperr.Code
	}{
		{"anonymous publish", anonymous, nil, apperr.CodeUnauthenticated},
		{"anonymous draft", anonymous, ptr("draft"), apperr.CodeUnauthenticated},
		{"unverified publish", unverified, nil, apperr.CodeEmailNotVerified},
		{"unverified explicit publish", unverified, ptr("published"), apperr.CodeEmailNotVerified},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			st, lim := &fakeStore{}, &fakeLimiter{allow: true}
			req := goodCreate()
			req.Status = tc.stat
			_, err := newSvc(t, st, lim).CreateArticle(t.Context(), tc.sub, req)
			if code(err) != tc.want || st.created != nil || lim.hits != 0 {
				t.Fatalf("err %v created %v hits %d", err, st.created, lim.hits)
			}
		})
	}
}

func TestCreateValidation(t *testing.T) {
	tests := map[string]func(*CreateRequest){
		"blank title":       func(r *CreateRequest) { r.Title = "      " },
		"nul title":         func(r *CreateRequest) { r.Title = "Hello\x00World" },
		"invalid body":      func(r *CreateRequest) { r.BodyMD = "\xff\xfe" },
		"blank body":        func(r *CreateRequest) { r.BodyMD = " \n " },
		"nul summary":       func(r *CreateRequest) { r.Summary = ptr("a\x00") },
		"unknown status":    func(r *CreateRequest) { r.Status = ptr("archived") },
		"series link":       func(r *CreateRequest) { r.Links = []domain.LinkRef{{Type: "series", ID: targetID}} },
		"article link":      func(r *CreateRequest) { r.Links = []domain.LinkRef{{Type: "article", ID: targetID}} },
		"bad link id":       func(r *CreateRequest) { r.Links = []domain.LinkRef{{Type: "project", ID: "x"}} },
		"no tags":           func(r *CreateRequest) { r.Tags = nil },
		"six distinct tags": func(r *CreateRequest) { r.Tags = []string{"a", "b", "c", "d", "e", "f"} },
	}
	for name, mutate := range tests {
		t.Run(name, func(t *testing.T) {
			st, lim := &fakeStore{}, &fakeLimiter{allow: true}
			req := goodCreate()
			mutate(&req)
			_, err := newSvc(t, st, lim).CreateArticle(t.Context(), alice, req)
			if code(err) != apperr.CodeValidation || st.created != nil || lim.hits != 0 {
				t.Fatalf("err %v created %v hits %d", err, st.created, lim.hits)
			}
		})
	}
}

func TestCreateRateLimitFailsClosed(t *testing.T) {
	st := &fakeStore{}
	_, err := newSvc(t, st, &fakeLimiter{allow: false}).CreateArticle(t.Context(), alice, goodCreate())
	var ae *apperr.Error
	if !errors.As(err, &ae) || ae.Code != apperr.CodeRateLimited || ae.RetryAfter != 7*time.Second || st.created != nil {
		t.Fatalf("err %v", err)
	}
	_, err = newSvc(t, st, &fakeLimiter{err: errDB}).CreateArticle(t.Context(), alice, goodCreate())
	if code(err) != apperr.CodeInternal || st.created != nil {
		t.Fatalf("err %v", err)
	}
}

func TestCreateMapsStoreErrors(t *testing.T) {
	tests := []struct {
		err   error
		want  apperr.Code
		field string
	}{
		{domain.ErrUnknownTopic, apperr.CodeValidation, "/topic"},
		{domain.ErrLinkTarget, apperr.CodeValidation, "/links"},
		{errDB, apperr.CodeInternal, ""},
	}
	for _, tc := range tests {
		t.Run(tc.err.Error(), func(t *testing.T) {
			_, err := newSvc(t, &fakeStore{createErr: tc.err}, nil).CreateArticle(t.Context(), alice, goodCreate())
			var ae *apperr.Error
			if !errors.As(err, &ae) || ae.Code != tc.want {
				t.Fatalf("err %v", err)
			}
			if tc.field != "" && (len(ae.Violations) != 1 || ae.Violations[0].Field != tc.field) {
				t.Fatalf("violations %+v", ae.Violations)
			}
		})
	}
}

func TestCreateReadBackFailureIsInternal(t *testing.T) {
	_, err := newSvc(t, &fakeStore{getErr: domain.ErrNotFound}, nil).CreateArticle(t.Context(), alice, goodCreate())
	if code(err) != apperr.CodeInternal {
		t.Fatalf("err %v", err)
	}
}

func TestListSeriesPages(t *testing.T) {
	st := &fakeStore{series: []domain.SeriesSummary{
		{ID: seriesID, PublishedAt: when}, {ID: articleID, PublishedAt: when.Add(-time.Hour)},
	}}
	svc := newSvc(t, st, nil)
	page, err := svc.ListSeries(t.Context(), SeriesListRequest{Lang: ptr("fr"), Topic: ptr("ai"), Level: ptr("beginner"), Limit: ptr(1)})
	if err != nil || len(page.Items) != 1 || page.NextCursor == "" {
		t.Fatalf("page %+v, %v", page, err)
	}
	q := st.lastSeriesQ
	if q.Lang != "fr" || q.Topic != "ai" || q.Level != "beginner" || q.Limit != 2 {
		t.Fatalf("query %+v", q)
	}
	st.series = nil
	next, err := svc.ListSeries(t.Context(), SeriesListRequest{Lang: ptr("fr"), Topic: ptr("ai"), Level: ptr("beginner"), Limit: ptr(1), Cursor: page.NextCursor})
	if err != nil || next.Items == nil || st.lastSeriesQ.AfterID != seriesID {
		t.Fatalf("next %+v, %v, %+v", next, err, st.lastSeriesQ)
	}
}

func TestListSeriesErrors(t *testing.T) {
	if _, err := newSvc(t, &fakeStore{}, nil).ListSeries(t.Context(), SeriesListRequest{Limit: ptr(99)}); code(err) != apperr.CodeValidation {
		t.Fatalf("limit err %v", err)
	}
	if _, err := newSvc(t, &fakeStore{}, nil).ListSeries(t.Context(), SeriesListRequest{Cursor: "garbage"}); code(err) != apperr.CodeInvalidCursor {
		t.Fatalf("cursor err %v", err)
	}
	if _, err := newSvc(t, &fakeStore{listErr: errDB}, nil).ListSeries(t.Context(), SeriesListRequest{}); !errors.Is(err, errDB) {
		t.Fatalf("store err %v", err)
	}
}

func TestGetSeries(t *testing.T) {
	got, err := newSvc(t, &fakeStore{oneSeries: domain.Series{ID: seriesID}}, nil).GetSeries(t.Context(), seriesID)
	if err != nil || got.ID != seriesID {
		t.Fatalf("got %+v, %v", got, err)
	}
	if _, err := newSvc(t, &fakeStore{seriesErr: domain.ErrNotFound}, nil).GetSeries(t.Context(), seriesID); code(err) != apperr.CodeNotFound {
		t.Fatalf("err %v", err)
	}
	if _, err := newSvc(t, &fakeStore{seriesErr: errDB}, nil).GetSeries(t.Context(), seriesID); code(err) != apperr.CodeInternal {
		t.Fatalf("err %v", err)
	}
}

func TestFilterHashesAreUnambiguous(t *testing.T) {
	a := articleHash(domain.ArticleQuery{Q: "a", Kind: "b"})
	b := articleHash(domain.ArticleQuery{Q: "ab"})
	if a == b {
		t.Fatal("article hash collides")
	}
	if seriesHash(domain.SeriesQuery{Topic: "a", Level: "b"}) == seriesHash(domain.SeriesQuery{Topic: "ab"}) {
		t.Fatal("series hash collides")
	}
}

// contractCodes is the Violation.code enum of api/openapi.yaml.
var contractCodes = map[string]bool{
	"required": true, "too_short": true, "too_long": true, "invalid_format": true, "invalid_value": true,
	"out_of_range": true, "too_many_items": true, "duplicate": true, "unknown_field": true,
}

// Body violations name the request member as a JSON pointer and use a contract code, so the web form can map
// them (same rule as identity, issue #116).
func TestCreateViolationsUseContractCodesAndPointers(t *testing.T) {
	tests := map[string]struct {
		mutate func(*CreateRequest)
		store  error
		field  string
	}{
		"status":  {mutate: func(r *CreateRequest) { r.Status = ptr("archived") }, field: "/status"},
		"title":   {mutate: func(r *CreateRequest) { r.Title = "     " }, field: "/title"},
		"body":    {mutate: func(r *CreateRequest) { r.BodyMD = "\x00" }, field: "/body_md"},
		"summary": {mutate: func(r *CreateRequest) { r.Summary = ptr("\x00") }, field: "/summary"},
		"tags":    {mutate: func(r *CreateRequest) { r.Tags = nil }, field: "/tags"},
		"link":    {mutate: func(r *CreateRequest) { r.Links = []domain.LinkRef{{Type: "series", ID: targetID}} }, field: "/links"},
		"link id": {mutate: func(r *CreateRequest) { r.Links = []domain.LinkRef{{Type: "project", ID: "x"}} }, field: "/links"},
		"topic":   {mutate: func(*CreateRequest) {}, store: domain.ErrUnknownTopic, field: "/topic"},
		"target":  {mutate: func(*CreateRequest) {}, store: domain.ErrLinkTarget, field: "/links"},
	}
	for name, tc := range tests {
		t.Run(name, func(t *testing.T) {
			req := goodCreate()
			tc.mutate(&req)
			_, err := newSvc(t, &fakeStore{createErr: tc.store}, nil).CreateArticle(t.Context(), alice, req)
			var ae *apperr.Error
			if !errors.As(err, &ae) || len(ae.Violations) != 1 {
				t.Fatalf("err %v", err)
			}
			v := ae.Violations[0]
			if v.Field != tc.field || !contractCodes[v.Code] {
				t.Fatalf("violation %+v, want field %s and a contract code", v, tc.field)
			}
		})
	}
	// Query parameters keep their name (the schema allows "JSON pointer or query parameter name").
	_, err := newSvc(t, &fakeStore{}, nil).ListArticles(t.Context(), ArticleListRequest{Q: ptr("\x00")})
	var ae *apperr.Error
	if !errors.As(err, &ae) || ae.Violations[0].Field != "q" || !contractCodes[ae.Violations[0].Code] {
		t.Fatalf("q violation %v", err)
	}
}

func accept(string) error { return nil }

func TestUpdateArticlePassesAValidatedPatch(t *testing.T) {
	st := &fakeStore{article: domain.Article{ID: articleID, Title: "Titre corrigé"}, locked: domain.Article{ID: articleID, UpdatedAt: when}}
	lim := &fakeLimiter{allow: true}
	var seen string
	got, err := newSvc(t, st, lim).UpdateArticle(t.Context(), alice, articleID, UpdateRequest{
		Kind: ptr("experiment"), Title: ptr("Titre corrigé"), Summary: ptr(""), BodyMD: ptr(" # Texte\r\n"),
		Tags: &[]string{"paiement", "api", "paiement"}, Cover: cover.Patch{Present: true},
	}, func(tag string) error { seen = tag; return nil })
	if err != nil || got.Title != "Titre corrigé" || st.owner != aliceID {
		t.Fatalf("%+v %v, author %q", got, err, st.owner)
	}
	if seen != ETag(st.locked) || seen == ETag(domain.Article{ID: articleID, UpdatedAt: when.Add(time.Microsecond)}) {
		t.Fatalf("checked tag %q", seen)
	}
	p := st.patch
	if *p.Kind != "experiment" || *p.BodyMD != " # Texte\r\n" || *p.Summary != "" || !p.Cover.Present || !slices.Equal(*p.Tags, []string{"api", "paiement"}) {
		t.Fatalf("patch %+v", p)
	}
	if lim.scope != "write:user" || lim.value != aliceID || lim.limit != 60 {
		t.Fatalf("budget %+v", lim)
	}
}

func TestUpdateArticleRefusals(t *testing.T) {
	precondition := apperr.New(apperr.CodePreconditionFailed, "stale")
	good := UpdateRequest{Title: ptr("Titre corrigé")}
	tests := []struct {
		name  string
		sub   subject.Subject
		req   UpdateRequest
		store fakeStore
		limit fakeLimiter
		check func(string) error
		want  apperr.Code
	}{
		{"anonymous", anonymous, good, fakeStore{}, fakeLimiter{allow: true}, accept, apperr.CodeUnauthenticated},
		{"unverified", unverified, good, fakeStore{}, fakeLimiter{allow: true}, accept, apperr.CodeEmailNotVerified},
		{"blank title", alice, UpdateRequest{Title: ptr("   ")}, fakeStore{}, fakeLimiter{allow: true}, accept, apperr.CodeValidation},
		{"blank body", alice, UpdateRequest{BodyMD: ptr("\n")}, fakeStore{}, fakeLimiter{allow: true}, accept, apperr.CodeValidation},
		{"summary with NUL", alice, UpdateRequest{Summary: ptr("a\x00")}, fakeStore{}, fakeLimiter{allow: true}, accept, apperr.CodeValidation},
		{"no tag", alice, UpdateRequest{Tags: &[]string{}}, fakeStore{}, fakeLimiter{allow: true}, accept, apperr.CodeValidation},
		{"over the budget", alice, good, fakeStore{}, fakeLimiter{}, accept, apperr.CodeRateLimited},
		{"budget unavailable", alice, good, fakeStore{}, fakeLimiter{err: errDB}, accept, apperr.CodeInternal},
		{"not theirs, whatever the tag", alice, good, fakeStore{editErr: domain.ErrNotFound}, fakeLimiter{allow: true}, func(string) error { return precondition }, apperr.CodeNotFound},
		{"stale tag", alice, good, fakeStore{}, fakeLimiter{allow: true}, func(string) error { return precondition }, apperr.CodePreconditionFailed},
		{"store", alice, good, fakeStore{editErr: errDB}, fakeLimiter{allow: true}, accept, apperr.CodeInternal},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			_, err := newSvc(t, &tc.store, &tc.limit).UpdateArticle(t.Context(), tc.sub, articleID, tc.req, tc.check)
			if code(err) != tc.want || tc.store.patch != nil {
				t.Fatalf("err %v, want %s; patch %+v", err, tc.want, tc.store.patch)
			}
		})
	}
}

func TestRemoveArticle(t *testing.T) {
	st := &fakeStore{}
	if err := newSvc(t, st, &fakeLimiter{allow: true}).RemoveArticle(t.Context(), alice, articleID); err != nil || st.removed != articleID || st.owner != aliceID {
		t.Fatalf("err %v, removed %q by %q", err, st.removed, st.owner)
	}
	tests := []struct {
		name  string
		sub   subject.Subject
		store fakeStore
		limit fakeLimiter
		want  apperr.Code
	}{
		{"anonymous", anonymous, fakeStore{}, fakeLimiter{allow: true}, apperr.CodeUnauthenticated},
		{"unverified", unverified, fakeStore{}, fakeLimiter{allow: true}, apperr.CodeEmailNotVerified},
		{"over the budget", alice, fakeStore{}, fakeLimiter{}, apperr.CodeRateLimited},
		{"not theirs", alice, fakeStore{editErr: domain.ErrNotFound}, fakeLimiter{allow: true}, apperr.CodeNotFound},
		{"store", alice, fakeStore{editErr: errDB}, fakeLimiter{allow: true}, apperr.CodeInternal},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if err := newSvc(t, &tc.store, &tc.limit).RemoveArticle(t.Context(), tc.sub, articleID); code(err) != tc.want {
				t.Fatalf("err %v, want %s", err, tc.want)
			}
		})
	}
}

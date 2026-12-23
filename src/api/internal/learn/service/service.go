// Package service is the Learn use case (US-LEARN-001): public reads of published articles and series,
// and member publishing with the original language kept.
package service

import (
	"context"
	"errors"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/learn/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cover"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/etag"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

const (
	defaultLimit = 20
	maxLimit     = 50
	maxQuery     = 200
	maxTags      = 5

	// Article creation draws on the one authenticated-writes budget, 60 per user per minute
	// (ADR-0003); error reports and S3 to S5 share the same write:user scope.
	writeScope   = "write:user"
	writeLimit   = 60
	writeWindow  = time.Minute
	searchScope  = "search:ip"
	searchLimit  = 60
	searchWindow = time.Minute
)

// Store loads and saves Learn content. The service owns this port.
//
// GetArticle returns a published article, or a draft or archived article whose author is viewerID
// (empty for anonymous); anything else is domain.ErrNotFound. CreateArticle inserts the article, its
// tags and its links in one transaction and returns domain.ErrUnknownTopic or domain.ErrLinkTarget
// when the topic or a link target is not usable.
//
// UpdateArticle and RemoveArticle act on an article of authorID that is not removed; anything else is
// domain.ErrNotFound. UpdateArticle calls guard on the locked row and writes nothing when it fails.
type Store interface {
	ListArticles(ctx context.Context, q domain.ArticleQuery) ([]domain.ArticleSummary, error)
	CountArticles(ctx context.Context, q domain.ArticleQuery) (int, error)
	GetArticle(ctx context.Context, id, viewerID string) (domain.Article, error)
	CreateArticle(ctx context.Context, in domain.NewArticle) (string, error)
	UpdateArticle(ctx context.Context, id, authorID string, patch domain.ArticlePatch, guard func(domain.Article) error) (domain.Article, error)
	RemoveArticle(ctx context.Context, id, authorID string) error
	ListSeries(ctx context.Context, q domain.SeriesQuery) ([]domain.SeriesSummary, error)
	CountSeries(ctx context.Context, q domain.SeriesQuery) (int, error)
	GetSeries(ctx context.Context, id string) (domain.Series, error)
}

// Cursors signs page cursors and rejects a cursor used with different filters.
type Cursors interface {
	Encode(cursor.Payload) string
	Decode(token, filterHash string) (cursor.Payload, error)
}

// Limiter is the fixed-window rate limiter. The service owns this port.
type Limiter interface {
	Hit(ctx context.Context, scope, value string, limit int, window time.Duration) (allowed bool, retryAfter time.Duration, err error)
}

// ArticleListRequest is listLearnArticles. Nil means unset; nil Limit means 20.
type ArticleListRequest struct {
	Q, Type, Topic, Level, Lang *string
	Cursor                      string
	Limit                       *int
	Anonymous                   bool
	ClientIP                    string
}

// SeriesListRequest is listTrainingSeries. Nil means unset; nil Limit means 20.
type SeriesListRequest struct {
	Topic, Level, Lang *string
	Cursor             string
	Limit              *int
}

// CreateRequest is the createLearnArticle body. Nil Status means published.
type CreateRequest struct {
	Kind, Title, BodyMD, Lang, Level string
	Summary, Topic, Status           *string
	Tags                             []string
	Links                            []domain.LinkRef
	Cover                            *cover.Cover
}

// UpdateRequest is the updateLearnArticle body. Nil means absent.
type UpdateRequest struct {
	Kind, Title, Summary, BodyMD *string
	Tags                         *[]string
	Cover                        cover.Patch
}

// ArticlePage is one article page. NextCursor is empty on the last page; Total counts every article the
// same filters match, whatever the cursor.
type ArticlePage struct {
	Items      []domain.ArticleSummary
	NextCursor string
	Total      int
}

// SeriesPage is one series page. NextCursor is empty on the last page; Total counts every series the
// same filters match, whatever the cursor.
type SeriesPage struct {
	Items      []domain.SeriesSummary
	NextCursor string
	Total      int
}

// Service is the Learn use case.
type Service struct {
	store   Store
	cursors Cursors
	limiter Limiter
}

// New returns the Learn service.
func New(store Store, cursors Cursors, limiter Limiter) *Service {
	return &Service{store: store, cursors: cursors, limiter: limiter}
}

// ListArticles returns one page of published articles, newest first.
func (s *Service) ListArticles(ctx context.Context, req ArticleListRequest) (ArticlePage, error) {
	q, err := textFilter(req.Q)
	if err != nil {
		return ArticlePage{}, err
	}
	if q != "" && req.Anonymous && s.limiter != nil {
		ok, retry, limitErr := s.limiter.Hit(ctx, searchScope, req.ClientIP, searchLimit, searchWindow)
		if limitErr == nil && !ok {
			return ArticlePage{}, apperr.New(apperr.CodeRateLimited, "Too many requests.").WithRetryAfter(retry)
		}
	}
	size, err := pageSize(req.Limit)
	if err != nil {
		return ArticlePage{}, err
	}
	query := domain.ArticleQuery{
		Q: q, Kind: deref(req.Type), Topic: deref(req.Topic), Level: deref(req.Level), Lang: deref(req.Lang),
		Limit: size + 1,
	}
	hash := articleHash(query)
	counted := query
	counted.Limit = 0
	if req.Cursor != "" {
		at, id, err := s.decode(req.Cursor, hash)
		if err != nil {
			return ArticlePage{}, err
		}
		query.AfterPublished, query.AfterID = &at, id
	}
	rows, err := s.store.ListArticles(ctx, query)
	if err != nil {
		return ArticlePage{}, err
	}
	total, err := s.store.CountArticles(ctx, counted)
	if err != nil {
		return ArticlePage{}, err
	}
	page := ArticlePage{Items: rows, Total: total}
	if len(rows) > size {
		page.Items = rows[:size]
		last := page.Items[size-1]
		page.NextCursor = s.encode(last.PublishedAt, last.ID, hash)
	}
	if page.Items == nil {
		page.Items = []domain.ArticleSummary{}
	}
	return page, nil
}

// GetArticle returns a published article, or the caller's own draft or archived article.
func (s *Service) GetArticle(ctx context.Context, sub subject.Subject, id string) (domain.Article, error) {
	a, err := s.store.GetArticle(ctx, id, sub.UserID)
	if err != nil {
		return domain.Article{}, readErr(err)
	}
	return a, nil
}

// CreateArticle saves an article for the session subject. A draft needs a session; publishing also
// needs a verified email. The author is always the subject, never the request. The text is stored as
// given: no trimming, no translation. The limiter fails CLOSED (ADR-0003: a write).
func (s *Service) CreateArticle(ctx context.Context, sub subject.Subject, req CreateRequest) (domain.Article, error) {
	if sub.Anonymous() {
		return domain.Article{}, apperr.New(apperr.CodeUnauthenticated, "Sign in to write an article.")
	}
	status := domain.StatusPublished
	if req.Status != nil {
		status = *req.Status
	}
	if status == domain.StatusPublished && !sub.EmailVerified {
		return domain.Article{}, apperr.New(apperr.CodeEmailNotVerified, "Verify your email address to publish.")
	}
	in, err := validate(req, status)
	if err != nil {
		return domain.Article{}, err
	}
	in.AuthorID = sub.UserID
	if err := s.hit(ctx, sub); err != nil {
		return domain.Article{}, err
	}
	id, err := s.store.CreateArticle(ctx, in)
	switch {
	case errors.Is(err, domain.ErrUnknownTopic):
		return domain.Article{}, invalid("/topic", "invalid_value", "topic must be a known topic code.")
	case errors.Is(err, domain.ErrLinkTarget):
		return domain.Article{}, invalid("/links", "invalid_value", "each link must point to a published, public item.")
	case err != nil:
		return domain.Article{}, apperr.Wrap(apperr.CodeInternal, err)
	}
	a, err := s.store.GetArticle(ctx, id, sub.UserID)
	if err != nil {
		return domain.Article{}, apperr.Wrap(apperr.CodeInternal, err)
	}
	return a, nil
}

// ETag is the entity tag of an article. Every edition moves its date.
func ETag(a domain.Article) string {
	return etag.Tag("article", a.ID, a.UpdatedAt.UTC().Format(time.RFC3339Nano))
}

// UpdateArticle edits the caller's own article. Order: session (401), verified email (403), body (422), the write
// budget (429, fails closed), then on the locked row an article that is unknown, removed or somebody else's (404),
// and only then the precondition (check: 428 missing, 412 stale), so 404 never depends on the tag.
func (s *Service) UpdateArticle(ctx context.Context, sub subject.Subject, id string, req UpdateRequest,
	check func(tag string) error,
) (domain.Article, error) {
	if err := author(sub); err != nil {
		return domain.Article{}, err
	}
	patch, err := validatePatch(req)
	if err != nil {
		return domain.Article{}, err
	}
	if err := s.hit(ctx, sub); err != nil {
		return domain.Article{}, err
	}
	a, err := s.store.UpdateArticle(ctx, id, sub.UserID, patch, func(cur domain.Article) error { return check(ETag(cur)) })
	var precondition *apperr.Error
	if errors.As(err, &precondition) {
		return domain.Article{}, precondition
	}
	if err != nil {
		return domain.Article{}, readErr(err)
	}
	return a, nil
}

// RemoveArticle takes back the caller's own article, for everybody and for good.
func (s *Service) RemoveArticle(ctx context.Context, sub subject.Subject, id string) error {
	if err := author(sub); err != nil {
		return err
	}
	if err := s.hit(ctx, sub); err != nil {
		return err
	}
	if err := s.store.RemoveArticle(ctx, id, sub.UserID); err != nil {
		return readErr(err)
	}
	return nil
}

// author refuses a caller who cannot change an article, whichever it is.
func author(sub subject.Subject) error {
	if sub.Anonymous() {
		return apperr.New(apperr.CodeUnauthenticated, "Sign in to change an article.")
	}
	if !sub.EmailVerified {
		return apperr.New(apperr.CodeEmailNotVerified, "Verify your email address to change an article.")
	}
	return nil
}

// hit draws on the write budget. It fails closed (ADR-0003: a write).
func (s *Service) hit(ctx context.Context, sub subject.Subject) error {
	ok, retry, err := s.limiter.Hit(ctx, writeScope, sub.UserID, writeLimit, writeWindow)
	if err != nil {
		return apperr.Wrap(apperr.CodeInternal, err)
	}
	if !ok {
		return apperr.New(apperr.CodeRateLimited, "Too many requests.").WithRetryAfter(retry)
	}
	return nil
}

// ListSeries returns one page of published training series, newest first.
func (s *Service) ListSeries(ctx context.Context, req SeriesListRequest) (SeriesPage, error) {
	size, err := pageSize(req.Limit)
	if err != nil {
		return SeriesPage{}, err
	}
	query := domain.SeriesQuery{Topic: deref(req.Topic), Level: deref(req.Level), Lang: deref(req.Lang), Limit: size + 1}
	hash := seriesHash(query)
	counted := query
	counted.Limit = 0
	if req.Cursor != "" {
		at, id, err := s.decode(req.Cursor, hash)
		if err != nil {
			return SeriesPage{}, err
		}
		query.AfterPublished, query.AfterID = &at, id
	}
	rows, err := s.store.ListSeries(ctx, query)
	if err != nil {
		return SeriesPage{}, err
	}
	total, err := s.store.CountSeries(ctx, counted)
	if err != nil {
		return SeriesPage{}, err
	}
	page := SeriesPage{Items: rows, Total: total}
	if len(rows) > size {
		page.Items = rows[:size]
		last := page.Items[size-1]
		page.NextCursor = s.encode(last.PublishedAt, last.ID, hash)
	}
	if page.Items == nil {
		page.Items = []domain.SeriesSummary{}
	}
	return page, nil
}

// GetSeries returns a published series with its published lessons. my_progress is not served: the
// progress table is P1 (C3 open), and the contract makes the field optional.
func (s *Service) GetSeries(ctx context.Context, id string) (domain.Series, error) {
	series, err := s.store.GetSeries(ctx, id)
	if err != nil {
		return domain.Series{}, readErr(err)
	}
	return series, nil
}

func validate(req CreateRequest, status string) (domain.NewArticle, error) {
	if status != domain.StatusDraft && status != domain.StatusPublished {
		return domain.NewArticle{}, invalid("/status", "invalid_value", "status must be draft or published.")
	}
	if err := validateText(&req.Title, req.Summary, &req.BodyMD); err != nil {
		return domain.NewArticle{}, err
	}
	tags, err := validateTags(req.Tags)
	if err != nil {
		return domain.NewArticle{}, err
	}
	links := make([]domain.LinkRef, 0, len(req.Links))
	for _, l := range req.Links {
		if !slices.Contains(domain.LinkTypes, l.Type) {
			return domain.NewArticle{}, invalid("/links", "invalid_value", "an article can link to a question, a resource or a project.")
		}
		if _, err := uuid.Parse(l.ID); err != nil {
			return domain.NewArticle{}, invalid("/links", "invalid_value", "link id must be a UUID.")
		}
		if !slices.Contains(links, l) {
			links = append(links, l)
		}
	}
	return domain.NewArticle{
		Kind: req.Kind, Title: req.Title, Summary: deref(req.Summary), BodyMD: req.BodyMD, Lang: req.Lang,
		Level: req.Level, Topic: deref(req.Topic), Status: status, Tags: tags, Links: links, Cover: req.Cover,
	}, nil
}

func validatePatch(req UpdateRequest) (domain.ArticlePatch, error) {
	if err := validateText(req.Title, req.Summary, req.BodyMD); err != nil {
		return domain.ArticlePatch{}, err
	}
	patch := domain.ArticlePatch{Kind: req.Kind, Title: req.Title, Summary: req.Summary, BodyMD: req.BodyMD, Cover: req.Cover}
	if req.Tags != nil {
		tags, err := validateTags(*req.Tags)
		if err != nil {
			return domain.ArticlePatch{}, err
		}
		slices.Sort(tags) // two editions creating the same new tags lock the tags rows in the same order
		patch.Tags = &tags
	}
	return patch, nil
}

// validateText checks the texts of a creation and of an edition. Nil is absent.
func validateText(title, summary, body *string) error {
	if title != nil && !usableText(*title) {
		return invalid("/title", "invalid_value", "title must be non-blank valid text.")
	}
	if body != nil && !usableText(*body) {
		return invalid("/body_md", "invalid_value", "body_md must be non-blank valid text.")
	}
	if !validText(deref(summary)) {
		return invalid("/summary", "invalid_value", "summary must be valid text.")
	}
	return nil
}

func validateTags(in []string) ([]string, error) {
	tags := dedupe(in)
	if len(tags) < 1 || len(tags) > maxTags {
		return nil, invalid("/tags", "out_of_range", "tags must hold 1 to 5 distinct slugs.")
	}
	return tags, nil
}

// usableText is valid text that is not only whitespace.
func usableText(s string) bool { return validText(s) && strings.TrimSpace(s) != "" }

// validText refuses what PostgreSQL text cannot hold (NUL, invalid UTF-8) rather than answer 500.
func validText(s string) bool { return utf8.ValidString(s) && !strings.ContainsRune(s, 0) }

func dedupe(in []string) []string {
	out := make([]string, 0, len(in))
	for _, v := range in {
		if !slices.Contains(out, v) {
			out = append(out, v)
		}
	}
	return out
}

func (s *Service) encode(at time.Time, id, hash string) string {
	return s.cursors.Encode(cursor.Payload{Sort: at.UTC().Format(time.RFC3339Nano), ID: id, FilterHash: hash})
}

func (s *Service) decode(token, hash string) (time.Time, string, error) {
	p, err := s.cursors.Decode(token, hash)
	if err != nil {
		return time.Time{}, "", err
	}
	at, err := time.Parse(time.RFC3339Nano, p.Sort)
	if err != nil {
		return time.Time{}, "", invalidCursor()
	}
	if _, err := uuid.Parse(p.ID); err != nil {
		return time.Time{}, "", invalidCursor()
	}
	return at, p.ID, nil
}

func textFilter(q *string) (string, error) {
	if q == nil {
		return "", nil
	}
	n := utf8.RuneCountInString(*q)
	if n < 1 || n > maxQuery {
		return "", invalid("q", "out_of_range", "q must be between 1 and 200 characters.")
	}
	if !validText(*q) {
		return "", invalid("q", "invalid_value", "q must be valid UTF-8 text.")
	}
	return *q, nil
}

func pageSize(v *int) (int, error) {
	if v == nil {
		return defaultLimit, nil
	}
	if *v < 1 || *v > maxLimit {
		return 0, invalid("limit", "out_of_range", "limit must be between 1 and 50.")
	}
	return *v, nil
}

// articleHash and seriesHash bind a cursor to its filters; every field is length-prefixed so no
// value can imitate a boundary.
func articleHash(q domain.ArticleQuery) string {
	return lengthPrefixed("article", q.Q, q.Kind, q.Topic, q.Level, q.Lang)
}

func seriesHash(q domain.SeriesQuery) string {
	return lengthPrefixed("series", q.Topic, q.Level, q.Lang)
}

func lengthPrefixed(fields ...string) string {
	var b strings.Builder
	for _, f := range fields {
		b.WriteString(strconv.Itoa(len(f)))
		b.WriteByte(':')
		b.WriteString(f)
	}
	return b.String()
}

// readErr makes a missing, removed and invisible item one indistinguishable 404.
func readErr(err error) error {
	if errors.Is(err, domain.ErrNotFound) {
		return apperr.New(apperr.CodeNotFound, "Not found.")
	}
	return apperr.Wrap(apperr.CodeInternal, err)
}

func deref(v *string) string {
	if v == nil {
		return ""
	}
	return *v
}

// invalid is a 422 with one violation: field is the JSON pointer of a body member or the name of a query
// parameter, and code is one of the Violation.code enum values of api/openapi.yaml.
func invalid(field, code, detail string) error {
	return apperr.New(apperr.CodeValidation, detail).WithViolations(apperr.Violation{Field: field, Code: code})
}

func invalidCursor() error {
	return apperr.New(apperr.CodeInvalidCursor, "The cursor is invalid or expired.")
}

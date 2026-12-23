// Package service is the search use case: validation, per-group fan-out and has_more.
package service

import (
	"context"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/search/domain"
)

const (
	defaultPerGroup = 5
	maxPerGroup     = 20
	minQuery        = 2
	maxQuery        = 200
	// A trigram needs 3 characters (DATABASE_DESIGN section 7): a shorter query never falls back.
	minFuzzy = 3

	// Anonymous search is limited to 60 requests per client network per minute (ADR-0003).
	limitScope = "search:ip"
	anonLimit  = 60
	anonWindow = time.Minute
)

// Reader runs the bounded ranked search of one group. The service owns this port.
type Reader interface {
	Search(ctx context.Context, group domain.Group, q domain.Query) ([]domain.Hit, error)
	// Similar is the typo-tolerant fallback: titles or names that hold a word close to the query
	// (pg_trgm word similarity), best first, bounded like Search.
	Similar(ctx context.Context, group domain.Group, q domain.Query) ([]domain.Hit, error)
	// Tagged returns the content whose tag the query names, newest first, bounded like Search.
	Tagged(ctx context.Context, group domain.Group, q domain.Query) ([]domain.Hit, error)
	// Cards returns the tags and cover of these hits, whatever their group, keyed by id, in one statement.
	Cards(ctx context.Context, ids []string) (map[string]domain.Card, error)
}

// Limiter is the fixed-window rate limiter. The service owns this port.
type Limiter interface {
	Hit(ctx context.Context, scope, value string, limit int, window time.Duration) (allowed bool, retryAfter time.Duration, err error)
}

// Request is the validated shape of GET /search. Nil optional fields mean "not given".
// Anonymous and Client come from the transport: the resolved subject and the rate-limit key of
// the caller's network. Fuzzy turns on the tag matches and the typo-tolerant fallback; GET /search
// sets it, the assistant's retrieval does not, so the assistant never grounds an answer on a near
// match (AI-1). Cards adds the tags and cover of each hit; GET /search sets it too.
type Request struct {
	Anonymous bool
	Client    string
	Fuzzy     bool
	Cards     bool
	Q         string
	Types     []string
	PerGroup  *int
	Country   *string
	Lang      *string
}

// GroupResult is one group of hits; HasMore means more than PerGroup rows matched.
type GroupResult struct {
	Items   []domain.Hit
	HasMore bool
}

// Results holds only the requested groups. Query is the original q, not the truncated one.
type Results struct {
	Query  string
	Groups map[domain.Group]GroupResult
}

// Service searches the published, visible content.
type Service struct {
	store   Reader
	limiter Limiter
	logger  *slog.Logger
}

// New returns a search service. A nil logger discards logs.
func New(store Reader, limiter Limiter, logger *slog.Logger) *Service {
	if logger == nil {
		logger = slog.New(slog.DiscardHandler)
	}
	return &Service{store: store, limiter: limiter, logger: logger}
}

// allow limits anonymous callers; members are not limited. It fails OPEN: ADR-0003 requires the
// limiter to fail closed for authentication limits only, and a public read must not go down with
// the limiter store. The failure is logged (without the driver text, which can echo connection details).
func (s *Service) allow(ctx context.Context, req Request) error {
	if !req.Anonymous {
		return nil
	}
	ok, retry, err := s.limiter.Hit(ctx, limitScope, req.Client, anonLimit, anonWindow)
	if err != nil {
		s.logger.Warn("search rate limit unavailable, serving the request", "error_type", fmt.Sprintf("%T", err))
		return nil
	}
	if !ok {
		return apperr.New(apperr.CodeRateLimited, "Too many requests.").WithRetryAfter(retry)
	}
	return nil
}

// Search runs one query per requested group (all four by default), each fetching per_group+1 rows.
// With Fuzzy, the content tagged with the query follows the full-text hits, and a group where both find
// nothing runs the trigram fallback (SPEC 6).
// The text sent to the reader is truncated by decision C4, option 1 (ADR-0005 point 6); the
// response still echoes the original q.
func (s *Service) Search(ctx context.Context, req Request) (Results, error) {
	// The minimum counts the trimmed text, so a blank q is a 422 rather than an empty result (#95);
	// the maximum counts the raw q, as the contract's maxLength does.
	if n := utf8.RuneCountInString(req.Q); utf8.RuneCountInString(strings.TrimSpace(req.Q)) < minQuery || n > maxQuery {
		return Results{}, invalid("q", "q must be between 2 and 200 characters.")
	}
	// PostgreSQL text holds neither NUL nor invalid UTF-8: refuse them here rather than answer 500.
	if !utf8.ValidString(req.Q) || strings.ContainsRune(req.Q, 0) {
		return Results{}, invalid("q", "q must be valid text.")
	}
	size := defaultPerGroup
	if req.PerGroup != nil {
		size = *req.PerGroup
	}
	if size < 1 || size > maxPerGroup {
		return Results{}, invalid("per_group", "per_group must be between 1 and 20.")
	}
	groups, err := groupsOf(req.Types)
	if err != nil {
		return Results{}, err
	}
	// Only a well-formed request spends anonymous budget: a refusal above costs the caller nothing.
	if err := s.allow(ctx, req); err != nil {
		return Results{}, err
	}
	query := domain.Query{Text: domain.TruncateQuery(req.Q), Country: deref(req.Country), Lang: deref(req.Lang), Limit: size + 1}
	fuzzy := req.Fuzzy && utf8.RuneCountInString(strings.TrimSpace(req.Q)) >= minFuzzy
	out := Results{Query: req.Q, Groups: make(map[domain.Group]GroupResult, len(groups))}
	for _, g := range groups {
		hits, err := s.store.Search(ctx, g, query)
		if err != nil {
			return Results{}, err
		}
		if fuzzy && len(hits) < query.Limit {
			tagged, err := s.store.Tagged(ctx, g, query)
			if err != nil {
				return Results{}, err
			}
			hits = appendNew(hits, tagged, query.Limit)
		}
		if len(hits) == 0 && fuzzy { // nothing in this group: try near spellings
			if hits, err = s.store.Similar(ctx, g, query); err != nil {
				return Results{}, err
			}
		}
		for i := range hits {
			hits[i].Title = domain.PlainText(hits[i].Title)
		}
		result := GroupResult{Items: hits, HasMore: len(hits) > size}
		if result.HasMore {
			result.Items = hits[:size]
		}
		if result.Items == nil {
			result.Items = []domain.Hit{}
		}
		out.Groups[g] = result
	}
	if req.Cards {
		if err := s.addCards(ctx, out.Groups); err != nil {
			return Results{}, err
		}
	}
	return out, nil
}

// addCards reads the tags and covers of the whole page at once. The hits are slices, so they are filled in place.
func (s *Service) addCards(ctx context.Context, groups map[domain.Group]GroupResult) error {
	var ids []string
	for _, g := range groups {
		for _, h := range g.Items {
			ids = append(ids, h.ID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	cards, err := s.store.Cards(ctx, ids)
	if err != nil {
		return err
	}
	for _, g := range groups {
		for i := range g.Items {
			g.Items[i].Card = cards[g.Items[i].ID]
		}
	}
	return nil
}

// appendNew adds the hits of more that are not in hits yet, up to limit.
func appendNew(hits, more []domain.Hit, limit int) []domain.Hit {
	for _, m := range more {
		if len(hits) == limit {
			break
		}
		if !slices.ContainsFunc(hits, func(h domain.Hit) bool { return h.ID == m.ID }) {
			hits = append(hits, m)
		}
	}
	return hits
}

// groupsOf validates types: each must be a known group, with no repeats. None means all groups.
func groupsOf(types []string) ([]domain.Group, error) {
	if len(types) == 0 {
		return domain.Groups(), nil
	}
	groups := make([]domain.Group, 0, len(types))
	for _, t := range types {
		g := domain.Group(t)
		if !g.Valid() || slices.Contains(groups, g) {
			return nil, invalid("types", "types must list each of questions, resources, projects and learn at most once.")
		}
		groups = append(groups, g)
	}
	return groups, nil
}

func invalid(field, detail string) error {
	return apperr.New(apperr.CodeValidation, detail).WithViolations(apperr.Violation{Field: field, Code: "out_of_range"})
}

func deref(v *string) string {
	if v == nil {
		return ""
	}
	return *v
}

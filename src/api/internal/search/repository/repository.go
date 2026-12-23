// Package repository runs the ranked, bounded search queries through sqlc.
package repository

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cover"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
	"github.com/Y4NN777/Tiseo/src/api/internal/search/domain"
)

const queryTimeout = 2 * time.Second

// Repository is the sqlc adapter for the search reader.
type Repository struct{ q *dbgen.Queries }

// New returns a repository over db.
func New(db dbgen.DBTX) *Repository { return &Repository{q: dbgen.New(db)} }

// Search returns at most q.Limit hits of one group, ordered by ts_rank then id (a stable tie-breaker).
// Only the first 500 matching rows are ranked, and a query with no positive term matches nothing.
// Each group applies only the filters its table supports: learn articles have no country, so
// q.Country is ignored for them.
func (r *Repository) Search(ctx context.Context, group domain.Group, q domain.Query) ([]domain.Hit, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	country, lang := text(q.Country), text(q.Lang)
	limit := int32(q.Limit) //nolint:gosec // the limit is at most 21
	var hits []domain.Hit
	switch group {
	case domain.Questions:
		rows, err := r.q.SearchQuestions(ctx, dbgen.SearchQuestionsParams{Q: q.Text, Country: country, Lang: lang, RowLimit: limit})
		if err != nil {
			return nil, fmt.Errorf("search %s: %w", group, err)
		}
		for _, row := range rows {
			hits = append(hits, hit(group, row.ID, row.Title, row.Excerpt, row.Language, row.PublishedAt))
		}
	case domain.Resources:
		rows, err := r.q.SearchResources(ctx, dbgen.SearchResourcesParams{Q: q.Text, Country: country, Lang: lang, RowLimit: limit})
		if err != nil {
			return nil, fmt.Errorf("search %s: %w", group, err)
		}
		for _, row := range rows {
			hits = append(hits, hit(group, row.ID, row.Title, row.Excerpt, row.Language, row.PublishedAt))
		}
	case domain.Projects:
		rows, err := r.q.SearchProjects(ctx, dbgen.SearchProjectsParams{Q: q.Text, Country: country, Lang: lang, RowLimit: limit})
		if err != nil {
			return nil, fmt.Errorf("search %s: %w", group, err)
		}
		for _, row := range rows {
			hits = append(hits, hit(group, row.ID, row.Title, row.Excerpt, row.Language, row.PublishedAt))
		}
	case domain.Learn:
		rows, err := r.q.SearchLearn(ctx, dbgen.SearchLearnParams{Q: q.Text, Lang: lang, RowLimit: limit})
		if err != nil {
			return nil, fmt.Errorf("search %s: %w", group, err)
		}
		for _, row := range rows {
			hits = append(hits, hit(group, row.ID, row.Title, row.Excerpt, row.Language, row.PublishedAt))
		}
	default:
		return nil, fmt.Errorf("search: unknown group %q", group)
	}
	if hits == nil {
		hits = []domain.Hit{}
	}
	return hits, nil
}

// Similar is the typo-tolerant fallback of one group: titles or names holding a word close to q.Text
// (pg_trgm word similarity over the trigram indexes of migration 00010), best first, with the same
// visibility predicates and filters as Search. Its rows have the shape of the full-text rows.
func (r *Repository) Similar(ctx context.Context, group domain.Group, q domain.Query) ([]domain.Hit, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	country, lang := text(q.Country), text(q.Lang)
	limit := int32(q.Limit) //nolint:gosec // the limit is at most 21
	var rows []dbgen.SearchQuestionsRow
	var err error
	switch group {
	case domain.Questions:
		var got []dbgen.SimilarQuestionsRow
		got, err = r.q.SimilarQuestions(ctx, dbgen.SimilarQuestionsParams{Q: q.Text, Country: country, Lang: lang, RowLimit: limit})
		rows = convert(got)
	case domain.Resources:
		var got []dbgen.SimilarResourcesRow
		got, err = r.q.SimilarResources(ctx, dbgen.SimilarResourcesParams{Q: q.Text, Country: country, Lang: lang, RowLimit: limit})
		rows = convert(got)
	case domain.Projects:
		var got []dbgen.SimilarProjectsRow
		got, err = r.q.SimilarProjects(ctx, dbgen.SimilarProjectsParams{Q: q.Text, Country: country, Lang: lang, RowLimit: limit})
		rows = convert(got)
	case domain.Learn:
		var got []dbgen.SimilarLearnRow
		got, err = r.q.SimilarLearn(ctx, dbgen.SimilarLearnParams{Q: q.Text, Lang: lang, RowLimit: limit})
		rows = convert(got)
	default:
		return nil, fmt.Errorf("similar: unknown group %q", group)
	}
	if err != nil {
		return nil, fmt.Errorf("similar %s: %w", group, err)
	}
	hits := make([]domain.Hit, 0, len(rows))
	for _, row := range rows {
		hits = append(hits, hit(group, row.ID, row.Title, row.Excerpt, row.Language, row.PublishedAt))
	}
	return hits, nil
}

// Tagged returns the content of one group whose tag is named by q.Text, newest first, with the same
// visibility predicates and filters as Search. Its rows have the shape of the full-text rows.
func (r *Repository) Tagged(ctx context.Context, group domain.Group, q domain.Query) ([]domain.Hit, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	country, lang := text(q.Country), text(q.Lang)
	limit := int32(q.Limit) //nolint:gosec // the limit is at most 21
	var rows []dbgen.SearchQuestionsRow
	var err error
	switch group {
	case domain.Questions:
		var got []dbgen.TaggedQuestionsRow
		got, err = r.q.TaggedQuestions(ctx, dbgen.TaggedQuestionsParams{Q: q.Text, Country: country, Lang: lang, RowLimit: limit})
		rows = convert(got)
	case domain.Resources:
		var got []dbgen.TaggedResourcesRow
		got, err = r.q.TaggedResources(ctx, dbgen.TaggedResourcesParams{Q: q.Text, Country: country, Lang: lang, RowLimit: limit})
		rows = convert(got)
	case domain.Projects:
		var got []dbgen.TaggedProjectsRow
		got, err = r.q.TaggedProjects(ctx, dbgen.TaggedProjectsParams{Q: q.Text, Country: country, Lang: lang, RowLimit: limit})
		rows = convert(got)
	case domain.Learn:
		var got []dbgen.TaggedLearnRow
		got, err = r.q.TaggedLearn(ctx, dbgen.TaggedLearnParams{Q: q.Text, Lang: lang, RowLimit: limit})
		rows = convert(got)
	default:
		return nil, fmt.Errorf("tagged: unknown group %q", group)
	}
	if err != nil {
		return nil, fmt.Errorf("tagged %s: %w", group, err)
	}
	hits := make([]domain.Hit, 0, len(rows))
	for _, row := range rows {
		hits = append(hits, hit(group, row.ID, row.Title, row.Excerpt, row.Language, row.PublishedAt))
	}
	return hits, nil
}

// Cards returns the tags and cover of the given hits, keyed by id.
func (r *Repository) Cards(ctx context.Context, ids []string) (map[string]domain.Card, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	keys := make([]pgtype.UUID, len(ids))
	for i, id := range ids {
		if err := keys[i].Scan(id); err != nil {
			return nil, fmt.Errorf("search cards: %w", err)
		}
	}
	rows, err := r.q.SearchCards(ctx, keys)
	if err != nil {
		return nil, fmt.Errorf("search cards: %w", err)
	}
	cards := make(map[string]domain.Card, len(rows))
	for _, row := range rows {
		cards[uuid.UUID(row.ID.Bytes).String()] = domain.Card{Tags: row.Tags, Cover: cover.FromRow(
			pgtype.Int2{Int16: row.CoverVariant, Valid: row.CoverVariant >= 0}, text(row.CoverFamily))}
	}
	return cards, nil
}

// similarRow is any of the trigram and tag rows: sqlc gives each query its own type, all with the
// fields of SearchQuestionsRow, so each converts to it.
type similarRow interface {
	dbgen.SimilarQuestionsRow | dbgen.SimilarResourcesRow | dbgen.SimilarProjectsRow | dbgen.SimilarLearnRow |
		dbgen.TaggedQuestionsRow | dbgen.TaggedResourcesRow | dbgen.TaggedProjectsRow | dbgen.TaggedLearnRow
}

func convert[R similarRow](rows []R) []dbgen.SearchQuestionsRow {
	out := make([]dbgen.SearchQuestionsRow, len(rows))
	for i, row := range rows {
		out[i] = dbgen.SearchQuestionsRow(row)
	}
	return out
}

// hit maps one row. A NULL published_at (a learn article that was never published cannot match, but the
// column is nullable) is the zero Timestamptz, whose Time is already the zero time.
func hit(group domain.Group, id pgtype.UUID, title, excerpt, lang string, publishedAt pgtype.Timestamptz) domain.Hit {
	return domain.Hit{Type: group, ID: uuid.UUID(id.Bytes).String(), Title: title, Snippet: domain.Snippet(excerpt), Lang: lang, PublishedAt: publishedAt.Time.UTC()}
}

func text(s string) pgtype.Text {
	if s == "" {
		return pgtype.Text{}
	}
	return pgtype.Text{String: s, Valid: true}
}

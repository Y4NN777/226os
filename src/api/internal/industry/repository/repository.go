// Package repository is the sqlc adapter of the « À suivre » store (ADR-0020).
package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/industry/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
)

const (
	queryTimeout = 2 * time.Second
	writeTimeout = 5 * time.Second
)

// Beginner is a DBTX that can also open a transaction (*pgxpool.Pool, *pgx.Conn).
type Beginner interface {
	dbgen.DBTX
	Begin(ctx context.Context) (pgx.Tx, error)
}

// Repository implements the store of the service and of the refresh job.
type Repository struct {
	db Beginner
	q  *dbgen.Queries
}

// New returns a repository over db.
func New(db Beginner) *Repository { return &Repository{db: db, q: dbgen.New(db)} }

// List returns one page of links, newest first.
func (r *Repository) List(ctx context.Context, q domain.LinkQuery) ([]domain.Link, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	params := dbgen.ListIndustryLinksParams{
		Sources: q.Sources, Since: timestamp(q.Since),
		RowLimit: int32(q.Limit), //nolint:gosec // page size is at most 51
	}
	if !q.AfterPublished.IsZero() {
		id, err := uuid.Parse(q.AfterID)
		if err != nil {
			return nil, fmt.Errorf("industry list: bad id: %w", err)
		}
		params.AfterPublished, params.AfterID = timestamp(q.AfterPublished), pgtype.UUID{Bytes: id, Valid: true}
	}
	rows, err := r.q.ListIndustryLinks(ctx, params)
	if err != nil {
		return nil, fmt.Errorf("industry list: %w", err)
	}
	out := make([]domain.Link, len(rows))
	for i, row := range rows {
		out[i] = domain.Link{
			ID: uuid.UUID(row.ID.Bytes).String(), URL: row.Url, Title: row.Title, Source: row.Source, PublishedAt: row.PublishedAt.Time,
		}
	}
	return out, nil
}

// SourcesWithLinks returns, among sources, the keys that have a link published since a date.
func (r *Repository) SourcesWithLinks(ctx context.Context, sources []string, since time.Time) ([]string, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	out, err := r.q.IndustrySourcesWithLinks(ctx, dbgen.IndustrySourcesWithLinksParams{Sources: sources, Since: timestamp(since)})
	if err != nil {
		return nil, fmt.Errorf("industry sources with links: %w", err)
	}
	return out, nil
}

// Claim marks a source as tried now and returns its validators; ok is false when it was already tried after notAfter.
func (r *Repository) Claim(ctx context.Context, source string, now, notAfter time.Time) (domain.Validators, bool, error) {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	row, err := r.q.ClaimIndustrySource(ctx, dbgen.ClaimIndustrySourceParams{Source: source, TriedAt: timestamp(now), NotAfter: timestamp(notAfter)})
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.Validators{}, false, nil
	}
	if err != nil {
		return domain.Validators{}, false, fmt.Errorf("industry claim: %w", err)
	}
	return domain.Validators{ETag: row.Etag, LastModified: row.LastModified}, true, nil
}

// Replace stores what a feed says in one transaction: its links, the removal of those it withdrew since oldest, and the
// validators of the answer. On any error nothing changes, the validators included, so the next pass reads it again.
func (r *Repository) Replace(ctx context.Context, source string, links []domain.Link, oldest time.Time, v domain.Validators) error {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	err := pgx.BeginFunc(ctx, r.db, func(tx pgx.Tx) error {
		q := r.q.WithTx(tx)
		kept := make([]string, len(links))
		for i, l := range links {
			kept[i] = l.URL
			if err := q.UpsertIndustryLink(ctx, dbgen.UpsertIndustryLinkParams{
				Url: l.URL, Title: l.Title, Source: source, PublishedAt: timestamp(l.PublishedAt),
			}); err != nil {
				return err
			}
		}
		if err := q.DeleteWithdrawnIndustryLinks(ctx, dbgen.DeleteWithdrawnIndustryLinksParams{Source: source, Oldest: timestamp(oldest), Kept: kept}); err != nil {
			return err
		}
		return q.SaveIndustryValidators(ctx, dbgen.SaveIndustryValidatorsParams{Source: source, Etag: v.ETag, LastModified: v.LastModified})
	})
	if err != nil {
		return fmt.Errorf("industry replace: %w", err)
	}
	return nil
}

// Expire deletes the links published before a date, and those of any source that is not in sources.
func (r *Repository) Expire(ctx context.Context, before time.Time, sources []string) error {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	if err := r.q.ExpireIndustryLinks(ctx, dbgen.ExpireIndustryLinksParams{Before: timestamp(before), Sources: sources}); err != nil {
		return fmt.Errorf("industry expire: %w", err)
	}
	return nil
}

func timestamp(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t.UTC(), Valid: true} }

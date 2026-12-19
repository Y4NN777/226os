// Package repository is the sqlc adapter of the shared readings.
package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/226os/src/api/internal/platform/dbgen"
	"github.com/Y4NN777/226os/src/api/internal/readings/domain"
)

const queryTimeout = 2 * time.Second

// Repository implements the store of the service.
type Repository struct{ q *dbgen.Queries }

// New returns a repository over db.
func New(db dbgen.DBTX) *Repository { return &Repository{q: dbgen.New(db)} }

// List returns one page of published readings, newest first.
func (r *Repository) List(ctx context.Context, q domain.Query) ([]domain.Reading, error) {
	params := dbgen.ListSharedReadingsParams{
		Theme:    pgtype.Text{String: q.Theme, Valid: q.Theme != ""},
		RowLimit: int32(q.Limit), //nolint:gosec // page size is at most 51
	}
	if !q.AfterCreated.IsZero() {
		id, err := parseID(q.AfterID)
		if err != nil {
			return nil, err
		}
		params.AfterCreated, params.AfterID = pgtype.Timestamptz{Time: q.AfterCreated.UTC(), Valid: true}, id
	}
	return r.list(ctx, params)
}

// Get returns one published reading.
func (r *Repository) Get(ctx context.Context, id string) (domain.Reading, error) {
	only, err := parseID(id)
	if err != nil {
		return domain.Reading{}, err
	}
	found, err := r.list(ctx, dbgen.ListSharedReadingsParams{OnlyID: only, RowLimit: 1})
	if err != nil {
		return domain.Reading{}, err
	}
	if len(found) == 0 {
		return domain.Reading{}, domain.ErrNotFound
	}
	return found[0], nil
}

func (r *Repository) list(ctx context.Context, params dbgen.ListSharedReadingsParams) ([]domain.Reading, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	rows, err := r.q.ListSharedReadings(ctx, params)
	if err != nil {
		return nil, fmt.Errorf("readings list: %w", err)
	}
	out := make([]domain.Reading, len(rows))
	for i, row := range rows {
		out[i] = domain.Reading{
			ID: idString(row.ID), URL: row.Url, Title: row.Title, Reason: row.Reason, Lang: row.Language, Theme: row.Theme,
			SharedBy:  domain.Person{ID: idString(row.MemberID), Username: row.Username, DisplayName: row.DisplayName, Country: row.Country},
			CreatedAt: row.CreatedAt.Time,
		}
	}
	return out, nil
}

// CountSince is how many readings a member shared since a date.
func (r *Repository) CountSince(ctx context.Context, memberID string, since time.Time) (int, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	member, err := parseID(memberID)
	if err != nil {
		return 0, err
	}
	n, err := r.q.CountRecentReadings(ctx, dbgen.CountRecentReadingsParams{MemberID: member, Since: pgtype.Timestamptz{Time: since.UTC(), Valid: true}})
	if err != nil {
		return 0, fmt.Errorf("readings count: %w", err)
	}
	return int(n), nil
}

// Create stores a reading and returns its id; domain.ErrAlreadyShared when the address is already there.
func (r *Repository) Create(ctx context.Context, in domain.NewReading) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	member, err := parseID(in.MemberID)
	if err != nil {
		return "", err
	}
	id, err := r.q.InsertSharedReading(ctx, dbgen.InsertSharedReadingParams{
		MemberID: member, Url: in.URL, Title: in.Title, Reason: in.Reason, Language: in.Lang, Theme: in.Theme,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", domain.ErrAlreadyShared
	}
	if err != nil {
		return "", fmt.Errorf("readings create: %w", err)
	}
	return idString(id), nil
}

// Member is who shared a published reading.
func (r *Repository) Member(ctx context.Context, id string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	reading, err := parseID(id)
	if err != nil {
		return "", err
	}
	member, err := r.q.SharedReadingMember(ctx, reading)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", domain.ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("readings member: %w", err)
	}
	return idString(member), nil
}

// Delete removes a published reading of memberID; domain.ErrNotFound when there is none.
func (r *Repository) Delete(ctx context.Context, id, memberID string) error {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	reading, err := parseID(id)
	if err != nil {
		return err
	}
	member, err := parseID(memberID)
	if err != nil {
		return err
	}
	n, err := r.q.DeleteSharedReading(ctx, dbgen.DeleteSharedReadingParams{ID: reading, MemberID: member})
	if err != nil {
		return fmt.Errorf("readings delete: %w", err)
	}
	if n == 0 {
		return domain.ErrNotFound
	}
	return nil
}

// Report stores a report with a copy of the texts. domain.ErrNotFound when the reading went away meanwhile,
// domain.ErrAlreadyReported when this person had reported it before.
func (r *Repository) Report(ctx context.Context, in domain.NewReport) error {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	reading, err := parseID(in.ReadingID)
	if err != nil {
		return err
	}
	reporter, err := parseID(in.ReporterID)
	if err != nil {
		return err
	}
	row, err := r.q.ReportReading(ctx, dbgen.ReportReadingParams{ReadingID: reading, ReporterID: reporter, Reason: in.Reason, Comment: in.Comment})
	switch {
	case err != nil:
		return fmt.Errorf("readings report: %w", err)
	case !row.Found:
		return domain.ErrNotFound
	case !row.Created:
		return domain.ErrAlreadyReported
	}
	return nil
}

func parseID(raw string) (pgtype.UUID, error) {
	id, err := uuid.Parse(raw)
	if err != nil {
		return pgtype.UUID{}, fmt.Errorf("readings id: %w", err)
	}
	return pgtype.UUID{Bytes: id, Valid: true}, nil
}

func idString(id pgtype.UUID) string { return uuid.UUID(id.Bytes).String() }

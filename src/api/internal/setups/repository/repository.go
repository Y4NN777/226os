// Package repository is the sqlc adapter of the setups.
package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/226os/src/api/internal/platform/cover"
	"github.com/Y4NN777/226os/src/api/internal/platform/dbgen"
	"github.com/Y4NN777/226os/src/api/internal/setups/domain"
)

const (
	queryTimeout = 2 * time.Second
	// filesTimeout bounds the calls that carry up to 2 MB of files.
	filesTimeout = 10 * time.Second
)

// Repository implements the store of the service.
type Repository struct{ q *dbgen.Queries }

// New returns a repository over db.
func New(db dbgen.DBTX) *Repository { return &Repository{q: dbgen.New(db)} }

// List returns one page of the setups q.Viewer may read, newest first, without their files.
func (r *Repository) List(ctx context.Context, q domain.Query) ([]domain.Setup, error) {
	viewer, err := optionalID(q.Viewer)
	if err != nil {
		return nil, err
	}
	params := dbgen.ListSetupsParams{
		ViewerID:   viewer,
		Author:     pgtype.Text{String: q.Author, Valid: q.Author != ""},
		Repository: pgtype.Text{String: q.Repository, Valid: q.Repository != ""},
		RowLimit:   int32(q.Limit), //nolint:gosec // page size is at most 51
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

// Get returns one setup with its files; domain.ErrNotFound when viewer may not read it.
func (r *Repository) Get(ctx context.Context, id, viewer string) (domain.Setup, error) {
	only, err := parseID(id)
	if err != nil {
		return domain.Setup{}, err
	}
	viewerID, err := optionalID(viewer)
	if err != nil {
		return domain.Setup{}, err
	}
	found, err := r.list(ctx, dbgen.ListSetupsParams{ViewerID: viewerID, OnlyID: only, RowLimit: 1})
	if err != nil {
		return domain.Setup{}, err
	}
	if len(found) == 0 {
		return domain.Setup{}, domain.ErrNotFound
	}
	ctx, cancel := context.WithTimeout(ctx, filesTimeout)
	defer cancel()
	rows, err := r.q.ListSetupFiles(ctx, only)
	if err != nil {
		return domain.Setup{}, fmt.Errorf("setups files: %w", err)
	}
	setup := found[0]
	setup.Files = make([]domain.File, len(rows))
	for i, row := range rows {
		setup.Files[i] = domain.File{Path: row.Path, Kind: domain.Kind(row.Kind), Content: row.Content}
	}
	return setup, nil
}

func (r *Repository) list(ctx context.Context, params dbgen.ListSetupsParams) ([]domain.Setup, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	rows, err := r.q.ListSetups(ctx, params)
	if err != nil {
		return nil, fmt.Errorf("setups list: %w", err)
	}
	out := make([]domain.Setup, len(rows))
	for i, row := range rows {
		out[i] = domain.Setup{
			ID: idString(row.ID), Title: row.Title, Summary: row.Summary,
			Author:      domain.Person{ID: idString(row.AuthorID), Username: row.Username, DisplayName: row.DisplayName, Country: row.Country},
			Professions: row.Professions, Tools: row.Tools, Steps: row.Steps, Lesson: row.Lesson,
			Source: domain.Source(row.Source), GitHubURL: row.GithubUrl,
			Pieces: domain.Pieces{
				Agents: int(row.Agents), Skills: int(row.Skills), Rules: int(row.Rules),
				Hooks: int(row.Hooks), MCP: int(row.Mcp), Commands: int(row.Commands),
			},
			FileCount: int(row.FileCount), CreatedAt: row.CreatedAt.Time, Cover: cover.FromRow(row.CoverVariant, row.CoverFamily),
		}
	}
	return out, nil
}

// Create stores a setup and its files, and returns its id; domain.ErrTooMany when the member already has most of them.
func (r *Repository) Create(ctx context.Context, in domain.NewSetup, most int) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, filesTimeout)
	defer cancel()
	author, err := parseID(in.AuthorID)
	if err != nil {
		return "", err
	}
	variant, family := in.Cover.Columns()
	params := dbgen.InsertSetupParams{
		AuthorID: author, Title: in.Title, Summary: in.Summary, Professions: in.Professions, Tools: in.Tools,
		Steps:  append([]string{}, in.Steps...), // nil would be stored as NULL
		Lesson: in.Lesson, Source: string(in.Source), GithubUrl: in.GitHubURL,
		CoverVariant: variant, CoverFamily: family,
		MaxSetups: int32(most), //nolint:gosec // the service passes a constant
	}
	for _, f := range in.Files {
		params.Paths, params.Kinds, params.Contents = append(params.Paths, f.Path), append(params.Kinds, string(f.Kind)), append(params.Contents, f.Content)
	}
	id, err := r.q.InsertSetup(ctx, params)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", domain.ErrTooMany
	}
	if err != nil {
		return "", fmt.Errorf("setups create: %w", err)
	}
	return idString(id), nil
}

// Delete removes a published setup of authorID with its files; domain.ErrNotFound when there is none.
func (r *Repository) Delete(ctx context.Context, id, authorID string) error {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	setup, err := parseID(id)
	if err != nil {
		return err
	}
	author, err := parseID(authorID)
	if err != nil {
		return err
	}
	n, err := r.q.DeleteSetup(ctx, dbgen.DeleteSetupParams{ID: setup, AuthorID: author})
	if err != nil {
		return fmt.Errorf("setups delete: %w", err)
	}
	if n == 0 {
		return domain.ErrNotFound
	}
	return nil
}

// Report stores a report with a copy of the texts. domain.ErrNotFound when the reporter cannot read the setup,
// domain.ErrOwnSetup when they wrote it, domain.ErrAlreadyReported when they had reported it before.
func (r *Repository) Report(ctx context.Context, in domain.NewReport) error {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	setup, err := parseID(in.SetupID)
	if err != nil {
		return err
	}
	reporter, err := parseID(in.ReporterID)
	if err != nil {
		return err
	}
	row, err := r.q.ReportSetup(ctx, dbgen.ReportSetupParams{SetupID: setup, ReporterID: reporter, Reason: in.Reason, Comment: in.Comment})
	switch {
	case err != nil:
		return fmt.Errorf("setups report: %w", err)
	case !row.Found:
		return domain.ErrNotFound
	case row.Own:
		return domain.ErrOwnSetup
	case !row.Created:
		return domain.ErrAlreadyReported
	}
	return nil
}

// optionalID is NULL for an empty id: the caller is a visitor.
func optionalID(raw string) (pgtype.UUID, error) {
	if raw == "" {
		return pgtype.UUID{}, nil
	}
	return parseID(raw)
}

func parseID(raw string) (pgtype.UUID, error) {
	id, err := uuid.Parse(raw)
	if err != nil {
		return pgtype.UUID{}, fmt.Errorf("setups id: %w", err)
	}
	return pgtype.UUID{Bytes: id, Valid: true}, nil
}

func idString(id pgtype.UUID) string { return uuid.UUID(id.Bytes).String() }

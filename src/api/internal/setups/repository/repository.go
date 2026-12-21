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

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cover"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups/domain"
)

const (
	queryTimeout = 2 * time.Second
	// filesTimeout bounds the calls that carry up to 2 MB of files.
	filesTimeout = 10 * time.Second
)

// Beginner is a DBTX that can also open a transaction (*pgxpool.Pool, *pgx.Conn).
type Beginner interface {
	dbgen.DBTX
	Begin(ctx context.Context) (pgx.Tx, error)
}

// Repository implements the store of the service.
type Repository struct {
	db Beginner
	q  *dbgen.Queries
}

// New returns a repository over db.
func New(db Beginner) *Repository { return &Repository{db: db, q: dbgen.New(db)} }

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
			Author: domain.Person{
				ID: idString(row.AuthorID), Username: row.Username, DisplayName: row.DisplayName, Country: row.Country, Private: row.AuthorHidden,
			},
			Professions: row.Professions, Tools: row.Tools, Steps: row.Steps, Lesson: row.Lesson,
			Source: domain.Source(row.Source), GitHubURL: row.GithubUrl,
			Pieces: domain.Pieces{
				Agents: int(row.Agents), Skills: int(row.Skills), Rules: int(row.Rules),
				Hooks: int(row.Hooks), MCP: int(row.Mcp), Commands: int(row.Commands),
			},
			FileCount: int(row.FileCount), CreatedAt: row.CreatedAt.Time, Cover: cover.FromRow(row.CoverVariant, row.CoverFamily),
			Visibility: domain.Visibility(row.OwnVisibility),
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
		CoverVariant: variant, CoverFamily: family, Visibility: string(in.Visibility),
		MaxSetups: int32(most), //nolint:gosec // the service passes a constant
	}
	params.Paths, params.Kinds, params.Contents = columns(in.Files)
	id, err := r.q.InsertSetup(ctx, params)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", domain.ErrTooMany
	}
	if err != nil {
		return "", fmt.Errorf("setups create: %w", err)
	}
	return idString(id), nil
}

// Update locks a published setup of authorID, lets change say what it becomes, and stores that with its files in one
// transaction. domain.ErrNotFound when there is none; an error from change stores nothing and is returned as it is.
func (r *Repository) Update(ctx context.Context, id, authorID string, change func(domain.Setup) (domain.NewSetup, error)) error {
	ctx, cancel := context.WithTimeout(ctx, filesTimeout)
	defer cancel()
	setup, err := parseID(id)
	if err != nil {
		return err
	}
	author, err := parseID(authorID)
	if err != nil {
		return err
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return fmt.Errorf("setups update begin: %w", err)
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	q := dbgen.New(tx)
	row, err := q.LockSetup(ctx, dbgen.LockSetupParams{ID: setup, AuthorID: author})
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("setups lock: %w", err)
	}
	in, err := change(domain.Setup{
		ID: id, Title: row.Title, Summary: row.Summary, Professions: row.Professions, Tools: row.Tools, Steps: row.Steps,
		Lesson: row.Lesson, Source: domain.Source(row.Source), GitHubURL: row.GithubUrl, FileCount: int(row.FileCount),
		Cover: cover.FromRow(row.CoverVariant, row.CoverFamily), Visibility: domain.Visibility(row.Visibility),
	})
	if err != nil {
		return err
	}
	paths, kinds, contents := columns(in.Files)
	variant, family := in.Cover.Columns()
	if err := q.UpdateSetup(ctx, dbgen.UpdateSetupParams{
		ID: setup, Title: in.Title, Summary: in.Summary, Professions: in.Professions, Tools: in.Tools, Steps: append([]string{}, in.Steps...),
		Lesson: in.Lesson, Source: string(in.Source), GithubUrl: in.GitHubURL, KeepFiles: in.KeepFiles, Contents: contents,
		CoverVariant: variant, CoverFamily: family, Visibility: string(in.Visibility),
	}); err != nil {
		return fmt.Errorf("setups update: %w", err)
	}
	if !in.KeepFiles {
		if err := q.DeleteSetupFiles(ctx, setup); err != nil {
			return fmt.Errorf("setups update, old files: %w", err)
		}
		if err := q.InsertSetupFiles(ctx, dbgen.InsertSetupFilesParams{SetupID: setup, Paths: paths, Kinds: kinds, Contents: contents}); err != nil {
			return fmt.Errorf("setups update, new files: %w", err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("setups update commit: %w", err)
	}
	return nil
}

// columns is the files as one list per column, empty and never nil: nil would be stored as NULL.
func columns(files []domain.File) (paths, kinds, contents []string) {
	paths, kinds, contents = make([]string, len(files)), make([]string, len(files)), make([]string, len(files))
	for i, f := range files {
		paths[i], kinds[i], contents[i] = f.Path, string(f.Kind), f.Content
	}
	return paths, kinds, contents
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

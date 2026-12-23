// Package repository is the sqlc adapter of the follows.
package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/follow/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
)

const queryTimeout = 2 * time.Second

// Repository implements the store of the service.
type Repository struct {
	q    *dbgen.Queries
	demo bool
}

// New returns a repository over db. demo also opens demo accounts.
func New(db dbgen.DBTX, demo bool) *Repository { return &Repository{q: dbgen.New(db), demo: demo} }

// State is what followerID may know about target; domain.ErrNotFound when they cannot open it.
func (r *Repository) State(ctx context.Context, followerID string, target domain.Target) (domain.State, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	follower, project, err := ids(followerID, target)
	if err != nil {
		return domain.State{}, err
	}
	var out domain.State
	if target.Kind == domain.Person {
		out.Following, err = r.q.PersonFollowState(ctx, dbgen.PersonFollowStateParams{FollowerID: follower, Username: target.Ref, IncludeDemo: r.demo})
	} else {
		var row dbgen.ProjectFollowStateRow
		row, err = r.q.ProjectFollowState(ctx, dbgen.ProjectFollowStateParams{FollowerID: follower, ProjectID: project})
		n := int(row.Followers)
		out = domain.State{Following: row.Following, Followers: &n}
	}
	if err != nil {
		return domain.State{}, failure("state", err)
	}
	return out, nil
}

// Follow stores a follow, once. domain.ErrNotFound when the follower cannot open the target, domain.ErrOwn when it is
// theirs, or them.
func (r *Repository) Follow(ctx context.Context, followerID string, target domain.Target) error {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	follower, project, err := ids(followerID, target)
	if err != nil {
		return err
	}
	var own bool
	if target.Kind == domain.Person {
		own, err = r.q.FollowPerson(ctx, dbgen.FollowPersonParams{FollowerID: follower, Username: target.Ref, IncludeDemo: r.demo})
	} else {
		own, err = r.q.FollowProject(ctx, dbgen.FollowProjectParams{FollowerID: follower, ProjectID: project})
	}
	switch {
	case err != nil:
		return failure("create", err)
	case own:
		return domain.ErrOwn
	}
	return nil
}

// Unfollow removes a follow. It says nothing about one that is not there.
func (r *Repository) Unfollow(ctx context.Context, followerID string, target domain.Target) error {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	follower, project, err := ids(followerID, target)
	if err != nil {
		return err
	}
	if target.Kind == domain.Person {
		err = r.q.UnfollowPerson(ctx, dbgen.UnfollowPersonParams{FollowerID: follower, Username: target.Ref})
	} else {
		err = r.q.UnfollowProject(ctx, dbgen.UnfollowProjectParams{FollowerID: follower, ProjectID: project})
	}
	if err != nil {
		return failure("delete", err)
	}
	return nil
}

// List returns one page of what a member follows and can still open, latest first.
func (r *Repository) List(ctx context.Context, q domain.Query) ([]domain.Follow, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	follower, err := parseID(q.FollowerID)
	if err != nil {
		return nil, err
	}
	params := dbgen.ListFollowsParams{
		IncludeDemo: r.demo, FollowerID: follower, Kind: pgtype.Text{String: string(q.Kind), Valid: q.Kind != ""},
		RowLimit: int32(q.Limit), //nolint:gosec // page size is at most 51
	}
	if !q.AfterAt.IsZero() {
		if params.AfterID, err = parseID(q.AfterID); err != nil {
			return nil, err
		}
		params.AfterCreated = pgtype.Timestamptz{Time: q.AfterAt.UTC(), Valid: true}
	}
	rows, err := r.q.ListFollows(ctx, params)
	if err != nil {
		return nil, failure("list", err)
	}
	out := make([]domain.Follow, len(rows))
	for i, row := range rows {
		out[i] = domain.Follow{ID: idString(row.ID), Kind: domain.Person, At: row.CreatedAt.Time}
		if row.IsProject {
			out[i].Kind, out[i].ProjectID, out[i].Name, out[i].Summary = domain.Project, idString(row.ProjectID), row.Name, row.Summary
		} else {
			out[i].PersonID, out[i].Username, out[i].DisplayName = idString(row.PersonID), row.Username, row.DisplayName
		}
	}
	return out, nil
}

// ids reads the follower and, for a project, its id.
func ids(followerID string, target domain.Target) (follower, project pgtype.UUID, err error) {
	if follower, err = parseID(followerID); err == nil && target.Kind == domain.Project {
		project, err = parseID(target.Ref)
	}
	return follower, project, err
}

func failure(what string, err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrNotFound
	}
	return fmt.Errorf("follow %s: %w", what, err)
}

func parseID(raw string) (pgtype.UUID, error) {
	id, err := uuid.Parse(raw)
	if err != nil {
		return pgtype.UUID{}, fmt.Errorf("follow id: %w", err)
	}
	return pgtype.UUID{Bytes: id, Valid: true}, nil
}

func idString(id pgtype.UUID) string { return uuid.UUID(id.Bytes).String() }

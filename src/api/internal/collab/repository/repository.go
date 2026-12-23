// Package repository implements the collaboration store over sqlc. It translates driver errors to
// domain sentinels.
package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/collab/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
)

const (
	queryTimeout = 2 * time.Second
	writeTimeout = 5 * time.Second

	nameUnique = "project_channels_name_uq"
)

// Beginner is a DBTX that can also open a transaction.
type Beginner interface {
	dbgen.DBTX
	Begin(ctx context.Context) (pgx.Tx, error)
}

// Repository implements the collaboration store.
type Repository struct {
	db Beginner
	q  *dbgen.Queries
}

// New returns a repository over db.
func New(db Beginner) *Repository { return &Repository{db: db, q: dbgen.New(db)} }

// Project returns what the viewer is to a published project. An empty viewerID is anonymous.
func (r *Repository) Project(ctx context.Context, projectID, viewerID string) (domain.ProjectAccess, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	ids, err := parse(projectID, viewerID)
	if err != nil {
		return domain.ProjectAccess{}, err
	}
	row, err := r.q.CollabProject(ctx, dbgen.CollabProjectParams{ProjectID: ids[0], ViewerID: ids[1]})
	if err != nil {
		return domain.ProjectAccess{}, mapped("project", err)
	}
	return domain.ProjectAccess{OwnerID: text(row.OwnerID), Visibility: row.Visibility, IsMember: row.IsMember}, nil
}

// Channel returns what a decision needs to know about a channel.
func (r *Repository) Channel(ctx context.Context, channelID, viewerID string) (domain.ChannelAccess, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	ids, err := parse(channelID, viewerID)
	if err != nil {
		return domain.ChannelAccess{}, err
	}
	return channelAccess(ctx, r.q, ids[0], ids[1])
}

func channelAccess(ctx context.Context, q *dbgen.Queries, channel, viewer pgtype.UUID) (domain.ChannelAccess, error) {
	row, err := q.ChannelAccess(ctx, dbgen.ChannelAccessParams{ChannelID: channel, ViewerID: viewer})
	if err != nil {
		return domain.ChannelAccess{}, mapped("channel", err)
	}
	return domain.ChannelAccess{
		ProjectAccess: domain.ProjectAccess{OwnerID: text(row.OwnerID), Visibility: row.Visibility, IsMember: row.IsMember},
		ProjectID:     text(row.ProjectID), Kind: row.Kind, Audience: row.Audience, Archived: row.Archived,
	}, nil
}

// ListChannels returns the channels a caller with these two facts may read.
func (r *Repository) ListChannels(ctx context.Context, projectID string, signedIn, inTeam bool) ([]domain.Channel, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	ids, err := parse(projectID)
	if err != nil {
		return nil, err
	}
	rows, err := r.q.ListChannels(ctx, dbgen.ListChannelsParams{ProjectID: ids[0], SignedIn: signedIn, InTeam: inTeam})
	if err != nil {
		return nil, mapped("list channels", err)
	}
	out := make([]domain.Channel, len(rows))
	for i, row := range rows {
		out[i] = channel(dbgen.GetChannelRow(row))
	}
	return out, nil
}

// GetChannel returns one channel. Authorization is the caller's.
func (r *Repository) GetChannel(ctx context.Context, channelID string) (domain.Channel, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	ids, err := parse(channelID)
	if err != nil {
		return domain.Channel{}, err
	}
	row, err := r.q.GetChannel(ctx, ids[0])
	if err != nil {
		return domain.Channel{}, mapped("get channel", err)
	}
	return channel(row), nil
}

func channel(row dbgen.GetChannelRow) domain.Channel {
	return domain.Channel{
		ID: text(row.ID), ProjectID: text(row.ProjectID), Kind: row.Kind, Name: row.Name, Audience: row.Audience,
		NeedID: text(row.NeedID), NeedStatus: row.NeedStatus, CreatedAt: row.CreatedAt.Time,
		ArchivedAt: instant(row.ArchivedAt), LastMessageAt: instant(row.LastMessageAt),
	}
}

// CreateChannel inserts a channel of the owner's own.
func (r *Repository) CreateChannel(ctx context.Context, in domain.NewChannel) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	ids, err := parse(in.ProjectID, in.CreatedBy)
	if err != nil {
		return "", err
	}
	id, err := r.q.InsertChannel(ctx, dbgen.InsertChannelParams{ProjectID: ids[0], CreatedBy: ids[1], Name: in.Name, Audience: in.Audience})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", domain.ErrTooManyChannels
	}
	if err != nil {
		return "", mapped("insert channel", err)
	}
	return text(id), nil
}

// UpdateChannel applies a patch.
func (r *Repository) UpdateChannel(ctx context.Context, channelID string, p domain.ChannelPatch) error {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	ids, err := parse(channelID)
	if err != nil {
		return err
	}
	arg := dbgen.UpdateChannelParams{ChannelID: ids[0], Audience: optional(p.Audience), Name: optional(p.Name)}
	if p.Archived != nil {
		arg.Archived = pgtype.Bool{Bool: *p.Archived, Valid: true}
	}
	if err := r.q.UpdateChannel(ctx, arg); err != nil {
		return mapped("update channel", err)
	}
	return nil
}

// person keeps nothing of somebody hidden from the caller.
func person(id pgtype.UUID, username, displayName string, hidden bool) domain.Person {
	if hidden {
		return domain.Person{Private: true}
	}
	return domain.Person{ID: text(id), Username: username, DisplayName: displayName}
}

// ListMessages returns one page of messages, newest first.
func (r *Repository) ListMessages(ctx context.Context, q domain.MessageQuery) ([]domain.Message, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	ids, err := parse(q.ChannelID, q.OnlyID, q.AfterID, q.ViewerID)
	if err != nil {
		return nil, err
	}
	arg := dbgen.ListMessagesParams{
		ChannelID: ids[0], OnlyID: ids[1], AfterID: ids[2], ViewerID: ids[3], InTeam: q.InTeam,
		RowLimit: int32(q.Limit), //nolint:gosec // page size is at most 51
	}
	if q.AfterCreated != nil {
		arg.AfterCreated = pgtype.Timestamptz{Time: *q.AfterCreated, Valid: true}
	}
	rows, err := r.q.ListMessages(ctx, arg)
	if err != nil {
		return nil, mapped("list messages", err)
	}
	out := make([]domain.Message, len(rows))
	for i, row := range rows {
		out[i] = domain.Message{
			ID: text(row.ID), ChannelID: text(row.ChannelID), Body: row.BodyMd, Role: row.AuthorRole, CreatedAt: row.CreatedAt.Time, Hidden: row.Hidden,
			Author: person(row.AuthorID, row.Username, row.DisplayName, row.AuthorHidden),
		}
	}
	return out, nil
}

// CreateMessage inserts a message and tells the team, in one transaction.
func (r *Repository) CreateMessage(ctx context.Context, channelID, authorID, body string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	ids, err := parse(channelID, authorID)
	if err != nil {
		return "", err
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return "", mapped("message begin", err)
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	q := dbgen.New(tx)
	id, err := q.InsertMessage(ctx, dbgen.InsertMessageParams{ChannelID: ids[0], AuthorID: ids[1], BodyMd: body})
	if err != nil {
		return "", mapped("insert message", err)
	}
	if err := q.Notify(ctx, dbgen.NotifyParams{Kind: "project_message", PlaceID: ids[0], ActorID: ids[1]}); err != nil {
		return "", mapped("notify message", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return "", mapped("message commit", err)
	}
	return text(id), nil
}

// RemoveMessage locks the message, lets authorize decide, then removes it in the same transaction.
func (r *Repository) RemoveMessage(ctx context.Context, messageID, actorID string, authorize func(domain.MessageAccess) error) error {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	ids, err := parse(messageID, actorID)
	if err != nil {
		return err
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return mapped("remove begin", err)
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	q := dbgen.New(tx)
	row, err := q.LockMessage(ctx, ids[0])
	if err != nil {
		return mapped("lock message", err)
	}
	access, err := channelAccess(ctx, q, row.ChannelID, ids[1])
	if err != nil {
		return err
	}
	if err := authorize(domain.MessageAccess{ChannelAccess: access, AuthorID: text(row.AuthorID), Hidden: row.Hidden}); err != nil {
		return err
	}
	if err := q.RemoveMessage(ctx, dbgen.RemoveMessageParams{MessageID: ids[0], ActorID: ids[1]}); err != nil {
		return mapped("remove message", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return mapped("remove commit", err)
	}
	return nil
}

// Message returns who wrote a message and where; domain.ErrNotFound when it was removed or hidden.
func (r *Repository) Message(ctx context.Context, messageID, viewerID string) (domain.MessageAccess, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	ids, err := parse(messageID, viewerID)
	if err != nil {
		return domain.MessageAccess{}, err
	}
	row, err := r.q.GetMessageRef(ctx, ids[0])
	if err != nil {
		return domain.MessageAccess{}, mapped("message", err)
	}
	access, err := channelAccess(ctx, r.q, row.ChannelID, ids[1])
	if err != nil {
		return domain.MessageAccess{}, err
	}
	return domain.MessageAccess{ChannelAccess: access, AuthorID: text(row.AuthorID)}, nil
}

// ReportMessage stores a report with a copy of the text. domain.ErrNotFound when the message went away meanwhile,
// domain.ErrAlreadyReported when this person had reported it before.
func (r *Repository) ReportMessage(ctx context.Context, in domain.NewReport) error {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	ids, err := parse(in.MessageID, in.ReporterID)
	if err != nil {
		return err
	}
	row, err := r.q.ReportMessage(ctx, dbgen.ReportMessageParams{MessageID: ids[0], ReporterID: ids[1], Reason: in.Reason, Comment: in.Comment})
	switch {
	case err != nil:
		return mapped("report message", err)
	case !row.Found:
		return domain.ErrNotFound
	case !row.Created:
		return domain.ErrAlreadyReported
	}
	return nil
}

// maxTeam bounds the members operation.
const maxTeam = 200

// ListMembers returns the team, owner first; unlisted members only when inTeam. viewerID is empty for a visitor.
func (r *Repository) ListMembers(ctx context.Context, projectID, viewerID string, inTeam bool) ([]domain.Member, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	ids, err := parse(projectID, viewerID)
	if err != nil {
		return nil, err
	}
	rows, err := r.q.ListMembers(ctx, dbgen.ListMembersParams{ProjectIds: ids[:1], ViewerID: ids[1], InTeam: inTeam, PerProject: maxTeam})
	if err != nil {
		return nil, mapped("list members", err)
	}
	out := make([]domain.Member, len(rows))
	for i, row := range rows {
		out[i] = domain.Member{
			Person: person(row.UserID, row.Username, row.DisplayName, row.OwnerHidden),
			Role:   row.Role, NeedTitle: row.NeedTitle, Listed: row.Listed, JoinedAt: row.JoinedAt.Time,
		}
	}
	return out, nil
}

// SetListed records a member's choice to appear outside the team.
func (r *Repository) SetListed(ctx context.Context, projectID, userID string, listed bool) error {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	ids, err := parse(projectID, userID)
	if err != nil {
		return err
	}
	return one(r.q.SetMemberListed(ctx, dbgen.SetMemberListedParams{ProjectID: ids[0], UserID: ids[1], Listed: listed}))
}

// RemoveMember deletes a membership.
func (r *Repository) RemoveMember(ctx context.Context, projectID, username string) error {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	ids, err := parse(projectID)
	if err != nil {
		return err
	}
	return one(r.q.RemoveMember(ctx, dbgen.RemoveMemberParams{ProjectID: ids[0], Username: username}))
}

// Username returns the username of an account.
func (r *Repository) Username(ctx context.Context, userID string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	ids, err := parse(userID)
	if err != nil {
		return "", err
	}
	name, err := r.q.MemberUsername(ctx, ids[0])
	if err != nil {
		return "", mapped("username", err)
	}
	return name, nil
}

func one(n int64, err error) error {
	if err != nil {
		return mapped("member", err)
	}
	if n == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func mapped(op string, err error) error {
	var pe *pgconn.PgError
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return domain.ErrNotFound
	case errors.As(err, &pe) && pe.Code == "23505" && pe.ConstraintName == nameUnique:
		return domain.ErrNameTaken
	}
	return fmt.Errorf("collab %s: %w", op, err)
}

// parse reads ids: the first is required, an empty later one is NULL.
func parse(ids ...string) ([]pgtype.UUID, error) {
	out := make([]pgtype.UUID, len(ids))
	for i, s := range ids {
		if s == "" && i > 0 {
			continue
		}
		id, err := uuid.Parse(s)
		if err != nil {
			return nil, fmt.Errorf("collab id: %w", err)
		}
		out[i] = pgtype.UUID{Bytes: id, Valid: true}
	}
	return out, nil
}

func text(id pgtype.UUID) string {
	if !id.Valid {
		return ""
	}
	return uuid.UUID(id.Bytes).String()
}

func optional(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

func instant(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	at := t.Time
	return &at
}

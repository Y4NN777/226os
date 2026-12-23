// Package repository is the sqlc adapter of the notifications. The events write them, in their own transaction, with the
// Notify query; this package reads them.
package repository

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/notifications/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
)

const (
	queryTimeout  = 2 * time.Second
	forgetTimeout = 30 * time.Second
)

// Repository implements the store of the service.
type Repository struct{ q *dbgen.Queries }

// New returns a repository over db.
func New(db dbgen.DBTX) *Repository { return &Repository{q: dbgen.New(db)} }

// List returns one page of what the member can still read, latest first.
func (r *Repository) List(ctx context.Context, q domain.Query) ([]domain.Notification, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	user, err := parseID(q.UserID)
	if err != nil {
		return nil, err
	}
	params := dbgen.ListNotificationsParams{UserID: user, RowLimit: int32(q.Limit)} //nolint:gosec // page size is at most 51
	if !q.AfterAt.IsZero() {
		if params.AfterID, err = parseID(q.AfterID); err != nil {
			return nil, err
		}
		params.AfterAt = stamp(q.AfterAt)
	}
	rows, err := r.q.ListNotifications(ctx, params)
	if err != nil {
		return nil, fmt.Errorf("notifications list: %w", err)
	}
	out := make([]domain.Notification, len(rows))
	for i, row := range rows {
		out[i] = domain.Notification{
			ID: idString(row.ID), Kind: domain.Kind(row.Kind), Title: row.Title, Events: int(row.Events), Read: row.IsRead, At: row.LastAt.Time,
			QuestionID: idString(row.QuestionID), ProjectID: idString(row.ProjectID), ChannelID: idString(row.ChannelID),
		}
	}
	return out, nil
}

// Unread counts the unread lines the member can still read, up to 100.
func (r *Repository) Unread(ctx context.Context, userID string) (int, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	user, err := parseID(userID)
	if err != nil {
		return 0, err
	}
	n, err := r.q.CountUnreadNotifications(ctx, user)
	if err != nil {
		return 0, fmt.Errorf("notifications count: %w", err)
	}
	return int(n), nil
}

// Read marks one line of the member; domain.ErrNotFound when they have no such line.
func (r *Repository) Read(ctx context.Context, userID, id string) error {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	user, err := parseID(userID)
	if err != nil {
		return err
	}
	line, err := parseID(id)
	if err != nil {
		return err
	}
	n, err := r.q.ReadNotification(ctx, dbgen.ReadNotificationParams{ID: line, UserID: user})
	if err != nil {
		return fmt.Errorf("notifications read: %w", err)
	}
	if n == 0 {
		return domain.ErrNotFound
	}
	return nil
}

// ReadAll marks the lines of the member up to a moment.
func (r *Repository) ReadAll(ctx context.Context, userID string, upTo time.Time) error {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	user, err := parseID(userID)
	if err != nil {
		return err
	}
	if err := r.q.ReadAllNotifications(ctx, dbgen.ReadAllNotificationsParams{UserID: user, UpTo: stamp(upTo)}); err != nil {
		return fmt.Errorf("notifications read all: %w", err)
	}
	return nil
}

// Muted returns the kinds the member has turned off.
func (r *Repository) Muted(ctx context.Context, userID string) (domain.Muted, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	user, err := parseID(userID)
	if err != nil {
		return nil, err
	}
	rows, err := r.q.MutedNotifications(ctx, user)
	if err != nil {
		return nil, fmt.Errorf("notifications muted: %w", err)
	}
	out := domain.Muted{}
	for _, kind := range rows {
		out[domain.Kind(kind)] = true
	}
	return out, nil
}

// Mute turns kinds off (true) or on (false). A kind that is not in changes stays as it is.
func (r *Repository) Mute(ctx context.Context, userID string, changes domain.Muted) error {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	user, err := parseID(userID)
	if err != nil {
		return err
	}
	params := dbgen.SetNotificationMutesParams{UserID: user, TurnedOff: []string{}, TurnedOn: []string{}}
	for kind, off := range changes {
		if off {
			params.TurnedOff = append(params.TurnedOff, string(kind))
		} else {
			params.TurnedOn = append(params.TurnedOn, string(kind))
		}
	}
	if err := r.q.SetNotificationMutes(ctx, params); err != nil {
		return fmt.Errorf("notifications mute: %w", err)
	}
	return nil
}

// Forget deletes the lines kept long enough, and says how many.
func (r *Repository) Forget(ctx context.Context, now time.Time) (int64, error) {
	ctx, cancel := context.WithTimeout(ctx, forgetTimeout)
	defer cancel()
	n, err := r.q.ForgetNotifications(ctx, stamp(now))
	if err != nil {
		return 0, fmt.Errorf("notifications forget: %w", err)
	}
	return n, nil
}

func stamp(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t.UTC(), Valid: true} }

func parseID(raw string) (pgtype.UUID, error) {
	id, err := uuid.Parse(raw)
	if err != nil {
		return pgtype.UUID{}, fmt.Errorf("notifications id: %w", err)
	}
	return pgtype.UUID{Bytes: id, Valid: true}, nil
}

// idString is empty for a place that does not apply.
func idString(id pgtype.UUID) string {
	if !id.Valid {
		return ""
	}
	return uuid.UUID(id.Bytes).String()
}

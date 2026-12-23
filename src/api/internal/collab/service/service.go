// Package service is the collaboration use case (ADR-0017): teams, channels and messages. Every
// decision goes through domain.ProjectAccess and domain.ChannelAccess; what the caller may not see
// answers 404, so neither a private project nor a team channel reveals that it exists.
package service

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/collab/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

const (
	defaultLimit = 30
	maxLimit     = 50
	minName      = 2 // project_channels_name_ck

	// Every write draws on the shared write:user budget (ADR-0003); messages also have their own, so a
	// flood in a channel is stopped earlier.
	writeScope    = "write:user"
	writeLimit    = 60
	messageScope  = "message:user"
	messageLimit  = 20
	limiterWindow = time.Minute

	// Reports on a message and on a shared reading share one budget (ADR-0021).
	reportScope  = "report:user"
	reportLimit  = 10
	reportWindow = time.Hour
)

// Store loads and saves teams, channels and messages. The service owns this port. RemoveMessage locks
// the message and calls authorize inside the writing transaction.
type Store interface {
	Project(ctx context.Context, projectID, viewerID string) (domain.ProjectAccess, error)
	Channel(ctx context.Context, channelID, viewerID string) (domain.ChannelAccess, error)
	ListChannels(ctx context.Context, projectID string, signedIn, inTeam bool) ([]domain.Channel, error)
	GetChannel(ctx context.Context, channelID string) (domain.Channel, error)
	CreateChannel(ctx context.Context, in domain.NewChannel) (string, error)
	UpdateChannel(ctx context.Context, channelID string, p domain.ChannelPatch) error
	ListMessages(ctx context.Context, q domain.MessageQuery) ([]domain.Message, error)
	CreateMessage(ctx context.Context, channelID, authorID, body string) (string, error)
	RemoveMessage(ctx context.Context, messageID, actorID string, authorize func(domain.MessageAccess) error) error
	Message(ctx context.Context, messageID, viewerID string) (domain.MessageAccess, error)
	ReportMessage(ctx context.Context, in domain.NewReport) error
	ListMembers(ctx context.Context, projectID, viewerID string, inTeam bool) ([]domain.Member, error)
	SetListed(ctx context.Context, projectID, userID string, listed bool) error
	RemoveMember(ctx context.Context, projectID, username string) error
	Username(ctx context.Context, userID string) (string, error)
}

// Cursors signs page cursors and rejects a cursor used with different filters.
type Cursors interface {
	Encode(cursor.Payload) string
	Decode(token, filterHash string) (cursor.Payload, error)
}

// Limiter is the fixed-window rate limiter.
type Limiter interface {
	Hit(ctx context.Context, scope, value string, limit int, window time.Duration) (allowed bool, retryAfter time.Duration, err error)
}

// Service is the collaboration use case.
type Service struct {
	store   Store
	cursors Cursors
	limiter Limiter
}

// New returns the service.
func New(store Store, cursors Cursors, limiter Limiter) *Service {
	return &Service{store: store, cursors: cursors, limiter: limiter}
}

// MessagePage is one page of messages, newest first. NextCursor is empty on the last page.
type MessagePage struct {
	Items      []domain.Message
	NextCursor string
}

// ListChannels returns the channels of a project the caller may read.
func (s *Service) ListChannels(ctx context.Context, sub subject.Subject, projectID string) ([]domain.Channel, error) {
	v := viewer(sub)
	access, err := s.project(ctx, v, projectID)
	if err != nil {
		return nil, err
	}
	channels, err := s.store.ListChannels(ctx, projectID, v.UserID != "", access.InTeam(v))
	if err != nil {
		return nil, storeErr(err)
	}
	for i := range channels {
		channels[i].CanWrite = writable(access, channels[i], v)
	}
	return channels, nil
}

// CreateChannel opens a channel of the owner's own.
func (s *Service) CreateChannel(ctx context.Context, sub subject.Subject, projectID, name, audience string) (domain.Channel, error) {
	v := viewer(sub)
	access, err := s.owned(ctx, sub, projectID)
	if err != nil {
		return domain.Channel{}, err
	}
	name, err = channelName(name)
	if err != nil {
		return domain.Channel{}, err
	}
	if err := s.hit(ctx, writeScope, v.UserID, writeLimit); err != nil {
		return domain.Channel{}, err
	}
	id, err := s.store.CreateChannel(ctx, domain.NewChannel{ProjectID: projectID, Name: name, Audience: audience, CreatedBy: v.UserID})
	if err != nil {
		return domain.Channel{}, storeErr(err)
	}
	return s.reread(ctx, access, id, v)
}

// UpdateChannel changes who reads a channel, and the name or the archive of the owner's own ones.
func (s *Service) UpdateChannel(ctx context.Context, sub subject.Subject, channelID string, p domain.ChannelPatch) (domain.Channel, error) {
	v := viewer(sub)
	if err := verified(sub); err != nil {
		return domain.Channel{}, err
	}
	access, err := s.readable(ctx, v, channelID)
	if err != nil {
		return domain.Channel{}, err
	}
	if !access.Owns(v) {
		return domain.Channel{}, ownerOnly()
	}
	if access.Kind != domain.KindCustom && (p.Name != nil || p.Archived != nil) {
		return domain.Channel{}, apperr.New(apperr.CodeStateConflict, "Only a channel you created can be renamed or archived.")
	}
	if p.Name != nil {
		name, err := channelName(*p.Name)
		if err != nil {
			return domain.Channel{}, err
		}
		p.Name = &name
	}
	if err := s.hit(ctx, writeScope, v.UserID, writeLimit); err != nil {
		return domain.Channel{}, err
	}
	if err := s.store.UpdateChannel(ctx, channelID, p); err != nil {
		return domain.Channel{}, storeErr(err)
	}
	return s.reread(ctx, access.ProjectAccess, channelID, v)
}

// ListMessages returns one page of a channel the caller may read.
func (s *Service) ListMessages(ctx context.Context, sub subject.Subject, channelID, token string, limit *int) (MessagePage, error) {
	v := viewer(sub)
	size := defaultLimit
	if limit != nil {
		size = *limit
	}
	if size < 1 || size > maxLimit {
		return MessagePage{}, invalid("limit", "out_of_range", "limit must be between 1 and 50.")
	}
	access, err := s.readable(ctx, v, channelID)
	if err != nil {
		return MessagePage{}, err
	}
	q := domain.MessageQuery{ChannelID: channelID, ViewerID: v.UserID, InTeam: access.InTeam(v), Limit: size + 1}
	hash := "message:" + channelID
	if token != "" {
		at, id, err := s.decode(token, hash)
		if err != nil {
			return MessagePage{}, err
		}
		q.AfterCreated, q.AfterID = &at, id
	}
	rows, err := s.store.ListMessages(ctx, q)
	if err != nil {
		return MessagePage{}, storeErr(err)
	}
	page := MessagePage{Items: rows}
	if len(rows) > size {
		page.Items = rows[:size]
		last := page.Items[size-1]
		page.NextCursor = s.cursors.Encode(cursor.Payload{Sort: last.CreatedAt.UTC().Format(time.RFC3339Nano), ID: last.ID, FilterHash: hash})
	}
	return page, nil
}

// CreateMessage writes in a channel.
func (s *Service) CreateMessage(ctx context.Context, sub subject.Subject, channelID, body string) (domain.Message, error) {
	v := viewer(sub)
	if err := verified(sub); err != nil {
		return domain.Message{}, err
	}
	access, err := s.readable(ctx, v, channelID)
	if err != nil {
		return domain.Message{}, err
	}
	if access.Archived {
		return domain.Message{}, apperr.New(apperr.CodeStateConflict, "This channel is archived.")
	}
	if !access.CanWrite(v) {
		return domain.Message{}, apperr.New(apperr.CodeForbidden, "Only the project owner writes announcements.")
	}
	if !usable(body) {
		return domain.Message{}, invalid("/body", "invalid_value", "body must be non-blank valid text.")
	}
	if err := s.hit(ctx, writeScope, v.UserID, writeLimit); err != nil {
		return domain.Message{}, err
	}
	if err := s.hit(ctx, messageScope, v.UserID, messageLimit); err != nil {
		return domain.Message{}, err
	}
	id, err := s.store.CreateMessage(ctx, channelID, v.UserID, body)
	if err != nil {
		return domain.Message{}, storeErr(err)
	}
	rows, err := s.store.ListMessages(ctx, domain.MessageQuery{ChannelID: channelID, ViewerID: v.UserID, OnlyID: id, InTeam: access.InTeam(v), Limit: 1})
	if err != nil {
		return domain.Message{}, storeErr(err)
	}
	if len(rows) == 0 {
		return domain.Message{}, notFound()
	}
	return rows[0], nil
}

// RemoveMessage lets an author take their message back, and the owner remove any in their project.
func (s *Service) RemoveMessage(ctx context.Context, sub subject.Subject, messageID string) error {
	if sub.Anonymous() {
		return unauthenticated()
	}
	v := viewer(sub)
	if err := s.hit(ctx, writeScope, v.UserID, writeLimit); err != nil {
		return err
	}
	return storeErr(s.store.RemoveMessage(ctx, messageID, v.UserID, func(a domain.MessageAccess) error {
		switch {
		case a.AuthorID == v.UserID:
			return nil
		case a.Hidden, !a.CanRead(v):
			return notFound()
		case a.Owns(v):
			return nil
		}
		return apperr.New(apperr.CodeForbidden, "Only the author or the project owner can remove a message.")
	}))
}

// ListMembers returns the team. Someone outside it sees only the members who chose to be listed.
func (s *Service) ListMembers(ctx context.Context, sub subject.Subject, projectID string) ([]domain.Member, error) {
	v := viewer(sub)
	access, err := s.project(ctx, v, projectID)
	if err != nil {
		return nil, err
	}
	members, err := s.store.ListMembers(ctx, projectID, v.UserID, access.InTeam(v))
	if err != nil {
		return nil, storeErr(err)
	}
	return members, nil
}

// SetListed is a member's own choice to appear in the team outside it.
func (s *Service) SetListed(ctx context.Context, sub subject.Subject, projectID string, listed bool) error {
	if sub.Anonymous() {
		return unauthenticated()
	}
	v := viewer(sub)
	if _, err := s.project(ctx, v, projectID); err != nil {
		return err
	}
	if err := s.hit(ctx, writeScope, v.UserID, writeLimit); err != nil {
		return err
	}
	return storeErr(s.store.SetListed(ctx, projectID, v.UserID, listed))
}

// RemoveMember lets a member leave, and the owner remove one. Anyone else cannot tell whether the
// person is in the team.
func (s *Service) RemoveMember(ctx context.Context, sub subject.Subject, projectID, username string) error {
	if sub.Anonymous() {
		return unauthenticated()
	}
	v := viewer(sub)
	access, err := s.project(ctx, v, projectID)
	if err != nil {
		return err
	}
	if !access.Owns(v) {
		own, err := s.store.Username(ctx, v.UserID)
		if err != nil {
			return storeErr(err)
		}
		if own != username {
			return ownerOnly()
		}
	}
	if err := s.hit(ctx, writeScope, v.UserID, writeLimit); err != nil {
		return err
	}
	return storeErr(s.store.RemoveMember(ctx, projectID, username))
}

func (s *Service) project(ctx context.Context, v domain.Viewer, id string) (domain.ProjectAccess, error) {
	access, err := s.store.Project(ctx, id, v.UserID)
	if err != nil {
		return domain.ProjectAccess{}, storeErr(err)
	}
	if !access.Visible(v) {
		return domain.ProjectAccess{}, notFound()
	}
	return access, nil
}

func (s *Service) owned(ctx context.Context, sub subject.Subject, projectID string) (domain.ProjectAccess, error) {
	if err := verified(sub); err != nil {
		return domain.ProjectAccess{}, err
	}
	access, err := s.project(ctx, viewer(sub), projectID)
	if err != nil {
		return domain.ProjectAccess{}, err
	}
	if !access.Owns(viewer(sub)) {
		return domain.ProjectAccess{}, ownerOnly()
	}
	return access, nil
}

// ReportMessage tells the moderators about a message the caller can read (ADR-0021).
func (s *Service) ReportMessage(ctx context.Context, sub subject.Subject, messageID, reason, comment string) error {
	if sub.Anonymous() {
		return unauthenticated()
	}
	v := viewer(sub)
	if comment != "" && !usable(comment) {
		return invalid("/comment", "invalid_value", "comment must be non-blank valid text.")
	}
	ok, retry, err := s.limiter.Hit(ctx, reportScope, v.UserID, reportLimit, reportWindow)
	if err != nil {
		return apperr.Wrap(apperr.CodeInternal, err)
	}
	if !ok {
		return apperr.New(apperr.CodeRateLimited, "Too many reports.").WithRetryAfter(retry)
	}
	m, err := s.store.Message(ctx, messageID, v.UserID)
	if err != nil {
		return storeErr(err)
	}
	if !m.CanRead(v) {
		return notFound()
	}
	if m.AuthorID == v.UserID {
		return apperr.New(apperr.CodeForbidden, "You cannot report your own message.")
	}
	return storeErr(s.store.ReportMessage(ctx, domain.NewReport{MessageID: messageID, ReporterID: v.UserID, Reason: reason, Comment: strings.TrimSpace(comment)}))
}

func (s *Service) readable(ctx context.Context, v domain.Viewer, channelID string) (domain.ChannelAccess, error) {
	access, err := s.store.Channel(ctx, channelID, v.UserID)
	if err != nil {
		return domain.ChannelAccess{}, storeErr(err)
	}
	if !access.CanRead(v) {
		return domain.ChannelAccess{}, notFound()
	}
	return access, nil
}

func (s *Service) reread(ctx context.Context, access domain.ProjectAccess, id string, v domain.Viewer) (domain.Channel, error) {
	c, err := s.store.GetChannel(ctx, id)
	if err != nil {
		return domain.Channel{}, storeErr(err)
	}
	c.CanWrite = writable(access, c, v)
	return c, nil
}

func writable(access domain.ProjectAccess, c domain.Channel, v domain.Viewer) bool {
	return domain.ChannelAccess{ProjectAccess: access, Kind: c.Kind, Audience: c.Audience, Archived: c.ArchivedAt != nil}.CanWrite(v)
}

func (s *Service) hit(ctx context.Context, scope, value string, limit int) error {
	ok, retry, err := s.limiter.Hit(ctx, scope, value, limit, limiterWindow)
	if err != nil {
		return apperr.Wrap(apperr.CodeInternal, err)
	}
	if !ok {
		return apperr.New(apperr.CodeRateLimited, "Too many requests.").WithRetryAfter(retry)
	}
	return nil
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

func viewer(sub subject.Subject) domain.Viewer {
	return domain.Viewer{UserID: sub.UserID, Verified: sub.EmailVerified}
}

func verified(sub subject.Subject) error {
	if sub.Anonymous() {
		return unauthenticated()
	}
	if !sub.EmailVerified {
		return apperr.New(apperr.CodeEmailNotVerified, "Verify your email address to publish.")
	}
	return nil
}

// channelName trims the name; the contract bounds its length, so only a name of spaces is left to refuse.
func channelName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if !usable(name) || utf8.RuneCountInString(name) < minName {
		return "", invalid("/name", "too_short", "name must have at least 2 characters.")
	}
	return name, nil
}

// usable is non-blank text PostgreSQL can hold.
func usable(s string) bool {
	return utf8.ValidString(s) && !strings.ContainsRune(s, 0) && strings.TrimSpace(s) != ""
}

// storeErr maps store sentinels; an apperr from authorize passes through unchanged and nil stays nil.
func storeErr(err error) error {
	var ae *apperr.Error
	switch {
	case err == nil:
		return nil
	case errors.As(err, &ae):
		return ae
	case errors.Is(err, domain.ErrNotFound):
		return notFound()
	case errors.Is(err, domain.ErrNameTaken):
		return apperr.New(apperr.CodeStateConflict, "A channel already has this name.").
			WithViolations(apperr.Violation{Field: "/name", Code: "duplicate"})
	case errors.Is(err, domain.ErrAlreadyReported):
		return apperr.New(apperr.CodeStateConflict, "You have already reported this message.")
	case errors.Is(err, domain.ErrTooManyChannels):
		return apperr.New(apperr.CodeStateConflict, "This project already has 20 open channels.")
	default:
		return apperr.Wrap(apperr.CodeInternal, err)
	}
}

func invalid(field, code, detail string) error {
	return apperr.New(apperr.CodeValidation, detail).WithViolations(apperr.Violation{Field: field, Code: code})
}

func unauthenticated() error {
	return apperr.New(apperr.CodeUnauthenticated, "Authentication required.")
}

func notFound() error { return apperr.New(apperr.CodeNotFound, "Not found.") }

func ownerOnly() error {
	return apperr.New(apperr.CodeForbidden, "Only the project owner can do this.")
}

func invalidCursor() error {
	return apperr.New(apperr.CodeInvalidCursor, "The cursor is invalid or expired.")
}

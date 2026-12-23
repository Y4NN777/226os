// Package service is the use case of the notifications (ADR-0024): a member reads, marks and chooses their own, and
// nobody else's.
package service

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/notifications/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/httpx"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

// Marking and choosing draw on the shared write:user budget (ADR-0003).
const (
	writeScope, writeLimit = "write:user", 60
	writeWindow            = time.Minute
)

// Store loads and saves notifications. The service owns this port.
type Store interface {
	List(ctx context.Context, q domain.Query) ([]domain.Notification, error)
	Unread(ctx context.Context, userID string) (int, error)
	Read(ctx context.Context, userID, id string) error
	ReadAll(ctx context.Context, userID string, upTo time.Time) error
	Muted(ctx context.Context, userID string) (domain.Muted, error)
	Mute(ctx context.Context, userID string, changes domain.Muted) error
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

// Service is the use case.
type Service struct {
	store   Store
	cursors Cursors
	limiter Limiter
}

// New returns the service.
func New(store Store, cursors Cursors, limiter Limiter) *Service {
	return &Service{store: store, cursors: cursors, limiter: limiter}
}

// Page is one page of notifications. NextCursor is empty on the last page.
type Page struct {
	Items      []domain.Notification
	NextCursor string
}

// List returns one page of the caller's notifications.
func (s *Service) List(ctx context.Context, sub subject.Subject, token string, limit *int) (Page, error) {
	if sub.Anonymous() {
		return Page{}, unauthenticated()
	}
	size, err := httpx.Limit(limit)
	if err != nil {
		return Page{}, err
	}
	// Bound to the caller: a cursor of somebody else opens nothing.
	filter := "notifications:" + sub.UserID
	q := domain.Query{UserID: sub.UserID, Limit: size + 1}
	if token != "" {
		if q.AfterAt, q.AfterID, err = s.position(token, filter); err != nil {
			return Page{}, err
		}
	}
	items, err := s.store.List(ctx, q)
	if err != nil {
		return Page{}, err
	}
	page := Page{Items: items}
	if len(items) > size {
		page.Items = items[:size]
		last := items[size-1]
		page.NextCursor = s.cursors.Encode(cursor.Payload{Sort: last.At.UTC().Format(time.RFC3339Nano), ID: last.ID, FilterHash: filter})
	}
	return page, nil
}

// Unread counts the caller's unread lines.
func (s *Service) Unread(ctx context.Context, sub subject.Subject) (int, error) {
	if sub.Anonymous() {
		return 0, unauthenticated()
	}
	return s.store.Unread(ctx, sub.UserID)
}

// Read marks one line of the caller.
func (s *Service) Read(ctx context.Context, sub subject.Subject, id string) error {
	if err := s.write(ctx, sub); err != nil {
		return err
	}
	err := s.store.Read(ctx, sub.UserID, id)
	if errors.Is(err, domain.ErrNotFound) {
		return apperr.New(apperr.CodeNotFound, "Not found.")
	}
	return err
}

// ReadAll marks the caller's lines up to a moment, so that what came after the list was read stays unread.
func (s *Service) ReadAll(ctx context.Context, sub subject.Subject, upTo time.Time) error {
	if err := s.write(ctx, sub); err != nil {
		return err
	}
	return s.store.ReadAll(ctx, sub.UserID, upTo)
}

// Muted returns the kinds the caller has turned off.
func (s *Service) Muted(ctx context.Context, sub subject.Subject) (domain.Muted, error) {
	if sub.Anonymous() {
		return nil, unauthenticated()
	}
	return s.store.Muted(ctx, sub.UserID)
}

// Mute applies changes and returns what is off afterwards.
func (s *Service) Mute(ctx context.Context, sub subject.Subject, changes domain.Muted) (domain.Muted, error) {
	if err := s.write(ctx, sub); err != nil {
		return nil, err
	}
	if err := s.store.Mute(ctx, sub.UserID, changes); err != nil {
		return nil, err
	}
	return s.store.Muted(ctx, sub.UserID)
}

func (s *Service) write(ctx context.Context, sub subject.Subject) error {
	if sub.Anonymous() {
		return unauthenticated()
	}
	ok, retry, err := s.limiter.Hit(ctx, writeScope, sub.UserID, writeLimit, writeWindow)
	if err != nil {
		return apperr.Wrap(apperr.CodeInternal, err)
	}
	if !ok {
		return apperr.New(apperr.CodeRateLimited, "Too many requests.").WithRetryAfter(retry)
	}
	return nil
}

func (s *Service) position(token, filter string) (time.Time, string, error) {
	p, err := s.cursors.Decode(token, filter)
	if err != nil {
		return time.Time{}, "", err
	}
	at, err := time.Parse(time.RFC3339Nano, p.Sort)
	if err == nil {
		_, err = uuid.Parse(p.ID)
	}
	if err != nil {
		return time.Time{}, "", apperr.New(apperr.CodeInvalidCursor, "The cursor is invalid or expired.")
	}
	return at, p.ID, nil
}

func unauthenticated() error {
	return apperr.New(apperr.CodeUnauthenticated, "Authentication required.")
}

// Package service is the use case of the follows (issue #410): a member follows a project or a person they can open, and
// alone knows it.
package service

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/follow/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/httpx"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

// Following draws on the shared write:user budget (ADR-0003).
const (
	writeScope, writeLimit = "write:user", 60
	writeWindow            = time.Minute
)

// Store loads and saves follows. The service owns this port.
type Store interface {
	State(ctx context.Context, followerID string, target domain.Target) (domain.State, error)
	Follow(ctx context.Context, followerID string, target domain.Target) error
	Unfollow(ctx context.Context, followerID string, target domain.Target) error
	List(ctx context.Context, q domain.Query) ([]domain.Follow, error)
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

// Page is one page of follows. NextCursor is empty on the last page.
type Page struct {
	Items      []domain.Follow
	NextCursor string
}

// State says whether the caller follows target.
func (s *Service) State(ctx context.Context, sub subject.Subject, target domain.Target) (domain.State, error) {
	if sub.Anonymous() {
		return domain.State{}, unauthenticated()
	}
	state, err := s.store.State(ctx, sub.UserID, target)
	return state, refusal(err)
}

// Follow follows target. An unverified member may: it publishes nothing.
func (s *Service) Follow(ctx context.Context, sub subject.Subject, target domain.Target) error {
	if err := s.write(ctx, sub); err != nil {
		return err
	}
	return refusal(s.store.Follow(ctx, sub.UserID, target))
}

// Unfollow stops following target. The answer is the same when the caller did not follow it, or when there is no such
// thing.
func (s *Service) Unfollow(ctx context.Context, sub subject.Subject, target domain.Target) error {
	if err := s.write(ctx, sub); err != nil {
		return err
	}
	return s.store.Unfollow(ctx, sub.UserID, target)
}

// List returns one page of what the caller follows. The contract validator has already checked kind.
func (s *Service) List(ctx context.Context, sub subject.Subject, kind domain.Kind, token string, limit *int) (Page, error) {
	if sub.Anonymous() {
		return Page{}, unauthenticated()
	}
	size, err := httpx.Limit(limit)
	if err != nil {
		return Page{}, err
	}
	// Bound to the caller: a cursor of somebody else opens nothing.
	filter := "follows:" + sub.UserID + ":" + string(kind)
	q := domain.Query{FollowerID: sub.UserID, Kind: kind, Limit: size + 1}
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

func refusal(err error) error {
	switch {
	case errors.Is(err, domain.ErrNotFound):
		return apperr.New(apperr.CodeNotFound, "Not found.")
	case errors.Is(err, domain.ErrOwn):
		return apperr.New(apperr.CodeForbidden, "You cannot follow yourself or your own project.")
	}
	return err
}

func unauthenticated() error {
	return apperr.New(apperr.CodeUnauthenticated, "Authentication required.")
}

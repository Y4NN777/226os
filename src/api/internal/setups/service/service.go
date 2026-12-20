// Package service is the use case of the setups (ADR-0023): a verified member says how they work, and everyone who may
// read their profile can read it. Files are stored as text; nothing is opened, installed or run.
package service

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/httpx"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups/domain"
)

const (
	// PerMember is how many setups one member keeps. It also bounds what the download of their data can weigh.
	PerMember = 10

	// Publishing and changing share an hourly budget, counted before the check: reading 2 MB of files for secrets costs a fraction of a
	// second, whether or not they are accepted.
	publishScope, publishLimit, publishWindow = "setup:user", 20, time.Hour
	// Removing draws on the shared write:user budget (ADR-0003).
	writeScope, writeLimit, writeWindow = "write:user", 60, time.Minute
	// Reporting has the same budget as for a message or a reading: 10 an hour in all (ADR-0021).
	reportScope, reportLimit, reportWindow = "report:user", 10, time.Hour
	maxComment                             = 500
)

// Store loads and saves setups. The service owns this port.
type Store interface {
	List(ctx context.Context, q domain.Query) ([]domain.Setup, error)
	Get(ctx context.Context, id, viewer string) (domain.Setup, error)
	Create(ctx context.Context, in domain.NewSetup, most int) (string, error)
	// Update locks the setup of authorID and stores what change makes of it; an error from change stores nothing and is
	// returned as it is.
	Update(ctx context.Context, id, authorID string, change func(domain.Setup) (domain.NewSetup, error)) error
	Delete(ctx context.Context, id, authorID string) error
	Report(ctx context.Context, in domain.NewReport) error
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

// Page is one page of setups. NextCursor is empty on the last page.
type Page struct {
	Items      []domain.Setup
	NextCursor string
}

// List returns one page of the setups the caller may read, newest first. An empty author or repository means all of them.
func (s *Service) List(ctx context.Context, sub subject.Subject, author, repository, token string, limit *int) (Page, error) {
	size, err := httpx.Limit(limit)
	if err != nil {
		return Page{}, err
	}
	repository = strings.ToLower(repository)
	filter := "setups:" + author + ":" + repository
	q := domain.Query{Viewer: sub.UserID, Author: author, Repository: repository, Limit: size + 1}
	if token != "" {
		if q.AfterCreated, q.AfterID, err = s.position(token, filter); err != nil {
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
		page.NextCursor = s.cursors.Encode(cursor.Payload{Sort: last.CreatedAt.UTC().Format(time.RFC3339Nano), ID: last.ID, FilterHash: filter})
	}
	return page, nil
}

// Get returns one setup the caller may read, with its files.
func (s *Service) Get(ctx context.Context, sub subject.Subject, id string) (domain.Setup, error) {
	setup, err := s.store.Get(ctx, id, sub.UserID)
	return setup, mapped(err)
}

// Publish checks and stores how a verified member works.
func (s *Service) Publish(ctx context.Context, sub subject.Subject, draft domain.Draft) (domain.Setup, error) {
	if err := s.mayPublish(ctx, sub); err != nil {
		return domain.Setup{}, err
	}
	in, err := check(draft)
	if err != nil {
		return domain.Setup{}, err
	}
	in.AuthorID = sub.UserID
	id, err := s.store.Create(ctx, in, PerMember)
	if err != nil {
		return domain.Setup{}, mapped(err)
	}
	return s.Get(ctx, sub, id)
}

// mayPublish asks for a verified member and counts a try, whether or not what follows is accepted.
func (s *Service) mayPublish(ctx context.Context, sub subject.Subject) error {
	if sub.Anonymous() {
		return unauthenticated()
	}
	if !sub.EmailVerified {
		return apperr.New(apperr.CodeEmailNotVerified, "Verify your email address to publish.")
	}
	return s.hit(ctx, publishScope, sub.UserID, publishLimit, publishWindow)
}

// Remove takes back a setup the caller published. Somebody else's is answered like one that does not exist.
func (s *Service) Remove(ctx context.Context, sub subject.Subject, id string) error {
	if sub.Anonymous() {
		return unauthenticated()
	}
	if err := s.hit(ctx, writeScope, sub.UserID, writeLimit, writeWindow); err != nil {
		return err
	}
	return mapped(s.store.Delete(ctx, id, sub.UserID))
}

// Report tells the moderators about a setup the caller can read (ADR-0021).
func (s *Service) Report(ctx context.Context, sub subject.Subject, id, reason, comment string) error {
	if sub.Anonymous() {
		return unauthenticated()
	}
	comment = oneLine(comment)
	if utf8.RuneCountInString(comment) > maxComment {
		return apperr.New(apperr.CodeValidation, "comment must have 500 characters at most.").
			WithViolations(apperr.Violation{Field: "/comment", Code: "too_long"})
	}
	if err := s.hit(ctx, reportScope, sub.UserID, reportLimit, reportWindow); err != nil {
		return err
	}
	return mapped(s.store.Report(ctx, domain.NewReport{SetupID: id, ReporterID: sub.UserID, Reason: reason, Comment: comment}))
}

// mapped turns what the store says into an API error; anything else goes on as it is.
func mapped(err error) error {
	switch {
	case errors.Is(err, domain.ErrNotFound):
		return apperr.New(apperr.CodeNotFound, "Not found.")
	case errors.Is(err, domain.ErrTooMany):
		return apperr.New(apperr.CodeStateConflict, "Ten setups at most. Take one back first.")
	case errors.Is(err, domain.ErrOwnSetup):
		return apperr.New(apperr.CodeForbidden, "You cannot report your own setup.")
	case errors.Is(err, domain.ErrAlreadyReported):
		return apperr.New(apperr.CodeStateConflict, "You have already reported this setup.")
	}
	return err
}

func (s *Service) hit(ctx context.Context, scope, value string, limit int, window time.Duration) error {
	ok, retry, err := s.limiter.Hit(ctx, scope, value, limit, window)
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

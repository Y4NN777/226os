// Package service is the use case of the shared readings (ADR-0020 part B): a verified member recommends a page
// published elsewhere. The server never opens the address.
package service

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Y4NN777/226os/src/api/internal/platform/apperr"
	"github.com/Y4NN777/226os/src/api/internal/platform/cursor"
	"github.com/Y4NN777/226os/src/api/internal/platform/httpx"
	"github.com/Y4NN777/226os/src/api/internal/platform/subject"
	"github.com/Y4NN777/226os/src/api/internal/platform/weburl"
	"github.com/Y4NN777/226os/src/api/internal/readings/domain"
)

const (
	// Bounds of shared_readings, in characters. The contract checks them before the spaces are trimmed.
	minTitle, maxTitle   = 3, 150
	minReason, maxReason = 20, 280
	maxURL               = 500

	// PerDay is how many readings a member shares in 24 hours.
	PerDay = 5
	// Sharing also has an hourly budget: sharing and taking back in a loop stays bounded.
	shareScope, shareLimit, shareWindow = "reading:user", 10, time.Hour
	// Reporting has the same budget as for a channel message: 10 an hour in all (ADR-0021).
	reportScope, reportLimit, reportWindow = "report:user", 10, time.Hour
	maxComment                             = 500
	// Removing draws on the shared write:user budget (ADR-0003).
	writeScope, writeLimit, writeWindow = "write:user", 60, time.Minute
)

// Store loads and saves readings. The service owns this port.
type Store interface {
	List(ctx context.Context, q domain.Query) ([]domain.Reading, error)
	Get(ctx context.Context, id string) (domain.Reading, error)
	CountSince(ctx context.Context, memberID string, since time.Time) (int, error)
	Create(ctx context.Context, in domain.NewReading) (string, error)
	Member(ctx context.Context, id string) (string, error)
	Delete(ctx context.Context, id, memberID string) error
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
	now     func() time.Time
}

// New returns the service.
func New(store Store, cursors Cursors, limiter Limiter, now func() time.Time) *Service {
	return &Service{store: store, cursors: cursors, limiter: limiter, now: now}
}

// Page is one page of readings. NextCursor is empty on the last page.
type Page struct {
	Items      []domain.Reading
	NextCursor string
}

// List returns one page of readings, newest first. The contract validator has already checked theme.
func (s *Service) List(ctx context.Context, theme, token string, limit *int) (Page, error) {
	size, err := httpx.Limit(limit)
	if err != nil {
		return Page{}, err
	}
	filter := "readings:" + theme
	q := domain.Query{Theme: theme, Limit: size + 1}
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

// Share stores what a verified member recommends.
func (s *Service) Share(ctx context.Context, sub subject.Subject, in domain.NewReading) (domain.Reading, error) {
	if sub.Anonymous() {
		return domain.Reading{}, unauthenticated()
	}
	if !sub.EmailVerified {
		return domain.Reading{}, apperr.New(apperr.CodeEmailNotVerified, "Verify your email address to publish.")
	}
	address, _, ok := weburl.Clean(in.URL)
	if !ok || utf8.RuneCountInString(address) > maxURL {
		return domain.Reading{}, invalid("/url", "invalid_format", "url must be an https address on a domain name.")
	}
	title, ok := oneLine(in.Title, minTitle, maxTitle)
	if !ok {
		return domain.Reading{}, invalid("/title", "invalid_length", "title must have 3 to 150 characters.")
	}
	reason, ok := oneLine(in.Reason, minReason, maxReason)
	if !ok {
		return domain.Reading{}, invalid("/reason", "invalid_length", "reason must have 20 to 280 characters.")
	}
	if err := s.hit(ctx, shareScope, sub.UserID, shareLimit, shareWindow); err != nil {
		return domain.Reading{}, err
	}
	n, err := s.store.CountSince(ctx, sub.UserID, s.now().Add(-24*time.Hour))
	if err != nil {
		return domain.Reading{}, err
	}
	if n >= PerDay {
		return domain.Reading{}, apperr.New(apperr.CodeRateLimited, "Five readings a day at most.").WithRetryAfter(time.Hour)
	}
	id, err := s.store.Create(ctx, domain.NewReading{MemberID: sub.UserID, URL: address, Title: title, Reason: reason, Lang: in.Lang, Theme: in.Theme})
	if errors.Is(err, domain.ErrAlreadyShared) {
		return domain.Reading{}, apperr.New(apperr.CodeStateConflict, "This page has already been shared.").
			WithViolations(apperr.Violation{Field: "/url", Code: "duplicate"})
	}
	if err != nil {
		return domain.Reading{}, err
	}
	return s.store.Get(ctx, id)
}

// Remove takes back a reading the caller shared.
func (s *Service) Remove(ctx context.Context, sub subject.Subject, id string) error {
	if sub.Anonymous() {
		return unauthenticated()
	}
	if err := s.hit(ctx, writeScope, sub.UserID, writeLimit, writeWindow); err != nil {
		return err
	}
	member, err := s.store.Member(ctx, id)
	if err == nil && member != sub.UserID {
		return apperr.New(apperr.CodeForbidden, "Only the member who shared it can remove it.")
	}
	if err == nil {
		err = s.store.Delete(ctx, id, sub.UserID)
	}
	if errors.Is(err, domain.ErrNotFound) {
		return apperr.New(apperr.CodeNotFound, "Not found.")
	}
	return err
}

// Report tells the moderators about a published reading (ADR-0021).
func (s *Service) Report(ctx context.Context, sub subject.Subject, id, reason, comment string) error {
	if sub.Anonymous() {
		return unauthenticated()
	}
	comment, ok := oneLine(comment, 0, maxComment)
	if !ok {
		return invalid("/comment", "invalid_length", "comment must have 500 characters at most.")
	}
	if err := s.hit(ctx, reportScope, sub.UserID, reportLimit, reportWindow); err != nil {
		return err
	}
	member, err := s.store.Member(ctx, id)
	if err == nil && member == sub.UserID {
		return apperr.New(apperr.CodeForbidden, "You cannot report your own reading.")
	}
	if err == nil {
		err = s.store.Report(ctx, domain.NewReport{ReadingID: id, ReporterID: sub.UserID, Reason: reason, Comment: comment})
	}
	switch {
	case errors.Is(err, domain.ErrNotFound):
		return apperr.New(apperr.CodeNotFound, "Not found.")
	case errors.Is(err, domain.ErrAlreadyReported):
		return apperr.New(apperr.CodeStateConflict, "You have already reported this reading.")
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

// oneLine puts a text on one line without the characters that could hide or reorder it, and checks its length after.
func oneLine(raw string, least, most int) (string, bool) {
	if !utf8.ValidString(raw) {
		return "", false
	}
	s := strings.Join(strings.Fields(strings.Map(func(r rune) rune {
		switch {
		case unicode.IsSpace(r):
			return ' '
		case unicode.IsControl(r), r >= '\u202a' && r <= '\u202e', r >= '\u2066' && r <= '\u2069':
			return -1
		}
		return r
	}, raw)), " ")
	n := utf8.RuneCountInString(s)
	return s, n >= least && n <= most
}

func invalid(field, code, detail string) error {
	return apperr.New(apperr.CodeValidation, detail).WithViolations(apperr.Violation{Field: field, Code: code})
}

func unauthenticated() error {
	return apperr.New(apperr.CodeUnauthenticated, "Authentication required.")
}

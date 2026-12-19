// Package service is the « À suivre » use case (ADR-0020): one public read of the links the refresh job keeps.
package service

import (
	"context"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/Y4NN777/226os/src/api/internal/industry/domain"
	"github.com/Y4NN777/226os/src/api/internal/platform/apperr"
	"github.com/Y4NN777/226os/src/api/internal/platform/cursor"
	"github.com/Y4NN777/226os/src/api/internal/platform/httpx"
)

// Store reads the links. The service owns this port.
type Store interface {
	List(ctx context.Context, q domain.LinkQuery) ([]domain.Link, error)
	SourcesWithLinks(ctx context.Context, sources []string, since time.Time) ([]string, error)
}

// Cursors signs page cursors and rejects a cursor used with different filters.
type Cursors interface {
	Encode(cursor.Payload) string
	Decode(token, filterHash string) (cursor.Payload, error)
}

// Request is listIndustryLinks. An empty Theme means all of them; a nil Limit means 20.
type Request struct {
	Theme  domain.Theme
	Cursor string
	Limit  *int
}

// Page is one page of links. Themes are those that have a link now, whatever the filter.
type Page struct {
	Items      []domain.Link
	NextCursor string
	Themes     []domain.Theme
}

// Service is the « À suivre » use case.
type Service struct {
	store     Store
	cursors   Cursors
	enabled   bool
	retention time.Duration
	now       func() time.Time
}

// New returns the service. Not enabled, it answers empty pages and never reads the store. Links older than retention
// are not shown, even before the job deletes them.
func New(store Store, cursors Cursors, enabled bool, retention time.Duration, now func() time.Time) *Service {
	return &Service{store: store, cursors: cursors, enabled: enabled, retention: retention, now: now}
}

// List returns one page of links, newest first.
func (s *Service) List(ctx context.Context, req Request) (Page, error) {
	size, err := httpx.Limit(req.Limit)
	if err != nil {
		return Page{}, err
	}
	if req.Theme != "" && !slices.Contains(domain.Themes, req.Theme) {
		return Page{}, apperr.New(apperr.CodeValidation, "Unknown theme.").WithViolations(apperr.Violation{Field: "theme", Code: "invalid"})
	}
	filter := "industry:" + string(req.Theme)
	since := s.now().Add(-s.retention)
	q := domain.LinkQuery{Sources: keysOf(req.Theme), Since: since, Limit: size + 1}
	if req.Cursor != "" {
		if q.AfterPublished, q.AfterID, err = s.position(req.Cursor, filter); err != nil {
			return Page{}, err
		}
	}
	page := Page{Items: []domain.Link{}, Themes: []domain.Theme{}}
	if !s.enabled {
		return page, nil
	}
	items, err := s.store.List(ctx, q)
	if err != nil {
		return Page{}, err
	}
	if len(items) > size {
		items = items[:size]
		last := items[size-1]
		page.NextCursor = s.cursors.Encode(cursor.Payload{Sort: last.PublishedAt.UTC().Format(time.RFC3339Nano), ID: last.ID, FilterHash: filter})
	}
	page.Items = items
	active, err := s.store.SourcesWithLinks(ctx, domain.SourceKeys(), since)
	if err != nil {
		return Page{}, err
	}
	for _, theme := range domain.Themes {
		if slices.ContainsFunc(keysOf(theme), func(key string) bool { return slices.Contains(active, key) }) {
			page.Themes = append(page.Themes, theme)
		}
	}
	return page, nil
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

// keysOf is the sources of a theme, or all of them.
func keysOf(theme domain.Theme) []string {
	out := []string{}
	for _, src := range domain.Sources {
		if theme == "" || src.Theme == theme {
			out = append(out, src.Key)
		}
	}
	return out
}

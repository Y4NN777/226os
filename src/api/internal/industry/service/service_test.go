package service

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/industry/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
)

const (
	firstID  = "00000000-0000-7000-8000-0000000000a1"
	secondID = "00000000-0000-7000-8000-0000000000a2"
)

var now = time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)

type fakeStore struct {
	links      []domain.Link
	active     []string
	listErr    error
	sourcesErr error
	calls      int
	q          domain.LinkQuery
}

func (s *fakeStore) List(_ context.Context, q domain.LinkQuery) ([]domain.Link, error) {
	s.calls++
	s.q = q
	return s.links, s.listErr
}

func (s *fakeStore) SourcesWithLinks(context.Context, []string, time.Time) ([]string, error) {
	s.calls++
	return s.active, s.sourcesErr
}

func codec(t *testing.T) *cursor.Codec {
	t.Helper()
	c, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func build(t *testing.T, st *fakeStore, enabled bool) *Service {
	t.Helper()
	return New(st, codec(t), enabled, 90*24*time.Hour, func() time.Time { return now })
}

func code(err error) apperr.Code {
	var ae *apperr.Error
	if !errors.As(err, &ae) {
		return ""
	}
	return ae.Code
}

func TestSwitchedOffNothingIsRead(t *testing.T) {
	st := &fakeStore{links: []domain.Link{{ID: firstID}}, active: []string{"go"}}
	page, err := build(t, st, false).List(t.Context(), Request{})
	if err != nil || page.Items == nil || len(page.Items) != 0 || page.Themes == nil || len(page.Themes) != 0 || page.NextCursor != "" || st.calls != 0 {
		t.Fatalf("%+v %v, %d reads", page, err, st.calls)
	}
}

func TestListPagesAndNamesTheThemesThatHaveALink(t *testing.T) {
	st := &fakeStore{
		links:  []domain.Link{{ID: firstID, Source: "go", PublishedAt: now}, {ID: secondID, Source: "go", PublishedAt: now.Add(-time.Hour)}},
		active: []string{"rust", "cipesa", "gone"},
	}
	svc := build(t, st, true)
	one := 1
	page, err := svc.List(t.Context(), Request{Limit: &one})
	if err != nil || len(page.Items) != 1 || page.NextCursor == "" {
		t.Fatalf("%+v %v", page, err)
	}
	// In display order, and only the themes with something to show.
	if !slices.Equal(page.Themes, []domain.Theme{domain.ThemeAfrica, domain.ThemeTools}) {
		t.Fatalf("themes %v", page.Themes)
	}
	if st.q.Limit != 2 || !st.q.Since.Equal(now.AddDate(0, 0, -90)) || len(st.q.Sources) != len(domain.Sources) {
		t.Fatalf("query %+v", st.q)
	}
	if _, err := svc.List(t.Context(), Request{Cursor: page.NextCursor}); err != nil || st.q.AfterID != firstID || !st.q.AfterPublished.Equal(now) {
		t.Fatalf("second page: %v %+v", err, st.q)
	}
	// A cursor belongs to its theme.
	if _, err := svc.List(t.Context(), Request{Cursor: page.NextCursor, Theme: domain.ThemeTools}); code(err) != apperr.CodeInvalidCursor {
		t.Fatalf("cursor of another theme: %v", err)
	}
	if _, err := svc.List(t.Context(), Request{Theme: domain.ThemeTools}); err != nil || !slices.Equal(st.q.Sources, []string{"go", "rust"}) {
		t.Fatalf("theme: %v %v", st.q.Sources, err)
	}
}

func TestListRefusesBadRequestsAndReportsFailures(t *testing.T) {
	c := codec(t)
	zero := 0
	sign := func(sort, id string) string {
		return c.Encode(cursor.Payload{Sort: sort, ID: id, FilterHash: "industry:"})
	}
	for name, tc := range map[string]struct {
		req  Request
		want apperr.Code
	}{
		"limit":       {Request{Limit: &zero}, apperr.CodeValidation},
		"theme":       {Request{Theme: "sport"}, apperr.CodeValidation},
		"tampered":    {Request{Cursor: "x"}, apperr.CodeInvalidCursor},
		"not a date":  {Request{Cursor: sign("hier", firstID)}, apperr.CodeInvalidCursor},
		"not an uuid": {Request{Cursor: sign(now.Format(time.RFC3339Nano), "x")}, apperr.CodeInvalidCursor},
	} {
		if _, err := build(t, &fakeStore{}, true).List(t.Context(), tc.req); code(err) != tc.want {
			t.Errorf("%s: %v", name, err)
		}
	}
	boom := errors.New("boom")
	for name, st := range map[string]*fakeStore{"list": {listErr: boom}, "sources": {sourcesErr: boom}} {
		if _, err := build(t, st, true).List(t.Context(), Request{}); !errors.Is(err, boom) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

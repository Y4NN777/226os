package transport

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Y4NN777/226os/src/api/internal/industry/domain"
	"github.com/Y4NN777/226os/src/api/internal/industry/service"
	"github.com/Y4NN777/226os/src/api/internal/platform/apigen"
	"github.com/Y4NN777/226os/src/api/internal/platform/cursor"
)

const linkID = "00000000-0000-7000-8000-0000000000a1"

var at = time.Date(2026, 12, 18, 9, 0, 0, 0, time.UTC)

type store struct{ err error }

func (s store) List(_ context.Context, q domain.LinkQuery) ([]domain.Link, error) {
	l := domain.Link{ID: linkID, URL: "https://go.dev/a", Title: "Titre", Source: "go", PublishedAt: at}
	return []domain.Link{l, l}[:min(2, q.Limit)], s.err
}

func (s store) SourcesWithLinks(context.Context, []string, time.Time) ([]string, error) {
	return []string{"go"}, nil
}

func handler(t *testing.T, s store) *Handler {
	t.Helper()
	c, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	return New(service.New(s, c, true, time.Hour, time.Now), nil)
}

func list(t *testing.T, h *Handler, params apigen.ListIndustryLinksParams) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ListIndustryLinks(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/v1/learn/industry-links", nil), params)
	return rec
}

func TestALinkCarriesItsSourceAndItsLicence(t *testing.T) {
	one := 1
	rec := list(t, handler(t, store{}), apigen.ListIndustryLinksParams{Limit: &one})
	var page apigen.IndustryLinkPage
	if err := json.Unmarshal(rec.Body.Bytes(), &page); err != nil || rec.Code != http.StatusOK || len(page.Items) != 1 {
		t.Fatalf("%d %s %v", rec.Code, rec.Body, err)
	}
	l := page.Items[0]
	if l.Source != "Go" || l.License.Name != "CC BY 4.0" || !strings.HasPrefix(l.License.Url, "https://creativecommons.org/") ||
		l.Lang != apigen.Lang("en") || l.Theme != apigen.IndustryThemeTools || !l.PublishedAt.Equal(at) || l.Id.String() != linkID {
		t.Fatalf("%+v", l)
	}
	if page.NextCursor == nil || len(page.Themes) != 1 || page.Themes[0] != apigen.IndustryThemeTools {
		t.Fatalf("%+v", page)
	}
	theme := apigen.IndustryThemeTools
	status := func(theme apigen.IndustryTheme, cursor string) int {
		return list(t, handler(t, store{}), apigen.ListIndustryLinksParams{Theme: &theme, Cursor: &cursor}).Code
	}
	if got := status(theme, ""); got != http.StatusOK {
		t.Errorf("theme: %d", got)
	}
	// A cursor of every theme is refused on one of them.
	if got := status(theme, *page.NextCursor); got != http.StatusBadRequest {
		t.Errorf("cursor of another filter: %d", got)
	}
}

func TestAFailureSaysNothingOfItsCause(t *testing.T) {
	rec := list(t, handler(t, store{err: errors.New("secret cause")}), apigen.ListIndustryLinksParams{})
	if rec.Code != http.StatusInternalServerError || strings.Contains(rec.Body.String(), "secret") {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
}

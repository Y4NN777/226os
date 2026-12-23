package transport

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cover"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
	"github.com/Y4NN777/Tiseo/src/api/internal/search/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/search/service"
)

const hitID = "00000000-0000-7000-8000-0000000000a1"

type fakeReader struct {
	search  func(domain.Group, domain.Query) ([]domain.Hit, error)
	similar func(domain.Group, domain.Query) ([]domain.Hit, error) // nil: the fallback finds nothing
}

func (f fakeReader) Search(_ context.Context, g domain.Group, q domain.Query) ([]domain.Hit, error) {
	return f.search(g, q)
}

func (f fakeReader) Similar(_ context.Context, g domain.Group, q domain.Query) ([]domain.Hit, error) {
	if f.similar == nil {
		return nil, nil
	}
	return f.similar(g, q)
}

func (fakeReader) Tagged(context.Context, domain.Group, domain.Query) ([]domain.Hit, error) {
	return nil, nil
}

func (fakeReader) Cards(_ context.Context, ids []string) (map[string]domain.Card, error) {
	return map[string]domain.Card{ids[0]: {Tags: []string{"go"}, Cover: &cover.Cover{Variant: 3}}}, nil
}

type fakeLimiter struct {
	allowed bool
	values  []string
}

func (f *fakeLimiter) Hit(_ context.Context, _, value string, _ int, _ time.Duration) (bool, time.Duration, error) {
	f.values = append(f.values, value)
	return f.allowed, 90*time.Second + time.Millisecond, nil
}

func handler(r fakeReader) *Handler {
	return New(service.New(r, &fakeLimiter{allowed: true}, nil), nil)
}

func call(t *testing.T, h *Handler, params apigen.SearchParams) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	h.Search(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/v1/search", nil), params)
	return rec
}

func TestSearchEncodesGroupedHits(t *testing.T) {
	var limits []int
	h := handler(fakeReader{search: func(g domain.Group, q domain.Query) ([]domain.Hit, error) {
		limits = append(limits, q.Limit)
		switch g {
		case domain.Questions:
			return []domain.Hit{
				{Type: g, ID: hitID, Title: "Webhook", Snippet: "extrait", Lang: "fr"},
				{Type: g, ID: hitID, Title: "Autre", Snippet: "x", Lang: "en"},
			}, nil
		case domain.Learn:
			return []domain.Hit{{Type: g, ID: hitID, Title: "Sans langue", Snippet: "y"}}, nil
		}
		return nil, nil
	}})
	two := 1
	rec := call(t, h, apigen.SearchParams{Q: "webhook", PerGroup: &two})
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "application/json" {
		t.Fatalf("status %d type %s body %s", rec.Code, rec.Header().Get("Content-Type"), rec.Body.String())
	}
	var res apigen.SearchResults
	if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
		t.Fatal(err)
	}
	if res.Query != "webhook" {
		t.Fatalf("query = %q", res.Query)
	}
	q := res.Groups.Questions
	if q == nil || len(q.Items) != 1 || !q.HasMore || q.Items[0].Type != apigen.SearchGroupQuestions ||
		q.Items[0].Id.String() != hitID || q.Items[0].Title != "Webhook" || q.Items[0].Snippet != "extrait" ||
		q.Items[0].Lang == nil || *q.Items[0].Lang != "fr" {
		t.Fatalf("questions = %+v", q)
	}
	if res.Groups.Learn == nil || res.Groups.Learn.Items[0].Lang != nil {
		t.Fatalf("a hit without language must omit lang: %+v", res.Groups.Learn)
	}
	if q.Items[0].Tags[0] != "go" || q.Items[0].Cover == nil || q.Items[0].Cover.Variant != 3 {
		t.Fatalf("tags and cover = %+v", q.Items[0])
	}
	if res.Groups.Resources == nil || res.Groups.Projects == nil || len(res.Groups.Resources.Items) != 0 {
		t.Fatalf("every group is present by default: %s", rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), `"items":[]`) {
		t.Fatalf("empty groups encode as [] not null: %s", rec.Body.String())
	}
	for _, l := range limits {
		if l != 2 {
			t.Fatalf("limits = %v, want per_group+1 = 2", limits)
		}
	}
}

func TestSearchDefaultsAndFiltersReachTheReader(t *testing.T) {
	var got domain.Query
	h := handler(fakeReader{search: func(_ domain.Group, q domain.Query) ([]domain.Hit, error) {
		got = q
		return nil, nil
	}})
	country, lang := "BF", apigen.LangFilter("fr")
	types := []apigen.SearchGroup{apigen.SearchGroupResources}
	rec := call(t, h, apigen.SearchParams{Q: "ab", Types: &types, Country: &country, Lang: &lang})
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d", rec.Code)
	}
	if got.Limit != 6 || got.Country != "BF" || got.Lang != "fr" {
		t.Fatalf("query = %+v, want default per_group 5 (limit 6) and both filters", got)
	}
	var res apigen.SearchResults
	if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
		t.Fatal(err)
	}
	if res.Groups.Resources == nil || res.Groups.Questions != nil || res.Groups.Projects != nil || res.Groups.Learn != nil {
		t.Fatalf("only the requested group is present: %s", rec.Body.String())
	}
}

func TestSearchMapsErrorsToProblemJSON(t *testing.T) {
	zero := 0
	boom := errors.New("select * from secrets: connection refused")
	tests := []struct {
		name   string
		params apigen.SearchParams
		reader func(domain.Group, domain.Query) ([]domain.Hit, error)
		status int
		code   string
	}{
		{"per_group 0 is a 422", apigen.SearchParams{Q: "ab", PerGroup: &zero}, nil, http.StatusUnprocessableEntity, "VALIDATION_ERROR"},
		{"short q is a 422", apigen.SearchParams{Q: "a"}, nil, http.StatusUnprocessableEntity, "VALIDATION_ERROR"},
		{"a reader failure is a 500 without internals", apigen.SearchParams{Q: "ab"}, func(domain.Group, domain.Query) ([]domain.Hit, error) { return nil, boom }, http.StatusInternalServerError, "INTERNAL_ERROR"},
		// The repository's 2 s query timeout surfaces as this wrapped error (#118): a redacted 500, never the cause.
		{"a query timeout is a 500 without internals", apigen.SearchParams{Q: "ab"}, func(domain.Group, domain.Query) ([]domain.Hit, error) {
			return nil, fmt.Errorf("search questions: select * from secrets: %w", context.DeadlineExceeded)
		}, http.StatusInternalServerError, "INTERNAL_ERROR"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			h := handler(fakeReader{search: tc.reader})
			rec := call(t, h, tc.params)
			if rec.Code != tc.status || rec.Header().Get("Content-Type") != "application/problem+json" {
				t.Fatalf("status %d type %s body %s", rec.Code, rec.Header().Get("Content-Type"), rec.Body.String())
			}
			var p struct {
				Code string `json:"code"`
			}
			if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil || p.Code != tc.code {
				t.Fatalf("code = %q err %v body %s", p.Code, err, rec.Body.String())
			}
			if strings.Contains(rec.Body.String(), "secrets") || strings.Contains(rec.Body.String(), "connection refused") || strings.Contains(rec.Body.String(), "deadline") {
				t.Fatalf("internals leaked: %s", rec.Body.String())
			}
		})
	}
}

func TestSearchRejectsAnUnreadableHitID(t *testing.T) {
	h := handler(fakeReader{search: func(g domain.Group, _ domain.Query) ([]domain.Hit, error) {
		return []domain.Hit{{Type: g, ID: "not-a-uuid", Title: "x"}}, nil
	}})
	if rec := call(t, h, apigen.SearchParams{Q: "ab"}); rec.Code != http.StatusInternalServerError {
		t.Fatalf("status %d", rec.Code)
	}
}

func limited(t *testing.T, l *fakeLimiter, sub subject.Subject, forwarded string) *httptest.ResponseRecorder {
	t.Helper()
	h := New(service.New(fakeReader{search: func(domain.Group, domain.Query) ([]domain.Hit, error) { return nil, nil }}, l, nil), nil)
	req := httptest.NewRequestWithContext(subject.With(t.Context(), sub), http.MethodGet, "/api/v1/search", nil)
	req.RemoteAddr = "10.0.0.2:5000"
	if forwarded != "" {
		req.Header.Set("X-Forwarded-For", forwarded)
	}
	rec := httptest.NewRecorder()
	h.Search(rec, req, apigen.SearchParams{Q: "paiement"})
	return rec
}

func TestAnonymousSearchOverTheLimitIs429WithRetryAfter(t *testing.T) {
	l := &fakeLimiter{}
	rec := limited(t, l, subject.Subject{}, "9.9.9.9, 198.51.100.7")
	if rec.Code != http.StatusTooManyRequests || rec.Header().Get("Content-Type") != "application/problem+json" {
		t.Fatalf("status %d type %s body %s", rec.Code, rec.Header().Get("Content-Type"), rec.Body.String())
	}
	if got := rec.Header().Get("Retry-After"); got != "91" {
		t.Fatalf("Retry-After = %q, want the remaining window rounded up to whole seconds (91)", got)
	}
	if !strings.Contains(rec.Body.String(), `"RATE_LIMITED"`) {
		t.Fatalf("body %s", rec.Body.String())
	}
	if len(l.values) != 1 || l.values[0] != "198.51.100.0/24" {
		t.Fatalf("limiter keys = %v, want the right-most forwarded entry reduced to /24", l.values)
	}
}

func TestMemberSearchIsNeverLimited(t *testing.T) {
	l := &fakeLimiter{}
	rec := limited(t, l, subject.Subject{UserID: "00000000-0000-7000-8000-0000000000a1"}, "")
	if rec.Code != http.StatusOK || len(l.values) != 0 {
		t.Fatalf("status %d, limiter calls %v; want 200 and no limiter call for a member", rec.Code, l.values)
	}
}

// GET /search is typo tolerant: a group whose full text finds nothing is served by the trigram fallback.
func TestSearchFallsBackToNearSpellings(t *testing.T) {
	h := handler(fakeReader{
		search: func(domain.Group, domain.Query) ([]domain.Hit, error) { return nil, nil },
		similar: func(g domain.Group, _ domain.Query) ([]domain.Hit, error) {
			if g != domain.Learn {
				return nil, nil
			}
			return []domain.Hit{{Type: g, ID: hitID, Title: "Paiement mobile", Snippet: "x", Lang: "fr"}}, nil
		},
	})
	rec := call(t, h, apigen.SearchParams{Q: "paiemnt"})
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Paiement mobile") {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
}

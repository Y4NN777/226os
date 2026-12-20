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

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/byline"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
	"github.com/Y4NN777/Tiseo/src/api/internal/readings/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/readings/service"
)

const (
	readingID = "00000000-0000-7000-8000-0000000000a1"
	aliceID   = "00000000-0000-7000-8000-0000000000b1"
	bobID     = "00000000-0000-7000-8000-0000000000b2"
	newBody   = `{"url":"https://blog.example/a","title":"Mesurer d’abord","reason":"Une méthode claire, à lire avant de choisir.","lang":"fr","theme":"data"}`
)

var (
	at        = time.Date(2026, 12, 18, 9, 0, 0, 0, time.UTC)
	anon      = subject.Subject{}
	alice     = subject.Subject{UserID: aliceID, EmailVerified: true}
	bob       = subject.Subject{UserID: bobID, EmailVerified: true}
	unverif   = subject.Subject{UserID: bobID}
	moderator = subject.Subject{UserID: bobID, EmailVerified: true, Roles: []string{"member", "moderator"}}
)

// store holds one published reading of Alice, unless hidden.
type store struct {
	hidden bool
	author domain.Person
	err    error
	writes int
}

func (s *store) reading() domain.Reading {
	author := s.author
	if author.ID == "" {
		author = domain.Person{ID: aliceID, Username: "alice", DisplayName: "Alice", Country: "BF"}
	}
	return domain.Reading{
		ID: readingID, URL: "https://blog.example:8443/a", Title: "Mesurer", Reason: "Parce que.", Lang: "fr", Theme: "data",
		SharedBy: author, CreatedAt: at,
	}
}

func (s *store) List(_ context.Context, q domain.Query) ([]domain.Reading, error) {
	return []domain.Reading{s.reading(), s.reading()}[:min(2, q.Limit)], s.err
}

func (s *store) Get(context.Context, string) (domain.Reading, error) { return s.reading(), s.err }

func (s *store) CountSince(context.Context, string, time.Time) (int, error) { return 0, nil }

func (s *store) Create(context.Context, domain.NewReading) (string, error) {
	s.writes++
	return readingID, nil
}

func (s *store) Member(context.Context, string) (string, error) {
	if s.hidden {
		return "", domain.ErrNotFound
	}
	return aliceID, nil
}

func (s *store) Delete(context.Context, string, string) error {
	s.writes++
	return nil
}

func (s *store) Report(context.Context, domain.NewReport) error {
	s.writes++
	return nil
}

type freeLimiter struct{}

func (freeLimiter) Hit(context.Context, string, string, int, time.Duration) (bool, time.Duration, error) {
	return true, 0, nil
}

type call func(*Handler, http.ResponseWriter, *http.Request)

func list(p apigen.ListSharedReadingsParams) call {
	return func(h *Handler, w http.ResponseWriter, r *http.Request) { h.ListSharedReadings(w, r, p) }
}

func share(h *Handler, w http.ResponseWriter, r *http.Request) {
	h.ShareReading(w, r, apigen.ShareReadingParams{})
}

func remove(h *Handler, w http.ResponseWriter, r *http.Request) {
	h.RemoveSharedReading(w, r, uuid.MustParse(readingID))
}

func report(h *Handler, w http.ResponseWriter, r *http.Request) {
	h.ReportSharedReading(w, r, uuid.MustParse(readingID))
}

func send(t *testing.T, st *store, sub subject.Subject, c call, body string) *httptest.ResponseRecorder {
	t.Helper()
	codec, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequestWithContext(subject.With(t.Context(), sub), http.MethodPost, "/api/v1/learn/readings", strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	c(New(service.New(st, codec, freeLimiter{}, time.Now), nil), rec, r)
	return rec
}

func TestAReadingShowsItsDomainAndWhoRecommendsIt(t *testing.T) {
	one := 1
	theme := apigen.IndustryThemeData
	rec := send(t, &store{}, anon, list(apigen.ListSharedReadingsParams{Limit: &one, Theme: &theme}), "")
	var page apigen.SharedReadingPage
	if err := json.Unmarshal(rec.Body.Bytes(), &page); err != nil || rec.Code != http.StatusOK || len(page.Items) != 1 || page.NextCursor == nil {
		t.Fatalf("%d %s %v", rec.Code, rec.Body, err)
	}
	r := page.Items[0]
	if r.Host != "blog.example" || r.Url != "https://blog.example:8443/a" || r.Theme != theme || r.SharedBy.Username != "alice" ||
		r.SharedBy.Country == nil || *r.SharedBy.Country != "BF" || !r.CreatedAt.Equal(at) {
		t.Fatalf("%+v", r)
	}
	if rec := send(t, &store{}, anon, list(apigen.ListSharedReadingsParams{Cursor: page.NextCursor}), ""); rec.Code != http.StatusBadRequest {
		t.Fatalf("cursor of another theme: %d", rec.Code)
	}
}

// A member who left is « Membre supprimé », without an id that would link their readings.
func TestADeletedMemberIsNotNamed(t *testing.T) {
	st := &store{author: domain.Person{ID: aliceID, Username: byline.DeletedUsername, DisplayName: "Membre supprimé"}}
	got := send(t, st, anon, list(apigen.ListSharedReadingsParams{}), "").Body.String()
	if strings.Contains(got, aliceID) || !strings.Contains(got, `"deleted":true`) {
		t.Fatal(got)
	}
}

func TestShareAndRemove(t *testing.T) {
	st := &store{}
	if rec := send(t, st, alice, share, newBody); rec.Code != http.StatusCreated || !strings.Contains(rec.Body.String(), readingID) {
		t.Fatalf("share: %d %s", rec.Code, rec.Body)
	}
	if rec := send(t, st, alice, remove, ""); rec.Code != http.StatusNoContent || st.writes != 2 {
		t.Fatalf("remove: %d, %d writes", rec.Code, st.writes)
	}
	// Nobody signs for somebody else.
	if rec := send(t, st, alice, share, `{"member_id":"`+bobID+`"}`); rec.Code < 400 || rec.Code > 499 || st.writes != 2 {
		t.Fatalf("unknown field: %d", rec.Code)
	}
	failing := &store{err: errors.New("password in the connection string")}
	if rec := send(t, failing, anon, list(apigen.ListSharedReadingsParams{}), ""); rec.Code != http.StatusInternalServerError || strings.Contains(rec.Body.String(), "password") {
		t.Fatalf("failure: %d %s", rec.Code, rec.Body)
	}
}

type denial struct {
	name string
	sub  subject.Subject
	st   *store
	want int
}

// denied checks the refusals of one operation and that nothing was written.
func denied(t *testing.T, path string, c call, body string, cases []denial) {
	t.Helper()
	for _, tc := range cases {
		if rec := send(t, tc.st, tc.sub, c, body); rec.Code != tc.want || tc.st.writes != 0 {
			t.Errorf("%s %s: %d, want %d; %d writes", path, tc.name, rec.Code, tc.want, tc.st.writes)
		}
	}
}

// Negative authz for POST /api/v1/learn/readings (verified member).
func TestAuthzShareReadingAnonymous(t *testing.T) {
	denied(t, "/api/v1/learn/readings", share, newBody, []denial{
		{"anonymous", anon, &store{}, http.StatusUnauthorized},
		{"unverified", unverif, &store{}, http.StatusForbidden},
	})
}

// Negative authz for DELETE /api/v1/learn/readings/{readingId} (the member who shared it).
func TestAuthzRemoveSharedReadingNonAuthor(t *testing.T) {
	denied(t, "/api/v1/learn/readings/{readingId}", remove, "", []denial{
		{"anonymous", anon, &store{}, http.StatusUnauthorized},
		{"somebody else", bob, &store{}, http.StatusForbidden},
		{"moderator", moderator, &store{}, http.StatusForbidden},
		{"hidden", alice, &store{hidden: true}, http.StatusNotFound},
	})
}

func TestReportOnTheWire(t *testing.T) {
	st := &store{}
	for _, body := range []string{`{"reason":"spam","comment":"Encore."}`, `{"reason":"other"}`} {
		if rec := send(t, st, unverif, report, body); rec.Code != http.StatusNoContent || rec.Body.Len() != 0 {
			t.Fatalf("report: %d %s", rec.Code, rec.Body)
		}
	}
	// Nobody reports in the name of somebody else.
	if rec := send(t, st, bob, report, `{"reason":"spam","reporter_id":"`+aliceID+`"}`); rec.Code < 400 || rec.Code > 499 || st.writes != 2 {
		t.Fatalf("unknown field: %d", rec.Code)
	}
}

// Negative authz for POST /api/v1/learn/readings/{readingId}/reports (any member but the one who shared it).
func TestAuthzReportSharedReadingAnonymous(t *testing.T) {
	denied(t, "/api/v1/learn/readings/{readingId}/reports", report, `{"reason":"spam"}`, []denial{
		{"anonymous", anon, &store{}, http.StatusUnauthorized},
		{"the member who shared it", alice, &store{}, http.StatusForbidden},
		{"hidden", bob, &store{hidden: true}, http.StatusNotFound},
	})
}

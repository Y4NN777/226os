package transport

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/moderation/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/moderation/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

const (
	modID = "019a0000-0000-7000-8000-000000000001"
	objID = "019a0000-0000-7000-8000-000000000002"
)

type storeFake struct {
	hides, restores, resolves int
	report                    domain.ErrorReport
	requestID                 string
	lists                     int
	items                     []domain.ReportedItem
	decisions                 []bool
	err                       error
	reports                   []domain.NewReport
}

func (f *storeFake) Report(_ context.Context, in domain.NewReport) error {
	f.reports = append(f.reports, in)
	return f.err
}

func (f *storeFake) Hide(_ context.Context, _, _, _, _, requestID string) error {
	f.hides++
	f.requestID = requestID
	return nil
}
func (f *storeFake) Restore(_ context.Context, _, _, _, _, requestID string) error {
	f.restores++
	f.requestID = requestID
	return nil
}
func (f *storeFake) ResolveReport(_ context.Context, _, _, _, _, requestID string) (domain.ErrorReport, error) {
	f.resolves++
	f.requestID = requestID
	return f.report, nil
}

func (f *storeFake) ListReported(context.Context, string) ([]domain.ReportedItem, error) {
	f.lists++
	return f.items, f.err
}

func (f *storeFake) DecideReport(_ context.Context, _, _ string, hide bool, _, requestID string) error {
	f.decisions = append(f.decisions, hide)
	f.requestID = requestID
	return f.err
}

type allow struct{}

func (allow) Hit(context.Context, string, string, int, time.Duration) (bool, time.Duration, error) {
	return true, 0, nil
}

func request(t *testing.T, sub subject.Subject, body string) *http.Request {
	t.Helper()
	r := httptest.NewRequestWithContext(subject.With(t.Context(), sub), http.MethodPost, "/", strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	return r
}

func TestAuthzHideContentNonModerator(t *testing.T) {
	for _, tc := range []struct {
		name   string
		sub    subject.Subject
		status int
	}{
		{"anonymous", subject.Subject{}, http.StatusUnauthorized},
		{"member", subject.Subject{UserID: modID, Roles: []string{"member"}}, http.StatusForbidden},
	} {
		t.Run(tc.name, func(t *testing.T) {
			st := &storeFake{}
			rec := httptest.NewRecorder()
			New(service.New(st, allow{}), nil).HideContent(rec, request(t, tc.sub, `{"reason":"spam"}`), "question", uuid.MustParse(objID))
			if rec.Code != tc.status || st.hides != 0 {
				t.Fatalf("status %d hides %d", rec.Code, st.hides)
			}
		})
	}
}

func TestAuthzRestoreContentNonModerator(t *testing.T) {
	for _, tc := range []struct {
		name   string
		sub    subject.Subject
		status int
	}{
		{"anonymous", subject.Subject{}, http.StatusUnauthorized},
		{"member", subject.Subject{UserID: modID, Roles: []string{"member"}}, http.StatusForbidden},
	} {
		t.Run(tc.name, func(t *testing.T) {
			st := &storeFake{}
			rec := httptest.NewRecorder()
			New(service.New(st, allow{}), nil).RestoreContent(rec, request(t, tc.sub, `{"reason":"appel"}`), "question", uuid.MustParse(objID))
			if rec.Code != tc.status || st.restores != 0 {
				t.Fatalf("status %d restores %d", rec.Code, st.restores)
			}
		})
	}
}

func TestAuthzResolveErrorReportNonModerator(t *testing.T) {
	for _, tc := range []struct {
		name   string
		sub    subject.Subject
		status int
	}{
		{"anonymous", subject.Subject{}, http.StatusUnauthorized},
		{"member", subject.Subject{UserID: modID, Roles: []string{"member"}}, http.StatusForbidden},
	} {
		t.Run(tc.name, func(t *testing.T) {
			st := &storeFake{}
			rec := httptest.NewRecorder()
			New(service.New(st, allow{}), nil).ResolveErrorReport(rec, request(t, tc.sub, `{"status":"resolved"}`), uuid.MustParse(objID))
			if rec.Code != tc.status || st.resolves != 0 {
				t.Fatalf("status %d resolves %d", rec.Code, st.resolves)
			}
		})
	}
}

var outsiders = map[string]struct {
	sub    subject.Subject
	status int
}{
	"anonymous": {subject.Subject{}, http.StatusUnauthorized},
	"member":    {subject.Subject{UserID: modID, Roles: []string{"member"}}, http.StatusForbidden},
}

// Negative authz for GET /api/v1/moderation/content-reports (moderator only).
func TestAuthzListContentReportsNonModerator(t *testing.T) {
	for name, tc := range outsiders {
		st, rec := &storeFake{items: []domain.ReportedItem{{Text: "secret"}}}, httptest.NewRecorder()
		New(service.New(st, allow{}), nil).ListContentReports(rec, request(t, tc.sub, ""))
		if rec.Code != tc.status || st.lists != 0 || strings.Contains(rec.Body.String(), "secret") {
			t.Errorf("%s: %d %s", name, rec.Code, rec.Body)
		}
	}
}

// Negative authz for POST /api/v1/moderation/content-reports/{reportId}/decision (moderator only).
func TestAuthzDecideContentReportNonModerator(t *testing.T) {
	for name, tc := range outsiders {
		st, rec := &storeFake{}, httptest.NewRecorder()
		New(service.New(st, allow{}), nil).DecideContentReport(rec, request(t, tc.sub, `{"decision":"hide","reason":"spam"}`), uuid.MustParse(objID))
		if rec.Code != tc.status || len(st.decisions) != 0 {
			t.Errorf("%s: %d, %v", name, rec.Code, st.decisions)
		}
	}
}

type reportCall func(*Handler, http.ResponseWriter, *http.Request, apigen.Uuid)

// refusals answers what one route says to an anonymous visitor, to the author of the item, to who cannot read it, and to
// who has already reported it. It fails when the first one reaches the store.
func refusals(t *testing.T, call reportCall) (statuses [4]int) {
	t.Helper()
	member := subject.Subject{UserID: modID, Roles: []string{"member"}}
	for i, tc := range [4]struct {
		sub subject.Subject
		err error
	}{{}, {member, domain.ErrOwnItem}, {member, domain.ErrNotFound}, {member, domain.ErrAlreadyReported}} {
		st, rec := &storeFake{err: tc.err}, httptest.NewRecorder()
		call(New(service.New(st, allow{}), nil), rec, request(t, tc.sub, `{"reason":"spam"}`), uuid.MustParse(objID))
		if tc.err == nil && len(st.reports) != 0 {
			t.Errorf("anonymous: %d reports stored", len(st.reports))
		}
		statuses[i] = rec.Code
	}
	return statuses
}

// Negative authz for POST /api/v1/questions/{questionId}/reports.
func TestAuthzReportQuestionAnonymous(t *testing.T) {
	want := [4]int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict}
	if got := refusals(t, (*Handler).ReportQuestion); got != want {
		t.Fatalf("%v, want %v", got, want)
	}
}

// Negative authz for POST /api/v1/answers/{answerId}/reports.
func TestAuthzReportAnswerAnonymous(t *testing.T) {
	want := [4]int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict}
	if got := refusals(t, (*Handler).ReportAnswer); got != want {
		t.Fatalf("%v, want %v", got, want)
	}
}

// Negative authz for POST /api/v1/learn/articles/{articleId}/reports.
func TestAuthzReportLearnArticleAnonymous(t *testing.T) {
	want := [4]int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict}
	if got := refusals(t, (*Handler).ReportLearnArticle); got != want {
		t.Fatalf("%v, want %v", got, want)
	}
}

// Negative authz for POST /api/v1/projects/{projectId}/reports.
func TestAuthzReportProjectAnonymous(t *testing.T) {
	want := [4]int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusConflict}
	if got := refusals(t, (*Handler).ReportProject); got != want {
		t.Fatalf("%v, want %v", got, want)
	}
}

func TestReportNamesItsKind(t *testing.T) {
	member := subject.Subject{UserID: modID, Roles: []string{"member"}}
	for kind, call := range map[string]reportCall{
		"question": (*Handler).ReportQuestion, "answer": (*Handler).ReportAnswer,
		"article": (*Handler).ReportLearnArticle, "project": (*Handler).ReportProject,
	} {
		st := &storeFake{}
		h := New(service.New(st, allow{}), nil)
		for body, comment := range map[string]string{`{"reason":"spam"}`: "", `{"reason":"spam","comment":"Encore."}`: "Encore."} {
			st.reports = nil
			rec := httptest.NewRecorder()
			call(h, rec, request(t, member, body), uuid.MustParse(objID))
			want := domain.NewReport{Kind: kind, TargetID: objID, ReporterID: modID, Reason: "spam", Comment: comment}
			if rec.Code != http.StatusNoContent || len(st.reports) != 1 || st.reports[0] != want {
				t.Errorf("%s %s: %d %+v", kind, body, rec.Code, st.reports)
			}
		}
		rec := httptest.NewRecorder()
		if call(h, rec, request(t, member, `[`), uuid.MustParse(objID)); rec.Code != http.StatusBadRequest {
			t.Errorf("%s, broken body: %d", kind, rec.Code)
		}
	}
}

func TestReportedItemsOnTheWire(t *testing.T) {
	mod := subject.Subject{UserID: modID, Roles: []string{"moderator"}}
	at := time.Date(2026, 12, 19, 10, 0, 0, 0, time.FixedZone("+01", 3600))
	st := &storeFake{items: []domain.ReportedItem{{
		ReportID: objID, TargetType: "message", TargetID: modID, Text: "Achetez", State: "visible", Count: 2,
		Reports: []domain.ReportedReason{{Reason: "spam", Comment: "Encore.", CreatedAt: at}, {Reason: "other", CreatedAt: at}},
	}}}
	h := New(service.New(st, allow{}), nil)
	rec := httptest.NewRecorder()
	h.ListContentReports(rec, request(t, mod, ""))
	want := `{"items":[{"report_count":2,"report_id":"` + objID + `","reports":[{"comment":"Encore.","created_at":"2026-12-19T09:00:00Z","reason":"spam"},` +
		`{"created_at":"2026-12-19T09:00:00Z","reason":"other"}],"state":"visible","target_id":"` + modID + `","target_type":"message","text":"Achetez"}]}`
	if rec.Code != http.StatusOK || strings.TrimSpace(rec.Body.String()) != want {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	for _, body := range []string{`{"decision":"hide","reason":"publicité"}`, `{"decision":"dismiss","reason":"rien à redire"}`} {
		rec := httptest.NewRecorder()
		h.DecideContentReport(rec, request(t, mod, body), uuid.MustParse(objID))
		if rec.Code != http.StatusNoContent {
			t.Fatalf("%s: %d", body, rec.Code)
		}
	}
	if len(st.decisions) != 2 || !st.decisions[0] || st.decisions[1] {
		t.Fatalf("decisions %v", st.decisions)
	}
	rec = httptest.NewRecorder()
	if h.DecideContentReport(rec, request(t, mod, `{`), uuid.MustParse(objID)); rec.Code != http.StatusBadRequest {
		t.Fatalf("broken body: %d", rec.Code)
	}
	st.err = errors.New("password in the connection string")
	rec = httptest.NewRecorder()
	if h.ListContentReports(rec, request(t, mod, "")); rec.Code != http.StatusInternalServerError || strings.Contains(rec.Body.String(), "password") {
		t.Fatalf("failure: %d %s", rec.Code, rec.Body)
	}
	rec = httptest.NewRecorder()
	if h.DecideContentReport(rec, request(t, mod, `{"decision":"hide","reason":"spam"}`), uuid.MustParse(objID)); rec.Code != http.StatusInternalServerError {
		t.Fatalf("failure: %d", rec.Code)
	}
}

func TestModeratorActionsAndReporterSafeResolution(t *testing.T) {
	mod := subject.Subject{UserID: modID, Roles: []string{"moderator"}}
	created := time.Date(2026, 11, 14, 17, 0, 0, 0, time.UTC)
	st := &storeFake{report: domain.ErrorReport{ID: objID, ResourceID: modID, Kind: "outdated", Status: "resolved", CreatedAt: created}}
	h := New(service.New(st, allow{}), nil)
	for _, call := range []func(*httptest.ResponseRecorder){
		func(w *httptest.ResponseRecorder) {
			h.HideContent(w, request(t, mod, `{"reason":"spam"}`), apigen.ModerationTargetTypeQuestion, uuid.MustParse(objID))
		},
		func(w *httptest.ResponseRecorder) {
			h.RestoreContent(w, request(t, mod, `{"reason":"appel accepté"}`), apigen.ModerationTargetTypeQuestion, uuid.MustParse(objID))
		},
	} {
		rec := httptest.NewRecorder()
		call(rec)
		if rec.Code != http.StatusNoContent {
			t.Fatalf("status %d %s", rec.Code, rec.Body.String())
		}
	}
	rec := httptest.NewRecorder()
	h.ResolveErrorReport(rec, request(t, mod, `{"status":"resolved","note":"corrigé"}`), uuid.MustParse(objID))
	if rec.Code != http.StatusOK || strings.Contains(rec.Body.String(), "reporter") || strings.Contains(rec.Body.String(), "message") || !strings.Contains(rec.Body.String(), `"status":"resolved"`) {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
	if st.hides != 1 || st.restores != 1 || st.resolves != 1 {
		t.Fatalf("store %+v", st)
	}
}

func TestModerationAuditRequestIDIsCapped(t *testing.T) {
	mod := subject.Subject{UserID: modID, Roles: []string{"moderator"}}
	st := &storeFake{}
	h := New(service.New(st, allow{}), nil)
	r := request(t, mod, `{"reason":"spam"}`)
	r.Header.Set(middleware.RequestIDHeader, strings.Repeat("x", 65))
	rec := httptest.NewRecorder()

	middleware.RequestID(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h.HideContent(w, r, apigen.ModerationTargetTypeQuestion, uuid.MustParse(objID))
	})).ServeHTTP(rec, r)

	if rec.Code != http.StatusNoContent {
		t.Fatalf("status %d: %s", rec.Code, rec.Body.String())
	}
	if st.requestID != strings.Repeat("x", 64) {
		t.Fatalf("audit request id length = %d, want 64", len(st.requestID))
	}
}

func TestMalformedModerationBodyDoesNotWrite(t *testing.T) {
	st := &storeFake{}
	h := New(service.New(st, allow{}), nil)
	mod := subject.Subject{UserID: modID, Roles: []string{"moderator"}}
	for name, call := range map[string]func(*httptest.ResponseRecorder){
		"hide": func(rec *httptest.ResponseRecorder) {
			h.HideContent(rec, request(t, mod, `[`), "question", uuid.MustParse(objID))
		},
		"restore": func(rec *httptest.ResponseRecorder) {
			h.RestoreContent(rec, request(t, mod, `[`), "question", uuid.MustParse(objID))
		},
		"resolve": func(rec *httptest.ResponseRecorder) {
			h.ResolveErrorReport(rec, request(t, mod, `[`), uuid.MustParse(objID))
		},
	} {
		t.Run(name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			call(rec)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("status %d", rec.Code)
			}
		})
	}
	if st.hides != 0 || st.restores != 0 || st.resolves != 0 {
		t.Fatalf("store %+v", st)
	}
}

func TestFailWrapsUnexpectedErrors(t *testing.T) {
	rec := httptest.NewRecorder()
	New(service.New(&storeFake{}, allow{}), nil).fail(rec, request(t, subject.Subject{}, `{}`), errors.New("database detail"))
	if rec.Code != http.StatusInternalServerError || strings.Contains(rec.Body.String(), "database detail") {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
}

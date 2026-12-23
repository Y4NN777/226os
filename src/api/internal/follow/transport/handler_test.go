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

	"github.com/Y4NN777/Tiseo/src/api/internal/follow/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/follow/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

const (
	projectID = "00000000-0000-7000-8000-0000000000a1"
	aliceID   = "00000000-0000-7000-8000-0000000000b1"
	bobID     = "00000000-0000-7000-8000-0000000000b2"
)

var (
	at   = time.Date(2026, 12, 23, 9, 0, 0, 0, time.UTC)
	anon = subject.Subject{}
	bob  = subject.Subject{UserID: bobID}
)

type store struct {
	err   error
	calls []domain.Target
}

func (s *store) State(_ context.Context, _ string, tg domain.Target) (domain.State, error) {
	s.calls = append(s.calls, tg)
	if tg.Kind == domain.Person {
		return domain.State{}, s.err
	}
	n := 4
	return domain.State{Following: true, Followers: &n}, s.err
}

func (s *store) Follow(_ context.Context, _ string, tg domain.Target) error {
	s.calls = append(s.calls, tg)
	return s.err
}

func (s *store) Unfollow(_ context.Context, _ string, tg domain.Target) error {
	s.calls = append(s.calls, tg)
	return s.err
}

func (s *store) List(_ context.Context, q domain.Query) ([]domain.Follow, error) {
	return []domain.Follow{
		{ID: projectID, Kind: domain.Project, At: at, ProjectID: projectID, Name: "Projet", Summary: "Résumé"},
		{ID: aliceID, Kind: domain.Person, At: at, PersonID: aliceID, Username: "alice", DisplayName: "Alice"},
		{ID: aliceID, Kind: domain.Person, At: at, PersonID: aliceID, Username: "alice", DisplayName: "Alice"},
	}[:min(3, q.Limit)], s.err
}

type freeLimiter struct{}

func (freeLimiter) Hit(context.Context, string, string, int, time.Duration) (bool, time.Duration, error) {
	return true, 0, nil
}

type call func(*Handler, http.ResponseWriter, *http.Request)

func onProject(f func(*Handler, http.ResponseWriter, *http.Request, apigen.ProjectId)) call {
	return func(h *Handler, w http.ResponseWriter, r *http.Request) { f(h, w, r, uuid.MustParse(projectID)) }
}

func onPerson(f func(*Handler, http.ResponseWriter, *http.Request, apigen.Username)) call {
	return func(h *Handler, w http.ResponseWriter, r *http.Request) { f(h, w, r, "alice") }
}

func list(p apigen.ListMyFollowsParams) call {
	return func(h *Handler, w http.ResponseWriter, r *http.Request) { h.ListMyFollows(w, r, p) }
}

func send(t *testing.T, st *store, sub subject.Subject, c call) *httptest.ResponseRecorder {
	t.Helper()
	codec, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	c(New(service.New(st, codec, freeLimiter{}), nil), rec, httptest.NewRequestWithContext(subject.With(t.Context(), sub), http.MethodGet, "/", nil))
	return rec
}

func TestFollowOnTheWire(t *testing.T) {
	st := &store{}
	for name, tc := range map[string]struct {
		c      call
		target domain.Target
		status int
		body   string
	}{
		"project":        {onProject((*Handler).GetProjectFollow), domain.Target{Kind: domain.Project, Ref: projectID}, http.StatusOK, `{"followers":4,"following":true}`},
		"follow it":      {onProject((*Handler).FollowProject), domain.Target{Kind: domain.Project, Ref: projectID}, http.StatusNoContent, ""},
		"leave it":       {onProject((*Handler).UnfollowProject), domain.Target{Kind: domain.Project, Ref: projectID}, http.StatusNoContent, ""},
		"person":         {onPerson((*Handler).GetProfileFollow), domain.Target{Kind: domain.Person, Ref: "alice"}, http.StatusOK, `{"following":false}`},
		"follow them":    {onPerson((*Handler).FollowProfile), domain.Target{Kind: domain.Person, Ref: "alice"}, http.StatusNoContent, ""},
		"no longer them": {onPerson((*Handler).UnfollowProfile), domain.Target{Kind: domain.Person, Ref: "alice"}, http.StatusNoContent, ""},
	} {
		st.calls = nil
		rec := send(t, st, bob, tc.c)
		if rec.Code != tc.status || strings.TrimSpace(rec.Body.String()) != tc.body || len(st.calls) != 1 || st.calls[0] != tc.target {
			t.Errorf("%s: %d %s %v", name, rec.Code, rec.Body, st.calls)
		}
	}
}

func TestListOnTheWire(t *testing.T) {
	two, kind := 2, apigen.FollowKind("project")
	rec := send(t, &store{}, bob, list(apigen.ListMyFollowsParams{Limit: &two, Kind: &kind}))
	var page apigen.FollowPage
	if err := json.Unmarshal(rec.Body.Bytes(), &page); err != nil || rec.Code != http.StatusOK || len(page.Items) != 2 || page.NextCursor == nil {
		t.Fatalf("%d %s %v", rec.Code, rec.Body, err)
	}
	project, person := page.Items[0], page.Items[1]
	if project.Project == nil || project.Project.Name != "Projet" || project.Person != nil || !project.FollowedAt.Equal(at) ||
		person.Person == nil || person.Person.Username != "alice" || person.Project != nil {
		t.Fatalf("%+v %+v", project, person)
	}
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Error("a cache may keep the list")
	}
	if rec := send(t, &store{}, bob, list(apigen.ListMyFollowsParams{Cursor: page.NextCursor})); rec.Code != http.StatusBadRequest {
		t.Errorf("cursor of another filter: %d", rec.Code)
	}
	failing := &store{err: errors.New("password in the connection string")}
	if rec := send(t, failing, bob, list(apigen.ListMyFollowsParams{})); rec.Code != http.StatusInternalServerError || strings.Contains(rec.Body.String(), "password") {
		t.Errorf("failure: %d %s", rec.Code, rec.Body)
	}
}

// refusals is what an operation says to an anonymous visitor, about something the caller cannot open, and about what is
// theirs. It fails when the first one reaches the store.
func refusals(t *testing.T, c call) (statuses [3]int) {
	t.Helper()
	for i, tc := range [3]struct {
		sub subject.Subject
		err error
	}{{anon, nil}, {bob, domain.ErrNotFound}, {bob, domain.ErrOwn}} {
		st := &store{err: tc.err}
		statuses[i] = send(t, st, tc.sub, c).Code
		if tc.sub.Anonymous() && len(st.calls) != 0 {
			t.Errorf("anonymous reached the store: %v", st.calls)
		}
	}
	return statuses
}

// Negative authz for GET /api/v1/projects/{projectId}/follow.
func TestAuthzGetProjectFollowAnonymous(t *testing.T) {
	want := [3]int{http.StatusUnauthorized, http.StatusNotFound, http.StatusForbidden}
	if got := refusals(t, onProject((*Handler).GetProjectFollow)); got != want {
		t.Fatalf("%v, want %v", got, want)
	}
}

// Negative authz for PUT /api/v1/projects/{projectId}/follow.
func TestAuthzFollowProjectAnonymous(t *testing.T) {
	want := [3]int{http.StatusUnauthorized, http.StatusNotFound, http.StatusForbidden}
	if got := refusals(t, onProject((*Handler).FollowProject)); got != want {
		t.Fatalf("%v, want %v", got, want)
	}
}

// Negative authz for GET /api/v1/profiles/{username}/follow.
func TestAuthzGetProfileFollowAnonymous(t *testing.T) {
	want := [3]int{http.StatusUnauthorized, http.StatusNotFound, http.StatusForbidden}
	if got := refusals(t, onPerson((*Handler).GetProfileFollow)); got != want {
		t.Fatalf("%v, want %v", got, want)
	}
}

// Negative authz for PUT /api/v1/profiles/{username}/follow.
func TestAuthzFollowProfileAnonymous(t *testing.T) {
	want := [3]int{http.StatusUnauthorized, http.StatusNotFound, http.StatusForbidden}
	if got := refusals(t, onPerson((*Handler).FollowProfile)); got != want {
		t.Fatalf("%v, want %v", got, want)
	}
}

// Negative authz for DELETE /api/v1/projects/{projectId}/follow: about the caller's own follow only.
func TestAuthzUnfollowProjectAnonymous(t *testing.T) {
	st := &store{}
	if rec := send(t, st, anon, onProject((*Handler).UnfollowProject)); rec.Code != http.StatusUnauthorized || len(st.calls) != 0 {
		t.Fatalf("%d, %v", rec.Code, st.calls)
	}
}

// Negative authz for DELETE /api/v1/profiles/{username}/follow: about the caller's own follow only.
func TestAuthzUnfollowProfileAnonymous(t *testing.T) {
	st := &store{}
	if rec := send(t, st, anon, onPerson((*Handler).UnfollowProfile)); rec.Code != http.StatusUnauthorized || len(st.calls) != 0 {
		t.Fatalf("%d, %v", rec.Code, st.calls)
	}
}

// Negative authz for GET /api/v1/me/follows: the caller's own list only.
func TestAuthzListMyFollowsAnonymous(t *testing.T) {
	if rec := send(t, &store{}, anon, list(apigen.ListMyFollowsParams{})); rec.Code != http.StatusUnauthorized {
		t.Fatal(rec.Code)
	}
}

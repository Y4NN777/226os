package app

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/follow"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
)

// The follow operations answer 501 without a handler and reach the handler when it is set.
func TestFollowRoutesDelegateOnlyWhenWired(t *testing.T) {
	c, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	id := uuid.New()
	wired := NewServer(WithFollow(follow.NewHandler(&fakePool{}, c, allowLimiter{}, false, nil)))
	for name, call := range map[string]func(*Server, http.ResponseWriter, *http.Request){
		"getProjectFollow": func(s *Server, w http.ResponseWriter, r *http.Request) { s.GetProjectFollow(w, r, id) },
		"followProject":    func(s *Server, w http.ResponseWriter, r *http.Request) { s.FollowProject(w, r, id) },
		"unfollowProject":  func(s *Server, w http.ResponseWriter, r *http.Request) { s.UnfollowProject(w, r, id) },
		"getProfileFollow": func(s *Server, w http.ResponseWriter, r *http.Request) { s.GetProfileFollow(w, r, "alice") },
		"followProfile":    func(s *Server, w http.ResponseWriter, r *http.Request) { s.FollowProfile(w, r, "alice") },
		"unfollowProfile":  func(s *Server, w http.ResponseWriter, r *http.Request) { s.UnfollowProfile(w, r, "alice") },
		"listMyFollows": func(s *Server, w http.ResponseWriter, r *http.Request) {
			s.ListMyFollows(w, r, apigen.ListMyFollowsParams{})
		},
	} {
		status := func(s *Server) int {
			rec := httptest.NewRecorder()
			call(s, rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil))
			return rec.Code
		}
		if got := status(NewServer()); got != http.StatusNotImplemented {
			t.Errorf("%s unwired: %d", name, got)
		}
		// The caller is anonymous.
		if got := status(wired); got != http.StatusUnauthorized {
			t.Errorf("%s wired: %d", name, got)
		}
	}
}

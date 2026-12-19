package app

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Y4NN777/226os/src/api/internal/collab"
	"github.com/Y4NN777/226os/src/api/internal/platform/apigen"
	"github.com/Y4NN777/226os/src/api/internal/platform/cursor"
)

// The nine team and channel routes answer 501 without a handler and reach it when it is set.
func TestCollabRoutesDelegateOnlyWhenWired(t *testing.T) {
	codec, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	id := uuid.MustParse("00000000-0000-7000-8000-0000000000a1")
	calls := map[string]func(*Server, http.ResponseWriter, *http.Request){
		"listProjectChannels":  func(s *Server, w http.ResponseWriter, r *http.Request) { s.ListProjectChannels(w, r, id) },
		"createProjectChannel": func(s *Server, w http.ResponseWriter, r *http.Request) { s.CreateProjectChannel(w, r, id) },
		"updateChannel":        func(s *Server, w http.ResponseWriter, r *http.Request) { s.UpdateChannel(w, r, id) },
		"listChannelMessages": func(s *Server, w http.ResponseWriter, r *http.Request) {
			s.ListChannelMessages(w, r, id, apigen.ListChannelMessagesParams{})
		},
		"createChannelMessage": func(s *Server, w http.ResponseWriter, r *http.Request) {
			s.CreateChannelMessage(w, r, id, apigen.CreateChannelMessageParams{})
		},
		"removeChannelMessage": func(s *Server, w http.ResponseWriter, r *http.Request) { s.RemoveChannelMessage(w, r, id) },
		"reportChannelMessage": func(s *Server, w http.ResponseWriter, r *http.Request) { s.ReportChannelMessage(w, r, id) },
		"listProjectMembers":   func(s *Server, w http.ResponseWriter, r *http.Request) { s.ListProjectMembers(w, r, id) },
		"updateMyMembership":   func(s *Server, w http.ResponseWriter, r *http.Request) { s.UpdateMyMembership(w, r, id) },
		"removeProjectMember":  func(s *Server, w http.ResponseWriter, r *http.Request) { s.RemoveProjectMember(w, r, id, "bob") },
	}
	wired := NewServer(WithCollab(collab.NewHandler(&fakePool{}, codec, allowLimiter{}, nil)))
	for name, call := range calls {
		t.Run(name, func(t *testing.T) {
			status := func(s *Server) int {
				r := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/", strings.NewReader(`{}`))
				r.Header.Set("Content-Type", "application/json")
				rec := httptest.NewRecorder()
				call(s, rec, r)
				return rec.Code
			}
			if got := status(NewServer()); got != http.StatusNotImplemented {
				t.Fatalf("unwired status %d", got)
			}
			if got := status(wired); got == http.StatusNotImplemented {
				t.Fatal("wired route still 501")
			}
		})
	}
}

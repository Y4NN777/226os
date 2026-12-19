package app

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups"
)

// The operations of the setups answer 501 without a handler and reach the handler when it is set.
func TestSetupsRoutesDelegateOnlyWhenWired(t *testing.T) {
	c, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	wired := NewServer(WithSetups(setups.NewHandler(&fakePool{}, c, allowLimiter{}, nil)))
	for name, call := range map[string]func(*Server, http.ResponseWriter, *http.Request){
		"list": func(s *Server, w http.ResponseWriter, r *http.Request) {
			s.ListSetups(w, r, apigen.ListSetupsParams{})
		},
		"create": func(s *Server, w http.ResponseWriter, r *http.Request) {
			s.CreateSetup(w, r, apigen.CreateSetupParams{})
		},
		"get":    func(s *Server, w http.ResponseWriter, r *http.Request) { s.GetSetup(w, r, uuid.New()) },
		"update": func(s *Server, w http.ResponseWriter, r *http.Request) { s.UpdateSetup(w, r, uuid.New()) },
		"delete": func(s *Server, w http.ResponseWriter, r *http.Request) { s.DeleteSetup(w, r, uuid.New()) },
		"report": func(s *Server, w http.ResponseWriter, r *http.Request) { s.ReportSetup(w, r, uuid.New()) },
	} {
		status := func(s *Server) int {
			r := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/", strings.NewReader(`{}`))
			r.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			call(s, rec, r)
			return rec.Code
		}
		if got := status(NewServer()); got != http.StatusNotImplemented {
			t.Errorf("%s unwired: %d", name, got)
		}
		if got := status(wired); got == http.StatusNotImplemented {
			t.Errorf("%s still 501", name)
		}
	}
}

package app

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Y4NN777/Tiseo/src/api/internal/industry"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
)

// listIndustryLinks answers 501 without a handler and reaches the handler when it is set.
func TestIndustryRouteDelegatesOnlyWhenWired(t *testing.T) {
	c, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	for want, s := range map[int]*Server{
		http.StatusNotImplemented: NewServer(),
		http.StatusOK:             NewServer(WithIndustry(industry.NewHandler(&fakePool{}, c, false, nil))),
	} {
		rec := httptest.NewRecorder()
		s.ListIndustryLinks(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil), apigen.ListIndustryLinksParams{})
		if rec.Code != want {
			t.Errorf("status %d, want %d", rec.Code, want)
		}
	}
}

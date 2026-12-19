package bodylimit_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/Y4NN777/226os/src/api/internal/platform/bodylimit"
)

// Only the two operations that carry the files of a setup may be larger than the rest.
func TestOf(t *testing.T) {
	var got int64
	seen := func(_ http.ResponseWriter, r *http.Request) { got = bodylimit.Of(r) }
	router := chi.NewRouter()
	for _, path := range []string{"/api/v1/setups", "/api/v1/setups/{setupId}", "/api/v1/setups/{setupId}/reports", "/api/v1/projects"} {
		router.HandleFunc(path, seen)
	}
	for _, tc := range []struct {
		method, path string
		want         int64
	}{
		{http.MethodPost, "/api/v1/setups", bodylimit.Setups},
		{http.MethodPatch, "/api/v1/setups/x", bodylimit.Setups},
		{http.MethodDelete, "/api/v1/setups/x", bodylimit.Default},
		{http.MethodGet, "/api/v1/setups", bodylimit.Default},
		{http.MethodPost, "/api/v1/setups/x/reports", bodylimit.Default},
		{http.MethodPost, "/api/v1/projects", bodylimit.Default},
	} {
		router.ServeHTTP(httptest.NewRecorder(), httptest.NewRequestWithContext(t.Context(), tc.method, tc.path, nil))
		if got != tc.want {
			t.Errorf("%s %s: %d, want %d", tc.method, tc.path, got, tc.want)
		}
	}
	if got := bodylimit.Of(httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/v1/setups", nil)); got != bodylimit.Default {
		t.Errorf("outside the router: %d", got)
	}
}

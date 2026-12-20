package industry

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Y4NN777/Tiseo/src/api/internal/industry/repository"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
)

// db fails the test on any use: every method of the nil interface panics.
type db struct{ repository.Beginner }

func TestSwitchedOffNeitherReadsNorContactsAnything(t *testing.T) {
	c, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	NewHandler(db{}, c, false, nil).ListIndustryLinks(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil), apigen.ListIndustryLinksParams{})
	if rec.Code != http.StatusOK || strings.TrimSpace(rec.Body.String()) != `{"items":[],"next_cursor":null,"themes":[]}` {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	StartFeed(t.Context(), false, db{}, nil)()
}

// Switched on, the job waits before its first pass: stopping it at once contacts nobody.
func TestStartFeedStops(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	StartFeed(ctx, true, db{}, nil)()
}

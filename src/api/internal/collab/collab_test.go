package collab

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
)

// The wired handler refuses an anonymous write before it reaches the store.
func TestNewHandlerIsWired(t *testing.T) {
	codec, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	NewHandler(nil, codec, nil, nil).RemoveChannelMessage(rec, httptest.NewRequestWithContext(t.Context(), http.MethodDelete, "/", nil), uuid.New())
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status %d", rec.Code)
	}
}

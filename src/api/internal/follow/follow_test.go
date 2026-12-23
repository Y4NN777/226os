package follow

import (
	"testing"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
)

func TestNewHandler(t *testing.T) {
	c, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	if NewHandler(nil, c, nil, false, nil) == nil {
		t.Fatal("no handler")
	}
}

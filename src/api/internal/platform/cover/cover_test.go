package cover_test

import (
	"encoding/json"
	"testing"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cover"
)

// A choice comes back as it was sent, through the columns and the JSON of a response.
func TestRoundTrip(t *testing.T) {
	for sent, want := range map[string]string{
		`{"variant":14,"family":"data"}`: `{"family":"data","variant":14}`,
		`{"variant":0}`:                  `{"variant":0}`,
		`null`:                           `null`,
	} {
		var p cover.Patch
		if err := json.Unmarshal([]byte(sent), &p); err != nil || !p.Present {
			t.Fatalf("%s: %+v %v", sent, p, err)
		}
		variant, family := p.Cover.Columns()
		if variant.Valid != (sent != `null`) || family.Valid != (sent == `{"variant":14,"family":"data"}`) {
			t.Errorf("%s: stored %+v %+v", sent, variant, family)
		}
		if got, err := json.Marshal(cover.FromRow(variant, family).JSON()); err != nil || string(got) != want {
			t.Errorf("%s: %s %v", sent, got, err)
		}
	}
}

func TestPatchSaysWhatIsAbsent(t *testing.T) {
	var body struct {
		Cover cover.Patch `json:"cover"`
	}
	if err := json.Unmarshal([]byte(`{}`), &body); err != nil || body.Cover.Present {
		t.Fatalf("absent: %+v %v", body, err)
	}
	if err := json.Unmarshal([]byte(`{"cover":"red"}`), &body); err == nil {
		t.Fatal("a cover that is not an object was read")
	}
}

package byline

import (
	"testing"

	"github.com/google/uuid"
)

func TestPrivate(t *testing.T) {
	r := Private()
	if r.Id != uuid.Nil || r.Username != PrivateUsername || r.DisplayName != "Profil privé" || r.Private == nil || !*r.Private || r.Deleted != nil || r.Country != nil {
		t.Fatalf("private %+v", r)
	}
}

func TestPseudonym(t *testing.T) {
	r := Pseudonym("ada")
	if r.Id != uuid.Nil || r.Username != "ada" || r.DisplayName != "ada" || r.Private == nil || !*r.Private || r.Deleted != nil || r.Country != nil {
		t.Fatalf("pseudonym %+v", r)
	}
}

func TestRef(t *testing.T) {
	id := uuid.MustParse("00000000-0000-7000-8000-0000000000a1")
	if r := Ref(id, "ada", "Ada", "BF"); r.Id != id || r.Username != "ada" || r.DisplayName != "Ada" || r.Country == nil || *r.Country != "BF" || r.Deleted != nil {
		t.Fatalf("member %+v", r)
	}
	if r := Ref(id, "ada", "Ada", ""); r.Country != nil {
		t.Fatalf("no country %+v", r)
	}
	// Nothing in the reference tells one deleted account from another.
	r := Ref(id, DeletedUsername, "Membre supprimé", "BF")
	if r.Id != uuid.Nil || r.Country != nil || r.Deleted == nil || !*r.Deleted || r.DisplayName != "Membre supprimé" {
		t.Fatalf("deleted %+v", r)
	}
}

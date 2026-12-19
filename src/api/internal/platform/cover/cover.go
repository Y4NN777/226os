// Package cover is the cover an author chooses for a project, an article or a setup. The server keeps the choice and
// never draws it: the pages weave the cloth from the title, the number and the family.
package cover

import (
	"encoding/json"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
)

// Cover is a choice. Nil stands for no choice: the cloth then comes from the title and the subjects. An empty Family
// keeps the colours of the subjects.
type Cover struct {
	Variant int
	Family  string
}

// FromRow reads the two columns of a cover.
func FromRow(variant pgtype.Int2, family pgtype.Text) *Cover {
	if !variant.Valid {
		return nil
	}
	return &Cover{Variant: int(variant.Int16), Family: family.String}
}

// Columns is what to store for c, both NULL for no choice.
func (c *Cover) Columns() (variant pgtype.Int2, family pgtype.Text) {
	if c == nil {
		return variant, family
	}
	//nolint:gosec // the contract allows 0 to 999
	return pgtype.Int2{Int16: int16(c.Variant), Valid: true}, pgtype.Text{String: c.Family, Valid: c.Family != ""}
}

// FromJSON reads the cover of a request body.
func FromJSON(in *apigen.Cover) *Cover {
	if in == nil {
		return nil
	}
	out := &Cover{Variant: in.Variant}
	if in.Family != nil {
		out.Family = string(*in.Family)
	}
	return out
}

// JSON is c in a response. No choice is left out of it.
func (c *Cover) JSON() *apigen.Cover {
	if c == nil {
		return nil
	}
	out := &apigen.Cover{Variant: c.Variant}
	if c.Family != "" {
		family := apigen.CoverFamily(c.Family)
		out.Family = &family
	}
	return out
}

// Patch is the cover member of a merge patch: absent changes nothing, null goes back to no choice, and an object
// replaces the whole choice.
type Patch struct {
	Present bool
	Cover   *Cover
}

// UnmarshalJSON is only called for a present member, null included.
func (p *Patch) UnmarshalJSON(b []byte) error {
	var in *apigen.Cover
	err := json.Unmarshal(b, &in)
	*p = Patch{Present: true, Cover: FromJSON(in)}
	return err
}

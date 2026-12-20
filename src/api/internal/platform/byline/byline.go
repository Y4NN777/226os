// Package byline builds the author reference of every response, so that a person whose account is closing or deleted
// is shown the same way everywhere (ADR-0019).
package byline

import (
	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
)

// DeletedUsername is what the bylines view gives for an account that is closing or deleted. Sign-up refuses the
// deleted- prefix, so no member can hold it.
const DeletedUsername = "deleted-account"

// Ref is the author reference of id. For a deleted account it carries no id and no country: every deleted account
// looks the same, so two texts of one person cannot be linked. An empty country is omitted.
func Ref(id uuid.UUID, username, displayName, country string) apigen.AuthorRef {
	if username == DeletedUsername {
		deleted := true
		return apigen.AuthorRef{Id: uuid.Nil, Username: username, DisplayName: displayName, Deleted: &deleted}
	}
	ref := apigen.AuthorRef{Id: id, Username: username, DisplayName: displayName}
	if country != "" {
		ref.Country = &country
	}
	return ref
}

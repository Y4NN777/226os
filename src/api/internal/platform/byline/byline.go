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

// PrivateUsername signs a project for a caller who may not open the profile of its owner. Sign-up refuses it.
const PrivateUsername = "private-account"

// Private is the reference of an owner the caller may not know. It takes no argument: nothing in it can tell one hidden
// owner from another, so two projects of one person cannot be linked.
func Private() apigen.AuthorRef {
	private := true
	return apigen.AuthorRef{Id: uuid.Nil, Username: PrivateUsername, DisplayName: "Profil privé", Private: &private}
}

// Pseudonym is the reference of a member who shows a text to everybody but not their profile: the username they chose,
// nothing else, and nothing to open.
func Pseudonym(username string) apigen.AuthorRef {
	private := true
	return apigen.AuthorRef{Id: uuid.Nil, Username: username, DisplayName: username, Private: &private}
}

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

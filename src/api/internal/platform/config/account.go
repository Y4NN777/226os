package config

import "errors"

// LoadAccountDeletion reads ACCOUNT_DELETION, the switch of account deletion and of its erasure job (ADR-0019). It is
// off in every environment unless set to true: an erasure cannot be undone.
func LoadAccountDeletion(getenv func(string) string) (bool, error) {
	switch getenv("ACCOUNT_DELETION") {
	case "", "false":
		return false, nil
	case "true":
		return true, nil
	default:
		return false, errors.New("ACCOUNT_DELETION must be true or false")
	}
}

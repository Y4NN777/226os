// Package domain holds the moderation state and repository errors.
package domain

import (
	"errors"
	"time"
)

var (
	// ErrNotFound means the target does not exist, or its kind is unknown.
	ErrNotFound      = errors.New("moderation: target not found")
	// ErrStateConflict means the target is not in the state the action needs,
	// for example hiding content that is already hidden.
	ErrStateConflict = errors.New("moderation: state conflict")
)

// ErrorReport is the reporter-safe result of resolving an error report.
type ErrorReport struct {
	ID, ResourceID, Kind, Status string
	CreatedAt                    time.Time
}

// Package domain holds the moderation state and repository errors.
package domain

import (
	"errors"
	"time"
)

var (
	// ErrNotFound means the target does not exist, or its kind is unknown.
	ErrNotFound = errors.New("moderation: target not found")
	// ErrStateConflict means the target is not in the state the action needs,
	// for example hiding content that is already hidden.
	ErrStateConflict = errors.New("moderation: state conflict")
	// ErrOwnItem means the person wrote the item: they do not report it, and another moderator decides on it.
	ErrOwnItem = errors.New("moderation: own item")
	// ErrAlreadyReported means this person has already reported the item.
	ErrAlreadyReported = errors.New("moderation: already reported")
)

// NewReport is a report by a member on a question, an answer, an article or a project. Comment may be empty.
type NewReport struct {
	Kind, TargetID, ReporterID, Reason, Comment string
}

// ErrorReport is the reporter-safe result of resolving an error report.
type ErrorReport struct {
	ID, ResourceID, Kind, Status string
	CreatedAt                    time.Time
}

// ReportedReason is why one person reported an item. Comment may be empty.
type ReportedReason struct {
	Reason, Comment string
	CreatedAt       time.Time
}

// ReportedItem is an item with open reports, as a moderator sees it (ADR-0021): its text, its state and the reasons,
// never a person, a channel or a project. ReportID is the report a decision names.
type ReportedItem struct {
	ReportID, TargetType, TargetID, Text, State string
	Count                                       int
	Reports                                     []ReportedReason
}

// Package domain holds what a member is told inside the site (ADR-0024).
package domain

import (
	"errors"
	"time"
)

// ErrNotFound means there is no such line for the caller.
var ErrNotFound = errors.New("notifications: not found")

// Kind is what a line is about.
type Kind string

// The kinds, in the order of the settings. The database holds the same list.
const (
	Answer              Kind = "answer"
	AnswerAccepted      Kind = "answer_accepted"
	ApplicationReceived Kind = "application_received"
	ApplicationAccepted Kind = "application_accepted"
	ProjectMessage      Kind = "project_message"
	FollowedNeed        Kind = "followed_need"
)

// Notification is one place where something happened. QuestionID, ProjectID and ChannelID say where it leads; the ones
// that do not apply are empty.
type Notification struct {
	ID                               string
	Kind                             Kind
	Title                            string
	Events                           int
	Read                             bool
	At                               time.Time
	QuestionID, ProjectID, ChannelID string
}

// Query is one page request. A zero AfterAt is the first page.
type Query struct {
	UserID  string
	AfterAt time.Time
	AfterID string
	Limit   int
}

// Muted holds the kinds a member has turned off.
type Muted map[Kind]bool

// Package domain holds what a member follows.
package domain

import (
	"errors"
	"time"
)

var (
	// ErrNotFound means the caller cannot open the project or the profile, or there is none.
	ErrNotFound = errors.New("follow: not found")
	// ErrOwn means the project is the caller's, or the person is the caller.
	ErrOwn = errors.New("follow: own")
)

// Kind is what a follow is about.
type Kind string

// The two kinds of follow.
const (
	Project Kind = "project"
	Person  Kind = "person"
)

// Target is a project by its id, or a person by their username.
type Target struct {
	Kind Kind
	Ref  string
}

// State is what the caller may know about one target. Followers is set for a project only.
type State struct {
	Following bool
	Followers *int
}

// Follow is one line of the list. ProjectID, Name and Summary describe a project; PersonID, Username and DisplayName a
// person.
type Follow struct {
	ID                              string
	Kind                            Kind
	At                              time.Time
	ProjectID, Name, Summary        string
	PersonID, Username, DisplayName string
}

// Query is one page request. An empty Kind means both; a zero AfterAt is the first page.
type Query struct {
	FollowerID string
	Kind       Kind
	AfterAt    time.Time
	AfterID    string
	Limit      int
}

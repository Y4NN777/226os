// Package domain holds the readings members recommend (ADR-0020 part B).
package domain

import (
	"errors"
	"time"
)

var (
	// ErrNotFound means no published reading has this id.
	ErrNotFound = errors.New("readings: not found")
	// ErrAlreadyShared means the address is already there.
	ErrAlreadyReported = errors.New("readings: already reported")
	ErrAlreadyShared   = errors.New("readings: address already shared")
)

// Person is who a reading is signed by, as the bylines view gives it.
type Person struct{ ID, Username, DisplayName, Country string }

// Reading is a page published elsewhere, in the words of the member who recommends it.
type Reading struct {
	ID, URL, Title, Reason, Lang, Theme string
	SharedBy                            Person
	CreatedAt                           time.Time
}

// NewReading is a reading to store. URL is already in its clean form.
type NewReading struct{ MemberID, URL, Title, Reason, Lang, Theme string }

// Query is one page request. An empty Theme means all of them; a zero AfterCreated is the first page.
type Query struct {
	Theme        string
	AfterCreated time.Time
	AfterID      string
	Limit        int
}

// NewReport is a report on a reading (ADR-0021). Comment may be empty.
type NewReport struct{ ReadingID, ReporterID, Reason, Comment string }

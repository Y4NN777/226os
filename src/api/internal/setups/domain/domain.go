// Package domain holds how a member works, as they publish it: agents, skills, rules and steps (ADR-0023).
package domain

import (
	"errors"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cover"
)

var (
	// ErrNotFound means no setup the caller may read, or take back, has this id.
	ErrNotFound = errors.New("setups: not found")
	// ErrTooMany means the member already has as many setups as one person may keep.
	ErrTooMany = errors.New("setups: too many for one member")
	// ErrOwnSetup means a member reported what they wrote themselves.
	ErrOwnSetup = errors.New("setups: own setup")
	// ErrAlreadyReported means this person has already reported the setup.
	ErrAlreadyReported = errors.New("setups: already reported")
)

// Source says where the content of a setup comes from.
type Source string

// The sources of a setup.
const (
	SourceGitHub Source = "github" // a link, stored and never opened by the server
	SourceFiles  Source = "files"  // text files read in the browser
	SourceText   Source = "text"   // one text typed or pasted, or the steps alone
)

// Visibility says who reads a setup.
type Visibility string

// The choices of the author.
const (
	VisibilityProfile  Visibility = "profile"  // whoever may open the profile of the author
	VisibilityEveryone Visibility = "everyone" // anybody
)

// Person is who signs a setup, as the bylines view gives it. Private is an author whose profile the reader may not open:
// only the username is known then.
type Person struct {
	ID, Username, DisplayName, Country string
	Private                            bool
}

// Pieces counts the files of a setup by kind.
type Pieces struct{ Agents, Skills, Rules, Hooks, MCP, Commands int }

// File is one text file of a setup. Its content is data: nothing installs, runs or renders it.
type File struct {
	Path    string
	Kind    Kind
	Content string
}

// Setup is how a member works. A list leaves Files empty.
type Setup struct {
	ID, Title, Summary string
	Author             Person
	Professions, Tools []string
	Steps              []string
	Lesson             string // empty when the member wrote none
	Source             Source
	GitHubURL          string // empty when there is none
	Pieces             Pieces
	FileCount          int
	Files              []File
	CreatedAt          time.Time
	Cover              *cover.Cover // nil when the member chose none
	Visibility         Visibility   // empty for a reader who is not the author
}

// Draft is what a member asks to publish, before any check. Kind is never read from it.
type Draft struct {
	Title, Summary, Lesson, GitHubURL, Text string
	Professions, Tools, Steps               []string
	Source                                  Source
	Files                                   []File
	Cover                                   *cover.Cover
	Visibility                              Visibility // empty follows the profile
	// KeepFiles leaves the stored files as they are: Files and Text then say nothing about them.
	KeepFiles bool
}

// Change is what a member asks to change in a setup they published. Nil changes nothing; an empty Lesson or GitHubURL
// removes it. Files and Text replace every stored file.
type Change struct {
	Title, Summary, Lesson, GitHubURL, Text *string
	Professions, Tools, Steps               *[]string
	Source                                  *Source
	Files                                   *[]File
	Cover                                   cover.Patch
	Visibility                              *Visibility
}

// NewSetup is a checked setup to store, with the kind of each file. With KeepFiles, Files is empty and the stored ones
// stay.
type NewSetup struct {
	AuthorID, Title, Summary, Lesson, GitHubURL string
	Professions, Tools, Steps                   []string
	Source                                      Source
	Files                                       []File
	Cover                                       *cover.Cover
	Visibility                                  Visibility
	KeepFiles                                   bool
}

// Query is one page request. An empty Viewer is a visitor; an empty Author or Repository means all of them; a zero
// AfterCreated is the first page. Repository is owner/name in lower case.
type Query struct {
	Viewer, Author, Repository string
	AfterCreated               time.Time
	AfterID                    string
	Limit                      int
}

// NewReport is a report on a setup (ADR-0021). Comment may be empty.
type NewReport struct{ SetupID, ReporterID, Reason, Comment string }

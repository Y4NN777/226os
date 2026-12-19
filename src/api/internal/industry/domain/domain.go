// Package domain holds the links of « À suivre » (ADR-0020): what the server keeps of a post published elsewhere,
// and the fixed list of sources it reads.
package domain

import "time"

// Theme is the field a link belongs to. The contract has the same list (IndustryTheme).
type Theme string

// The themes, in the order the page offers them.
const (
	ThemeAfrica         Theme = "africa"
	ThemeAI             Theme = "ai"
	ThemeData           Theme = "data"
	ThemeWeb            Theme = "web"
	ThemeMobile         Theme = "mobile"
	ThemeEmbedded       Theme = "embedded"
	ThemeBlockchain     Theme = "blockchain"
	ThemeSecurity       Theme = "security"
	ThemeInfrastructure Theme = "infrastructure"
	ThemeOpenSource     Theme = "open-source"
	ThemeTools          Theme = "tools"
)

// Themes is every theme, in display order.
var Themes = []Theme{
	ThemeAfrica, ThemeAI, ThemeData, ThemeWeb, ThemeMobile, ThemeEmbedded, ThemeBlockchain, ThemeSecurity,
	ThemeInfrastructure, ThemeOpenSource, ThemeTools,
}

// License is the permission a source gives, shown beside each of its links.
type License struct{ Name, URL string }

// Source is one feed the server reads. Every field comes from this code, never from a request or from the feed.
type Source struct {
	Key     string // stored with each link; never reused for another source
	Name    string
	Feed    string // final https address: no redirect is followed
	Host    string // the only host its links may lead to
	Lang    string // fr or en, the language the source writes in
	Theme   Theme
	License License
	// Category keeps only the posts the source itself files under it. Empty keeps them all.
	Category string
}

// Link is what is kept of a post: no text, no image, no author. Its language and theme are those of its source.
type Link struct {
	ID          string
	URL         string
	Title       string
	Source      string // Source.Key
	PublishedAt time.Time
}

// LinkQuery is one page request: the links of Sources published since a date, newest first. A zero AfterPublished is the
// first page.
type LinkQuery struct {
	Sources        []string
	Since          time.Time
	AfterPublished time.Time
	AfterID        string
	Limit          int
}

// Validators are the conditional request headers a source answered with last time.
type Validators struct{ ETag, LastModified string }

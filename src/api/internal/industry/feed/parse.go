// Package feed reads the sources of « À suivre » (ADR-0020): a fetch client that only reaches public addresses, a
// parser that keeps a title, an address and a date, and the job that refreshes one source at a time.
package feed

import (
	"bytes"
	"encoding/xml"
	"errors"
	"fmt"
	"html"
	"net/url"
	"path"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"

	"github.com/Y4NN777/226os/src/api/internal/industry/domain"
)

const (
	// Retention is how long a link stays after its publication.
	Retention = 90 * 24 * time.Hour
	// maxPerSource and maxPerDay keep one busy source from covering the others.
	maxPerSource = 20
	maxPerDay    = 3
	maxTitle     = 200 // industry_links_title_ck, in characters
	maxURL       = 500 // industry_links_url_ck
	maxSkew      = time.Hour
)

var errDoctype = errors.New("industry: a document with a DOCTYPE is refused")

// element is one XML element with its text and the attributes a link needs.
type element struct {
	XMLName xml.Name
	Href    string `xml:"href,attr"`
	Rel     string `xml:"rel,attr"`
	Term    string `xml:"term,attr"`
	Text    string `xml:",chardata"`
}

// entry is an RSS item or an Atom entry. Fields are lists because feeds repeat a local name in other namespaces.
type entry struct {
	Titles     []element `xml:"title"`
	Links      []element `xml:"link"`
	Categories []element `xml:"category"`
	PubDate    string    `xml:"pubDate"`
	Published  string    `xml:"published"`
	Updated    string    `xml:"updated"`
	Date       string    `xml:"date"` // dc:date, in RSS 1.0
}

// document is RSS 2.0 (items in the channel), RSS 1.0 (items beside it) or Atom.
type document struct {
	Items   []entry `xml:"channel>item"`
	RDF     []entry `xml:"item"`
	Entries []entry `xml:"entry"`
}

// Snapshot is what one document says: the links to keep, newest first, and the date of its oldest valid post. Posts
// stored since that date and not in Links have been withdrawn or are over the cap.
type Snapshot struct {
	Links  []domain.Link
	Oldest time.Time
}

// Parse reads an RSS or Atom document of src. An entry that is not usable is skipped. A document that is not
// well-formed, declares a DOCTYPE or has no usable entry at all is an error, so the caller keeps what it had.
func Parse(body []byte, src domain.Source, now time.Time) (Snapshot, error) {
	doc, err := decode(body)
	if err != nil {
		return Snapshot{}, err
	}
	var all []domain.Link
	seen := map[string]bool{}
	for _, e := range slices.Concat(doc.Items, doc.RDF, doc.Entries) {
		l, ok := link(e, src)
		if !ok || seen[l.URL] || l.PublishedAt.After(now.Add(maxSkew)) {
			continue
		}
		seen[l.URL] = true
		all = append(all, l)
	}
	if len(all) == 0 {
		return Snapshot{}, errors.New("industry: no usable entry")
	}
	slices.SortStableFunc(all, func(a, b domain.Link) int { return b.PublishedAt.Compare(a.PublishedAt) })
	snap := Snapshot{Oldest: all[len(all)-1].PublishedAt}
	perDay := map[string]int{}
	for _, l := range all {
		day := l.PublishedAt.Format(time.DateOnly)
		if len(snap.Links) == maxPerSource || l.PublishedAt.Before(now.Add(-Retention)) {
			break
		}
		if perDay[day] < maxPerDay {
			perDay[day]++
			snap.Links = append(snap.Links, l)
		}
	}
	return snap, nil
}

// decode refuses a DOCTYPE before anything is expanded. encoding/xml never resolves an external entity; named HTML
// entities are accepted because some feeds use them.
func decode(body []byte) (document, error) {
	d := xml.NewDecoder(bytes.NewReader(body))
	d.Entity = xml.HTMLEntity
	for {
		tok, err := d.Token()
		if err != nil {
			return document{}, fmt.Errorf("industry: parse: %w", err)
		}
		switch t := tok.(type) {
		case xml.Directive:
			return document{}, errDoctype
		case xml.StartElement:
			var doc document
			if err := d.DecodeElement(&doc, &t); err != nil {
				return document{}, fmt.Errorf("industry: parse: %w", err)
			}
			return doc, nil
		}
	}
}

func link(e entry, src domain.Source) (domain.Link, bool) {
	title := cleanTitle(own(e.Titles))
	address, ok := cleanURL(alternate(e.Links), src.Host)
	published, dated := date(e)
	if title == "" || !ok || !dated || !inCategory(e, src.Category) {
		return domain.Link{}, false
	}
	return domain.Link{
		URL: address, Title: title, Source: src.Key, PublishedAt: published,
	}, true
}

// native tells RSS and Atom elements from those of an extension such as media:title.
func native(n xml.Name) bool {
	return n.Space == "" || n.Space == "http://www.w3.org/2005/Atom" || n.Space == "http://purl.org/rss/1.0/"
}

func own(list []element) string {
	for _, e := range list {
		if native(e.XMLName) {
			return e.Text
		}
	}
	return ""
}

// alternate is the address of the post: the text of an RSS link, or the Atom link that is not self, enclosure, etc.
func alternate(list []element) string {
	for _, e := range list {
		if !native(e.XMLName) || (e.Rel != "" && e.Rel != "alternate") {
			continue
		}
		if e.Href != "" {
			return e.Href
		}
		if strings.TrimSpace(e.Text) != "" {
			return strings.TrimSpace(e.Text)
		}
	}
	return ""
}

func inCategory(e entry, want string) bool {
	return want == "" || slices.ContainsFunc(e.Categories, func(c element) bool {
		return strings.EqualFold(strings.TrimSpace(c.Text), want) || strings.EqualFold(c.Term, want)
	})
}

var dateLayouts = []string{
	time.RFC3339, time.RFC1123Z, time.RFC1123, "Mon, 2 Jan 2006 15:04:05 -0700", "Mon, 2 Jan 2006 15:04:05 MST", time.DateOnly,
}

func date(e entry) (time.Time, bool) {
	for _, raw := range []string{e.PubDate, e.Published, e.Updated, e.Date} {
		for _, layout := range dateLayouts {
			if t, err := time.Parse(layout, strings.TrimSpace(raw)); err == nil {
				return t.UTC().Truncate(time.Second), true
			}
		}
	}
	return time.Time{}, false
}

var markup = regexp.MustCompile(`<[^<>]*>`)

// cleanTitle is plain text on one line: no markup (written as such or escaped once more), no control or invisible
// character that could reorder the line, 200 characters at most.
func cleanTitle(raw string) string {
	s := markup.ReplaceAllString(html.UnescapeString(markup.ReplaceAllString(raw, "")), "")
	s = strings.Map(func(r rune) rune {
		switch {
		case unicode.IsSpace(r):
			return ' '
		case unicode.In(r, unicode.Cc, unicode.Cf), r == unicode.ReplacementChar:
			return -1
		}
		return r
	}, s)
	s = strings.Join(strings.Fields(s), " ")
	if r := []rune(s); len(r) > maxTitle {
		return strings.TrimSpace(string(r[:maxTitle-1])) + "…"
	}
	return s
}

// trackers are query parameters that say where a reader comes from. utm_ is matched as a prefix.
var trackers = map[string]bool{
	"fbclid": true, "gclid": true, "dclid": true, "msclkid": true, "yclid": true, "igshid": true, "mc_cid": true, "mc_eid": true,
	"_hsenc": true, "_hsmi": true, "ref": true, "ref_src": true, "source": true, "cmpid": true,
}

// cleanURL accepts an https address on host only, and returns it without fragment or tracking parameter.
func cleanURL(raw, host string) (string, bool) {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil || !strings.EqualFold(u.Host, host) {
		return "", false
	}
	q := u.Query()
	for name := range q {
		if lower := strings.ToLower(name); trackers[lower] || strings.HasPrefix(lower, "utm_") {
			q.Del(name)
		}
	}
	u.RawQuery, u.Fragment, u.RawFragment, u.Host = q.Encode(), "", "", strings.ToLower(u.Host)
	if strings.Contains(u.Path, "//") {
		u.Path, u.RawPath = path.Clean(u.Path), ""
	}
	out := u.String()
	return out, len(out) <= maxURL
}

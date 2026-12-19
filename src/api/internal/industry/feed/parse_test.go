package feed

import (
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/Y4NN777/226os/src/api/internal/industry/domain"
)

var (
	now  = time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)
	blog = domain.Source{Key: "blog", Feed: "https://blog.example/feed", Host: "blog.example", Lang: "fr", Theme: domain.ThemeData}
)

func rss(items ...string) []byte {
	return []byte(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/"><channel>
<title>Le blog</title><link>https://blog.example/</link>` + strings.Join(items, "\n") + `</channel></rss>`)
}

func item(title, link, date string) string {
	return fmt.Sprintf(`<item><title>%s</title><link>%s</link><pubDate>%s</pubDate><description>Le texte ne sert à rien</description></item>`, title, link, date)
}

const friday = "Fri, 18 Dec 2026 10:30:00 -0800"

func TestParseReadsRSSAndAtomTheSameWay(t *testing.T) {
	atom := `<feed xmlns="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/"><title>Le blog</title>
<entry><media:title>Image</media:title><title type="html">Un &lt;em&gt;titre&lt;/em&gt;</title>
<link rel="self" href="https://blog.example/a.atom"/><link rel="alternate" href="https://blog.example/a"/>
<author><name>Une personne</name></author><published>2026-12-18T18:30:00Z</published><updated>2026-12-19T01:00:00Z</updated></entry></feed>`
	docs := map[string][]byte{
		"rss": rss(`<item><media:title>Image</media:title><title><![CDATA[Un <em>titre</em>]]></title><atom:link rel="self" href="https://blog.example/x"/>` +
			`<link>https://blog.example/a</link><pubDate>` + friday + `</pubDate></item>`),
		"atom": []byte(atom),
		"rss 1.0": []byte(`<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns="http://purl.org/rss/1.0/">` +
			`<channel rdf:about="https://blog.example/"><title>Le blog</title></channel><item><title>Un titre</title>` +
			`<link>https://blog.example/a</link><dc:date>2026-12-18T18:30:00Z</dc:date></item></rdf:RDF>`),
	}
	for name, body := range docs {
		snap, err := Parse(body, blog, now)
		if err != nil || len(snap.Links) != 1 {
			t.Fatalf("%s: %+v %v", name, snap, err)
		}
		want := domain.Link{
			URL: "https://blog.example/a", Title: "Un titre", Source: "blog",
			PublishedAt: time.Date(2026, 12, 18, 18, 30, 0, 0, time.UTC),
		}
		if snap.Links[0] != want || !snap.Oldest.Equal(want.PublishedAt) {
			t.Errorf("%s: %+v", name, snap)
		}
	}
}

func TestParseCleansTitles(t *testing.T) {
	for raw, want := range map[string]string{
		"L&amp;#8217;app  mobile\n&#160;: des services":               "L’app mobile : des services",
		"&amp;lt;script&amp;gt;alert(1)&amp;lt;/script&amp;gt; Titre": "alert(1) Titre",
		"Titre&nbsp;simple":                    "Titre simple",
		"<![CDATA[A <img src=x onerror=y>B]]>": "A B",
		"piège\u202eésrever\u200b":             "piègeésrever",
		strings.Repeat("é", 250):               strings.Repeat("é", 199) + "…",
	} {
		snap, err := Parse(rss(item(raw, "https://blog.example/a", friday)), blog, now)
		if err != nil || snap.Links[0].Title != want {
			t.Errorf("%q: %+v %v", raw, snap, err)
		}
	}
}

func TestParseKeepsOnlyAddressesOfTheSource(t *testing.T) {
	long := "https://blog.example/" + strings.Repeat("a", 500)
	for raw, want := range map[string]string{
		"https://BLOG.example/a?utm_source=rss&amp;UTM_medium=x&amp;id=3&amp;fbclid=z#top": "https://blog.example/a?id=3",
		"https://blog.example///2026/a": "https://blog.example/2026/a",
		"http://blog.example/a":         "",
		"javascript:alert(1)":           "",
		"https://evil.example/a":        "",
		"https://blog.example.evil/a":   "",
		"https://me:pw@blog.example/a":  "",
		"https://blog.example:8443/a":   "",
		"https://[::1":                  "",
		"":                              "",
		long:                            "",
	} {
		// A second, usable entry keeps the document valid.
		snap, err := Parse(rss(item("Titre", raw, friday), item("Autre", "https://blog.example/ok", "Thu, 17 Dec 2026 09:00:00 GMT")), blog, now)
		if err != nil {
			t.Fatalf("%q: %v", raw, err)
		}
		got := ""
		if len(snap.Links) == 2 {
			got = snap.Links[0].URL
		}
		if got != want {
			t.Errorf("%q: got %q, want %q", raw, got, want)
		}
	}
}

func TestParseReadsTheDatesFeedsWrite(t *testing.T) {
	for raw, want := range map[string]string{
		friday:                           "2026-12-18T18:30:00Z",
		"Fri, 18 Dec 2026 10:30:00 GMT":  "2026-12-18T10:30:00Z",
		"Wed, 9 Dec 2026 04:20:18 +0100": "2026-12-09T03:20:18Z",
		"Wed, 9 Dec 2026 04:20:18 GMT":   "2026-12-09T04:20:18Z",
		" 2026-12-18 ":                   "2026-12-18T00:00:00Z",
		"2026-12-18T10:32:46+01:00":      "2026-12-18T09:32:46Z",
	} {
		snap, err := Parse(rss(item("Titre", "https://blog.example/a", raw)), blog, now)
		if err != nil || snap.Links[0].PublishedAt.Format(time.RFC3339) != want {
			t.Errorf("%q: %+v %v", raw, snap, err)
		}
	}
}

func TestParseSkipsWhatIsNotUsable(t *testing.T) {
	ok := item("Bon", "https://blog.example/ok", friday)
	snap, err := Parse(rss(
		item("", "https://blog.example/1", friday),
		`<item><link>https://blog.example/0</link><pubDate>`+friday+`</pubDate></item>`,
		item("Sans date", "https://blog.example/2", "hier"),
		item("Du futur", "https://blog.example/3", "Mon, 21 Dec 2026 10:00:00 GMT"),
		item("Répété", "https://blog.example/ok", friday), ok,
		`<item><title>Sans lien</title><link></link><pubDate>`+friday+`</pubDate></item>`,
	), blog, now)
	if err != nil || len(snap.Links) != 1 || snap.Links[0].Title != "Répété" {
		t.Fatalf("%+v %v", snap, err)
	}
}

func TestParseKeepsTheWantedCategory(t *testing.T) {
	src := blog
	src.Category = "Afrique"
	with := func(title, path, category string) string {
		return strings.Replace(item(title, "https://blog.example/"+path, friday), "</item>", category+"</item>", 1)
	}
	snap, err := Parse(rss(
		with("Ailleurs", "1", "<category>Asie</category>"),
		with("Ici", "2", "<category>Santé</category><category><![CDATA[ afrique ]]></category>"),
		with("Ici aussi", "3", `<category term="Afrique"/>`),
		item("Sans rubrique", "https://blog.example/4", friday),
	), src, now)
	if err != nil || len(snap.Links) != 2 || snap.Links[0].Title != "Ici" || snap.Links[1].Title != "Ici aussi" {
		t.Fatalf("%+v %v", snap, err)
	}
}

func TestParseCapsABusySource(t *testing.T) {
	var items []string
	for day := range 30 {
		for n := range 5 {
			at := now.AddDate(0, 0, -day).Add(-time.Duration(n) * time.Minute)
			items = append(items, item(fmt.Sprintf("J%d N%d", day, n), fmt.Sprintf("https://blog.example/%d/%d", day, n), at.Format(time.RFC1123Z)))
		}
	}
	snap, err := Parse(rss(items...), blog, now)
	if err != nil || len(snap.Links) != maxPerSource {
		t.Fatalf("%d links, %v", len(snap.Links), err)
	}
	perDay := map[string]int{}
	for i, l := range snap.Links {
		perDay[l.PublishedAt.Format(time.DateOnly)]++
		if i > 0 && l.PublishedAt.After(snap.Links[i-1].PublishedAt) {
			t.Fatal("not newest first")
		}
	}
	for day, n := range perDay {
		if n > maxPerDay {
			t.Errorf("%s: %d links", day, n)
		}
	}
	if want := now.AddDate(0, 0, -29).Add(-4 * time.Minute); !snap.Oldest.Equal(want) {
		t.Errorf("oldest %v, want %v", snap.Oldest, want)
	}
}

func TestParseKeepsNothingOlderThanTheRetention(t *testing.T) {
	old := now.Add(-Retention - time.Hour).Format(time.RFC1123Z)
	snap, err := Parse(rss(item("Ancien", "https://blog.example/a", old)), blog, now)
	if err != nil || len(snap.Links) != 0 {
		t.Fatalf("%+v %v", snap, err)
	}
}

func TestParseRefusesBadDocuments(t *testing.T) {
	bomb := `<!DOCTYPE rss [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;">]><rss><channel>` + item("&b;", "https://blog.example/a", friday) + `</channel></rss>`
	external := `<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss><channel>` + item("&x;", "https://blog.example/a", friday) + `</channel></rss>`
	for _, body := range []string{bomb, external} {
		if _, err := Parse([]byte(body), blog, now); !errors.Is(err, errDoctype) {
			t.Errorf("%.40s: %v", body, err)
		}
	}
	for name, body := range map[string]string{
		"empty":           "",
		"cut":             `<rss><channel><item><title>Coupé`,
		"html":            `<html><body>Non</body></html>`,
		"unknown entity":  `<rss><channel>` + item("&inconnue;", "https://blog.example/a", friday) + `</channel></rss>`,
		"another charset": `<?xml version="1.0" encoding="ISO-8859-1"?><rss/>`,
	} {
		if _, err := Parse([]byte(body), blog, now); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
}

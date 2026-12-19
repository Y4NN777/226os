package domain

import (
	"net/url"
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"
)

const adr = "../../../../../docs/decisions/0020-industry-feed.md"

// keptTable is the section of the ADR that lists the sources in use, one row each: key, name, language, theme, licence, page.
func keptTable(t *testing.T) map[string][]string {
	t.Helper()
	body, err := os.ReadFile(adr)
	if err != nil {
		t.Fatal(err)
	}
	_, section, ok := strings.Cut(string(body), "### Sources kept")
	if !ok {
		t.Fatal("the ADR has no « Sources kept » section")
	}
	section, _, _ = strings.Cut(section, "\n### ")
	rows := map[string][]string{}
	for _, line := range strings.Split(section, "\n") {
		if cells := strings.Split(strings.Trim(line, "| "), " | "); strings.HasPrefix(line, "| `") {
			rows[strings.Trim(cells[0], "`")] = cells
		}
	}
	return rows
}

// A source is in the code only if its permission, and the page that states it, are in the ADR, and the other way round.
func TestEverySourceIsInTheADR(t *testing.T) {
	rows := keptTable(t)
	for _, s := range Sources {
		row := rows[s.Key]
		if len(row) != 6 {
			t.Errorf("%s: no complete row in the ADR: %v", s.Key, row)
			continue
		}
		want := []string{s.Name, strings.ToUpper(s.Lang), string(s.Theme), s.License.Name}
		if got := row[1:5]; !slices.Equal(got, want) {
			t.Errorf("%s: the ADR says %v, the code %v", s.Key, got, want)
		}
		if !strings.Contains(row[5], "https://") {
			t.Errorf("%s: no page states the permission", s.Key)
		}
	}
	if len(rows) != len(Sources) {
		t.Errorf("%d sources in the ADR, %d in the code", len(rows), len(Sources))
	}
}

func TestSourcesAreSafeToRead(t *testing.T) {
	key := regexp.MustCompile(`^[a-z][a-z0-9-]{1,39}$`) // industry_links_source_ck
	seen := map[string]bool{}
	themes := map[Theme]bool{}
	for _, s := range Sources {
		u, err := url.Parse(s.Feed)
		if err != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" || u.Hostname() == "" {
			t.Errorf("%s: feed %q", s.Key, s.Feed)
		}
		if l, err := url.Parse(s.License.URL); err != nil || l.Scheme != "https" || s.License.Name == "" {
			t.Errorf("%s: license %+v", s.Key, s.License)
		}
		if !key.MatchString(s.Key) || seen[s.Key] || s.Name == "" || s.Host != strings.ToLower(s.Host) || s.Host == "" ||
			(s.Lang != "fr" && s.Lang != "en") || !slices.Contains(Themes, s.Theme) {
			t.Errorf("%+v", s)
		}
		seen[s.Key], themes[s.Theme] = true, true
	}
	for _, theme := range Themes {
		if !themes[theme] {
			t.Errorf("no source for %s", theme)
		}
	}
}

func TestSourceByKey(t *testing.T) {
	if s, ok := SourceByKey("go"); !ok || s.Name != "Go" {
		t.Fatalf("%+v %v", s, ok)
	}
	if _, ok := SourceByKey("gone"); ok {
		t.Fatal("an unknown key was found")
	}
	if keys := SourceKeys(); len(keys) != len(Sources) || keys[0] != Sources[0].Key {
		t.Fatalf("%v", keys)
	}
}

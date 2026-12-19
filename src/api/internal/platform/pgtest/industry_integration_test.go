//go:build integration

package pgtest

import (
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Y4NN777/226os/src/api/internal/industry/domain"
	"github.com/Y4NN777/226os/src/api/internal/industry/repository"
)

// The links of « À suivre » (ADR-0020), on a migrated database.

func industryLink(path string, at time.Time) domain.Link {
	return domain.Link{URL: "https://go.dev/" + path, Title: "Titre " + path, PublishedAt: at}
}

func TestIndustryRefreshKeepsWhatTheFeedSays(t *testing.T) {
	ctx := t.Context()
	repo := repository.New(migratedDB(ctx, t))
	now := time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)
	day := func(n int) time.Time { return now.AddDate(0, 0, -n) }
	list := func(sources ...string) []string {
		t.Helper()
		links, err := repo.List(ctx, domain.LinkQuery{Sources: sources, Since: day(90), Limit: 50})
		if err != nil {
			t.Fatal(err)
		}
		out := []string{}
		for _, l := range links {
			out = append(out, l.Source+" "+strings.TrimPrefix(l.URL, "https://go.dev/")+" "+l.Title)
		}
		return out
	}
	replace := func(source string, oldest time.Time, links ...domain.Link) {
		t.Helper()
		if _, _, err := repo.Claim(ctx, source, now, now); err != nil {
			t.Fatal(err)
		}
		if err := repo.Replace(ctx, source, links, oldest, domain.Validators{ETag: "v1"}); err != nil {
			t.Fatal(err)
		}
	}
	replace("go", day(9), industryLink("old", day(9)), industryLink("a", day(2)), industryLink("b", day(1)))

	// The next document starts later: « old » stays, « b » was withdrawn, « a » has a new title.
	renamed := industryLink("a", day(2))
	renamed.Title = "Corrigé"
	replace("go", day(2), renamed, industryLink("c", now))
	// Another source cannot take an address that is already kept.
	stolen := industryLink("a", now)
	replace("rust", now, stolen)
	if got, want := list("go", "rust"), []string{"go c Titre c", "go a Corrigé", "go old Titre old"}; !slices.Equal(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}

	// A bad row changes nothing, the validators included.
	if err := repo.Replace(ctx, "go", []domain.Link{{URL: "http://go.dev/x", Title: "x", PublishedAt: now}}, day(9), domain.Validators{ETag: "v2"}); err == nil {
		t.Fatal("an address without https must be refused")
	}
	if v, ok, err := repo.Claim(ctx, "go", now.Add(6*time.Hour), now.Add(time.Hour)); err != nil || !ok || v.ETag != "v1" || len(list("go")) != 3 {
		t.Fatalf("after a failure: %+v %v %v", v, ok, err)
	}

	// Pages follow each other without a hole, on equal dates too.
	replace("eff", now, industryLink("d", now), industryLink("e", now))
	var walked []string
	q := domain.LinkQuery{Sources: []string{"go", "eff"}, Since: day(90), Limit: 2}
	for {
		page, err := repo.List(ctx, q)
		if err != nil {
			t.Fatal(err)
		}
		if len(page) == 0 {
			break
		}
		for _, l := range page {
			walked = append(walked, l.URL)
		}
		q.AfterPublished, q.AfterID = page[len(page)-1].PublishedAt, page[len(page)-1].ID
	}
	if slices.Sort(walked); len(walked) != 5 || len(slices.Compact(walked)) != 5 {
		t.Fatalf("walked %v", walked)
	}

	// Expiry: too old, or a source taken out of the list.
	if err := repo.Expire(ctx, day(5), []string{"go"}); err != nil {
		t.Fatal(err)
	}
	if got := list("go", "eff"); !slices.Equal(got, []string{"go c Titre c", "go a Corrigé"}) {
		t.Fatalf("after expiry %v", got)
	}
	if got, err := repo.SourcesWithLinks(ctx, []string{"go", "eff"}, day(90)); err != nil || !slices.Equal(got, []string{"go"}) {
		t.Fatalf("sources %v %v", got, err)
	}
}

// Two processes, or a restart, never read a source twice within the interval.
func TestIndustryClaimIsExclusive(t *testing.T) {
	ctx := t.Context()
	repo := repository.New(migratedDB(ctx, t))
	now := time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)
	claim := func(at time.Time) bool {
		t.Helper()
		_, ok, err := repo.Claim(ctx, "go", at, at.Add(-5*time.Hour))
		if err != nil {
			t.Fatal(err)
		}
		return ok
	}
	if !claim(now) || claim(now) || claim(now.Add(4*time.Hour)) || !claim(now.Add(5*time.Hour)) {
		t.Fatal("the interval is not kept")
	}
}

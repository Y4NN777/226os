package service

import (
	"errors"
	"slices"
	"testing"

	"github.com/Y4NN777/226os/src/api/internal/search/domain"
)

func idsOf(r GroupResult) []string {
	ids := make([]string, len(r.Items))
	for i, h := range r.Items {
		ids[i] = h.ID
	}
	return ids
}

// Content tagged with the query follows the full-text hits, once each, and counts towards has_more.
func TestFuzzySearchAppendsTaggedContent(t *testing.T) {
	r := &fakeReader{
		rows: map[domain.Group]int{domain.Questions: 1, domain.Learn: 3},
		tagged: map[domain.Group][]string{
			domain.Questions: {"id-questions-0", "tag-a"},
			domain.Resources: {"tag-b"},
			domain.Learn:     {"tag-c"},
		},
		similar: map[domain.Group]int{domain.Resources: 2, domain.Projects: 1},
	}
	got, err := New(r, allow, nil).Search(t.Context(), Request{Q: "webhook", Fuzzy: true, PerGroup: ints(2)})
	if err != nil {
		t.Fatal(err)
	}
	for group, want := range map[domain.Group][]string{
		domain.Questions: {"id-questions-0", "tag-a"},
		domain.Resources: {"tag-b"},
		domain.Projects:  {"near-projects-0"},
		domain.Learn:     {"id-learn-0", "id-learn-1"},
	} {
		if ids := idsOf(got.Groups[group]); !slices.Equal(ids, want) {
			t.Errorf("%s = %v, want %v", group, ids, want)
		}
	}
	if !got.Groups[domain.Learn].HasMore || got.Groups[domain.Questions].HasMore {
		t.Fatalf("has_more: learn %v, questions %v", got.Groups[domain.Learn].HasMore, got.Groups[domain.Questions].HasMore)
	}
	// A full page of text hits leaves no room: the tag query does not run.
	for _, c := range r.taggedCalls {
		if c.group == domain.Learn {
			t.Fatal("the tag query ran for a full group")
		}
	}
	// Tags found something in resources, so near spellings are not tried there.
	for _, c := range r.similarCalls {
		if c.group != domain.Projects {
			t.Fatalf("the trigram fallback ran for %s", c.group)
		}
	}
}

func TestFuzzySearchStopsAtTheLimit(t *testing.T) {
	r := &fakeReader{tagged: map[domain.Group][]string{domain.Questions: {"a", "b", "c", "d"}}}
	got, err := New(r, allow, nil).Search(t.Context(), Request{Q: "webhook", Fuzzy: true, PerGroup: ints(2), Types: []string{"questions"}})
	if err != nil {
		t.Fatal(err)
	}
	if q := got.Groups[domain.Questions]; !slices.Equal(idsOf(q), []string{"a", "b"}) || !q.HasMore {
		t.Fatalf("questions = %+v", q)
	}
}

// The assistant's retrieval reads full text only (AI-1).
func TestSearchWithoutFuzzyNeverReadsTags(t *testing.T) {
	r := &fakeReader{tagged: map[domain.Group][]string{domain.Questions: {"a"}}}
	if _, err := New(r, allow, nil).Search(t.Context(), Request{Q: "webhook"}); err != nil {
		t.Fatal(err)
	}
	if len(r.taggedCalls) != 0 {
		t.Fatalf("the tag query ran %d times without Fuzzy", len(r.taggedCalls))
	}
}

func TestFuzzySearchTagErrorIsReturned(t *testing.T) {
	boom := errors.New("db down")
	r := &fakeReader{taggedErr: map[domain.Group]error{domain.Learn: boom}}
	if _, err := New(r, allow, nil).Search(t.Context(), Request{Q: "webhook", Fuzzy: true}); !errors.Is(err, boom) {
		t.Fatalf("err = %v, want the tag query error", err)
	}
}

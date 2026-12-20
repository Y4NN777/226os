package repository

import (
	"errors"
	"reflect"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/search/domain"
)

// Tagged runs the tag query of each group and maps its rows like Search.
func TestTaggedRunsTheTagQueryOfEveryGroup(t *testing.T) {
	for _, g := range domain.Groups() {
		t.Run(string(g), func(t *testing.T) {
			db := &fakeDB{rows: [][]any{{uid(hitID), "Paiement **mobile**", "*extrait*", "fr", pgtype.Timestamptz{}}}}
			got, err := New(db).Tagged(t.Context(), g, domain.Query{Text: "webhook", Country: "BF", Lang: "fr", Limit: 6})
			if err != nil {
				t.Fatal(err)
			}
			if len(got) != 1 || got[0].Type != g || got[0].ID != hitID || got[0].Snippet != "extrait" {
				t.Fatalf("hits = %+v", got)
			}
			if !strings.Contains(db.sql, "t.slug %> i.q") || !db.deadline {
				t.Fatalf("%s: wrong query or no deadline:\n%s", g, db.sql)
			}
		})
	}
}

func TestTaggedBindsTheLimitAndReturnsErrors(t *testing.T) {
	db := &fakeDB{}
	got, err := New(db).Tagged(t.Context(), domain.Resources, domain.Query{Text: "webhook", Limit: 21})
	if err != nil || got == nil || len(got) != 0 {
		t.Fatalf("got %#v err %v, want an empty list", got, err)
	}
	if !slicesContain(db.args, int32(21)) || !slicesContain(db.args, "webhook") {
		t.Fatalf("args = %#v", db.args)
	}
	boom := errors.New("db down")
	for _, g := range domain.Groups() {
		if _, err := New(&fakeDB{err: boom}).Tagged(t.Context(), g, domain.Query{Text: "x", Limit: 6}); !errors.Is(err, boom) || !strings.Contains(err.Error(), "tagged "+string(g)) {
			t.Fatalf("%s: err = %v", g, err)
		}
	}
	if _, err := New(&fakeDB{}).Tagged(t.Context(), domain.Group("answers"), domain.Query{Limit: 6}); err == nil {
		t.Fatal("an unknown group must be an error")
	}
}

func slicesContain(args []any, want any) bool {
	for _, a := range args {
		if reflect.DeepEqual(a, want) {
			return true
		}
	}
	return false
}

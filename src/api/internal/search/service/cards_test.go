package service

import (
	"errors"
	"testing"

	"github.com/Y4NN777/Tiseo/src/api/internal/search/domain"
)

// The tags and covers of a page come with one read, for the hits it returns and no other.
func TestSearchReadsTheCardsOfThePageOnce(t *testing.T) {
	r := &fakeReader{
		rows:  map[domain.Group]int{domain.Questions: 3, domain.Learn: 1},
		cards: map[string]domain.Card{"id-questions-1": {Tags: []string{"go"}}},
	}
	res, err := New(r, nil, nil).Search(t.Context(), Request{Q: "mot", Cards: true, PerGroup: ints(2)})
	if err != nil || len(r.cardCalls) != 1 || len(r.cardCalls[0]) != 3 {
		t.Fatalf("reads %v, %v", r.cardCalls, err)
	}
	items := res.Groups[domain.Questions].Items
	if len(items) != 2 || items[0].Tags != nil || len(items[1].Tags) != 1 {
		t.Fatalf("items %+v", items)
	}
}

func TestSearchReadsNoCardWithoutAHitOrARequest(t *testing.T) {
	empty := &fakeReader{}
	if _, err := New(empty, nil, nil).Search(t.Context(), Request{Q: "mot", Cards: true}); err != nil || empty.cardCalls != nil {
		t.Fatalf("no hit: %v %v", empty.cardCalls, err)
	}
	assistant := &fakeReader{rows: map[domain.Group]int{domain.Questions: 1}}
	if _, err := New(assistant, nil, nil).Search(t.Context(), Request{Q: "mot"}); err != nil || assistant.cardCalls != nil {
		t.Fatalf("not asked: %v %v", assistant.cardCalls, err)
	}
}

func TestSearchReturnsTheCardError(t *testing.T) {
	boom := errors.New("db down")
	r := &fakeReader{rows: map[domain.Group]int{domain.Questions: 1}, cardsErr: boom}
	if _, err := New(r, nil, nil).Search(t.Context(), Request{Q: "mot", Cards: true}); !errors.Is(err, boom) {
		t.Fatalf("err %v", err)
	}
}

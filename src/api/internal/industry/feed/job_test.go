package feed

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Y4NN777/226os/src/api/internal/industry/domain"
)

type fakeFetcher map[string]func(domain.Validators) (Response, error)

func (f fakeFetcher) Fetch(_ context.Context, address string, v domain.Validators) (Response, error) {
	return f[address](v)
}

type fakeStore struct {
	early      map[string]bool
	claimErr   map[string]error
	replaceErr error
	expireErr  error
	validators domain.Validators

	claims   []string
	notAfter time.Time
	links    map[string][]domain.Link
	before   time.Time
	kept     []string
	expired  int
}

func (s *fakeStore) Claim(_ context.Context, source string, _, notAfter time.Time) (domain.Validators, bool, error) {
	s.claims, s.notAfter = append(s.claims, source), notAfter
	return s.validators, !s.early[source], s.claimErr[source]
}

func (s *fakeStore) Replace(_ context.Context, source string, links []domain.Link, _ time.Time, v domain.Validators) error {
	if s.replaceErr != nil {
		return s.replaceErr
	}
	if s.links == nil {
		s.links = map[string][]domain.Link{}
	}
	s.links[source], s.validators = links, v
	return nil
}

func (s *fakeStore) Expire(_ context.Context, before time.Time, sources []string) error {
	s.before, s.kept, s.expired = before, sources, s.expired+1
	return s.expireErr
}

func source(key string) domain.Source {
	return domain.Source{Key: key, Feed: key, Host: "blog.example", Lang: "fr", Theme: domain.ThemeData}
}

func answers(body []byte) func(domain.Validators) (Response, error) {
	return func(domain.Validators) (Response, error) {
		return Response{Body: body, Validators: domain.Validators{ETag: "new"}}, nil
	}
}

func TestOneFailingSourceNeverBreaksTheOthers(t *testing.T) {
	boom := errors.New("boom")
	good := rss(item("Titre", "https://blog.example/a", friday))
	st := &fakeStore{early: map[string]bool{"early": true}, claimErr: map[string]error{"claim": boom}}
	var log bytes.Buffer
	keys := []string{"claim", "early", "down", "same", "broken", "good"}
	var list []domain.Source
	for _, k := range keys {
		list = append(list, source(k))
	}
	j := NewJob(fakeFetcher{
		"down":   func(domain.Validators) (Response, error) { return Response{}, boom },
		"same":   func(domain.Validators) (Response, error) { return Response{NotModified: true}, nil },
		"broken": answers([]byte("<rss")),
		"good":   answers(good),
	}, st, slog.New(slog.NewTextHandler(&log, nil)), WithSources(list), WithClock(func() time.Time { return now }))
	j.Once(t.Context())
	if !slices.Equal(st.claims, keys) || len(st.links) != 1 || len(st.links["good"]) != 1 || st.validators.ETag != "new" {
		t.Fatalf("claims %v, links %v", st.claims, st.links)
	}
	if !st.notAfter.Equal(now.Add(-minInterval)) || !st.before.Equal(now.Add(-Retention)) || !slices.Equal(st.kept, keys) {
		t.Fatalf("not after %v, before %v, kept %v", st.notAfter, st.before, st.kept)
	}
	if !strings.Contains(log.String(), "updated=1 unchanged=1 too_early=1 failed=3") {
		t.Fatal(log.String())
	}
}

func TestAStoreFailureIsLogged(t *testing.T) {
	st := &fakeStore{replaceErr: errors.New("full"), expireErr: errors.New("locked")}
	var log bytes.Buffer
	j := NewJob(fakeFetcher{"good": answers(rss(item("T", "https://blog.example/a", friday)))}, st,
		slog.New(slog.NewTextHandler(&log, nil)), WithSources([]domain.Source{source("good")}), WithClock(func() time.Time { return now }))
	j.Once(t.Context())
	if !strings.Contains(log.String(), "step=store") || !strings.Contains(log.String(), "expiry failed") {
		t.Fatal(log.String())
	}
}

func TestACancelledPassStops(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	st := &fakeStore{}
	NewJob(fakeFetcher{}, st, nil).Once(ctx)
	if len(st.claims) != 0 || st.expired != 0 {
		t.Fatalf("%+v", st)
	}
}

func TestTheJobRepeatsUntilItIsStopped(t *testing.T) {
	passes := make(chan struct{})
	j := NewJob(fakeFetcher{}, &fakeStore{}, nil, WithSources(nil), WithSchedule(0, func() time.Duration {
		passes <- struct{}{}
		return 0
	}))
	stop := Start(t.Context(), j)
	<-passes
	<-passes
	go func() {
		for range passes { // let the last pass end
		}
	}()
	stop()
	close(passes)
}

func TestThePauseIsLongAndUneven(t *testing.T) {
	seen := map[time.Duration]bool{}
	for range 20 {
		p := pause()
		if p < Every || p >= Every+MaxJitter {
			t.Fatalf("pause %v", p)
		}
		seen[p] = true
	}
	if len(seen) < 2 || minInterval >= Every {
		t.Fatal("no jitter, or a pass that finds every source too early")
	}
}

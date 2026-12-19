package feed

import (
	"context"
	"log/slog"
	"math/rand/v2"
	"sync"
	"time"

	"github.com/Y4NN777/226os/src/api/internal/industry/domain"
)

const (
	// Every is the time between two passes, before the jitter.
	Every = 6 * time.Hour
	// MaxJitter spreads the passes, so that sources do not see us at fixed hours.
	MaxJitter = time.Hour
	// Delay lets the API finish starting before the first pass.
	Delay = time.Minute
	// minInterval is kept by the database for each source, whatever restarts or runs twice. It is shorter than Every so
	// that a pass never finds a source one minute too early.
	minInterval = 5 * time.Hour
)

// Fetcher reads one feed.
type Fetcher interface {
	Fetch(ctx context.Context, address string, v domain.Validators) (Response, error)
}

// Store keeps the links; *repository.Repository implements it.
//
// Claim marks a source as tried now and returns its validators, unless it was already tried after notAfter: ok is false
// then. Replace stores the snapshot and the validators in one transaction. Expire deletes the links published before a
// date and those of the sources that are not in the list.
type Store interface {
	Claim(ctx context.Context, source string, now, notAfter time.Time) (v domain.Validators, ok bool, err error)
	Replace(ctx context.Context, source string, links []domain.Link, oldest time.Time, v domain.Validators) error
	Expire(ctx context.Context, before time.Time, sources []string) error
}

// Job refreshes every source on a schedule.
type Job struct {
	fetch   Fetcher
	store   Store
	logger  *slog.Logger
	sources []domain.Source
	delay   time.Duration
	pause   func() time.Duration
	now     func() time.Time
}

// Option tunes a Job (tests).
type Option func(*Job)

// WithSources replaces the list of sources.
func WithSources(s []domain.Source) Option { return func(j *Job) { j.sources = s } }

// WithSchedule sets the delay before the first pass and the pause after each one.
func WithSchedule(delay time.Duration, pause func() time.Duration) Option {
	return func(j *Job) { j.delay, j.pause = delay, pause }
}

// WithClock sets the time source.
func WithClock(now func() time.Time) Option { return func(j *Job) { j.now = now } }

// NewJob builds the job; a nil logger discards logs.
func NewJob(f Fetcher, s Store, logger *slog.Logger, opts ...Option) *Job {
	if logger == nil {
		logger = slog.New(slog.DiscardHandler)
	}
	j := &Job{fetch: f, store: s, logger: logger, sources: domain.Sources, delay: Delay, pause: pause, now: time.Now}
	for _, o := range opts {
		o(j)
	}
	return j
}

func pause() time.Duration {
	return Every + rand.N(MaxJitter) //nolint:gosec // a spread, not a secret
}

// Start runs the job until the returned function is called, which cancels it and waits for it.
func Start(ctx context.Context, j *Job) (stop func()) {
	ctx, cancel := context.WithCancel(ctx)
	var wg sync.WaitGroup
	wg.Go(func() { j.Run(ctx) })
	return func() {
		cancel()
		wg.Wait()
	}
}

// Run makes a pass after the start delay, then after every pause, until ctx is cancelled.
func (j *Job) Run(ctx context.Context) {
	wait := j.delay
	for {
		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
		j.Once(ctx)
		wait = j.pause()
	}
}

// Once refreshes each source in turn, then removes what has expired. A source that fails is logged and keeps its links.
func (j *Job) Once(ctx context.Context) {
	keys := make([]string, len(j.sources))
	counts := map[string]int{}
	for i, src := range j.sources {
		keys[i] = src.Key
		if ctx.Err() != nil {
			return
		}
		counts[j.refresh(ctx, src)]++
	}
	if err := j.store.Expire(ctx, j.now().Add(-Retention), keys); err != nil {
		j.logger.WarnContext(ctx, "industry feed: expiry failed", slog.Any("error", err))
	}
	j.logger.InfoContext(ctx, "industry feed: pass done", slog.Int("updated", counts["updated"]),
		slog.Int("unchanged", counts["unchanged"]), slog.Int("too_early", counts["too_early"]), slog.Int("failed", counts["failed"]))
}

// refresh returns what happened to the source, for the counters of the pass.
func (j *Job) refresh(ctx context.Context, src domain.Source) string {
	fail := func(step string, err error) string {
		j.logger.WarnContext(ctx, "industry feed: source failed", slog.String("source", src.Key), slog.String("step", step), slog.Any("error", err))
		return "failed"
	}
	now := j.now()
	v, ok, err := j.store.Claim(ctx, src.Key, now, now.Add(-minInterval))
	if err != nil {
		return fail("claim", err)
	}
	if !ok {
		return "too_early"
	}
	resp, err := j.fetch.Fetch(ctx, src.Feed, v)
	if err != nil {
		return fail("fetch", err)
	}
	if resp.NotModified {
		return "unchanged"
	}
	snap, err := Parse(resp.Body, src, now)
	if err != nil {
		return fail("parse", err)
	}
	if err := j.store.Replace(ctx, src.Key, snap.Links, snap.Oldest, resp.Validators); err != nil {
		return fail("store", err)
	}
	return "updated"
}

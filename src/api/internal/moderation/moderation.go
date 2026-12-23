// Package moderation wires the moderator operations and the reports of the members on public content.
package moderation

import (
	"context"
	"log/slog"
	"sync"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/moderation/repository"
	"github.com/Y4NN777/Tiseo/src/api/internal/moderation/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/moderation/transport"
)

// NewHandler builds the moderation HTTP handler. The limiter throttles moderator
// writes per user.
func NewHandler(db repository.Beginner, limiter service.Limiter, logger *slog.Logger) *transport.Handler {
	return transport.New(service.New(repository.New(db), limiter), logger)
}

// forgetEvery is how often the old texts of the reports are removed.
const forgetEvery = time.Hour

// forgetter is the part of the repository the job needs.
type forgetter interface {
	ForgetTexts(ctx context.Context, now time.Time) (int64, error)
}

// StartForgetting removes the texts that reports keep too long (ADR-0021), now and then every hour, until the returned
// function is called, which waits for it. It has no switch: the limit is a promise.
func StartForgetting(ctx context.Context, db repository.Beginner, logger *slog.Logger) (stop func()) {
	ctx, cancel := context.WithCancel(ctx)
	var wg sync.WaitGroup
	wg.Go(func() { forget(ctx, repository.New(db), forgetEvery, time.Now, logger) })
	return func() {
		cancel()
		wg.Wait()
	}
}

func forget(ctx context.Context, store forgetter, every time.Duration, now func() time.Time, logger *slog.Logger) {
	ticker := time.NewTicker(every)
	defer ticker.Stop()
	for ctx.Err() == nil {
		if n, err := store.ForgetTexts(ctx, now()); err != nil {
			logger.WarnContext(ctx, "report texts not removed", slog.Any("error", err))
		} else {
			logger.DebugContext(ctx, "report texts removed", slog.Int64("reports", n))
		}
		select {
		case <-ctx.Done():
		case <-ticker.C:
		}
	}
}

// Package notifications tells a member, inside the site, what happened where they take part (issue #410, ADR-0024). The
// modules where things happen write the lines with the Notify query, in the transaction of the event.
package notifications

import (
	"context"
	"log/slog"
	"sync"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/notifications/repository"
	"github.com/Y4NN777/Tiseo/src/api/internal/notifications/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/notifications/transport"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
)

// NewHandler wires the notifications. A nil logger discards logs.
func NewHandler(db dbgen.DBTX, codec *cursor.Codec, limiter service.Limiter, logger *slog.Logger) *transport.Handler {
	return transport.New(service.New(repository.New(db), codec, limiter), logger)
}

// forgetEvery is how often the old lines are deleted.
const forgetEvery = time.Hour

// forgetter is the part of the repository the job needs.
type forgetter interface {
	Forget(ctx context.Context, now time.Time) (int64, error)
}

// StartForgetting deletes the lines kept long enough (ADR-0024), now and then every hour, until the returned function is
// called, which waits for it. It has no switch: the limit is a promise.
func StartForgetting(ctx context.Context, db dbgen.DBTX, logger *slog.Logger) (stop func()) {
	ctx, cancel := context.WithCancel(ctx)
	var wg sync.WaitGroup
	wg.Go(func() { forget(ctx, repository.New(db), forgetEvery, logger) })
	return func() {
		cancel()
		wg.Wait()
	}
}

func forget(ctx context.Context, store forgetter, every time.Duration, logger *slog.Logger) {
	ticker := time.NewTicker(every)
	defer ticker.Stop()
	for ctx.Err() == nil {
		if n, err := store.Forget(ctx, time.Now()); err != nil {
			logger.WarnContext(ctx, "old notifications not deleted", slog.Any("error", err))
		} else {
			logger.DebugContext(ctx, "old notifications deleted", slog.Int64("notifications", n))
		}
		select {
		case <-ctx.Done():
		case <-ticker.C:
		}
	}
}

// Package erasure runs the periodic job that erases the accounts whose delay is over (ADR-0019). The composition root
// starts it only when account deletion is switched on.
package erasure

import (
	"context"
	"log/slog"
	"sync"
	"time"
)

const (
	// Every is how often the job looks for due accounts.
	Every = time.Hour
	// batch bounds one pass; the rest waits for the next one.
	batch = 50
)

// Store finds and erases accounts. Both calls are safe to repeat and to run in two processes at once.
type Store interface {
	DueErasures(ctx context.Context, now time.Time, limit int) ([]string, error)
	EraseAccount(ctx context.Context, userID string, now time.Time) (bool, error)
}

// Start runs the job at once and then every `every`, until the returned function is called, which waits for it.
func Start(ctx context.Context, store Store, every time.Duration, now func() time.Time, logger *slog.Logger) (stop func()) {
	ctx, cancel := context.WithCancel(ctx)
	var wg sync.WaitGroup
	wg.Go(func() {
		ticker := time.NewTicker(every)
		defer ticker.Stop()
		for ctx.Err() == nil {
			Once(ctx, store, now(), logger)
			select {
			case <-ctx.Done():
			case <-ticker.C:
			}
		}
	})
	return func() {
		cancel()
		wg.Wait()
	}
}

// Once erases the accounts that are due at now. One failure is logged and does not stop the others: the account stays
// closing and the next pass tries again. The logs carry no name, address or id.
func Once(ctx context.Context, store Store, now time.Time, logger *slog.Logger) {
	ids, err := store.DueErasures(ctx, now, batch)
	if err != nil {
		logger.WarnContext(ctx, "account erasure: list failed", slog.Any("error", err))
		return
	}
	erased := 0
	for _, id := range ids {
		done, err := store.EraseAccount(ctx, id, now)
		if err != nil {
			logger.WarnContext(ctx, "account erasure: one account failed", slog.Any("error", err))
			continue
		}
		if done {
			erased++
		}
	}
	if len(ids) > 0 {
		logger.InfoContext(ctx, "account erasure", slog.Int("due", len(ids)), slog.Int("erased", erased))
	}
}

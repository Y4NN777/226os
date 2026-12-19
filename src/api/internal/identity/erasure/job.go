// Package erasure runs the periodic job that erases the accounts whose delay is over (ADR-0019). The composition root
// starts it only when account deletion is switched on.
package erasure

import (
	"context"
	"log/slog"
	"sync"
	"time"

	"github.com/Y4NN777/226os/src/api/internal/identity/domain"
)

const (
	// Every is how often the job looks for due accounts.
	Every = time.Hour
	// batch bounds one pass; the rest waits for the next one.
	batch = 50
)

// Store finds and erases accounts, and forgets the old reservations. Every call is safe to repeat and to run in two processes at once.
type Store interface {
	DueErasures(ctx context.Context, now time.Time, limit int) ([]domain.DueErasure, error)
	EraseAccount(ctx context.Context, userID string, usernameHash [32]byte, now time.Time) (bool, error)
	PurgeUsernameReservations(ctx context.Context, now time.Time) error
}

// Hasher is the keyed hash under which a freed username stays reserved (service.UsernameHasher).
type Hasher func(username string) [32]byte

// Start runs the job at once and then every `every`, until the returned function is called, which waits for it.
func Start(ctx context.Context, store Store, hash Hasher, every time.Duration, now func() time.Time, logger *slog.Logger) (stop func()) {
	ctx, cancel := context.WithCancel(ctx)
	var wg sync.WaitGroup
	wg.Go(func() {
		ticker := time.NewTicker(every)
		defer ticker.Stop()
		for ctx.Err() == nil {
			Once(ctx, store, hash, now(), logger)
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

// Once removes the username reservations that expired and erases the accounts that are due at now. One failure is logged and does not stop the others: the account stays
// closing and the next pass tries again. The logs carry no name, address or id.
func Once(ctx context.Context, store Store, hash Hasher, now time.Time, logger *slog.Logger) {
	if err := store.PurgeUsernameReservations(ctx, now); err != nil {
		logger.WarnContext(ctx, "account erasure: old reservations stay for now", slog.Any("error", err))
	}
	due, err := store.DueErasures(ctx, now, batch)
	if err != nil {
		logger.WarnContext(ctx, "account erasure: list failed", slog.Any("error", err))
		return
	}
	erased := 0
	for _, d := range due {
		done, err := store.EraseAccount(ctx, d.UserID, hash(d.Username), now)
		if err != nil {
			logger.WarnContext(ctx, "account erasure: one account failed", slog.Any("error", err))
			continue
		}
		if done {
			erased++
		}
	}
	if len(due) > 0 {
		logger.InfoContext(ctx, "account erasure", slog.Int("due", len(due)), slog.Int("erased", erased))
	}
}

package repository

import (
	"context"
	"fmt"
	"time"

	"github.com/Y4NN777/226os/src/api/internal/identity/domain"
	"github.com/Y4NN777/226os/src/api/internal/identity/service"
	"github.com/Y4NN777/226os/src/api/internal/platform/dbgen"
)

var _ service.Accounts = (*Repository)(nil)

const (
	// exportTimeout bounds the read of everything one member wrote.
	exportTimeout = 10 * time.Second
	// eraseTimeout bounds the erasure of one account, a single statement.
	eraseTimeout = 30 * time.Second
)

// CloseAccount starts the delay before the erasure and ends every session in one statement. It returns false when the
// account is not active any more.
func (r *Repository) CloseAccount(ctx context.Context, userID string, eraseAfter, now time.Time) (bool, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	uid, err := parseUUID(userID)
	if err != nil {
		return false, domain.ErrNotFound
	}
	n, err := r.q.CloseAccount(ctx, dbgen.CloseAccountParams{EraseAfter: ts(eraseAfter), Now: ts(now), ID: uid})
	if err != nil {
		return false, fmt.Errorf("identity close account: %w", err)
	}
	return n == 1, nil
}

// ReopenAccount makes a closing account active again; false when it is not closing.
func (r *Repository) ReopenAccount(ctx context.Context, userID string, now time.Time) (bool, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	uid, err := parseUUID(userID)
	if err != nil {
		return false, domain.ErrNotFound
	}
	n, err := r.q.ReopenAccount(ctx, dbgen.ReopenAccountParams{Now: ts(now), ID: uid})
	if err != nil {
		return false, fmt.Errorf("identity reopen account: %w", err)
	}
	return n == 1, nil
}

// ExportEntries returns what the member gave and wrote, oldest first.
func (r *Repository) ExportEntries(ctx context.Context, userID string, limit int) ([]domain.ExportEntry, error) {
	ctx, cancel := context.WithTimeout(ctx, exportTimeout)
	defer cancel()
	uid, err := parseUUID(userID)
	if err != nil {
		return nil, domain.ErrNotFound
	}
	rows, err := r.q.ExportEntries(ctx, dbgen.ExportEntriesParams{ID: uid, RowLimit: int32(limit)}) //nolint:gosec // the service passes a constant
	if err != nil {
		return nil, fmt.Errorf("identity export: %w", err)
	}
	out := make([]domain.ExportEntry, len(rows))
	for i, row := range rows {
		out[i] = domain.ExportEntry{Kind: row.Kind, ID: uuidString(row.ID), CreatedAt: row.CreatedAt.Time, Data: row.Data}
	}
	return out, nil
}

// DueErasures returns at most limit accounts whose delay is over, oldest first.
func (r *Repository) DueErasures(ctx context.Context, now time.Time, limit int) ([]domain.DueErasure, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	rows, err := r.q.DueErasures(ctx, dbgen.DueErasuresParams{Now: ts(now), RowLimit: int32(limit)}) //nolint:gosec // the job passes a constant
	if err != nil {
		return nil, fmt.Errorf("identity due erasures: %w", err)
	}
	due := make([]domain.DueErasure, len(rows))
	for i, row := range rows {
		due[i] = domain.DueErasure{UserID: uuidString(row.ID), Username: row.Username}
	}
	return due, nil
}

// EraseAccount erases one account that is closing and due, completely or not at all, and reserves its username, given
// as a hash, for a year. It returns false, and changes nothing, for any other account.
func (r *Repository) EraseAccount(ctx context.Context, userID string, usernameHash [32]byte, now time.Time) (bool, error) {
	ctx, cancel := context.WithTimeout(ctx, eraseTimeout)
	defer cancel()
	uid, err := parseUUID(userID)
	if err != nil {
		return false, domain.ErrNotFound
	}
	n, err := r.q.EraseAccount(ctx, dbgen.EraseAccountParams{Now: ts(now), ID: uid, UsernameHash: usernameHash[:]})
	if err != nil {
		return false, fmt.Errorf("identity erase account: %w", err)
	}
	return n == 1, nil
}

// PurgeUsernameReservations removes the reservations that have expired.
func (r *Repository) PurgeUsernameReservations(ctx context.Context, now time.Time) error {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	if err := r.q.PurgeUsernameReservations(ctx, ts(now)); err != nil {
		return fmt.Errorf("identity purge username reservations: %w", err)
	}
	return nil
}

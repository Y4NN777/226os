// Package service implements the moderator use cases, and the reports of the members on public content.
package service

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Y4NN777/Tiseo/src/api/internal/moderation/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

const (
	writeScope  = "write:user"
	writeLimit  = 60
	writeWindow = time.Minute

	// One budget for every report of a person, whatever its kind (ADR-0021).
	reportScope, reportLimit, reportWindow = "report:user", 10, time.Hour
	maxComment                             = 500
)

// Store is the persistence port. Each call changes the target and writes its
// audit row in one transaction.
type Store interface {
	Hide(context.Context, string, string, string, string, string) error
	Restore(context.Context, string, string, string, string, string) error
	ResolveReport(context.Context, string, string, string, string, string) (domain.ErrorReport, error)
	ListReported(ctx context.Context, moderator string) ([]domain.ReportedItem, error)
	Report(ctx context.Context, in domain.NewReport) error
	DecideReport(ctx context.Context, report, moderator string, hide bool, reason, requestID string) error
}

// Limiter counts a hit for (scope, key) and reports whether it is allowed and,
// if not, how long to wait.
type Limiter interface {
	Hit(context.Context, string, string, int, time.Duration) (bool, time.Duration, error)
}

// Service implements the moderator use cases.
type Service struct {
	store   Store
	limiter Limiter
}

// New returns a Service over the given store and limiter.
func New(store Store, limiter Limiter) *Service { return &Service{store: store, limiter: limiter} }

// authorize requires an authenticated moderator (401, then 403) and then
// applies the per-user write rate limit.
func (s *Service) authorize(ctx context.Context, sub subject.Subject) error {
	if err := moderatorOnly(sub); err != nil {
		return err
	}
	return s.hit(ctx, writeScope, sub, writeLimit, writeWindow)
}

func (s *Service) hit(ctx context.Context, scope string, sub subject.Subject, limit int, window time.Duration) error {
	allowed, retry, err := s.limiter.Hit(ctx, scope, sub.UserID, limit, window)
	if err != nil {
		return apperr.Wrap(apperr.CodeInternal, err)
	}
	if !allowed {
		return apperr.New(apperr.CodeRateLimited, "Too many requests.").WithRetryAfter(retry)
	}
	return nil
}

func moderatorOnly(sub subject.Subject) error {
	if sub.Anonymous() {
		return apperr.New(apperr.CodeUnauthenticated, "Authentication required.")
	}
	if !slices.Contains(sub.Roles, "moderator") {
		return apperr.New(apperr.CodeForbidden, "Moderator role required.")
	}
	return nil
}

// Report tells the moderators about a question, an answer, an article or a project the member can read. A verified
// address is not needed: whoever reads something harmful can say so.
func (s *Service) Report(ctx context.Context, sub subject.Subject, kind, id, reason, comment string) error {
	if sub.Anonymous() {
		return apperr.New(apperr.CodeUnauthenticated, "Authentication required.")
	}
	comment = strings.TrimSpace(comment)
	if utf8.RuneCountInString(comment) > maxComment {
		return apperr.New(apperr.CodeValidation, "comment must have 500 characters at most.").
			WithViolations(apperr.Violation{Field: "/comment", Code: "too_long"})
	}
	if err := s.hit(ctx, reportScope, sub, reportLimit, reportWindow); err != nil {
		return err
	}
	err := s.store.Report(ctx, domain.NewReport{Kind: kind, TargetID: id, ReporterID: sub.UserID, Reason: reason, Comment: comment})
	if errors.Is(err, domain.ErrOwnItem) {
		return apperr.New(apperr.CodeForbidden, "You cannot report your own content.")
	}
	return mapStoreError(err)
}

// ListReported is the queue of reported items (ADR-0021).
func (s *Service) ListReported(ctx context.Context, sub subject.Subject) ([]domain.ReportedItem, error) {
	if err := moderatorOnly(sub); err != nil {
		return nil, err
	}
	items, err := s.store.ListReported(ctx, sub.UserID)
	return items, mapStoreError(err)
}

// DecideReport hides a reported item or dismisses its reports.
func (s *Service) DecideReport(ctx context.Context, sub subject.Subject, report string, hide bool, reason, requestID string) error {
	if err := s.authorize(ctx, sub); err != nil {
		return err
	}
	return mapStoreError(s.store.DecideReport(ctx, report, sub.UserID, hide, reason, requestID))
}

// Hide hides the target of the given kind on behalf of a moderator.
func (s *Service) Hide(ctx context.Context, sub subject.Subject, kind, id, reason, requestID string) error {
	if err := s.authorize(ctx, sub); err != nil {
		return err
	}
	return mapStoreError(s.store.Hide(ctx, kind, id, sub.UserID, reason, requestID))
}

// Restore reverses a hide on behalf of a moderator.
func (s *Service) Restore(ctx context.Context, sub subject.Subject, kind, id, reason, requestID string) error {
	if err := s.authorize(ctx, sub); err != nil {
		return err
	}
	return mapStoreError(s.store.Restore(ctx, kind, id, sub.UserID, reason, requestID))
}

// ResolveReport closes an open error report as resolved or rejected.
func (s *Service) ResolveReport(ctx context.Context, sub subject.Subject, id, status, note, requestID string) (domain.ErrorReport, error) {
	if err := s.authorize(ctx, sub); err != nil {
		return domain.ErrorReport{}, err
	}
	r, err := s.store.ResolveReport(ctx, id, sub.UserID, status, note, requestID)
	return r, mapStoreError(err)
}

// mapStoreError turns repository sentinels into API errors; anything else is
// an internal error whose cause is kept for logs only.
func mapStoreError(err error) error {
	switch {
	case err == nil:
		return nil
	case errors.Is(err, domain.ErrNotFound):
		return apperr.New(apperr.CodeNotFound, "Target not found.")
	case errors.Is(err, domain.ErrOwnItem):
		return apperr.New(apperr.CodeForbidden, "Another moderator decides on your own item.")
	case errors.Is(err, domain.ErrAlreadyReported):
		return apperr.New(apperr.CodeStateConflict, "You have already reported this.")
	case errors.Is(err, domain.ErrStateConflict):
		return apperr.New(apperr.CodeStateConflict, "The target is not in the required state.")
	default:
		return apperr.Wrap(apperr.CodeInternal, err)
	}
}

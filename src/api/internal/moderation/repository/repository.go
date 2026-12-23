// Package repository persists moderation changes and their audit row atomically.
package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/moderation/domain"
	platformdb "github.com/Y4NN777/Tiseo/src/api/internal/platform/db"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
)

const writeTimeout = 5 * time.Second

// Beginner is a database handle that can start a transaction.
type Beginner interface {
	dbgen.DBTX
	Begin(context.Context) (pgx.Tx, error)
}

// Repository applies moderation changes through dbgen queries.
type Repository struct {
	runner *platformdb.Runner
	q      *dbgen.Queries
}

// New returns a Repository over db.
func New(db Beginner) *Repository {
	return &Repository{runner: platformdb.NewRunner(db), q: dbgen.New(db)}
}

// Hide hides the target and writes the audit row in the same transaction.
func (r *Repository) Hide(ctx context.Context, kind, target, actor, reason, requestID string) error {
	return r.change(ctx, kind, target, actor, reason, requestID, true)
}

// Restore reverses a hide and writes the audit row in the same transaction.
func (r *Repository) Restore(ctx context.Context, kind, target, actor, reason, requestID string) error {
	return r.change(ctx, kind, target, actor, reason, requestID, false)
}

// change locks the target row in a transaction of its own, checks it is in the state the action needs
// (published to hide, removed to restore; active and hidden for relations),
// then mutates it and audits it. A wrong state is ErrStateConflict.
func (r *Repository) change(ctx context.Context, kind, target, actor, reason, requestID string, hide bool) error {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	targetID, err := requiredID(target)
	if err != nil {
		return err
	}
	actorID, err := requiredID(actor)
	if err != nil {
		return err
	}
	return r.runner.InTx(ctx, func(ctx context.Context, tx pgx.Tx) error {
		_, err := changeState(ctx, dbgen.New(tx), kind, targetID, actorID, reason, requestID, hide)
		return err
	})
}

// changeState is the body of change, inside the caller's transaction. It returns how many open reports a hide closed.
func changeState(ctx context.Context, q *dbgen.Queries, kind string, target, actor pgtype.UUID, reason, requestID string, hide bool) (closed int64, err error) {
	own, err := q.ModerationItemIsOwn(ctx, dbgen.ModerationItemIsOwnParams{ID: target, ActorID: actor})
	if err != nil {
		return 0, fmt.Errorf("moderation author %s: %w", kind, err)
	}
	if own {
		return 0, domain.ErrOwnItem
	}
	state, mutate, err := targetOps(ctx, q, kind, target, hide)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, domain.ErrNotFound
	}
	if err != nil {
		return 0, fmt.Errorf("moderation lock %s: %w", kind, err)
	}
	expected := "published"
	if kind == "relation" {
		expected = "active"
	}
	if !hide {
		expected = "removed"
		if kind == "relation" {
			expected = "hidden"
		}
	}
	if state != expected {
		return 0, domain.ErrStateConflict
	}
	if err := mutate(ctx); err != nil {
		return 0, fmt.Errorf("moderation update %s: %w", kind, err)
	}
	if hide && kind != "resource" && kind != "relation" { // the two kinds nobody reports in this queue
		// Nobody is left to decide on a report about something that is already hidden.
		if closed, err = closeReports(ctx, q, kind, target, actor, "upheld"); err != nil {
			return 0, err
		}
	}
	action := kind + ".hide"
	if !hide {
		action = kind + ".restore"
	}
	if err := audit(ctx, q, actor, action, kind, target, reason, requestID); err != nil {
		return 0, fmt.Errorf("moderation audit: %w", err)
	}
	return closed, nil
}

// ResolveReport locks the report, requires it to be received or triaged, then
// sets the final status and audits the note. Otherwise it is ErrStateConflict.
func (r *Repository) ResolveReport(ctx context.Context, report, actor, status, note, requestID string) (out domain.ErrorReport, err error) {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	reportID, err := requiredID(report)
	if err != nil {
		return out, err
	}
	actorID, err := requiredID(actor)
	if err != nil {
		return out, err
	}
	err = r.runner.InTx(ctx, func(ctx context.Context, tx pgx.Tx) error {
		q := dbgen.New(tx)
		locked, err := q.LockModerationErrorReport(ctx, reportID)
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("moderation lock report: %w", err)
		}
		if locked.Status != "received" && locked.Status != "triaged" {
			return domain.ErrStateConflict
		}
		row, err := q.ResolveModerationErrorReport(ctx, dbgen.ResolveModerationErrorReportParams{ID: reportID, ActorID: actorID, Status: status})
		if err != nil {
			return fmt.Errorf("moderation resolve report: %w", err)
		}
		action := "error_report.resolve"
		if status == "rejected" {
			action = "error_report.reject"
		}
		if err := audit(ctx, q, actorID, action, "report", reportID, note, requestID); err != nil {
			return fmt.Errorf("moderation audit report: %w", err)
		}
		out = domain.ErrorReport{ID: idString(row.ID), ResourceID: idString(row.ResourceID), Kind: row.Kind, Status: row.Status, CreatedAt: row.CreatedAt.Time}
		return nil
	})
	return out, err
}

// Report stores a report with a copy of the item, if the reporter can read it. It is domain.ErrNotFound when they cannot,
// domain.ErrOwnItem when they wrote it, domain.ErrAlreadyReported when they had reported it before.
func (r *Repository) Report(ctx context.Context, in domain.NewReport) error {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	target, err := requiredID(in.TargetID)
	if err != nil {
		return err
	}
	reporter, err := requiredID(in.ReporterID)
	if err != nil {
		return err
	}
	row, err := r.q.ReportContent(ctx, dbgen.ReportContentParams{Kind: in.Kind, TargetID: target, ReporterID: reporter, Reason: in.Reason, Comment: in.Comment})
	switch {
	case err != nil:
		return fmt.Errorf("moderation report %s: %w", in.Kind, err)
	case !row.Found:
		return domain.ErrNotFound
	case row.Own:
		return domain.ErrOwnItem
	case !row.Created:
		return domain.ErrAlreadyReported
	}
	return nil
}

// maxItems bounds one answer of the queue; deciding on them brings the next ones.
const maxItems = 50

// ListReported returns the items with an open report, oldest first, without those the moderator wrote.
func (r *Repository) ListReported(ctx context.Context, moderator string) ([]domain.ReportedItem, error) {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	id, err := requiredID(moderator)
	if err != nil {
		return nil, err
	}
	rows, err := r.q.ListOpenContentReports(ctx, dbgen.ListOpenContentReportsParams{ModeratorID: id, RowLimit: maxItems})
	if err != nil {
		return nil, fmt.Errorf("moderation list reports: %w", err)
	}
	items := []domain.ReportedItem{}
	for _, row := range rows {
		target := idString(row.TargetID)
		if n := len(items); n == 0 || items[n-1].TargetID != target {
			items = append(items, domain.ReportedItem{
				ReportID: idString(row.ID), TargetType: row.TargetType, TargetID: target, Text: row.Body, State: row.State, Count: int(row.Total),
			})
		}
		last := &items[len(items)-1]
		last.Reports = append(last.Reports, domain.ReportedReason{Reason: row.Reason, Comment: row.Comment, CreatedAt: row.CreatedAt.Time})
	}
	return items, nil
}

// DecideReport hides the reported item or dismisses its reports, closes every open report of the item and writes the
// audit row, in one transaction. The target is always locked before its reports, as Hide does.
func (r *Repository) DecideReport(ctx context.Context, report, actor string, hide bool, reason, requestID string) error {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	reportID, err := requiredID(report)
	if err != nil {
		return err
	}
	actorID, err := requiredID(actor)
	if err != nil {
		return err
	}
	return r.runner.InTx(ctx, func(ctx context.Context, tx pgx.Tx) error {
		q := dbgen.New(tx)
		found, err := q.GetContentReport(ctx, reportID)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			return domain.ErrNotFound
		case err != nil:
			return fmt.Errorf("moderation read report: %w", err)
		case found.AuthorID == actorID:
			return domain.ErrOwnItem
		case found.Status != "open":
			return domain.ErrStateConflict
		case hide:
			closed, err := changeState(ctx, q, found.TargetType, found.TargetID, actorID, reason, requestID, true)
			if errors.Is(err, domain.ErrNotFound) {
				// A reading or a setup its member deleted after the report: there is nothing left to hide.
				return domain.ErrStateConflict
			}
			if err == nil && closed == 0 { // dismissed meanwhile: the rollback undoes the hide
				return domain.ErrStateConflict
			}
			return err
		}
		closed, err := closeReports(ctx, q, found.TargetType, found.TargetID, actorID, "dismissed")
		if err != nil {
			return err
		}
		if closed == 0 { // another moderator was faster
			return domain.ErrStateConflict
		}
		if err := audit(ctx, q, actorID, "content_report.dismiss", found.TargetType, found.TargetID, reason, requestID); err != nil {
			return fmt.Errorf("moderation audit report: %w", err)
		}
		return nil
	})
}

// ForgetTexts empties the copies and sentences that are too old (ADR-0021) and returns how many reports it changed.
func (r *Repository) ForgetTexts(ctx context.Context, now time.Time) (int64, error) {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	n, err := r.q.ForgetReportTexts(ctx, pgtype.Timestamptz{Time: now.UTC(), Valid: true})
	if err != nil {
		return 0, fmt.Errorf("moderation forget texts: %w", err)
	}
	return n, nil
}

func closeReports(ctx context.Context, q *dbgen.Queries, kind string, target, actor pgtype.UUID, status string) (int64, error) {
	n, err := q.CloseContentReports(ctx, dbgen.CloseContentReportsParams{Status: status, ActorID: actor, TargetType: kind, TargetID: target})
	if err != nil {
		return 0, fmt.Errorf("moderation close reports: %w", err)
	}
	return n, nil
}

type mutation func(context.Context) error

// targetOps locks the target of the given kind and returns its current state
// with the matching hide or restore update. For an answer it first locks the
// parent question. An unknown kind is ErrNotFound.
func targetOps(ctx context.Context, q *dbgen.Queries, kind string, id pgtype.UUID, hide bool) (string, mutation, error) {
	switch kind {
	case "question":
		state, err := q.LockModerationQuestion(ctx, id)
		if hide {
			return state, func(c context.Context) error { return q.HideModerationQuestion(c, id) }, err
		}
		return state, func(c context.Context) error { return q.RestoreModerationQuestion(c, id) }, err
	case "answer":
		if _, err := q.LockModerationAnswerQuestion(ctx, id); err != nil {
			return "", nil, err
		}
		state, err := q.LockModerationAnswer(ctx, id)
		if hide {
			return state, func(c context.Context) error { return q.HideModerationAnswer(c, id) }, err
		}
		return state, func(c context.Context) error { return q.RestoreModerationAnswer(c, id) }, err
	case "resource":
		state, err := q.LockModerationResource(ctx, id)
		if hide {
			return state, func(c context.Context) error { return q.HideModerationResource(c, id) }, err
		}
		return state, func(c context.Context) error { return q.RestoreModerationResource(c, id) }, err
	case "project":
		state, err := q.LockModerationProject(ctx, id)
		if hide {
			return state, func(c context.Context) error { return q.HideModerationProject(c, id) }, err
		}
		return state, func(c context.Context) error { return q.RestoreModerationProject(c, id) }, err
	case "article":
		state, err := q.LockModerationArticle(ctx, id)
		if hide {
			return state, func(c context.Context) error { return q.HideModerationArticle(c, id) }, err
		}
		return state, func(c context.Context) error { return q.RestoreModerationArticle(c, id) }, err
	case "relation":
		state, err := q.LockModerationRelation(ctx, id)
		if hide {
			return state, func(c context.Context) error { return q.HideModerationRelation(c, id) }, err
		}
		return state, func(c context.Context) error { return q.RestoreModerationRelation(c, id) }, err
	case "reading":
		state, err := q.LockModerationReading(ctx, id)
		if hide {
			return state, func(c context.Context) error { return q.HideModerationReading(c, id) }, err
		}
		return state, func(c context.Context) error { return q.RestoreModerationReading(c, id) }, err
	case "setup":
		state, err := q.LockModerationSetup(ctx, id)
		if hide {
			return state, func(c context.Context) error { return q.HideModerationSetup(c, id) }, err
		}
		return state, func(c context.Context) error { return q.RestoreModerationSetup(c, id) }, err
	case "message":
		state, err := q.LockModerationMessage(ctx, id)
		if hide {
			return state, func(c context.Context) error { return q.HideModerationMessage(c, id) }, err
		}
		return state, func(c context.Context) error { return q.RestoreModerationMessage(c, id) }, err
	default:
		return "", nil, domain.ErrNotFound
	}
}

func audit(ctx context.Context, q *dbgen.Queries, actor pgtype.UUID, action, kind string, target pgtype.UUID, reason, requestID string) error {
	return q.InsertModerationAudit(ctx, dbgen.InsertModerationAuditParams{ActorID: actor, Action: action, TargetType: pgtype.Text{String: kind, Valid: true}, TargetID: target, Reason: reason, RequestID: requestID})
}

func requiredID(raw string) (pgtype.UUID, error) {
	id, err := uuid.Parse(raw)
	if err != nil {
		return pgtype.UUID{}, fmt.Errorf("moderation uuid: %w", err)
	}
	return pgtype.UUID{Bytes: id, Valid: true}, nil
}

func idString(id pgtype.UUID) string { return uuid.UUID(id.Bytes).String() }

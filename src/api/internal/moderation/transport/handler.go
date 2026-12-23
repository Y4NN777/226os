// Package transport is the HTTP edge of moderation.
package transport

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/moderation/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/moderation/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/httpx"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

// Handler serves the moderator endpoints, and the reports of the members on public content.
type Handler struct {
	svc    *service.Service
	logger *slog.Logger
}

// New returns a Handler; a nil logger discards logs.
func New(svc *service.Service, logger *slog.Logger) *Handler {
	if logger == nil {
		logger = slog.New(slog.DiscardHandler)
	}
	return &Handler{svc: svc, logger: logger}
}

// HideContent hides a published target and records the reason in the audit
// log. It answers 204 on success.
func (h *Handler) HideContent(w http.ResponseWriter, r *http.Request, targetType apigen.ModerationTargetType, targetID apigen.Uuid) {
	var body apigen.ModerationReason
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	if err := h.svc.Hide(r.Context(), subject.From(r.Context()), string(targetType), targetID.String(), body.Reason, httpx.RequestID(r.Context())); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// RestoreContent puts a hidden target back and records the reason in the audit
// log. It answers 204 on success.
func (h *Handler) RestoreContent(w http.ResponseWriter, r *http.Request, targetType apigen.ModerationTargetType, targetID apigen.Uuid) {
	var body apigen.ModerationReason
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	if err := h.svc.Restore(r.Context(), subject.From(r.Context()), string(targetType), targetID.String(), body.Reason, httpx.RequestID(r.Context())); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ResolveErrorReport closes an error report on a catalogue entry. The answer never names the reporter.
func (h *Handler) ResolveErrorReport(w http.ResponseWriter, r *http.Request, reportID apigen.Uuid) {
	var body apigen.ErrorReportResolution
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	note := ""
	if body.Note != nil {
		note = *body.Note
	}
	report, err := h.svc.ResolveReport(r.Context(), subject.From(r.Context()), reportID.String(), string(body.Status), note, httpx.RequestID(r.Context()))
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, reportJSON(report))
}

// ReportQuestion serves POST /questions/{questionId}/reports.
func (h *Handler) ReportQuestion(w http.ResponseWriter, r *http.Request, id apigen.Uuid) {
	h.report(w, r, "question", id)
}

// ReportAnswer serves POST /answers/{answerId}/reports.
func (h *Handler) ReportAnswer(w http.ResponseWriter, r *http.Request, id apigen.Uuid) {
	h.report(w, r, "answer", id)
}

// ReportLearnArticle serves POST /learn/articles/{articleId}/reports.
func (h *Handler) ReportLearnArticle(w http.ResponseWriter, r *http.Request, id apigen.Uuid) {
	h.report(w, r, "article", id)
}

// ReportProject serves POST /projects/{projectId}/reports.
func (h *Handler) ReportProject(w http.ResponseWriter, r *http.Request, id apigen.Uuid) {
	h.report(w, r, "project", id)
}

func (h *Handler) report(w http.ResponseWriter, r *http.Request, kind string, id apigen.Uuid) {
	var body apigen.ContentReportCreate
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	comment := ""
	if body.Comment != nil {
		comment = *body.Comment
	}
	if err := h.svc.Report(r.Context(), subject.From(r.Context()), kind, id.String(), string(body.Reason), comment); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ListContentReports serves the items with an open report.
func (h *Handler) ListContentReports(w http.ResponseWriter, r *http.Request) {
	items, err := h.svc.ListReported(r.Context(), subject.From(r.Context()))
	if err != nil {
		h.fail(w, r, err)
		return
	}
	out := apigen.ContentReportQueue{Items: make([]apigen.ReportedItem, len(items))}
	for i, item := range items {
		out.Items[i] = reportedJSON(item)
	}
	writeJSON(w, http.StatusOK, out)
}

// DecideContentReport hides a reported item or dismisses its reports. It answers 204 on success.
func (h *Handler) DecideContentReport(w http.ResponseWriter, r *http.Request, reportID apigen.Uuid) {
	var body apigen.ContentReportDecision
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	hide := body.Decision == apigen.Hide
	if err := h.svc.DecideReport(r.Context(), subject.From(r.Context()), reportID.String(), hide, body.Reason, httpx.RequestID(r.Context())); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func reportedJSON(item domain.ReportedItem) apigen.ReportedItem {
	out := apigen.ReportedItem{
		ReportId: uuid.MustParse(item.ReportID), TargetId: uuid.MustParse(item.TargetID), TargetType: apigen.ReportedItemTargetType(item.TargetType),
		Text: item.Text, State: apigen.ReportedItemState(item.State), ReportCount: item.Count, Reports: make([]apigen.ReportedReason, len(item.Reports)),
	}
	for i, report := range item.Reports {
		out.Reports[i] = apigen.ReportedReason{Reason: apigen.ContentReportReason(report.Reason), CreatedAt: report.CreatedAt.UTC()}
		if report.Comment != "" {
			out.Reports[i].Comment = &report.Comment
		}
	}
	return out
}

func reportJSON(r domain.ErrorReport) apigen.ErrorReport {
	return apigen.ErrorReport{Id: uuid.MustParse(r.ID), ResourceId: uuid.MustParse(r.ResourceID), Kind: apigen.ErrorReportKind(r.Kind), Status: apigen.ErrorReportStatus(r.Status), CreatedAt: r.CreatedAt.UTC()}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func (h *Handler) fail(w http.ResponseWriter, r *http.Request, err error) {
	var ae *apperr.Error
	if !errors.As(err, &ae) {
		ae = apperr.Wrap(apperr.CodeInternal, err)
	}
	httpx.WriteError(h.logger)(w, r, ae)
}

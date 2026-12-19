// Package transport is the HTTP edge of the shared readings: decode, call one service method, encode.
package transport

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/byline"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/httpx"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/weburl"
	"github.com/Y4NN777/Tiseo/src/api/internal/readings/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/readings/service"
)

// Handler serves the operations of /learn/readings.
type Handler struct {
	svc    *service.Service
	logger *slog.Logger
}

// New returns a handler. logger may be nil.
func New(svc *service.Service, logger *slog.Logger) *Handler {
	if logger == nil {
		logger = slog.New(slog.DiscardHandler)
	}
	return &Handler{svc: svc, logger: logger}
}

// ListSharedReadings serves GET /learn/readings.
func (h *Handler) ListSharedReadings(w http.ResponseWriter, r *http.Request, params apigen.ListSharedReadingsParams) {
	var theme, cursor string
	if params.Theme != nil {
		theme = string(*params.Theme)
	}
	if params.Cursor != nil {
		cursor = *params.Cursor
	}
	page, err := h.svc.List(r.Context(), theme, cursor, params.Limit)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	out := apigen.SharedReadingPage{Items: make([]apigen.SharedReading, len(page.Items))}
	for i, item := range page.Items {
		out.Items[i] = readingJSON(item)
	}
	if page.NextCursor != "" {
		out.NextCursor = &page.NextCursor
	}
	writeJSON(w, http.StatusOK, out)
}

// ShareReading serves POST /learn/readings. Idempotency-Key is handled by the router middleware.
func (h *Handler) ShareReading(w http.ResponseWriter, r *http.Request, _ apigen.ShareReadingParams) {
	var body apigen.SharedReadingCreate
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	reading, err := h.svc.Share(r.Context(), subject.From(r.Context()), domain.NewReading{
		URL: body.Url, Title: body.Title, Reason: body.Reason, Lang: string(body.Lang), Theme: string(body.Theme),
	})
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, readingJSON(reading))
}

// RemoveSharedReading serves DELETE /learn/readings/{readingId}.
func (h *Handler) RemoveSharedReading(w http.ResponseWriter, r *http.Request, readingID apigen.Uuid) {
	if err := h.svc.Remove(r.Context(), subject.From(r.Context()), readingID.String()); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ReportSharedReading serves POST /learn/readings/{readingId}/reports.
func (h *Handler) ReportSharedReading(w http.ResponseWriter, r *http.Request, readingID apigen.Uuid) {
	var body apigen.ContentReportCreate
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	comment := ""
	if body.Comment != nil {
		comment = *body.Comment
	}
	if err := h.svc.Report(r.Context(), subject.From(r.Context()), readingID.String(), string(body.Reason), comment); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func readingJSON(r domain.Reading) apigen.SharedReading {
	// The stored address is already clean: this only reads its domain name.
	_, host, _ := weburl.Clean(r.URL)
	return apigen.SharedReading{
		Id: uuid.MustParse(r.ID), Url: r.URL, Host: host, Title: r.Title, Reason: r.Reason, Lang: apigen.Lang(r.Lang),
		Theme:     apigen.IndustryTheme(r.Theme),
		SharedBy:  byline.Ref(uuid.MustParse(r.SharedBy.ID), r.SharedBy.Username, r.SharedBy.DisplayName, r.SharedBy.Country),
		CreatedAt: r.CreatedAt.UTC(),
	}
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

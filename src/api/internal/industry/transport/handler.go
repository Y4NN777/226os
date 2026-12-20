// Package transport is the HTTP edge of « À suivre »: decode, call one service method, encode.
package transport

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/industry/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/industry/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/httpx"
)

// Handler serves the public list of links.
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

// ListIndustryLinks serves GET /learn/industry-links.
func (h *Handler) ListIndustryLinks(w http.ResponseWriter, r *http.Request, params apigen.ListIndustryLinksParams) {
	req := service.Request{Limit: params.Limit}
	if params.Theme != nil {
		req.Theme = domain.Theme(*params.Theme)
	}
	if params.Cursor != nil {
		req.Cursor = *params.Cursor
	}
	page, err := h.svc.List(r.Context(), req)
	if err != nil {
		var ae *apperr.Error
		if !errors.As(err, &ae) {
			ae = apperr.Wrap(apperr.CodeInternal, err)
		}
		httpx.WriteError(h.logger)(w, r, ae)
		return
	}
	out := apigen.IndustryLinkPage{Items: make([]apigen.IndustryLink, len(page.Items)), Themes: make([]apigen.IndustryTheme, len(page.Themes))}
	for i, l := range page.Items {
		// The store only lists sources of the code, so the source is always found.
		src, _ := domain.SourceByKey(l.Source)
		link := apigen.IndustryLink{
			Id: uuid.MustParse(l.ID), Url: l.URL, Title: l.Title, Source: src.Name, Lang: apigen.Lang(src.Lang),
			Theme: apigen.IndustryTheme(src.Theme), PublishedAt: l.PublishedAt.UTC(),
		}
		link.License.Name, link.License.Url = src.License.Name, src.License.URL
		out.Items[i] = link
	}
	for i, t := range page.Themes {
		out.Themes[i] = apigen.IndustryTheme(t)
	}
	if page.NextCursor != "" {
		out.NextCursor = &page.NextCursor
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(out)
}

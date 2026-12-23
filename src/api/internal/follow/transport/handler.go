// Package transport is the HTTP edge of the follows: decode, call one service method, encode.
package transport

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/follow/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/follow/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/byline"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/httpx"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

// Handler serves the follow operations.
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

func project(id apigen.Uuid) domain.Target {
	return domain.Target{Kind: domain.Project, Ref: id.String()}
}

func person(username string) domain.Target {
	return domain.Target{Kind: domain.Person, Ref: username}
}

// GetProjectFollow serves GET /projects/{projectId}/follow.
func (h *Handler) GetProjectFollow(w http.ResponseWriter, r *http.Request, id apigen.ProjectId) {
	h.state(w, r, project(id))
}

// FollowProject serves PUT /projects/{projectId}/follow.
func (h *Handler) FollowProject(w http.ResponseWriter, r *http.Request, id apigen.ProjectId) {
	h.done(w, r, h.svc.Follow(r.Context(), subject.From(r.Context()), project(id)))
}

// UnfollowProject serves DELETE /projects/{projectId}/follow.
func (h *Handler) UnfollowProject(w http.ResponseWriter, r *http.Request, id apigen.ProjectId) {
	h.done(w, r, h.svc.Unfollow(r.Context(), subject.From(r.Context()), project(id)))
}

// GetProfileFollow serves GET /profiles/{username}/follow.
func (h *Handler) GetProfileFollow(w http.ResponseWriter, r *http.Request, username apigen.Username) {
	h.state(w, r, person(username))
}

// FollowProfile serves PUT /profiles/{username}/follow.
func (h *Handler) FollowProfile(w http.ResponseWriter, r *http.Request, username apigen.Username) {
	h.done(w, r, h.svc.Follow(r.Context(), subject.From(r.Context()), person(username)))
}

// UnfollowProfile serves DELETE /profiles/{username}/follow.
func (h *Handler) UnfollowProfile(w http.ResponseWriter, r *http.Request, username apigen.Username) {
	h.done(w, r, h.svc.Unfollow(r.Context(), subject.From(r.Context()), person(username)))
}

// ListMyFollows serves GET /me/follows.
func (h *Handler) ListMyFollows(w http.ResponseWriter, r *http.Request, params apigen.ListMyFollowsParams) {
	var kind domain.Kind
	var cursor string
	if params.Kind != nil {
		kind = domain.Kind(*params.Kind)
	}
	if params.Cursor != nil {
		cursor = *params.Cursor
	}
	page, err := h.svc.List(r.Context(), subject.From(r.Context()), kind, cursor, params.Limit)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	out := apigen.FollowPage{Items: make([]apigen.Follow, len(page.Items))}
	for i, item := range page.Items {
		out.Items[i] = followJSON(item)
	}
	if page.NextCursor != "" {
		out.NextCursor = &page.NextCursor
	}
	writeJSON(w, out)
}

func (h *Handler) state(w http.ResponseWriter, r *http.Request, target domain.Target) {
	state, err := h.svc.State(r.Context(), subject.From(r.Context()), target)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, apigen.FollowState{Following: state.Following, Followers: state.Followers})
}

func (h *Handler) done(w http.ResponseWriter, r *http.Request, err error) {
	if err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func followJSON(f domain.Follow) apigen.Follow {
	out := apigen.Follow{Kind: apigen.FollowKind(f.Kind), FollowedAt: f.At.UTC()}
	if f.Kind == domain.Project {
		out.Project = &apigen.FollowedProject{Id: uuid.MustParse(f.ProjectID), Name: f.Name, Summary: f.Summary}
		return out
	}
	ref := byline.Ref(uuid.MustParse(f.PersonID), f.Username, f.DisplayName, "")
	out.Person = &ref
	return out
}

// writeJSON answers 200. What a member follows is theirs alone, so no cache keeps it.
func writeJSON(w http.ResponseWriter, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(body)
}

func (h *Handler) fail(w http.ResponseWriter, r *http.Request, err error) {
	var ae *apperr.Error
	if !errors.As(err, &ae) {
		ae = apperr.Wrap(apperr.CodeInternal, err)
	}
	httpx.WriteError(h.logger)(w, r, ae)
}

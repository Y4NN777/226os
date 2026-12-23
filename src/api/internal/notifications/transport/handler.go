// Package transport is the HTTP edge of the notifications: decode, call one service method, encode.
package transport

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/notifications/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/notifications/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/httpx"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

// Handler serves the notification operations.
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

// ListMyNotifications serves GET /me/notifications.
func (h *Handler) ListMyNotifications(w http.ResponseWriter, r *http.Request, params apigen.ListMyNotificationsParams) {
	var cursor string
	if params.Cursor != nil {
		cursor = *params.Cursor
	}
	page, err := h.svc.List(r.Context(), subject.From(r.Context()), cursor, params.Limit)
	out := apigen.NotificationPage{Items: make([]apigen.Notification, len(page.Items))}
	for i, item := range page.Items {
		out.Items[i] = notificationJSON(item)
	}
	if page.NextCursor != "" {
		out.NextCursor = &page.NextCursor
	}
	h.answer(w, r, out, err)
}

// CountMyNotifications serves GET /me/notifications/unread.
func (h *Handler) CountMyNotifications(w http.ResponseWriter, r *http.Request) {
	n, err := h.svc.Unread(r.Context(), subject.From(r.Context()))
	h.answer(w, r, apigen.NotificationCount{Unread: n}, err)
}

// ReadMyNotification serves POST /me/notifications/{notificationId}/read.
func (h *Handler) ReadMyNotification(w http.ResponseWriter, r *http.Request, id apigen.Uuid) {
	h.done(w, r, h.svc.Read(r.Context(), subject.From(r.Context()), id.String()))
}

// ReadMyNotifications serves POST /me/notifications/read.
func (h *Handler) ReadMyNotifications(w http.ResponseWriter, r *http.Request) {
	var body apigen.NotificationsRead
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	h.done(w, r, h.svc.ReadAll(r.Context(), subject.From(r.Context()), body.UpTo))
}

// GetMyNotificationSettings serves GET /me/notifications/settings.
func (h *Handler) GetMyNotificationSettings(w http.ResponseWriter, r *http.Request) {
	muted, err := h.svc.Muted(r.Context(), subject.From(r.Context()))
	h.answer(w, r, settingsJSON(muted), err)
}

// UpdateMyNotificationSettings serves PATCH /me/notifications/settings.
func (h *Handler) UpdateMyNotificationSettings(w http.ResponseWriter, r *http.Request) {
	var body apigen.NotificationSettingsUpdate
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	changes := domain.Muted{}
	for kind, on := range map[domain.Kind]*bool{
		domain.Answer: body.Answer, domain.AnswerAccepted: body.AnswerAccepted, domain.ApplicationReceived: body.ApplicationReceived,
		domain.ApplicationAccepted: body.ApplicationAccepted, domain.ProjectMessage: body.ProjectMessage, domain.FollowedNeed: body.FollowedNeed,
	} {
		if on != nil {
			changes[kind] = !*on
		}
	}
	muted, err := h.svc.Mute(r.Context(), subject.From(r.Context()), changes)
	h.answer(w, r, settingsJSON(muted), err)
}

func settingsJSON(m domain.Muted) apigen.NotificationSettings {
	return apigen.NotificationSettings{
		Answer: !m[domain.Answer], AnswerAccepted: !m[domain.AnswerAccepted], ApplicationReceived: !m[domain.ApplicationReceived],
		ApplicationAccepted: !m[domain.ApplicationAccepted], ProjectMessage: !m[domain.ProjectMessage], FollowedNeed: !m[domain.FollowedNeed],
	}
}

func notificationJSON(n domain.Notification) apigen.Notification {
	return apigen.Notification{
		Id: uuid.MustParse(n.ID), Kind: apigen.NotificationKind(n.Kind), Title: n.Title, Events: n.Events, Read: n.Read, LastAt: n.At.UTC(),
		QuestionId: place(n.QuestionID), ProjectId: place(n.ProjectID), ChannelId: place(n.ChannelID),
	}
}

func place(id string) *apigen.Uuid {
	if id == "" {
		return nil
	}
	out := uuid.MustParse(id)
	return &out
}

// answer sends 200 and body, or the failure. It is about the caller alone, so no cache keeps it.
func (h *Handler) answer(w http.ResponseWriter, r *http.Request, body any, err error) {
	if err != nil {
		h.fail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(body)
}

func (h *Handler) done(w http.ResponseWriter, r *http.Request, err error) {
	if err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) fail(w http.ResponseWriter, r *http.Request, err error) {
	var ae *apperr.Error
	if !errors.As(err, &ae) {
		ae = apperr.Wrap(apperr.CodeInternal, err)
	}
	httpx.WriteError(h.logger)(w, r, ae)
}

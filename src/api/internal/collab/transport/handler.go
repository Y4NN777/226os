// Package transport is the HTTP edge of collaboration: decode, call one service method, encode.
package transport

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"time"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/collab/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/collab/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/byline"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/httpx"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

// Handler serves the team and channel operations.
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

// ListProjectChannels serves GET /projects/{projectId}/channels.
func (h *Handler) ListProjectChannels(w http.ResponseWriter, r *http.Request, projectID apigen.ProjectId) {
	channels, err := h.svc.ListChannels(r.Context(), subject.From(r.Context()), projectID.String())
	if err != nil {
		h.fail(w, r, err)
		return
	}
	items := make([]apigen.Channel, len(channels))
	for i, c := range channels {
		items[i] = channelJSON(c)
	}
	writeJSON(w, http.StatusOK, apigen.ChannelList{Items: items})
}

// CreateProjectChannel serves POST /projects/{projectId}/channels (owner only).
func (h *Handler) CreateProjectChannel(w http.ResponseWriter, r *http.Request, projectID apigen.ProjectId) {
	var body apigen.ChannelCreate
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	c, err := h.svc.CreateChannel(r.Context(), subject.From(r.Context()), projectID.String(), body.Name, string(body.Audience))
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, channelJSON(c))
}

// UpdateChannel serves PATCH /channels/{channelId} (owner only).
func (h *Handler) UpdateChannel(w http.ResponseWriter, r *http.Request, channelID apigen.ChannelId) {
	var body apigen.ChannelUpdate
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	c, err := h.svc.UpdateChannel(r.Context(), subject.From(r.Context()), channelID.String(),
		domain.ChannelPatch{Name: body.Name, Audience: (*string)(body.Audience), Archived: body.Archived})
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, channelJSON(c))
}

// ListChannelMessages serves GET /channels/{channelId}/messages.
func (h *Handler) ListChannelMessages(w http.ResponseWriter, r *http.Request, channelID apigen.ChannelId, params apigen.ListChannelMessagesParams) {
	token := ""
	if params.Cursor != nil {
		token = *params.Cursor
	}
	page, err := h.svc.ListMessages(r.Context(), subject.From(r.Context()), channelID.String(), token, params.Limit)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	out := apigen.ChannelMessagePage{Items: make([]apigen.ChannelMessage, len(page.Items))}
	for i, m := range page.Items {
		out.Items[i] = messageJSON(m)
	}
	if page.NextCursor != "" {
		out.NextCursor = &page.NextCursor
	}
	httpx.ViewerScoped(w)
	writeJSON(w, http.StatusOK, out)
}

// CreateChannelMessage serves POST /channels/{channelId}/messages. Idempotency-Key is handled by the
// router middleware.
func (h *Handler) CreateChannelMessage(w http.ResponseWriter, r *http.Request, channelID apigen.ChannelId, _ apigen.CreateChannelMessageParams) {
	var body apigen.ChannelMessageCreate
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	m, err := h.svc.CreateMessage(r.Context(), subject.From(r.Context()), channelID.String(), body.Body)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, messageJSON(m))
}

// RemoveChannelMessage serves DELETE /channel-messages/{messageId} (author or project owner).
func (h *Handler) RemoveChannelMessage(w http.ResponseWriter, r *http.Request, messageID apigen.MessageId) {
	h.done(w, r, h.svc.RemoveMessage(r.Context(), subject.From(r.Context()), messageID.String()))
}

// ReportChannelMessage serves POST /channel-messages/{messageId}/reports.
func (h *Handler) ReportChannelMessage(w http.ResponseWriter, r *http.Request, messageID apigen.MessageId) {
	var body apigen.ContentReportCreate
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	comment := ""
	if body.Comment != nil {
		comment = *body.Comment
	}
	h.done(w, r, h.svc.ReportMessage(r.Context(), subject.From(r.Context()), messageID.String(), string(body.Reason), comment))
}

// ListProjectMembers serves GET /projects/{projectId}/members.
func (h *Handler) ListProjectMembers(w http.ResponseWriter, r *http.Request, projectID apigen.ProjectId) {
	members, err := h.svc.ListMembers(r.Context(), subject.From(r.Context()), projectID.String())
	if err != nil {
		h.fail(w, r, err)
		return
	}
	items := make([]apigen.ProjectMember, len(members))
	for i, m := range members {
		items[i] = apigen.ProjectMember{
			Member: person(m.Person), Role: apigen.TeamRole(m.Role), NeedTitle: m.NeedTitle,
			Listed: m.Listed, JoinedAt: m.JoinedAt.UTC(),
		}
	}
	httpx.ViewerScoped(w) // the team and the name of the owner depend on who asks
	writeJSON(w, http.StatusOK, apigen.ProjectMemberList{Items: items})
}

// UpdateMyMembership serves PATCH /projects/{projectId}/members/me.
func (h *Handler) UpdateMyMembership(w http.ResponseWriter, r *http.Request, projectID apigen.ProjectId) {
	var body apigen.MembershipUpdate
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	h.done(w, r, h.svc.SetListed(r.Context(), subject.From(r.Context()), projectID.String(), body.Listed))
}

// RemoveProjectMember serves DELETE /projects/{projectId}/members/{username} (owner, or the member).
func (h *Handler) RemoveProjectMember(w http.ResponseWriter, r *http.Request, projectID apigen.ProjectId, username apigen.Username) {
	h.done(w, r, h.svc.RemoveMember(r.Context(), subject.From(r.Context()), projectID.String(), username))
}

func (h *Handler) done(w http.ResponseWriter, r *http.Request, err error) {
	if err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func channelJSON(c domain.Channel) apigen.Channel {
	out := apigen.Channel{
		Id: mustID(c.ID), ProjectId: mustID(c.ProjectID), Kind: apigen.ChannelKind(c.Kind), Name: c.Name,
		Audience: apigen.ChannelAudience(c.Audience), CanWrite: c.CanWrite, CreatedAt: c.CreatedAt.UTC(),
		ArchivedAt: utc(c.ArchivedAt), LastMessageAt: utc(c.LastMessageAt),
	}
	if c.NeedID != "" {
		id, status := mustID(c.NeedID), apigen.NeedStatus(c.NeedStatus)
		out.NeedId, out.NeedStatus = &id, &status
	}
	return out
}

func messageJSON(m domain.Message) apigen.ChannelMessage {
	out := apigen.ChannelMessage{
		Id: mustID(m.ID), ChannelId: mustID(m.ChannelID), Body: m.Body, Author: person(m.Author), CreatedAt: m.CreatedAt.UTC(),
	}
	if m.Hidden {
		out.Hidden = &m.Hidden
	}
	if m.Role != "" {
		role := apigen.TeamRole(m.Role)
		out.AuthorRole = &role
	}
	return out
}

func person(p domain.Person) apigen.AuthorRef {
	if p.Private {
		return byline.Private()
	}
	return byline.Ref(mustID(p.ID), p.Username, p.DisplayName, "")
}

func utc(t *time.Time) *time.Time {
	if t == nil {
		return nil
	}
	at := t.UTC()
	return &at
}

// mustID parses an id the database produced.
func mustID(s string) uuid.UUID { return uuid.MustParse(s) }

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func (h *Handler) fail(w http.ResponseWriter, r *http.Request, err error) {
	httpx.WriteError(h.logger)(w, r, err)
}

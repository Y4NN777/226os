// Package transport is the HTTP edge of the setups: decode, call one service method, encode.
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
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cover"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/httpx"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups/service"
)

// Handler serves the operations of /setups.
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

// ListSetups serves GET /setups. What it returns depends on the caller, so no shared cache keeps it.
func (h *Handler) ListSetups(w http.ResponseWriter, r *http.Request, params apigen.ListSetupsParams) {
	page, err := h.svc.List(r.Context(), subject.From(r.Context()), value(params.Author), value(params.Repository), value(params.Cursor), params.Limit)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	out := apigen.SetupPage{Items: make([]apigen.SetupSummary, len(page.Items)), NextCursor: optional(page.NextCursor)}
	for i, item := range page.Items {
		out.Items[i] = summaryJSON(item)
	}
	httpx.ViewerScoped(w)
	writeJSON(w, http.StatusOK, out)
}

// GetSetup serves GET /setups/{setupId}.
func (h *Handler) GetSetup(w http.ResponseWriter, r *http.Request, setupID apigen.Uuid) {
	setup, err := h.svc.Get(r.Context(), subject.From(r.Context()), setupID.String())
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.ViewerScoped(w)
	writeJSON(w, http.StatusOK, setupJSON(setup))
}

// CreateSetup serves POST /setups. Idempotency-Key is handled by the router middleware.
func (h *Handler) CreateSetup(w http.ResponseWriter, r *http.Request, _ apigen.CreateSetupParams) {
	var body apigen.SetupCreate
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	draft := domain.Draft{
		Title: body.Title, Summary: body.Summary, Lesson: value(body.Lesson), GitHubURL: value(body.GithubUrl), Text: value(body.Text),
		Tools: body.Tools, Steps: value(body.Steps), Source: domain.Source(body.Source),
		Cover: cover.FromJSON(body.Cover), Visibility: domain.Visibility(value(body.Visibility)),
	}
	for _, p := range body.Professions {
		draft.Professions = append(draft.Professions, string(p))
	}
	for _, f := range value(body.Files) {
		draft.Files = append(draft.Files, domain.File{Path: f.Path, Content: f.Content})
	}
	setup, err := h.svc.Publish(r.Context(), subject.From(r.Context()), draft)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	w.Header().Set("Location", "/api/v1/setups/"+setup.ID)
	writeJSON(w, http.StatusCreated, setupJSON(setup))
}

// UpdateSetup serves PATCH /setups/{setupId} (JSON Merge Patch).
func (h *Handler) UpdateSetup(w http.ResponseWriter, r *http.Request, setupID apigen.Uuid) {
	var body setupPatch
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	change := domain.Change{
		Title: body.Title, Summary: body.Summary, Lesson: body.Lesson.text, GitHubURL: body.GitHubURL.text, Text: body.Text,
		Tools: body.Tools, Steps: body.Steps, Source: (*domain.Source)(body.Source), Cover: body.Cover, Visibility: (*domain.Visibility)(body.Visibility),
	}
	if body.Professions != nil {
		professions := make([]string, len(*body.Professions))
		for i, p := range *body.Professions {
			professions[i] = string(p)
		}
		change.Professions = &professions
	}
	if body.Files != nil {
		files := make([]domain.File, len(*body.Files))
		for i, f := range *body.Files {
			files[i] = domain.File{Path: f.Path, Content: f.Content}
		}
		change.Files = &files
	}
	setup, err := h.svc.Update(r.Context(), subject.From(r.Context()), setupID.String(), change)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, setupJSON(setup))
}

// setupPatch is the updateSetup body: the generated SetupUpdate, with the nullable members shadowed so that null
// (remove) is not read as absent (unchanged).
type setupPatch struct {
	apigen.SetupUpdate
	Lesson    removable   `json:"lesson"`
	GitHubURL removable   `json:"github_url"`
	Cover     cover.Patch `json:"cover"`
}

// removable is an optional text of a merge patch: nil when absent, empty for null.
type removable struct{ text *string }

// UnmarshalJSON is only called for a present member, null included.
func (m *removable) UnmarshalJSON(b []byte) error {
	m.text = new(string)
	return json.Unmarshal(b, m.text) // null leaves it empty
}

// DeleteSetup serves DELETE /setups/{setupId}.
func (h *Handler) DeleteSetup(w http.ResponseWriter, r *http.Request, setupID apigen.Uuid) {
	if err := h.svc.Remove(r.Context(), subject.From(r.Context()), setupID.String()); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ReportSetup serves POST /setups/{setupId}/reports.
func (h *Handler) ReportSetup(w http.ResponseWriter, r *http.Request, setupID apigen.Uuid) {
	var body apigen.ContentReportCreate
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	if err := h.svc.Report(r.Context(), subject.From(r.Context()), setupID.String(), string(body.Reason), value(body.Comment)); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func summaryJSON(s domain.Setup) apigen.SetupSummary {
	professions := make([]apigen.Profession, len(s.Professions))
	for i, p := range s.Professions {
		professions[i] = apigen.Profession(p)
	}
	author := byline.Pseudonym(s.Author.Username)
	if !s.Author.Private {
		author = byline.Ref(uuid.MustParse(s.Author.ID), s.Author.Username, s.Author.DisplayName, s.Author.Country)
	}
	return apigen.SetupSummary{
		Id: uuid.MustParse(s.ID), Title: s.Title, Summary: s.Summary,
		Author: author, Professions: professions, Tools: s.Tools, Pieces: apigen.SetupPieces{
			Agents: s.Pieces.Agents, Skills: s.Pieces.Skills, Rules: s.Pieces.Rules,
			Hooks: s.Pieces.Hooks, Mcp: s.Pieces.MCP, Commands: s.Pieces.Commands,
		},
		Source: apigen.SetupSource(s.Source), GithubUrl: optional(s.GitHubURL), CreatedAt: s.CreatedAt.UTC(), Cover: s.Cover.JSON(),
	}
}

func setupJSON(s domain.Setup) apigen.Setup {
	base := summaryJSON(s)
	files := make([]apigen.SetupFile, len(s.Files))
	for i, f := range s.Files {
		files[i] = apigen.SetupFile{Path: f.Path, Kind: apigen.SetupFileKind(f.Kind), Content: f.Content}
	}
	return apigen.Setup{
		Id: base.Id, Title: base.Title, Summary: base.Summary, Author: base.Author, Professions: base.Professions, Tools: base.Tools,
		Pieces: base.Pieces, Source: base.Source, GithubUrl: base.GithubUrl, CreatedAt: base.CreatedAt, Cover: base.Cover,
		Steps: append([]string{}, s.Steps...), Lesson: optional(s.Lesson), Files: files, FileCount: s.FileCount,
		Visibility: (*apigen.SetupVisibility)(optional(string(s.Visibility))),
	}
}

// value is what p points at, or the zero value of its type.
func value[T any](p *T) T {
	if p == nil {
		return *new(T)
	}
	return *p
}

// optional is null in JSON for an empty text.
func optional(s string) *string {
	if s == "" {
		return nil
	}
	return &s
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

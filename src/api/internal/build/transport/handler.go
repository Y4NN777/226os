// Package transport is the HTTP edge of Build: decode, call one service method, encode.
package transport

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/build/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/build/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/byline"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cover"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/httpx"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
)

// Handler serves the P0 project and contribution-need operations.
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

// ListProjects serves GET /projects.
func (h *Handler) ListProjects(w http.ResponseWriter, r *http.Request, params apigen.ListProjectsParams) {
	page, err := h.svc.ListProjects(r.Context(), subject.From(r.Context()), service.ProjectListRequest{
		Q: params.Q, Technology: params.Technology, Skill: params.Skill, OpenNeeds: params.OpenNeeds, Member: params.Member,
		Stage: (*string)(params.Stage), Country: params.Country, License: params.License, Sort: (*string)(params.Sort),
		Owner:  params.Owner,
		Cursor: deref(params.Cursor), Limit: params.Limit, ClientIP: httpx.ClientIPKey(r),
	})
	if err != nil {
		h.fail(w, r, err)
		return
	}
	items := make([]apigen.Project, len(page.Items))
	for i, p := range page.Items {
		items[i] = projectJSON(p)
	}
	httpx.ViewerScoped(w) // private projects and the team depend on who asks
	writeJSON(w, http.StatusOK, apigen.ProjectPage{Items: items, NextCursor: next(page.NextCursor), Total: page.Total})
}

// CreateProject serves POST /projects. The owner is the session subject; Idempotency-Key is handled
// by the router middleware.
func (h *Handler) CreateProject(w http.ResponseWriter, r *http.Request, _ apigen.CreateProjectParams) {
	var body apigen.ProjectCreate
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	p, err := h.svc.CreateProject(r.Context(), subject.From(r.Context()), service.CreateProjectRequest{
		GitHubURL: body.GithubUrl, Lang: string(body.Lang), Description: body.Description,
		Visibility: (*string)(body.Visibility), Technologies: slice(body.Technologies), Links: links(body.Links),
		Stage: (*string)(body.Stage), License: body.LicenseSpdx, Country: body.CountryCode, Cover: cover.FromJSON(body.Cover),
	})
	if err != nil {
		h.fail(w, r, err)
		return
	}
	w.Header().Set("Location", "/api/v1/projects/"+p.ID)
	writeJSON(w, http.StatusCreated, projectJSON(p))
}

// GetProject serves GET /projects/{projectId}.
func (h *Handler) GetProject(w http.ResponseWriter, r *http.Request, projectID apigen.ProjectId) {
	p, err := h.svc.GetProject(r.Context(), subject.From(r.Context()), projectID.String())
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.ViewerScoped(w)
	writeJSON(w, http.StatusOK, projectJSON(p))
}

// UpdateProject serves PATCH /projects/{projectId} (JSON Merge Patch).
func (h *Handler) UpdateProject(w http.ResponseWriter, r *http.Request, projectID apigen.ProjectId) {
	var body projectPatch
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	p, err := h.svc.UpdateProject(r.Context(), subject.From(r.Context()), projectID.String(), service.UpdateProjectRequest{
		Description: body.Description, Visibility: (*string)(body.Visibility), Technologies: body.Technologies,
		Links: links(body.Links), Stage: (*string)(body.Stage),
		License: body.License.patch(), Country: body.Country.patch(), Cover: body.Cover,
	})
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, projectJSON(p))
}

// ListContributionNeeds serves GET /projects/{projectId}/contribution-needs.
func (h *Handler) ListContributionNeeds(w http.ResponseWriter, r *http.Request, projectID apigen.ProjectId,
	params apigen.ListContributionNeedsParams,
) {
	page, err := h.svc.ListNeeds(r.Context(), subject.From(r.Context()), projectID.String(), service.NeedListRequest{
		Cursor: deref(params.Cursor), Limit: params.Limit,
	})
	if err != nil {
		h.fail(w, r, err)
		return
	}
	items := make([]apigen.ContributionNeed, len(page.Items))
	for i, n := range page.Items {
		items[i] = needJSON(n)
	}
	httpx.ViewerScoped(w)
	writeJSON(w, http.StatusOK, apigen.NeedPage{Items: items, NextCursor: next(page.NextCursor)})
}

// ListOpenNeeds serves GET /contribution-needs.
func (h *Handler) ListOpenNeeds(w http.ResponseWriter, r *http.Request, params apigen.ListOpenNeedsParams) {
	page, err := h.svc.ListOpenNeeds(r.Context(), subject.From(r.Context()), service.OpenNeedListRequest{
		Skill: params.Skill, Country: params.Country, Time: (*string)(params.Time), Level: (*string)(params.Level),
		Cursor: deref(params.Cursor), Limit: params.Limit,
	})
	if err != nil {
		h.fail(w, r, err)
		return
	}
	items := make([]apigen.OpenNeed, len(page.Items))
	for i, n := range page.Items {
		items[i] = apigen.OpenNeed{Need: needJSON(n.Need), Project: apigen.NeedProject{
			Id: mustID(n.Need.ProjectID), Name: n.ProjectName, CountryCode: orNull(n.ProjectCountry), Cover: n.ProjectCover.JSON(),
		}}
	}
	httpx.ViewerScoped(w) // the caller's own applications
	writeJSON(w, http.StatusOK, apigen.OpenNeedPage{Items: items, NextCursor: next(page.NextCursor)})
}

// CreateContributionNeed serves POST /projects/{projectId}/contribution-needs; Idempotency-Key is
// handled by the router middleware.
func (h *Handler) CreateContributionNeed(w http.ResponseWriter, r *http.Request, projectID apigen.ProjectId,
	_ apigen.CreateContributionNeedParams,
) {
	var body apigen.NeedCreate
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	n, err := h.svc.CreateNeed(r.Context(), subject.From(r.Context()), projectID.String(), service.CreateNeedRequest{
		Title: body.Title, Description: body.Description, Lang: string(body.Lang), Skills: body.Skills,
		Level: (*string)(body.Level), Time: (*string)(body.TimeCommitment),
	})
	if err != nil {
		h.fail(w, r, err)
		return
	}
	w.Header().Set("Location", "/api/v1/projects/"+projectID.String()+"/contribution-needs")
	writeJSON(w, http.StatusCreated, needJSON(n))
}

// UpdateContributionNeed serves PATCH /contribution-needs/{needId} (project owner only).
func (h *Handler) UpdateContributionNeed(w http.ResponseWriter, r *http.Request, needID apigen.NeedId) {
	var body apigen.NeedUpdate
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		h.fail(w, r, err)
		return
	}
	n, err := h.svc.SetNeedStatus(r.Context(), subject.From(r.Context()), needID.String(), string(body.Status))
	if err != nil {
		h.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, needJSON(n))
}

// projectPatch is the updateProject body: the generated ProjectUpdate, with the nullable members
// shadowed so a merge patch can tell null (clear) from absent (unchanged).
type projectPatch struct {
	apigen.ProjectUpdate
	License nullable    `json:"license_spdx"`
	Country nullable    `json:"country_code"`
	Cover   cover.Patch `json:"cover"`
}

// nullable records whether a JSON member was present and its value, nil for null.
type nullable struct {
	present bool
	value   *string
}

// UnmarshalJSON is only called for a present member, null included.
func (n *nullable) UnmarshalJSON(b []byte) error {
	n.present = true
	return json.Unmarshal(b, &n.value)
}

func (n nullable) patch() *domain.Clearable {
	if !n.present {
		return nil
	}
	return &domain.Clearable{Value: n.value}
}

func projectJSON(p domain.Project) apigen.Project {
	related := make([]apigen.RelatedLink, len(p.Related))
	for i, l := range p.Related {
		lang := apigen.Lang(l.Lang)
		related[i] = apigen.RelatedLink{Id: mustID(l.ID), Type: apigen.RelatedLinkType(l.Type), Title: l.Title, Lang: &lang}
	}
	team := make([]apigen.AuthorRef, len(p.Team))
	for i, m := range p.Team {
		team[i] = byline.Ref(mustID(m.ID), m.Username, m.DisplayName, "")
	}
	owner := byline.Private()
	if !p.Owner.Private {
		owner = byline.Ref(mustID(p.Owner.ID), p.Owner.Username, p.Owner.DisplayName, "")
	}
	return apigen.Project{
		Summary: orNull(p.Summary), Team: &team, TeamCount: &p.TeamCount,
		Id: mustID(p.ID), Name: p.Name, GithubUrl: p.GitHubURL, Description: p.Description, Lang: apigen.Lang(p.Lang),
		Technologies: p.Technologies, Visibility: apigen.ProjectVisibility(p.Visibility),
		Owner:          owner,
		OpenNeedsCount: p.OpenNeeds, Related: related, CreatedAt: p.CreatedAt.UTC(), UpdatedAt: p.UpdatedAt.UTC(),
		Stage: apigen.ProjectStage(p.Stage), LicenseSpdx: orNull(p.License), CountryCode: orNull(p.Country), Cover: p.Cover.JSON(),
	}
}

// orNull is nil for an undeclared (empty) value, so the wire shows null.
func orNull(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func needJSON(n domain.Need) apigen.ContributionNeed {
	out := apigen.ContributionNeed{
		Id: mustID(n.ID), ProjectId: mustID(n.ProjectID), Title: n.Title, Description: n.Description,
		Lang: apigen.Lang(n.Lang), Skills: n.Skills, Status: apigen.NeedStatus(n.Status), CreatedAt: n.CreatedAt.UTC(),
		Level: (*apigen.NeedLevel)(orNull(n.Level)), TimeCommitment: (*apigen.NeedTime)(orNull(n.Time)),
	}
	if n.ViewerApplication != nil {
		out.ViewerApplication = &apigen.ViewerApplication{
			Id: mustID(n.ViewerApplication.ID), Status: apigen.ApplicationStatus(n.ViewerApplication.Status),
		}
	}
	return out
}

func links(in *[]apigen.LinkRef) []domain.LinkRef {
	if in == nil {
		return nil
	}
	out := make([]domain.LinkRef, len(*in))
	for i, l := range *in {
		out[i] = domain.LinkRef{Type: string(l.Type), ID: l.Id.String()}
	}
	return out
}

func slice(in *[]string) []string {
	if in == nil {
		return nil
	}
	return *in
}

// mustID parses an id the repository formatted from a uuid column; it cannot fail.
func mustID(s string) apigen.Uuid { return uuid.MustParse(s) }

func next(c string) *string {
	if c == "" {
		return nil
	}
	return &c
}

func deref(v *string) string {
	if v == nil {
		return ""
	}
	return *v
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

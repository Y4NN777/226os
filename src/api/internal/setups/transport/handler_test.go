package transport

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cover"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups/service"
)

const (
	setupID = "00000000-0000-7000-8000-0000000000a1"
	aliceID = "00000000-0000-7000-8000-0000000000b1"
	bobID   = "00000000-0000-7000-8000-0000000000b2"
	newBody = `{"title":"Mes notebooks relus par un agent","summary":"Moins d’erreurs avant chaque envoi.","professions":["data"],"tools":["Cursor"],` +
		`"steps":["Je décris","Je relis"],"cover":{"variant":3},"lesson":"Trop long.","source":"files","files":[{"path":"AGENTS.md","content":"Un test d’abord."}]}`
)

var (
	at        = time.Date(2026, 12, 18, 9, 0, 0, 0, time.UTC)
	anon      = subject.Subject{}
	alice     = subject.Subject{UserID: aliceID, EmailVerified: true}
	bob       = subject.Subject{UserID: bobID, EmailVerified: true}
	unverif   = subject.Subject{UserID: bobID}
	moderator = subject.Subject{UserID: bobID, EmailVerified: true, Roles: []string{"member", "moderator"}}
)

// store holds one setup of Alice, which nobody reads while hidden.
type store struct {
	hidden  bool
	bare    bool
	err     error
	created domain.NewSetup
	updated domain.NewSetup
	writes  int
}

func (s *store) setup() domain.Setup {
	out := domain.Setup{
		ID: setupID, Title: "Mes notebooks", Summary: "Moins d’erreurs.", Professions: []string{"data"}, Tools: []string{"Cursor"},
		Author: domain.Person{ID: aliceID, Username: "alice", DisplayName: "Alice", Country: "BF"}, CreatedAt: at, Source: domain.SourceGitHub,
	}
	if !s.bare {
		out.Steps, out.Lesson, out.GitHubURL, out.FileCount = []string{"Je relis"}, "Trop long.", "https://github.com/org/repo", 1
		out.Pieces = domain.Pieces{Agents: 1, Skills: 2, Rules: 3, Hooks: 4, MCP: 5, Commands: 6}
		out.Cover = &cover.Cover{Variant: 14, Family: "data"}
		out.Files = []domain.File{{Path: "AGENTS.md", Kind: domain.KindRules, Content: "<script>alert(1)</script>"}}
	}
	return out
}

func (s *store) List(_ context.Context, q domain.Query) ([]domain.Setup, error) {
	return []domain.Setup{s.setup(), s.setup()}[:min(2, q.Limit)], s.err
}

func (s *store) Get(context.Context, string, string) (domain.Setup, error) {
	if s.hidden {
		return domain.Setup{}, domain.ErrNotFound
	}
	return s.setup(), s.err
}

func (s *store) Create(_ context.Context, in domain.NewSetup, _ int) (string, error) {
	s.writes++
	s.created = in
	return setupID, nil
}

func (s *store) Update(_ context.Context, _, author string, change func(domain.Setup) (domain.NewSetup, error)) error {
	if s.hidden || author != aliceID {
		return domain.ErrNotFound
	}
	stored := s.setup()
	stored.Title, stored.Summary = "Mes notebooks relus", "Moins d’erreurs avant l’envoi."
	in, err := change(stored)
	if err == nil {
		s.writes++
		s.updated = in
	}
	return err
}

func (s *store) Delete(_ context.Context, _, author string) error {
	if s.hidden || author != aliceID {
		return domain.ErrNotFound
	}
	s.writes++
	return nil
}

func (s *store) Report(_ context.Context, in domain.NewReport) error {
	switch {
	case s.hidden:
		return domain.ErrNotFound
	case in.ReporterID == aliceID:
		return domain.ErrOwnSetup
	}
	s.writes++
	return nil
}

type freeLimiter struct{}

func (freeLimiter) Hit(context.Context, string, string, int, time.Duration) (bool, time.Duration, error) {
	return true, 0, nil
}

type call func(*Handler, http.ResponseWriter, *http.Request)

func list(p apigen.ListSetupsParams) call {
	return func(h *Handler, w http.ResponseWriter, r *http.Request) { h.ListSetups(w, r, p) }
}

func create(h *Handler, w http.ResponseWriter, r *http.Request) {
	h.CreateSetup(w, r, apigen.CreateSetupParams{})
}

func get(h *Handler, w http.ResponseWriter, r *http.Request) {
	h.GetSetup(w, r, uuid.MustParse(setupID))
}
func update(h *Handler, w http.ResponseWriter, r *http.Request) {
	h.UpdateSetup(w, r, uuid.MustParse(setupID))
}
func remove(h *Handler, w http.ResponseWriter, r *http.Request) {
	h.DeleteSetup(w, r, uuid.MustParse(setupID))
}
func report(h *Handler, w http.ResponseWriter, r *http.Request) {
	h.ReportSetup(w, r, uuid.MustParse(setupID))
}

func send(t *testing.T, st *store, sub subject.Subject, c call, body string) *httptest.ResponseRecorder {
	t.Helper()
	codec, err := cursor.New([]byte("0123456789abcdef0123456789abcdef"))
	if err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequestWithContext(subject.With(t.Context(), sub), http.MethodPost, "/api/v1/setups", strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	c(New(service.New(st, codec, freeLimiter{}), nil), rec, r)
	return rec
}

func TestListOnTheWire(t *testing.T) {
	one := 1
	rec := send(t, &store{}, anon, list(apigen.ListSetupsParams{Limit: &one}), "")
	var page apigen.SetupPage
	if err := json.Unmarshal(rec.Body.Bytes(), &page); err != nil || rec.Code != http.StatusOK || len(page.Items) != 1 || page.NextCursor == nil {
		t.Fatalf("%d %s %v", rec.Code, rec.Body, err)
	}
	got := page.Items[0]
	if got.Author.Username != "alice" || *got.Author.Country != "BF" || got.Professions[0] != apigen.ProfessionData || *got.GithubUrl != "https://github.com/org/repo" ||
		got.Pieces != (apigen.SetupPieces{Agents: 1, Skills: 2, Rules: 3, Hooks: 4, Mcp: 5, Commands: 6}) || !got.CreatedAt.Equal(at) ||
		got.Cover == nil || got.Cover.Variant != 14 || *got.Cover.Family != apigen.CoverFamilyData {
		t.Fatalf("%+v", got)
	}
	// The answer depends on who asks, and a list does not carry the files.
	if rec.Header().Get("Cache-Control") != "private, no-cache" || rec.Header().Get("Vary") != "Cookie" || strings.Contains(rec.Body.String(), "files") {
		t.Fatalf("%v %s", rec.Header(), rec.Body)
	}
	author := "bob"
	if rec := send(t, &store{}, anon, list(apigen.ListSetupsParams{Cursor: page.NextCursor, Author: &author}), ""); rec.Code != http.StatusBadRequest {
		t.Fatalf("cursor of other filters: %d", rec.Code)
	}
}

func TestGetOnTheWire(t *testing.T) {
	rec := send(t, &store{}, anon, get, "")
	var got apigen.Setup
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil || rec.Code != http.StatusOK || got.FileCount != 1 || *got.Lesson != "Trop long." || got.Cover == nil || got.Cover.Variant != 14 ||
		len(got.Files) != 1 || got.Files[0].Kind != apigen.SetupFileKindRules || strings.Contains(rec.Body.String(), "<script>") {
		t.Fatalf("%d %s %v", rec.Code, rec.Body, err)
	}
	// Nothing written is null or an empty list, never a missing field.
	bare := send(t, &store{bare: true}, anon, get, "").Body.String()
	for _, want := range []string{`"github_url":null`, `"lesson":null`, `"steps":[]`, `"files":[]`, `"file_count":0`} {
		if !strings.Contains(bare, want) {
			t.Errorf("no %s in %s", want, bare)
		}
	}
	if strings.Contains(bare, "cover") {
		t.Errorf("a cover nobody chose: %s", bare)
	}
	if rec := send(t, &store{hidden: true}, anon, get, ""); rec.Code != http.StatusNotFound {
		t.Fatalf("hidden: %d", rec.Code)
	}
	failing := &store{err: errors.New("password in the connection string")}
	for name, c := range map[string]call{"get": get, "list": list(apigen.ListSetupsParams{})} {
		if rec := send(t, failing, anon, c, ""); rec.Code != http.StatusInternalServerError || strings.Contains(rec.Body.String(), "password") {
			t.Fatalf("%s: %d %s", name, rec.Code, rec.Body)
		}
	}
}

// An author whose profile the reader may not open is a username and nothing else, whatever the store gives.
func TestPseudonymOnTheWire(t *testing.T) {
	out := summaryJSON(domain.Setup{ID: setupID, Author: domain.Person{ID: aliceID, Username: "alice", DisplayName: "Alice", Country: "BF", Private: true}})
	if a := out.Author; a.Id != uuid.Nil || a.Username != "alice" || a.DisplayName != "alice" || a.Country != nil || a.Private == nil || !*a.Private {
		t.Fatalf("%+v", a)
	}
	own := setupJSON(domain.Setup{ID: setupID, Author: domain.Person{ID: aliceID, Username: "alice"}, Visibility: domain.VisibilityEveryone})
	if own.Visibility == nil || *own.Visibility != "everyone" || own.Author.Private != nil {
		t.Fatalf("own %+v", own)
	}
}

func TestCreateAndDelete(t *testing.T) {
	st := &store{}
	rec := send(t, st, alice, create, newBody)
	if rec.Code != http.StatusCreated || rec.Header().Get("Location") != "/api/v1/setups/"+setupID || st.created.AuthorID != aliceID ||
		st.created.Professions[0] != "data" || *st.created.Cover != (cover.Cover{Variant: 3}) || st.created.Files[0] != (domain.File{Path: "AGENTS.md", Kind: domain.KindRules, Content: "Un test d’abord."}) {
		t.Fatalf("create: %d %s %+v", rec.Code, rec.Body, st.created)
	}
	if rec := send(t, st, alice, remove, ""); rec.Code != http.StatusNoContent || st.writes != 2 {
		t.Fatalf("remove: %d, %d writes", rec.Code, st.writes)
	}
	// What the server computes is never taken from the request, and nobody signs for somebody else.
	for _, extra := range []string{`"pieces":{}`, `"file_count":3`, `"author_id":"` + bobID + `"`} {
		if rec := send(t, st, alice, create, strings.Replace(newBody, "{", "{"+extra+",", 1)); rec.Code != http.StatusUnprocessableEntity || st.writes != 2 {
			t.Fatalf("%s: %d", extra, rec.Code)
		}
	}
	if rec := send(t, st, alice, create, strings.Replace(newBody, `"path"`, `"kind":"skills","path"`, 1)); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("kind: %d", rec.Code)
	}
	// Bytes that are not UTF-8 become U+FFFD when the JSON is read: they are refused, not stored changed.
	if rec := send(t, st, alice, create, strings.Replace(newBody, "Un test", "Un \xff test", 1)); rec.Code != http.StatusUnprocessableEntity ||
		!strings.Contains(rec.Body.String(), "/files/0/content") || st.writes != 2 {
		t.Fatalf("raw bytes: %d %s", rec.Code, rec.Body)
	}
}

// A merge patch: what is absent stays, null removes, and what the server computes is refused.
func TestUpdateOnTheWire(t *testing.T) {
	st := &store{}
	rec := send(t, st, alice, update, `{"title":"Un titre assez long"}`)
	var got apigen.Setup
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil || rec.Code != http.StatusOK || got.Id.String() != setupID ||
		st.updated.Title != "Un titre assez long" || st.updated.Lesson != "Trop long." || st.updated.GitHubURL == "" || *st.updated.Cover != (cover.Cover{Variant: 14, Family: "data"}) {
		t.Fatalf("one field: %d %s %+v", rec.Code, rec.Body, st.updated)
	}
	body := `{"source":"files","lesson":null,"github_url":null,"cover":null,"professions":["web"],"tools":["Aider"],"steps":[],"files":[{"path":"AGENTS.md","content":"Lis."}],"visibility":"everyone"}`
	want := domain.NewSetup{
		Title: "Mes notebooks relus", Summary: "Moins d’erreurs avant l’envoi.", Professions: []string{"web"}, Tools: []string{"Aider"},
		Source: domain.SourceFiles, Files: []domain.File{{Path: "AGENTS.md", Kind: domain.KindRules, Content: "Lis."}}, Visibility: domain.VisibilityEveryone,
	}
	if rec := send(t, st, alice, update, body); rec.Code != http.StatusOK || !reflect.DeepEqual(st.updated, want) {
		t.Fatalf("null and files: %d %s %+v", rec.Code, rec.Body, st.updated)
	}
	for _, body := range []string{`{"pieces":{}}`, `{"author_id":"` + bobID + `"}`, `{"lesson":7}`, `{"title":"Court"}`} {
		if rec := send(t, st, alice, update, body); rec.Code < 400 || rec.Code >= 500 || st.writes != 2 {
			t.Errorf("%s: %d, %d writes", body, rec.Code, st.writes)
		}
	}
}

type denial struct {
	name string
	sub  subject.Subject
	st   *store
	want int
}

// denied checks the refusals of one operation and that nothing was written.
func denied(t *testing.T, path string, c call, body string, cases []denial) {
	t.Helper()
	for _, tc := range cases {
		if rec := send(t, tc.st, tc.sub, c, body); rec.Code != tc.want || tc.st.writes != 0 {
			t.Errorf("%s %s: %d, want %d; %d writes", path, tc.name, rec.Code, tc.want, tc.st.writes)
		}
	}
}

// Negative authz for POST /api/v1/setups (verified member).
func TestAuthzCreateSetupAnonymous(t *testing.T) {
	denied(t, "/api/v1/setups", create, newBody, []denial{
		{"anonymous", anon, &store{}, http.StatusUnauthorized},
		{"unverified", unverif, &store{}, http.StatusForbidden},
	})
}

// Negative authz for PATCH /api/v1/setups/{setupId} (its author; nobody else learns that it exists).
func TestAuthzUpdateSetupNonAuthor(t *testing.T) {
	denied(t, "/api/v1/setups/{setupId}", update, `{"title":"Un titre assez long"}`, []denial{
		{"anonymous", anon, &store{}, http.StatusUnauthorized},
		{"unverified", unverif, &store{}, http.StatusForbidden},
		{"somebody else", bob, &store{}, http.StatusNotFound},
		{"moderator", moderator, &store{}, http.StatusNotFound},
		{"hidden", alice, &store{hidden: true}, http.StatusNotFound},
	})
}

// Negative authz for DELETE /api/v1/setups/{setupId} (its author; nobody else learns that it exists).
func TestAuthzDeleteSetupNonAuthor(t *testing.T) {
	denied(t, "/api/v1/setups/{setupId}", remove, "", []denial{
		{"anonymous", anon, &store{}, http.StatusUnauthorized},
		{"somebody else", bob, &store{}, http.StatusNotFound},
		{"moderator", moderator, &store{}, http.StatusNotFound},
		{"hidden", alice, &store{hidden: true}, http.StatusNotFound},
	})
}

func TestReportOnTheWire(t *testing.T) {
	st := &store{}
	for _, body := range []string{`{"reason":"spam","comment":"Encore."}`, `{"reason":"other"}`} {
		if rec := send(t, st, unverif, report, body); rec.Code != http.StatusNoContent || rec.Body.Len() != 0 {
			t.Fatalf("report: %d %s", rec.Code, rec.Body)
		}
	}
	if rec := send(t, st, bob, report, `{"reason":"spam","reporter_id":"`+aliceID+`"}`); rec.Code != http.StatusUnprocessableEntity || st.writes != 2 {
		t.Fatalf("unknown field: %d", rec.Code)
	}
}

// Negative authz for POST /api/v1/setups/{setupId}/reports (any member who can read it, but its author).
func TestAuthzReportSetupAnonymous(t *testing.T) {
	denied(t, "/api/v1/setups/{setupId}/reports", report, `{"reason":"spam"}`, []denial{
		{"anonymous", anon, &store{}, http.StatusUnauthorized},
		{"its author", alice, &store{}, http.StatusForbidden},
		{"hidden", bob, &store{hidden: true}, http.StatusNotFound},
	})
}

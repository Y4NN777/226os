//go:build integration

package pgtest

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/identity/erasure"
	"github.com/Y4NN777/Tiseo/src/api/internal/identity/repository"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups/domain"
	setupsrepo "github.com/Y4NN777/Tiseo/src/api/internal/setups/repository"
)

// How members work (ADR-0023), through the router, on a migrated database.

const setupsPath = "/api/v1/setups"

// setupBody is a valid publication with the given fields changed; a nil value removes the field.
func setupBody(t *testing.T, change map[string]any) string {
	t.Helper()
	body := map[string]any{
		"title": "Mes notebooks relus par un agent", "summary": "Moins d’erreurs avant chaque envoi.", "professions": []string{"data"},
		"tools": []string{"Cursor"}, "source": "text", "text": "Toujours un test d’abord.",
	}
	for k, v := range change {
		if v == nil {
			delete(body, k)
		} else {
			body[k] = v
		}
	}
	raw, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func setupFiles(pairs ...string) []map[string]string {
	var out []map[string]string
	for i := 0; i < len(pairs); i += 2 {
		out = append(out, map[string]string{"path": pairs[i], "content": pairs[i+1]})
	}
	return out
}

func (s *s2Stack) publishSetup(t *testing.T, m *member, change map[string]any) apigen.Setup {
	t.Helper()
	rec := s.write(t, m, http.MethodPost, setupsPath, setupBody(t, change), nil)
	status(t, "publish", rec, http.StatusCreated)
	return decodeAs[apigen.Setup](t, rec)
}

func (s *s2Stack) setupTitles(t *testing.T, m *member, query string) string {
	t.Helper()
	rec := s.read(t, m, setupsPath+query)
	status(t, "list "+query, rec, http.StatusOK)
	var titles []string
	for _, item := range decodeAs[apigen.SetupPage](t, rec).Items {
		titles = append(titles, item.Title)
	}
	return strings.Join(titles, "|")
}

func TestSetupsArePublishedReadAndTakenBack(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "set-alice", true, 141), s.signIn(t, "set-bob", true, 142)

	made := s.publishSetup(t, &alice, map[string]any{
		"title": "Une équipe d’agents par dossier", "source": "files", "text": nil, "steps": []string{"Découper", "Isoler"}, "lesson": "Trop long.",
		"github_url": "https://github.com/Org/Repo.git",
		"files": setupFiles("x/.claude/agents/lead.md", "Tu coordonnes.", "x/skills/a/SKILL.md", "Lis.", "x/CLAUDE.md", "\x1b[31m<b>", "x/hooks/stop.sh", "exit 0",
			"x/.mcp.json", "{}", "x/commands/go.md", "Va.", "x/notes.txt", ""),
	})
	if made.Pieces != (apigen.SetupPieces{Agents: 1, Skills: 1, Rules: 1, Hooks: 1, Mcp: 1, Commands: 1}) || made.FileCount != 7 || len(made.Files) != 7 ||
		made.Files[2].Content != "\x1b[31m<b>" || made.Files[6].Kind != apigen.SetupFileKindOther || *made.GithubUrl != "https://github.com/Org/Repo" ||
		*made.Lesson != "Trop long." || len(made.Steps) != 2 || made.Author.Username != "set-alice" {
		t.Fatalf("%+v", made)
	}
	text := s.publishSetup(t, &alice, map[string]any{"title": "Une seule règle suffit"})
	if text.Pieces != (apigen.SetupPieces{Rules: 1}) || text.Files[0].Path != "AGENTS.md" || text.Lesson != nil || text.GithubUrl != nil {
		t.Fatalf("%+v", text)
	}
	link := s.publishSetup(t, &bob, map[string]any{"title": "Le dépôt raconte tout", "source": "github", "text": nil, "github_url": "https://github.com/org/repo/tree/main/Skills/"})
	if link.Pieces != (apigen.SetupPieces{}) || link.FileCount != 0 || *link.GithubUrl != "https://github.com/org/repo/tree/main/Skills" {
		t.Fatalf("%+v", link)
	}
	s.publishSetup(t, &bob, map[string]any{"title": "Seulement mes étapes", "text": nil, "steps": []string{"Décrire", "Relire"}})

	for query, want := range map[string]string{
		"":                           "Seulement mes étapes|Le dépôt raconte tout|Une seule règle suffit|Une équipe d’agents par dossier",
		"?limit=3":                   "Seulement mes étapes|Le dépôt raconte tout|Une seule règle suffit",
		"?author=set-alice":          "Une seule règle suffit|Une équipe d’agents par dossier",
		"?author=nobody-here":        "",
		"?repository=ORG/repo":       "Le dépôt raconte tout|Une équipe d’agents par dossier",
		"?repository=org/repository": "",
		"?author=set-alice&repository=org%2Frepo": "Une équipe d’agents par dossier",
	} {
		if got := s.setupTitles(t, nil, query); got != want {
			t.Errorf("%s: %s", query, got)
		}
	}
	first := decodeAs[apigen.SetupPage](t, s.read(t, nil, setupsPath+"?limit=3"))
	if got := s.setupTitles(t, nil, "?limit=3&cursor="+*first.NextCursor); got != "Une équipe d’agents par dossier" {
		t.Errorf("second page: %s", got)
	}
	status(t, "repository that is not owner/name", s.read(t, nil, setupsPath+"?repository=../etc"), http.StatusUnprocessableEntity)

	one := setupsPath + "/" + made.Id.String()
	if got := decodeAs[apigen.Setup](t, s.read(t, nil, one)); len(got.Files) != 7 || got.Files[0].Content != "Tu coordonnes." {
		t.Fatalf("%+v", got)
	}
	// Nobody else deletes it, and nobody else learns more than from an unknown one.
	status(t, "anonymous", s.write(t, nil, http.MethodDelete, one, "", nil), http.StatusUnauthorized)
	status(t, "no CSRF token", s.write(t, &alice, http.MethodDelete, one, "", map[string]string{"X-CSRF-Token": "x"}), http.StatusForbidden)
	mod := s.moderator(t, "set-mod", 143)
	for _, m := range []*member{&bob, &mod} {
		assertProblem(t, s.write(t, m, http.MethodDelete, one, "", nil), http.StatusNotFound, "NOT_FOUND")
	}
	status(t, "its author", s.write(t, &alice, http.MethodDelete, one, "", nil), http.StatusNoContent)
	status(t, "twice", s.write(t, &alice, http.MethodDelete, one, "", nil), http.StatusNotFound)
	status(t, "read after", s.read(t, nil, one), http.StatusNotFound)
	var left int
	if err := s.conn.QueryRow(t.Context(), `SELECT count(*) FROM setup_files WHERE setup_id = $1`, made.Id.String()).Scan(&left); err != nil || left != 0 {
		t.Fatalf("%d files left, %v", left, err)
	}

	// The same key is the same publication.
	key := map[string]string{"Idempotency-Key": "setup-key-0123456789"}
	for range 2 {
		status(t, "same key", s.write(t, &alice, http.MethodPost, setupsPath, setupBody(t, nil), key), http.StatusCreated)
	}
	if got := s.setupTitles(t, nil, "?author=set-alice"); strings.Count(got, "Mes notebooks") != 1 {
		t.Fatalf("published twice: %s", got)
	}
}

func TestSetupsRefuseWhatMustNotBePublished(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, unverified := s.signIn(t, "ref-alice", true, 151), s.signIn(t, "ref-carol", false, 152)
	key := "ghp_" + strings.Repeat("a1", 12)

	status(t, "anonymous", s.write(t, nil, http.MethodPost, setupsPath, setupBody(t, nil), nil), http.StatusUnauthorized)
	assertProblem(t, s.write(t, &unverified, http.MethodPost, setupsPath, setupBody(t, nil), nil), http.StatusForbidden, "EMAIL_NOT_VERIFIED")
	status(t, "no CSRF token", s.write(t, &alice, http.MethodPost, setupsPath, setupBody(t, nil), map[string]string{"X-CSRF-Token": "x"}), http.StatusForbidden)

	withFiles := func(pairs ...string) map[string]any {
		return map[string]any{"source": "files", "text": nil, "files": setupFiles(pairs...)}
	}
	for name, tc := range map[string]struct {
		change map[string]any
		field  string
	}{
		"traversal":     {withFiles("ok.md", "", "../../etc/passwd", ""), "/files/1/path"},
		"same path":     {withFiles("a.md", "1", "a.md", "2"), "/files/1/path"},
		"private file":  {withFiles("api/.env", ""), "/files/0/path"},
		"NUL":           {withFiles("a.md", "a\x00b"), "/files/0/content"},
		"secret":        {withFiles("conf.json", `{"token":"`+key+`"}`), "/files/0/content"},
		"secret, title": {map[string]any{"title": "Ma clé est " + key}, "/title"},
		"other site":    {map[string]any{"source": "github", "text": nil, "github_url": "https://evil.example/org/repo"}, "/github_url"},
		"profession":    {map[string]any{"professions": []string{"astrology"}}, "/professions/0"},
		"pieces":        {map[string]any{"pieces": map[string]int{"skills": 99}}, "/pieces"},
		"file too big":  {withFiles("a.md", strings.Repeat("a", 200_001)), "/files/0/content"},
	} {
		rec := s.write(t, &alice, http.MethodPost, setupsPath, setupBody(t, tc.change), nil)
		if body := rec.Body.String(); rec.Code != http.StatusUnprocessableEntity || !strings.Contains(body, `"`+tc.field+`"`) || strings.Contains(body, key) {
			t.Errorf("%s: %d %s", name, rec.Code, body)
		}
	}
	assertProblem(t, s.write(t, &alice, http.MethodPost, setupsPath, setupBody(t, map[string]any{"text": strings.Repeat("a", 5<<20)}), nil),
		http.StatusRequestEntityTooLarge, "PAYLOAD_TOO_LARGE")
	if got := s.setupTitles(t, &alice, ""); got != "" {
		t.Fatalf("stored: %s", got)
	}

	// 2 MB of line breaks passes, through the validator and the idempotency store: the limit of the route is the one that counts.
	var big []string
	for i := range 10 {
		big = append(big, fmt.Sprintf("%d.md", i), strings.Repeat("a\n", 100_000))
	}
	rec := s.write(t, &alice, http.MethodPost, setupsPath, setupBody(t, withFiles(big...)), map[string]string{"Idempotency-Key": "setup-key-0123456789"})
	status(t, "2 MB", rec, http.StatusCreated)
}

// Its author edits a setup, and only its author: the files change when files are sent, and never otherwise.
func TestSetupsAreEditedByTheirAuthor(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob, mod := s.signIn(t, "edit-alice", true, 191), s.signIn(t, "edit-bob", true, 192), s.moderator(t, "edit-mod", 193)
	made := s.publishSetup(t, &alice, map[string]any{
		"source": "files", "text": nil, "lesson": "Trop long.", "github_url": "https://github.com/org/repo",
		"files": setupFiles("agents/lead.md", "Tu coordonnes.", "AGENTS.md", "Lis."),
	})
	one := setupsPath + "/" + made.Id.String()
	edit := func(body string) apigen.Setup {
		t.Helper()
		status(t, body, s.write(t, &alice, http.MethodPatch, one, body, nil), http.StatusOK)
		return decodeAs[apigen.Setup](t, s.read(t, nil, one))
	}
	sizes := func() (count, bytes, rows int) {
		t.Helper()
		if err := s.conn.QueryRow(t.Context(), `SELECT file_count, file_bytes, (SELECT count(*) FROM setup_files WHERE setup_id = setups.id) FROM setups WHERE id = $1`, made.Id.String()).Scan(&count, &bytes, &rows); err != nil {
			t.Fatal(err)
		}
		return count, bytes, rows
	}

	got := edit(`{"title":"Un chef et des relecteurs","lesson":null,"cover":{"variant":8,"family":"agents"}}`)
	if got.Title != "Un chef et des relecteurs" || got.Summary != made.Summary || got.Lesson != nil || *got.GithubUrl != "https://github.com/org/repo" ||
		coverText(got.Cover) != "8 agents" || len(got.Files) != 2 || got.Files[0].Content != "Tu coordonnes." || !got.CreatedAt.Equal(made.CreatedAt) {
		t.Fatalf("fields alone: %+v", got)
	}
	// The same paths again, in another order and with other contents.
	got = edit(`{"cover":null,"files":[{"path":"AGENTS.md","content":"Relis."},{"path":"hooks/stop.sh","content":"exit 0"},{"path":"agents/lead.md","content":""}]}`)
	if count, bytes, rows := sizes(); len(got.Files) != 3 || got.Files[0].Content != "Relis." || got.Pieces != (apigen.SetupPieces{Agents: 1, Rules: 1, Hooks: 1}) ||
		got.Cover != nil || count != 3 || bytes != 12 || rows != 3 {
		t.Fatalf("files: %+v, %d files, %d bytes, %d rows", got, count, bytes, rows)
	}

	// Nobody else changes it, and nobody else learns more than from an unknown one.
	take := `{"title":"Pris par quelqu’un d’autre"}`
	status(t, "anonymous", s.write(t, nil, http.MethodPatch, one, take, nil), http.StatusUnauthorized)
	status(t, "no CSRF token", s.write(t, &alice, http.MethodPatch, one, take, map[string]string{"X-CSRF-Token": "x"}), http.StatusForbidden)
	for _, m := range []*member{&bob, &mod} {
		assertProblem(t, s.write(t, m, http.MethodPatch, one, take, nil), http.StatusNotFound, "NOT_FOUND")
	}
	key := "ghp_" + strings.Repeat("a1", 12)
	for body, field := range map[string]string{
		`{"files":[{"path":"a.md","content":"token=` + key + `"}]}`: "/files/0/content", `{"files":[{"path":"../a.md","content":""}]}`: "/files/0/path",
		`{"lesson":"` + key + `"}`: "/lesson", `{"files":[]}`: "/files", `{"source":"text"}`: "/text", `{"title":"Court"}`: "/title", `{"pieces":{"skills":9}}`: "/pieces",
		`{"cover":{"variant":1000}}`: "/cover", `{"title":null}`: "/title",
	} {
		rec := s.write(t, &alice, http.MethodPatch, one, body, nil)
		if rec.Code != http.StatusUnprocessableEntity || !strings.Contains(rec.Body.String(), `"`+field) || strings.Contains(rec.Body.String(), key) {
			t.Errorf("%s: %d %s", body, rec.Code, rec.Body)
		}
	}
	status(t, "empty", s.write(t, &alice, http.MethodPatch, one, `{}`, nil), http.StatusUnprocessableEntity)
	assertProblem(t, s.write(t, &alice, http.MethodPatch, one, `{"lesson":"`+strings.Repeat("a", 5<<20)+`"}`, nil), http.StatusRequestEntityTooLarge, "PAYLOAD_TOO_LARGE")
	if got := decodeAs[apigen.Setup](t, s.read(t, nil, one)); got.Title != "Un chef et des relecteurs" || len(got.Files) != 3 {
		t.Fatalf("a refusal changed it: %+v", got)
	}

	// 2 MB of line breaks passes here as it does at publication.
	var big []string
	for i := range 10 {
		big = append(big, fmt.Sprintf("%d.md", i), strings.Repeat("a\n", 100_000))
	}
	raw, err := json.Marshal(map[string]any{"files": setupFiles(big...)})
	if err != nil {
		t.Fatal(err)
	}
	status(t, "2 MB", s.write(t, &alice, http.MethodPatch, one, string(raw), nil), http.StatusOK)

	// A link has no file left.
	if got := edit(`{"source":"github"}`); len(got.Files) != 0 || got.FileCount != 0 || got.Pieces != (apigen.SetupPieces{}) {
		t.Fatalf("a link: %+v", got)
	}
	if count, bytes, rows := sizes(); count+bytes+rows != 0 {
		t.Fatalf("a link keeps %d files, %d bytes, %d rows", count, bytes, rows)
	}

	// Out of reach of its author once hidden.
	if _, err := s.conn.Exec(t.Context(), `UPDATE setups SET status = 'removed', removed_at = now() WHERE id = $1`, made.Id.String()); err != nil {
		t.Fatal(err)
	}
	assertProblem(t, s.write(t, &alice, http.MethodPatch, one, take, nil), http.StatusNotFound, "NOT_FOUND")
}

// A setup is read exactly when the profile of its author is.
func TestSetupsFollowTheProfileOfTheirAuthor(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "vis-alice", true, 161), s.signIn(t, "vis-bob", true, 162)
	made := s.publishSetup(t, &alice, map[string]any{"github_url": "https://github.com/org/repo"})
	one := setupsPath + "/" + made.Id.String()
	set := func(sql string) {
		t.Helper()
		if _, err := s.conn.Exec(t.Context(), sql, alice.id); err != nil {
			t.Fatal(err)
		}
	}
	check := func(state string, visitor, anyMember, author bool) {
		t.Helper()
		for who, tc := range map[string]struct {
			m    *member
			want bool
		}{"visitor": {nil, visitor}, "member": {&bob, anyMember}, "author": {&alice, author}} {
			if who == "author" && state != "public" && state != "members" && state != "private" {
				continue // the session of a suspended author is closed
			}
			for _, query := range []string{"", "?author=vis-alice", "?repository=org/repo"} {
				if got := s.setupTitles(t, tc.m, query) != ""; got != tc.want {
					t.Errorf("%s, %s%s: listed %v", state, who, query, got)
				}
			}
			if got := s.read(t, tc.m, one).Code == http.StatusOK; got != tc.want {
				t.Errorf("%s, %s: read %v", state, who, got)
			}
		}
	}
	check("public", true, true, true)
	set(`UPDATE profiles SET profile_visibility = 'members' WHERE user_id = $1`)
	check("members", false, true, true)
	set(`UPDATE profiles SET profile_visibility = 'private' WHERE user_id = $1`)
	check("private", false, false, true)
	status(t, "report what one cannot read", s.write(t, &bob, http.MethodPost, one+"/reports", `{"reason":"spam"}`, nil), http.StatusNotFound)
	set(`UPDATE profiles SET profile_visibility = 'public' WHERE user_id = $1`)
	set(`UPDATE users SET status = 'suspended' WHERE id = $1`)
	check("suspended", false, false, false)
	status(t, "report a suspended author", s.write(t, &bob, http.MethodPost, one+"/reports", `{"reason":"spam"}`, nil), http.StatusNotFound)
}

func TestSetupsAreModeratedExportedAndErased(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob, mod := s.signIn(t, "end-alice", true, 171), s.signIn(t, "end-bob", true, 172), s.moderator(t, "end-mod", 173)
	made := s.publishSetup(t, &alice, map[string]any{"steps": []string{"Étape une"}, "text": "Une règle douteuse. " + strings.Repeat("é", 5000)})
	s.publishSetup(t, &alice, map[string]any{"title": "Une autre façon de faire"})
	one := setupsPath + "/" + made.Id.String()

	status(t, "own", s.write(t, &alice, http.MethodPost, one+"/reports", `{"reason":"spam"}`, nil), http.StatusForbidden)
	status(t, "report", s.write(t, &bob, http.MethodPost, one+"/reports", `{"reason":"dangerous"}`, nil), http.StatusNoContent)
	assertProblem(t, s.write(t, &bob, http.MethodPost, one+"/reports", `{"reason":"spam"}`, nil), http.StatusConflict, "STATE_CONFLICT")
	items := s.queue(t, &mod)
	if len(items) != 1 || items[0].TargetType != "setup" || items[0].State != "visible" || len([]rune(items[0].Text)) != 4000 ||
		!strings.Contains(items[0].Text, "Étape une") || !strings.Contains(items[0].Text, "AGENTS.md\nUne règle douteuse.") {
		t.Fatalf("%+v", items)
	}
	s.decision(t, &mod, items[0], "hide", http.StatusNoContent)
	if got := s.queue(t, &mod); len(got) != 0 {
		t.Fatalf("reports left open: %+v", got)
	}
	status(t, "hidden", s.read(t, &alice, one), http.StatusNotFound)
	status(t, "its author cannot take it out of moderation", s.write(t, &alice, http.MethodDelete, one, "", nil), http.StatusNotFound)
	if got := s.setupTitles(t, &alice, ""); got != "Une autre façon de faire" {
		t.Fatalf("listed: %s", got)
	}

	// Everything the member wrote is in their data, the hidden one too, and nothing of it in somebody else's.
	if got := s.read(t, &alice, "/api/v1/me/export").Body.String(); strings.Count(got, `"kind":"setup"`) != 2 || !strings.Contains(got, "Une règle douteuse.") || !strings.Contains(got, `"status":"removed"`) {
		t.Fatalf("export: %.2000s", got)
	}
	if got := s.read(t, &bob, "/api/v1/me/export").Body.String(); strings.Contains(got, `"kind":"setup"`) || strings.Contains(got, "douteuse") {
		t.Fatalf("export of bob: %s", got)
	}

	status(t, "restore", s.write(t, &mod, http.MethodPost, "/api/v1/moderation/setup/"+made.Id.String()+"/restore", `{"reason":"recours accepté"}`, nil), http.StatusNoContent)
	status(t, "restored", s.read(t, nil, one), http.StatusOK)

	// Gone for everybody as soon as the account closes, and erased with it.
	status(t, "leave", s.write(t, &alice, http.MethodPost, "/api/v1/me/deletion", `{"password":"correct-horse-battery"}`, nil), http.StatusAccepted)
	if got := s.setupTitles(t, &bob, ""); got != "" {
		t.Fatalf("closing: %s", got)
	}
	erasure.Once(t.Context(), repository.New(s.pool), hashName, time.Now().Add(afterTheDelay), slog.New(slog.DiscardHandler))
	var setups, files, quotes int
	if err := s.conn.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM setups), (SELECT count(*) FROM setup_files), (SELECT count(quote) FROM content_reports)`).Scan(&setups, &files, &quotes); err != nil || setups+files+quotes != 0 {
		t.Fatalf("after the erasure: %d setups, %d files, %d copies, %v", setups, files, quotes, err)
	}
}

func TestAMemberKeepsTenSetups(t *testing.T) {
	conn := migratedDB(t.Context(), t)
	if _, err := conn.Exec(t.Context(), fixtureGraph); err != nil {
		t.Fatal(err)
	}
	repo := setupsrepo.New(conn)
	in := domain.NewSetup{AuthorID: uBob, Title: "Une façon de faire", Summary: "Une façon de faire", Professions: []string{"ai"}, Tools: []string{"Aider"},
		Source: domain.SourceGitHub, GitHubURL: "https://github.com/org/repo", Visibility: domain.VisibilityProfile}
	for range 10 {
		if _, err := repo.Create(t.Context(), in, 10); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := repo.Create(t.Context(), in, 10); err != domain.ErrTooMany { //nolint:errorlint // the exact sentinel
		t.Fatalf("eleventh: %v", err)
	}
}

// The database refuses what the service refuses.
func TestSetupConstraints(t *testing.T) {
	conn := migratedDB(t.Context(), t)
	if _, err := conn.Exec(t.Context(), fixtureGraph); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct{ stmt, constraint string }{
		{`UPDATE setups SET title = 'Court'`, "setups_title_ck"},
		{`UPDATE setups SET summary = repeat('a', 181)`, "setups_summary_ck"},
		{`UPDATE setups SET professions = '{}'`, "setups_professions_ck"},
		{`UPDATE setups SET professions = '{ia}'`, "setups_professions_ck"},
		{`UPDATE setups SET professions = '{ai,data,web,mobile}'`, "setups_professions_ck"},
		{`UPDATE setups SET tools = '{}'`, "setups_tools_ck"},
		{`UPDATE setups SET tools = '{a,NULL}'`, "setups_tools_ck"},
		{`UPDATE setups SET tools = '{a,""}'`, "setups_tools_ck"},
		{`UPDATE setups SET tools = '{a,b,c,d,e}'`, "setups_tools_ck"},
		{`UPDATE setups SET tools = ARRAY[repeat('a', 41)]`, "setups_tools_ck"},
		{`UPDATE setups SET steps = ARRAY[repeat('a', 201)]`, "setups_steps_ck"},
		{`UPDATE setups SET steps = '{1,2,3,4,5,6,7,8,9}'`, "setups_steps_ck"},
		{`UPDATE setups SET lesson = ''`, "setups_lesson_ck"},
		{`UPDATE setups SET github_url = 'https://evil.example/a/b'`, "setups_github_url_ck"},
		{`UPDATE setups SET github_url = 'https://github.com/a/b?c=d'`, "setups_github_url_ck"},
		{`UPDATE setups SET source = 'zip'`, "setups_source_ck"},
		{`UPDATE setups SET source = 'github', file_count = 0`, "setups_source_ck"},
		{`UPDATE setups SET source = 'text', file_count = 0, steps = '{un}'`, "setups_source_ck"},
		{`UPDATE setups SET file_count = 301`, "setups_source_ck"},
		{`UPDATE setups SET file_bytes = 2000001`, "setups_file_bytes_ck"},
		{`UPDATE setups SET status = 'draft'`, "setups_status_ck"},
		{`UPDATE setups SET status = 'removed'`, "setups_removed_ck"},
		{`UPDATE setup_files SET path = '../a'`, "setup_files_path_ck"},
		{`UPDATE setup_files SET path = '/a'`, "setup_files_path_ck"},
		{`UPDATE setup_files SET path = 'a//b'`, "setup_files_path_ck"},
		{`UPDATE setup_files SET path = E'a\tb'`, "setup_files_path_ck"},
		{`UPDATE setup_files SET path = E'a\\b'`, "setup_files_path_ck"},
		{`UPDATE setup_files SET kind = 'prompts'`, "setup_files_kind_ck"},
		{`UPDATE setup_files SET position = 301`, "setup_files_position_ck"},
		{`UPDATE setup_files SET content = repeat('a', 200001)`, "setup_files_content_ck"},
		{`INSERT INTO setup_files (setup_id, position, path, kind, content) SELECT setup_id, 2, path, kind, '' FROM setup_files`, "setup_files_path_uq"},
	} {
		if _, err := conn.Exec(t.Context(), tc.stmt); err == nil || !strings.Contains(err.Error(), tc.constraint) {
			t.Errorf("%s: %v", tc.stmt, err)
		}
	}
	if _, err := conn.Exec(t.Context(), `UPDATE setup_files SET path = '.claude/a..b/...md'`); err != nil {
		t.Errorf("a path with dots in its names: %v", err)
	}
}

// A setup its author opened to everybody is read whatever the profile says, signed by the username alone when the reader
// may not open that profile. The others follow the profile as before.
func TestASetupOpenToEverybody(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "vis-alice", true, 161), s.signIn(t, "vis-bob", true, 162)
	exec := func(sql string) {
		t.Helper()
		if _, err := s.conn.Exec(t.Context(), sql, alice.id); err != nil {
			t.Fatal(err)
		}
	}
	exec(`UPDATE profiles SET display_name = 'Alice Traoré', country_code = 'BF', country_visibility = 'public' WHERE user_id = $1`)
	hidden := s.publishSetup(t, &alice, map[string]any{"title": "Celle-ci suit mon profil"})
	open := s.publishSetup(t, &alice, map[string]any{"title": "Celle-ci est pour tous", "visibility": "everyone"})
	if *hidden.Visibility != "profile" || *open.Visibility != "everyone" {
		t.Fatalf("visibility %v %v", *hidden.Visibility, *open.Visibility)
	}
	address := setupsPath + "/" + open.Id.String()

	for profile, unsigned := range map[string][]*member{"private": {nil, &bob}, "members": {nil}} {
		exec(`UPDATE profiles SET profile_visibility = '` + profile + `' WHERE user_id = $1`)
		for _, m := range unsigned {
			if got := s.setupTitles(t, m, "?author=vis-alice"); got != "Celle-ci est pour tous" {
				t.Fatalf("%s: %s", profile, got)
			}
			for _, path := range []string{address, setupsPath} {
				rec := s.read(t, m, path)
				status(t, path, rec, http.StatusOK)
				for _, leak := range []string{alice.id, "Alice Traoré", `"country"`, `"visibility"`, "Celle-ci suit"} {
					if strings.Contains(rec.Body.String(), leak) {
						t.Errorf("%s profile, %s shows %s: %s", profile, path, leak, rec.Body.String())
					}
				}
			}
			author := decodeAs[apigen.Setup](t, s.read(t, m, address)).Author
			if author.Username != "vis-alice" || author.DisplayName != "vis-alice" || author.Private == nil || !*author.Private {
				t.Fatalf("%s: %+v", profile, author)
			}
			// The one that follows the profile answers like an unknown one.
			unknown := assertProblem(t, s.read(t, m, setupsPath+"/019a0000-0000-7000-8000-00000000ffff"), http.StatusNotFound, "NOT_FOUND")
			if p := assertProblem(t, s.read(t, m, setupsPath+"/"+hidden.Id.String()), http.StatusNotFound, "NOT_FOUND"); p["detail"] != unknown["detail"] {
				t.Fatalf("%v, want %v", p["detail"], unknown["detail"])
			}
		}
	}
	// Its author sees it signed, with the choice; so does whoever may open the profile, without the choice.
	exec(`UPDATE profiles SET profile_visibility = 'private' WHERE user_id = $1`)
	if own := decodeAs[apigen.Setup](t, s.read(t, &alice, address)); own.Author.DisplayName != "Alice Traoré" || own.Author.Private != nil || *own.Visibility != "everyone" {
		t.Fatalf("own %+v", own)
	}
	exec(`UPDATE profiles SET profile_visibility = 'public' WHERE user_id = $1`)
	if seen := decodeAs[apigen.Setup](t, s.read(t, nil, address)); seen.Author.Id.String() != alice.id || seen.Author.Private != nil || seen.Visibility != nil {
		t.Fatalf("public profile %+v", seen)
	}

	// The choice changes alone, and a member reports what they can read.
	exec(`UPDATE profiles SET profile_visibility = 'private' WHERE user_id = $1`)
	report := `{"reason":"spam"}`
	status(t, "report a hidden one", s.write(t, &bob, http.MethodPost, setupsPath+"/"+hidden.Id.String()+"/reports", report, nil), http.StatusNotFound)
	status(t, "report an open one", s.write(t, &bob, http.MethodPost, address+"/reports", report, nil), http.StatusNoContent)
	status(t, "unknown choice", s.write(t, &alice, http.MethodPatch, address, `{"visibility":"friends"}`, nil), http.StatusUnprocessableEntity)
	rec := s.write(t, &alice, http.MethodPatch, address, `{"visibility":"profile"}`, nil)
	status(t, "back to the profile", rec, http.StatusOK)
	if got := decodeAs[apigen.Setup](t, rec); *got.Visibility != "profile" || got.Title != open.Title {
		t.Fatalf("%+v", got)
	}
	status(t, "hidden again", s.read(t, &bob, address), http.StatusNotFound)
	status(t, "open again", s.write(t, &alice, http.MethodPatch, address, `{"visibility":"everyone"}`, nil), http.StatusOK)
	if rec := s.read(t, &alice, "/api/v1/me/export"); !strings.Contains(rec.Body.String(), "everyone") {
		t.Fatalf("the export leaves the choice out: %s", rec.Body.String())
	}

	// No choice survives the account.
	for account, change := range map[string]string{"suspended": `status = 'suspended', erase_after = NULL`, "closing": `status = 'closing', erase_after = now()`} {
		exec(`UPDATE users SET ` + change + ` WHERE id = $1`)
		if got := s.setupTitles(t, &bob, ""); got != "" {
			t.Errorf("%s: %s", account, got)
		}
		status(t, account, s.read(t, nil, address), http.StatusNotFound)
	}
}

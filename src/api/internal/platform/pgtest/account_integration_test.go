//go:build integration

package pgtest

import (
	"context"
	"fmt"
	"log/slog"
	"maps"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/Y4NN777/Tiseo/src/api/internal/identity/erasure"
	"github.com/Y4NN777/Tiseo/src/api/internal/identity/repository"
	"github.com/Y4NN777/Tiseo/src/api/internal/identity/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
)

// Deleting an account and downloading its data (ADR-0019), on a migrated database.

const afterTheDelay = 15 * 24 * time.Hour

// hashName is the reservation hash of the stack: its service is built with the same secret.
var hashName = service.UsernameHasher(s2Secret)

func (s *s2Stack) signUpAs(t *testing.T, email, username string, network int) *httptest.ResponseRecorder {
	t.Helper()
	return s.write(t, nil, http.MethodPost, "/api/v1/auth/sign-up",
		`{"email":"`+email+`","password":"correct-horse-battery","username":"`+username+`"}`, map[string]string{"X-Forwarded-For": fmt.Sprintf("198.51.%d.9", network)})
}

// holders counts the accounts that have this username.
func (s *s2Stack) holders(t *testing.T, username string) (n int) {
	t.Helper()
	if err := s.conn.QueryRow(t.Context(), `SELECT count(*) FROM profiles WHERE username = $1`, username).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// The username of an erased account stays out of reach for a year, and nobody can tell it from a taken one.
func TestErasedUsernameStaysReservedForAYear(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	repo := repository.New(s.pool)
	one, two := s.signIn(t, "gone-one", true, 107), s.signIn(t, "gone-two", true, 108)
	s.signIn(t, "still-here", true, 109)
	if _, err := s.conn.Exec(t.Context(), `UPDATE users SET status = 'closing', erase_after = now() WHERE id IN ($1, $2)`, one.id, two.id); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup // two processes, two accounts due at the same time
	for range 2 {
		wg.Go(func() { erasure.Once(t.Context(), repo, hashName, time.Now(), slog.New(slog.DiscardHandler)) })
	}
	wg.Wait()
	var rows, plain int
	if err := s.conn.QueryRow(t.Context(), `SELECT count(*), count(*) FILTER (WHERE r::text ILIKE '%gone%' OR expires_at NOT BETWEEN now() + interval '364 days' AND now() + interval '367 days') FROM username_reservations r`).Scan(&rows, &plain); err != nil || rows != 2 || plain != 0 {
		t.Fatalf("%d reservations, %d readable or with another end, %v; want 2 and 0", rows, plain, err)
	}

	taken := s.signUpAs(t, "new-a@example.com", "still-here", 110)
	for i, name := range []string{"gone-one", "gone-two"} {
		reserved := s.signUpAs(t, fmt.Sprintf("new-%d@example.com", i), name, 111+i)
		if reserved.Code != taken.Code || reserved.Body.String() != taken.Body.String() || s.holders(t, name) != 0 {
			t.Fatalf("%s: %d %s, a taken name answers %d %s, %d holders", name, reserved.Code, reserved.Body.String(), taken.Code, taken.Body.String(), s.holders(t, name))
		}
	}

	// A year later the name is free, even though no job has removed the reservation.
	if _, err := s.conn.Exec(t.Context(), `UPDATE username_reservations SET expires_at = now() - interval '1 second'`); err != nil {
		t.Fatal(err)
	}
	status(t, "after the year", s.signUpAs(t, "new-c@example.com", "gone-one", 113), http.StatusAccepted)
	if s.holders(t, "gone-one") != 1 {
		t.Fatal("the name is still refused after the year")
	}
	erasure.Once(t.Context(), repo, hashName, time.Now(), slog.New(slog.DiscardHandler))
	if err := s.conn.QueryRow(t.Context(), `SELECT count(*) FROM username_reservations`).Scan(&rows); err != nil || rows != 0 {
		t.Fatalf("%d old reservations left, %v", rows, err)
	}
}

func (s *s2Stack) accountStatus(t *testing.T, id string) string {
	t.Helper()
	var status string
	if err := s.conn.QueryRow(t.Context(), `SELECT status FROM users WHERE id = $1`, id).Scan(&status); err != nil {
		t.Fatal(err)
	}
	return status
}

func TestAccountDeletionFromTheRequestToTheErasure(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice := s.signIn(t, "leaver-alice", true, 101)
	bob := s.signIn(t, "leaver-bob", true, 102)
	repo := repository.New(s.pool)
	project := s.createProject(t, &alice, "https://github.com/alice/shared", "public")
	need := s.need(t, &alice, project)
	application := decodeAs[apigen.Application](t, s.apply(t, &bob, need, nil))
	status(t, "accept", s.decide(t, &alice, application.Id.String(), "accepted"), http.StatusOK)
	open := s.channels(t, &alice, project)["announcements"]
	status(t, "post", s.post(t, &alice, open, "Bienvenue"), http.StatusCreated)
	pages := []string{"/api/v1/projects/" + project.Id.String(), "/api/v1/projects/" + project.Id.String() + "/members", "/api/v1/channels/" + open.Id.String() + "/messages"}
	signIn := func(path string) *httptest.ResponseRecorder {
		return s.write(t, nil, http.MethodPost, path, `{"email":"leaver-alice@example.com","password":"correct-horse-battery"}`, map[string]string{"X-Forwarded-For": "198.51.103.9"})
	}

	// Refusals change nothing.
	status(t, "anonymous", s.write(t, nil, http.MethodPost, "/api/v1/me/deletion", `{"password":"correct-horse-battery"}`, nil), http.StatusUnauthorized)
	status(t, "wrong password", s.write(t, &alice, http.MethodPost, "/api/v1/me/deletion", `{"password":"wrong"}`, nil), http.StatusUnprocessableEntity)
	status(t, "no CSRF token", s.write(t, &alice, http.MethodPost, "/api/v1/me/deletion", `{"password":"correct-horse-battery"}`, map[string]string{"X-CSRF-Token": "x"}), http.StatusForbidden)
	if got := s.accountStatus(t, alice.id); got != "active" {
		t.Fatalf("status %s after the refusals", got)
	}

	hidden := func(when string) {
		t.Helper()
		for _, path := range pages {
			rec := s.read(t, &bob, path)
			if rec.Code != http.StatusOK || strings.Contains(rec.Body.String(), "leaver-alice") || strings.Contains(rec.Body.String(), alice.id) ||
				!strings.Contains(rec.Body.String(), `"deleted":true`) || !strings.Contains(rec.Body.String(), "Membre supprimé") {
				t.Fatalf("%s, %s: %d %s", when, path, rec.Code, rec.Body.String())
			}
		}
		status(t, when+": profile", s.read(t, &bob, "/api/v1/profiles/leaver-alice"), http.StatusNotFound)
	}
	request := func() {
		t.Helper()
		status(t, "request", s.write(t, &alice, http.MethodPost, "/api/v1/me/deletion", `{"password":"correct-horse-battery"}`, nil), http.StatusAccepted)
		status(t, "the session has ended", s.read(t, &alice, "/api/v1/me"), http.StatusUnauthorized)
	}
	request()
	hidden("closing")
	assertProblem(t, signIn("/api/v1/auth/sign-in"), http.StatusForbidden, "ACCOUNT_CLOSING")
	if done, err := repo.EraseAccount(t.Context(), alice.id, hashName("leaver-alice"), time.Now()); done || err != nil || s.accountStatus(t, alice.id) != "closing" {
		t.Fatalf("erased before the date: %t %v", done, err)
	}

	// Cancelling brings everything back.
	status(t, "cancel", signIn("/api/v1/auth/deletion/cancel"), http.StatusNoContent)
	status(t, "profile is back", s.read(t, &bob, "/api/v1/profiles/leaver-alice"), http.StatusOK)
	assertProblem(t, signIn("/api/v1/auth/deletion/cancel"), http.StatusUnauthorized, "INVALID_CREDENTIALS")
	if done, err := repo.EraseAccount(t.Context(), alice.id, hashName("leaver-alice"), time.Now().Add(afterTheDelay)); done || err != nil {
		t.Fatalf("an active account was erased: %t %v", done, err)
	}

	// Asking again, and this time the delay runs out. A second pass finds nothing.
	rec := signIn("/api/v1/auth/sign-in")
	status(t, "sign in again", rec, http.StatusOK)
	alice.csrf = decodeAs[apigen.SessionState](t, rec).CsrfToken
	for _, c := range rec.Result().Cookies() {
		if c.Name == "tiseo_session" {
			alice.session = c
		}
	}
	request()
	for range 2 {
		erasure.Once(t.Context(), repo, hashName, time.Now().Add(afterTheDelay), slog.New(slog.DiscardHandler))
	}
	if got := s.accountStatus(t, alice.id); got != "deleted" {
		t.Fatalf("status %s after the delay", got)
	}
	hidden("erased")
	for _, path := range []string{"/api/v1/auth/sign-in", "/api/v1/auth/deletion/cancel"} {
		assertProblem(t, signIn(path), http.StatusUnauthorized, "INVALID_CREDENTIALS")
	}
	var erasures, openNeeds int
	if err := s.conn.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM audit_log WHERE action = 'account.erased' AND target_id = $1),
		(SELECT count(*) FROM contribution_needs WHERE project_id = $2 AND status = 'open')`, alice.id, project.Id.String()).Scan(&erasures, &openNeeds); err != nil || erasures != 1 || openNeeds != 0 {
		t.Fatalf("%d erasures recorded, %d open needs, %v", erasures, openNeeds, err)
	}
	// The address is free again, the username is not.
	status(t, "sign up with the freed address", s.signUpAs(t, "leaver-alice@example.com", "leaver-alice-two", 104), http.StatusAccepted)
	if got := s.holders(t, "leaver-alice-two"); got != 1 {
		t.Fatalf("%d accounts with the freed address", got)
	}
}

func TestExportHoldsOnlyTheCallersData(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice := s.signIn(t, "export-alice", true, 105)
	bob := s.signIn(t, "export-bob", true, 106)
	project := s.createProject(t, &alice, "https://github.com/alice/export", "private")
	s.need(t, &alice, project)
	status(t, "post", s.post(t, &alice, s.channels(t, &alice, project)["discussion"], "Message d Alice"), http.StatusCreated)
	bobs := s.need(t, &bob, s.createProject(t, &bob, "https://github.com/bob/export", "public"))
	status(t, "apply", s.apply(t, &alice, bobs, nil), http.StatusCreated)

	status(t, "anonymous", s.read(t, nil, "/api/v1/me/export"), http.StatusUnauthorized)
	rec := s.read(t, &alice, "/api/v1/me/export")
	body := rec.Body.String()
	status(t, "export", rec, http.StatusOK)
	out := decodeAs[apigen.AccountExport](t, rec)
	var got []string
	for _, e := range out.Entries {
		got = append(got, string(e.Kind))
	}
	slices.Sort(got)
	if want := []string{"application", "contribution_need", "message", "project"}; !slices.Equal(got, want) || !out.Complete || string(out.Account.Email) != "export-alice@example.com" {
		t.Fatalf("entries %v, want %v: %s", got, want, body)
	}
	for _, leak := range []string{"export-bob", bob.id, "argon2", "token", "198.51."} {
		if strings.Contains(body, leak) {
			t.Errorf("the export holds %q", leak)
		}
	}
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Errorf("Cache-Control %q", rec.Header().Get("Cache-Control"))
	}
	status(t, "second", s.read(t, &alice, "/api/v1/me/export"), http.StatusOK)
	status(t, "third", s.read(t, &alice, "/api/v1/me/export"), http.StatusOK)
	status(t, "past the limit", s.read(t, &alice, "/api/v1/me/export"), http.StatusTooManyRequests)
}

// textColumns decides, for every column that can hold text in the users table and in each table that points at a user,
// what an erasure does with it. A new column that is not in this list fails the test: whoever adds it says here whether
// it is personal, and erases it in db/queries/account.sql when it is.
var textColumns = map[string]string{
	"users.email": "erased", "users.role": "fixed list", "users.status": "fixed list", "users.provenance": "fixed list",
	"username_reservations.name_hash": "keyed hash of the freed username, one year",
	"user_credentials.password_hash":  "erased",
	"profiles.username":               "erased", "profiles.display_name": "erased", "profiles.intent": "erased", "profiles.country_code": "erased",
	"profiles.languages": "erased", "profiles.github_username": "erased", "profiles.portfolio_url": "erased",
	"profiles.bio": "erased", "profiles.bio_language": "erased",
	"profiles.country_visibility": "fixed list", "profiles.languages_visibility": "fixed list", "profiles.skills_visibility": "fixed list",
	"profiles.github_visibility": "fixed list", "profiles.bio_visibility": "fixed list", "profiles.open_to_collab_visibility": "fixed list",
	"profiles.profile_visibility": "fixed list", "profiles.portfolio_visibility": "fixed list",
	"sessions.token_hash": "erased", "sessions.csrf_token_hash": "erased", "sessions.revoked_reason": "erased",
	"sessions.ip_prefix": "erased", "sessions.user_agent_summary": "erased",
	"email_verifications.email": "erased", "email_verifications.token_hash": "erased", "password_resets.token_hash": "erased",
	"idempotency_keys.idempotency_key": "erased", "idempotency_keys.method": "erased", "idempotency_keys.route": "erased",
	"idempotency_keys.request_hash": "erased", "idempotency_keys.state": "erased", "idempotency_keys.response_body": "erased",
	"applications.message": "erased", "applications.language": "fixed list", "applications.status": "fixed list",
	"error_reports.message": "erased", "error_reports.kind": "fixed list", "error_reports.status": "fixed list",

	"questions.title": "published", "questions.body_md": "published", "questions.language": "fixed list", "questions.snippet": "published",
	"questions.snippet_language": "published", "questions.environment": "published", "questions.country_code": "published",
	"questions.status": "fixed list", "questions.provenance": "fixed list",
	"answers.body_md": "published", "answers.language": "fixed list", "answers.status": "fixed list", "answers.provenance": "fixed list",
	"notifications.kind": "fixed list", "notification_mutes.kind": "fixed list",
	"votes.target_type":    "fixed list",
	"learn_articles.title": "published, drafts emptied", "learn_articles.summary": "published, drafts emptied", "learn_articles.body_md": "published, drafts emptied",
	"learn_articles.kind": "fixed list", "learn_articles.language": "fixed list", "learn_articles.level": "fixed list",
	"learn_articles.topic_code": "fixed list", "learn_articles.status": "fixed list", "learn_articles.provenance": "fixed list", "learn_articles.cover_family": "published, drafts emptied",
	"training_series.title": "published", "training_series.summary": "published", "training_series.origin": "fixed list",
	"training_series.language": "fixed list", "training_series.level": "fixed list", "training_series.topic_code": "fixed list",
	"training_series.status": "fixed list", "training_series.provenance": "fixed list",
	"projects.name": "kept with the project", "projects.summary": "kept with the project", "projects.description_md": "kept with the project",
	"projects.github_url": "kept with the project", "projects.license_spdx": "kept with the project", "projects.country_code": "kept with the project",
	"projects.language": "fixed list", "projects.stage": "fixed list", "projects.visibility": "fixed list", "projects.status": "fixed list", "projects.provenance": "fixed list", "projects.cover_family": "kept with the project",
	"contribution_needs.title": "kept with the project", "contribution_needs.description_md": "kept with the project",
	"contribution_needs.language": "fixed list", "contribution_needs.level": "fixed list", "contribution_needs.time_commitment": "fixed list", "contribution_needs.status": "fixed list",
	"project_channels.name": "kept with the project", "project_channels.kind": "fixed list", "project_channels.audience": "fixed list",
	"channel_messages.body_md":    "kept with the project, those hidden by a moderator emptied",
	"content_reports.target_type": "fixed list", "content_reports.reason": "fixed list", "content_reports.status": "fixed list",
	"content_reports.comment": "erased with the reporter", "content_reports.quote": "erased with the author",

	"shared_readings.url": "published, hidden ones deleted", "shared_readings.title": "published, hidden ones deleted",
	"shared_readings.reason": "published, hidden ones deleted", "shared_readings.language": "fixed list",
	"shared_readings.theme": "fixed list", "shared_readings.status": "fixed list",

	"setups.title": "deleted", "setups.summary": "deleted", "setups.professions": "deleted", "setups.tools": "deleted", "setups.steps": "deleted",
	"setups.lesson": "deleted", "setups.source": "deleted", "setups.github_url": "deleted", "setups.status": "deleted", "setups.cover_family": "deleted", "setups.visibility": "deleted", // and their files with them

	"tags.slug": "shared vocabulary", "tags.label": "shared vocabulary", "tags.status": "fixed list", "tags.provenance": "fixed list",
	"content_relations.source_type": "fixed list", "content_relations.relation_kind": "fixed list", "content_relations.target_type": "fixed list", "content_relations.status": "fixed list",
	"audit_log.actor_role": "fixed list", "audit_log.action": "fixed list", "audit_log.target_type": "fixed list", "audit_log.outcome": "fixed list",
	"audit_log.reason": "moderation record (DATABASE_DESIGN 1.1)", "audit_log.request_id": "moderation record", "audit_log.details": "moderation record",
}

// catalogueTables point at a user only to say who entered or checked a public listing; their texts describe the
// listing, never the person.
var catalogueTables = []string{"providers", "resources", "resource_sources"}

func TestEveryTextColumnHasAnErasureDecision(t *testing.T) {
	ctx := t.Context()
	conn := migratedDB(ctx, t)
	rows, err := conn.Query(ctx, `
		SELECT c.table_name || '.' || c.column_name
		FROM information_schema.columns c
		WHERE c.table_schema = 'public' AND c.is_generated = 'NEVER' AND NOT c.table_name = ANY ($1)
		  AND c.data_type IN ('text','character varying','character','bytea','json','jsonb','cidr','inet','ARRAY','USER-DEFINED')
		  AND (c.table_name IN ('users', 'username_reservations') OR c.table_name IN (
		       SELECT conrelid::regclass::text FROM pg_constraint WHERE contype = 'f' AND confrelid = 'public.users'::regclass))
		ORDER BY 1`, catalogueTables)
	if err != nil {
		t.Fatal(err)
	}
	found, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range found {
		if textColumns[c] == "" {
			t.Errorf("%s has no decision: is it personal? Erase it in db/queries/account.sql if so, and add it to textColumns", c)
		}
	}
	for _, c := range slices.Sorted(maps.Keys(textColumns)) {
		if !slices.Contains(found, c) {
			t.Errorf("%s is in textColumns but not in the database", c)
		}
	}
}

// Every personal column is filled with a marker, then the account is erased: no row of any table holds a marker any
// more, and what other people rely on is still there.
func TestErasureLeavesNoPersonalValue(t *testing.T) {
	ctx := t.Context()
	conn := migratedDB(ctx, t)
	const who, other = "00000000-0000-7000-8000-00000000d001", "00000000-0000-7000-8000-00000000d002"
	hash := `decode(repeat('%', 32), 'hex')`
	exec := func(sql string) {
		t.Helper()
		if _, err := conn.Exec(ctx, sql); err != nil {
			t.Fatalf("%v\n%s", err, sql)
		}
	}
	exec(`INSERT INTO users (id, email, email_verified_at, role, status, erase_after) VALUES
		('` + who + `', 'zzmark@example.org', now(), 'moderator', 'closing', now()), ('` + other + `', 'other@example.org', now(), 'member', 'active', NULL)`)
	exec(`INSERT INTO user_credentials (user_id, password_hash) VALUES ('` + who + `', '$argon2id$zzmark')`)
	exec(`INSERT INTO profiles (user_id, username, display_name, intent, country_code, languages, github_username, portfolio_url, bio, bio_language, open_to_collab, github_visibility) VALUES
		('` + who + `', 'zzmark-name', 'ZZMARK Name', 'help', 'BF', '{fr}', 'ZZmark-gh', 'https://zzmark.example.org', 'zzmark bio', 'fr', true, 'public'),
		('` + other + `', 'other', 'Other', NULL, NULL, '{}', NULL, NULL, NULL, NULL, false, 'private')`)
	exec(`INSERT INTO sessions (user_id, token_hash, csrf_token_hash, idle_expires_at, absolute_expires_at, ip_prefix, user_agent_summary) VALUES
		('` + who + `', ` + strings.ReplaceAll(hash, "%", "0a") + `, ` + strings.ReplaceAll(hash, "%", "0b") + `, now() + interval '1 hour', now() + interval '1 day', '192.0.2.0/24', 'zzmark browser')`)
	exec(`INSERT INTO email_verifications (user_id, email, token_hash, expires_at) VALUES ('` + who + `', 'zzmark@example.org', ` + strings.ReplaceAll(hash, "%", "0c") + `, now() + interval '1 hour')`)
	exec(`INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ('` + who + `', ` + strings.ReplaceAll(hash, "%", "0d") + `, now() + interval '1 hour')`)
	exec(`INSERT INTO idempotency_keys (user_id, idempotency_key, method, route, request_hash, state, response_status, response_body, completed_at, expires_at) VALUES
		('` + who + `', 'zzmark-key', 'POST', '/x', ` + strings.ReplaceAll(hash, "%", "0e") + `, 'completed', 201, '{"name":"zzmark"}', now(), now() + interval '1 day')`)
	exec(`INSERT INTO tags (id, slug, label, status, provenance) VALUES ('00000000-0000-7000-8000-00000000d0a1', 'go-erasure', 'Go', 'active', 'live')`)
	exec(`INSERT INTO user_skills (user_id, tag_id) VALUES ('` + who + `', '00000000-0000-7000-8000-00000000d0a1')`)

	// Four projects: one that Other joined, one alone, one private, and one of Other that the person joined.
	const shared, alone, private, others = "00000000-0000-7000-8000-00000000d011", "00000000-0000-7000-8000-00000000d012", "00000000-0000-7000-8000-00000000d013", "00000000-0000-7000-8000-00000000d014"
	exec(`INSERT INTO projects (id, owner_id, name, summary, description_md, language, github_url, stage, visibility, license_spdx, country_code) VALUES
		('` + shared + `', '` + who + `', 'Shared', 'Shared', 'Shared text', 'fr', 'https://github.com/org/shared', 'active', 'public', 'MIT', 'BF'),
		('` + alone + `', '` + who + `', 'zzmark alone', 'zzmark', 'zzmark', 'fr', 'https://github.com/zzmark/alone', 'active', 'public', 'MIT', 'BF'),
		('` + private + `', '` + who + `', 'zzmark private', 'zzmark', 'zzmark', 'fr', 'https://github.com/zzmark/private', 'active', 'private', NULL, NULL),
		('` + others + `', '` + other + `', 'Others', 'Others', NULL, 'fr', 'https://github.com/org/others', 'active', 'public', NULL, NULL)`)
	exec(`INSERT INTO contribution_needs (id, project_id, title, description_md, language, created_by) VALUES
		('00000000-0000-7000-8000-00000000d021', '` + shared + `', 'Shared need', 'Shared need', 'fr', '` + who + `'),
		('00000000-0000-7000-8000-00000000d022', '` + alone + `', 'zzmark need', 'zzmark need', 'fr', '` + who + `'),
		('00000000-0000-7000-8000-00000000d024', '` + others + `', 'Need', 'Need', 'fr', '` + other + `')`)
	exec(`INSERT INTO project_members (project_id, user_id) VALUES ('` + shared + `', '` + other + `'), ('` + private + `', '` + other + `'), ('` + others + `', '` + who + `')`)
	exec(`INSERT INTO project_maintainers (project_id, user_id, added_by) VALUES ('` + others + `', '` + who + `', '` + other + `')`)
	exec(`INSERT INTO applications (contribution_need_id, user_id, message, language) VALUES ('00000000-0000-7000-8000-00000000d024', '` + who + `', 'zzmark message', 'fr')`)
	exec(`INSERT INTO project_channels (id, project_id, kind, name, created_by) VALUES
		('00000000-0000-7000-8000-00000000d031', '` + shared + `', 'custom', 'Design', '` + who + `'), ('00000000-0000-7000-8000-00000000d033', '` + private + `', 'custom', 'zzmark channel', '` + who + `')`)
	exec(`INSERT INTO channel_messages (channel_id, author_id, body_md) VALUES
		('00000000-0000-7000-8000-00000000d031', '` + who + `', 'Kept message'), ('00000000-0000-7000-8000-00000000d031', '` + other + `', 'Reply of Other'),
		('00000000-0000-7000-8000-00000000d033', '` + who + `', 'zzmark secret'), ('00000000-0000-7000-8000-00000000d033', '` + other + `', 'Words of Other')`)
	exec(`INSERT INTO questions (id, author_id, title, body_md, language) VALUES ('00000000-0000-7000-8000-00000000d041', '` + who + `', 'Kept question', 'Kept question', 'fr')`)
	exec(`INSERT INTO answers (question_id, author_id, body_md, language) VALUES ('00000000-0000-7000-8000-00000000d041', '` + who + `', 'Kept answer', 'fr')`)
	exec(`INSERT INTO learn_articles (author_id, kind, title, summary, body_md, language, level, status, published_at) VALUES
		('` + who + `', 'article', 'Kept article', NULL, 'Kept article', 'fr', 'beginner', 'published', now()),
		('` + who + `', 'article', 'zzmark draft', 'zzmark', 'zzmark', 'fr', 'beginner', 'draft', NULL),
		('` + who + `', 'article', 'zzmark archived', 'zzmark', 'zzmark', 'fr', 'beginner', 'archived', now())`)
	exec(`INSERT INTO learn_articles (author_id, kind, title, summary, body_md, language, level, status, removed_at) VALUES
		('` + who + `', 'article', 'zzmark taken back', 'zzmark', 'zzmark', 'fr', 'beginner', 'removed', now())`)
	exec(`INSERT INTO providers (id, slug, name, created_by) SELECT '00000000-0000-7000-8000-00000000d051', 'prov', 'Prov', '` + other + `'`)
	exec(`INSERT INTO resources (id, provider_id, slug, name, summary, summary_language, type, category_code, created_by) SELECT '00000000-0000-7000-8000-00000000d052', '00000000-0000-7000-8000-00000000d051', 'res', 'Res', 'Res', 'fr', 'api', (SELECT min(code) FROM resource_categories), '` + other + `'`)
	exec(`INSERT INTO error_reports (resource_id, reporter_id, kind, message) VALUES ('00000000-0000-7000-8000-00000000d052', '` + who + `', 'other', 'zzmark report')`)

	exec(`INSERT INTO channel_messages (channel_id, author_id, body_md, hidden_at) VALUES ('00000000-0000-7000-8000-00000000d031', '` + who + `', 'zzmark hidden', now())`)
	exec(`INSERT INTO content_reports (target_type, target_id, author_id, reporter_id, reason, comment, quote) VALUES
		('message', '00000000-0000-7000-8000-00000000d061', '` + who + `', '` + other + `', 'spam', 'Comment of Other', 'zzmark copy'),
		('message', '00000000-0000-7000-8000-00000000d062', '` + other + `', '` + who + `', 'spam', 'zzmark comment', 'Copy of Other')`)
	exec(`INSERT INTO shared_readings (member_id, url, title, reason, language, theme, status, removed_at) VALUES
		('` + who + `', 'https://blog.example/kept', 'Kept reading', 'Kept reason, long enough', 'fr', 'data', 'published', NULL),
		('` + who + `', 'https://blog.example/zzmark', 'zzmark reading', 'zzmark reason, long enough', 'fr', 'data', 'removed', now())`)
	exec(`INSERT INTO setups (id, author_id, title, summary, professions, tools, source, file_count, file_bytes, status, removed_at) VALUES
		('00000000-0000-7000-8000-00000000d071', '` + who + `', 'zzmark published', 'zzmark published', '{web}', '{Cursor}', 'files', 1, 6, 'published', NULL),
		('00000000-0000-7000-8000-00000000d072', '` + who + `', 'zzmark hidden setup', 'zzmark hidden setup', '{web}', '{Cursor}', 'files', 1, 6, 'removed', now())`)
	exec(`INSERT INTO setup_files (setup_id, position, path, kind, content) VALUES
		('00000000-0000-7000-8000-00000000d071', 1, 'AGENTS.md', 'rules', 'zzmark'), ('00000000-0000-7000-8000-00000000d072', 1, 'AGENTS.md', 'rules', 'zzmark')`)

	exec(`INSERT INTO follows (follower_id, project_id, person_id) VALUES
		('` + who + `', '` + others + `', NULL), ('` + who + `', NULL, '` + other + `'), ('` + other + `', NULL, '` + who + `'),
		('` + other + `', '` + alone + `', NULL), ('` + other + `', '` + shared + `', NULL)`)
	exec(`INSERT INTO notifications (user_id, kind, place_id) VALUES ('` + who + `', 'followed_need', '` + others + `'), ('` + other + `', 'project_message', '00000000-0000-7000-8000-00000000d031')`)
	exec(`INSERT INTO notification_mutes (user_id, kind) VALUES ('` + who + `', 'answer'), ('` + other + `', 'answer')`)

	// tablesWith names the tables where some row still holds the marker, whatever the column.
	tablesWith := func(marker string) []string {
		t.Helper()
		rows, err := conn.Query(ctx, `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1`)
		if err != nil {
			t.Fatal(err)
		}
		tables, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			t.Fatal(err)
		}
		var out []string
		for _, table := range tables {
			var n int
			if err := conn.QueryRow(ctx, `SELECT count(*) FROM `+pgx.Identifier{table}.Sanitize()+` x WHERE x::text ILIKE '%' || $1 || '%'`, marker).Scan(&n); err != nil {
				t.Fatal(err)
			}
			if n > 0 {
				out = append(out, table)
			}
		}
		return out
	}
	if before := tablesWith("zzmark"); len(before) < 15 {
		t.Fatalf("the fixture marks only %v", before)
	}

	repo := repository.New(conn)
	for i, want := range []bool{true, false} { // the second run finds nothing to do
		if done, err := repo.EraseAccount(ctx, who, hashName("zzmark-name"), time.Now().Add(time.Minute)); err != nil || done != want {
			t.Fatalf("run %d: erased %t, %v", i+1, done, err)
		}
	}

	// The one place left is the opt-out list, which keeps the login so that it never comes back as an external entry.
	if after := tablesWith("zzmark"); !slices.Equal(after, []string{"github_developer_optouts"}) {
		t.Fatalf("a personal value survives in %v", after)
	}
	for _, kept := range []string{"Kept question", "Kept answer", "Kept article", "Kept reading", "Kept message", "Reply of Other", "Words of Other", "Comment of Other", "Copy of Other", "Shared text", "Shared need"} {
		if len(tablesWith(kept)) == 0 {
			t.Errorf("%q is gone", kept)
		}
	}
	var summary string
	if err := conn.QueryRow(ctx, `SELECT concat_ws(' ', u.status, u.role, u.email = 'deleted-' || u.id || '@invalid', p.username ~ '^deleted-[0-9a-f]{8}$', p.display_name, p.profile_visibility, p.languages,
			(SELECT string_agg(status, ',' ORDER BY id) FROM projects WHERE owner_id = u.id),
			(SELECT string_agg(status, ',' ORDER BY id) FROM contribution_needs WHERE created_by = u.id),
			(SELECT status FROM applications WHERE user_id = u.id),
			(SELECT count(*) FROM project_members WHERE user_id = u.id) + (SELECT count(*) FROM project_maintainers WHERE user_id = u.id) + (SELECT count(*) FROM user_skills WHERE user_id = u.id)
			  + (SELECT count(*) FROM sessions WHERE user_id = u.id) + (SELECT count(*) FROM user_credentials WHERE user_id = u.id))
		FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`, who).Scan(&summary); err != nil {
		t.Fatal(err)
	}
	if want := "deleted member t t Membre supprimé private {} published,removed,removed closed,closed withdrawn 0"; summary != want {
		t.Fatalf("after the erasure\n got %s\nwant %s", summary, want)
	}
	// Only what Other follows and still exists is left.
	var left string
	if err := conn.QueryRow(ctx, `SELECT string_agg(concat_ws(' ', follower_id, project_id, person_id), ',') FROM follows`).Scan(&left); err != nil || left != other+" "+shared {
		t.Fatalf("follows left: %s, %v", left, err)
	}
	if err := conn.QueryRow(ctx, `SELECT concat_ws(' ', (SELECT string_agg(user_id::text, ',') FROM notifications), (SELECT string_agg(user_id::text, ',') FROM notification_mutes))`).Scan(&left); err != nil || left != other+" "+other {
		t.Fatalf("notifications left: %s, %v", left, err)
	}
	// Other is untouched.
	if rows, err := dbgen.New(conn).ExportEntries(context.Background(), dbgen.ExportEntriesParams{ID: rowID(t, conn, other), RowLimit: 50}); err != nil || len(rows) != 10 {
		t.Fatalf("%d entries left to Other, %v; want 1 project, 1 need, 2 memberships, 2 messages, 1 report, 1 follow, 1 notification and 1 setting", len(rows), err)
	}
}

func rowID(t *testing.T, conn *pgx.Conn, id string) (out pgtype.UUID) {
	t.Helper()
	if err := conn.QueryRow(t.Context(), `SELECT $1::uuid`, id).Scan(&out); err != nil {
		t.Fatal(err)
	}
	return out
}

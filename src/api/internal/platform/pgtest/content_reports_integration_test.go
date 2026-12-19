//go:build integration

package pgtest

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/identity/erasure"
	"github.com/Y4NN777/Tiseo/src/api/internal/identity/repository"
	moderationdomain "github.com/Y4NN777/Tiseo/src/api/internal/moderation/domain"
	moderationrepo "github.com/Y4NN777/Tiseo/src/api/internal/moderation/repository"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
)

// Reports on member content (ADR-0021), through the router, on a migrated database.

const queuePath = "/api/v1/moderation/content-reports"

func (s *s2Stack) moderator(t *testing.T, name string, ip int) member {
	t.Helper()
	m := s.signIn(t, name, true, ip)
	if _, err := s.conn.Exec(t.Context(), `UPDATE users SET role = 'moderator' WHERE id = $1`, m.id); err != nil {
		t.Fatal(err)
	}
	return m
}

func (s *s2Stack) queue(t *testing.T, m *member) []apigen.ReportedItem {
	t.Helper()
	rec := s.read(t, m, queuePath)
	status(t, "queue", rec, http.StatusOK)
	return decodeAs[apigen.ContentReportQueue](t, rec).Items
}

func (s *s2Stack) decision(t *testing.T, m *member, item apigen.ReportedItem, decision string, want int) {
	t.Helper()
	rec := s.write(t, m, http.MethodPost, queuePath+"/"+item.ReportId.String()+"/decision", `{"decision":"`+decision+`","reason":"motif écrit"}`, nil)
	status(t, decision, rec, want)
}

func TestAModeratorReadsOnlyTheReportedMessage(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob, carol := s.signIn(t, "rep-alice", true, 211), s.signIn(t, "rep-bob", true, 212), s.signIn(t, "rep-carol", true, 213)
	mod := s.moderator(t, "rep-mod", 214)
	p := s.createProject(t, &alice, "https://github.com/alice/reports", "public")
	n := s.need(t, &alice, p)
	for _, m := range []*member{&bob, &carol} {
		app := decodeAs[apigen.Application](t, s.apply(t, m, n, nil))
		status(t, "accept", s.decide(t, &alice, app.Id.String(), "accepted"), http.StatusOK)
	}
	status(t, "team channel", s.write(t, &alice, http.MethodPost, "/api/v1/projects/"+p.Id.String()+"/channels", `{"name":"Interne","audience":"team"}`, nil), http.StatusCreated)
	team := s.channels(t, &alice, p)["custom"]
	send := func(m *member, text string) string {
		rec := s.post(t, m, team, text)
		status(t, "send", rec, http.StatusCreated)
		return "/api/v1/channel-messages/" + decodeAs[apigen.ChannelMessage](t, rec).Id.String()
	}
	read := func(m *member) string {
		rec := s.read(t, m, "/api/v1/channels/"+team.Id.String()+"/messages")
		status(t, "read", rec, http.StatusOK)
		return rec.Body.String()
	}
	send(&alice, "secret de l’équipe")
	insult := send(&bob, "une insulte")
	const body = `{"reason":"harassment","comment":"Deuxième fois."}`

	// Who cannot read it cannot report it, the moderator included, and learns nothing.
	status(t, "anonymous", s.write(t, nil, http.MethodPost, insult+"/reports", body, nil), http.StatusUnauthorized)
	status(t, "moderator outside the team", s.write(t, &mod, http.MethodPost, insult+"/reports", body, nil), http.StatusNotFound)
	status(t, "unknown message", s.write(t, &carol, http.MethodPost, "/api/v1/channel-messages/"+p.Id.String()+"/reports", body, nil), http.StatusNotFound)
	status(t, "own message", s.write(t, &bob, http.MethodPost, insult+"/reports", body, nil), http.StatusForbidden)
	status(t, "unknown reason", s.write(t, &carol, http.MethodPost, insult+"/reports", `{"reason":"ugly"}`, nil), http.StatusUnprocessableEntity)
	status(t, "no CSRF token", s.write(t, &carol, http.MethodPost, insult+"/reports", body, map[string]string{"X-CSRF-Token": "x"}), http.StatusForbidden)
	status(t, "report", s.write(t, &carol, http.MethodPost, insult+"/reports", body, nil), http.StatusNoContent)
	assertProblem(t, s.write(t, &carol, http.MethodPost, insult+"/reports", body, nil), http.StatusConflict, "STATE_CONFLICT")
	status(t, "alice too", s.write(t, &alice, http.MethodPost, insult+"/reports", `{"reason":"other"}`, nil), http.StatusNoContent)

	// The queue is the moderator's alone, and shows the message without anybody, the channel or the rest of it.
	status(t, "queue, anonymous", s.read(t, nil, queuePath), http.StatusUnauthorized)
	status(t, "queue, project owner", s.read(t, &alice, queuePath), http.StatusForbidden)
	raw := s.read(t, &mod, queuePath).Body.String()
	for _, secret := range []string{"secret", "rep-", p.Id.String(), team.Id.String(), alice.id, bob.id, carol.id} {
		if strings.Contains(raw, secret) {
			t.Fatalf("the queue gives %q away: %s", secret, raw)
		}
	}
	items := s.queue(t, &mod)
	if len(items) != 1 || items[0].Text != "une insulte" || items[0].State != "visible" || items[0].ReportCount != 2 || len(items[0].Reports) != 2 ||
		items[0].Reports[0].Reason != "harassment" || *items[0].Reports[0].Comment != "Deuxième fois." || items[0].Reports[1].Comment != nil {
		t.Fatalf("%+v", items)
	}
	status(t, "the channel stays closed", s.read(t, &mod, "/api/v1/channels/"+team.Id.String()+"/messages"), http.StatusNotFound)

	// Hidden: gone for everybody but its author, who sees why.
	s.decision(t, &alice, items[0], "hide", http.StatusForbidden)
	s.decision(t, &mod, items[0], "hide", http.StatusNoContent)
	s.decision(t, &mod, items[0], "hide", http.StatusConflict)
	if got := s.queue(t, &mod); len(got) != 0 {
		t.Fatalf("one decision closes every report: %+v", got)
	}
	if got := read(&carol); strings.Contains(got, "une insulte") || !strings.Contains(got, "secret") {
		t.Fatalf("carol reads %s", got)
	}
	if got := read(&bob); !strings.Contains(got, "une insulte") || strings.Count(got, `"hidden":true`) != 1 {
		t.Fatalf("bob reads %s", got)
	}
	status(t, "report a hidden message", s.write(t, &carol, http.MethodPost, insult+"/reports", body, nil), http.StatusNotFound)
	status(t, "the owner cannot reach it", s.write(t, &alice, http.MethodDelete, insult, "", nil), http.StatusNotFound)
	var audits int
	if err := s.conn.QueryRow(t.Context(), `SELECT count(*) FROM audit_log WHERE action = 'message.hide' AND target_type = 'message' AND reason = 'motif écrit' AND actor_id = $1`, mod.id).Scan(&audits); err != nil || audits != 1 {
		t.Fatalf("%d audit rows, %v", audits, err)
	}

	// Restored, then removed by its author: a moderator never brings it back.
	restore := "/api/v1/moderation/message/" + items[0].TargetId.String() + "/restore"
	status(t, "restore", s.write(t, &mod, http.MethodPost, restore, `{"reason":"recours accepté"}`, nil), http.StatusNoContent)
	if got := read(&carol); !strings.Contains(got, "une insulte") {
		t.Fatalf("after the restoration carol reads %s", got)
	}
	status(t, "bob removes it", s.write(t, &bob, http.MethodDelete, insult, "", nil), http.StatusNoContent)
	status(t, "restore again", s.write(t, &mod, http.MethodPost, restore, `{"reason":"recours accepté"}`, nil), http.StatusConflict)
}

func TestTheCopyOutlivesTheItemForAWhile(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "copy-alice", true, 221), s.signIn(t, "copy-bob", true, 222)
	mod, other := s.moderator(t, "copy-mod", 223), s.moderator(t, "copy-other", 224)
	repo := moderationrepo.New(s.conn)
	talk := s.channels(t, &alice, s.createProject(t, &alice, "https://github.com/alice/copies", "public"))["discussion"]
	message := func(m *member, text string) string {
		return "/api/v1/channel-messages/" + decodeAs[apigen.ChannelMessage](t, s.post(t, m, talk, text)).Id.String()
	}
	report := func(m *member, path string) {
		t.Helper()
		status(t, "report "+path, s.write(t, m, http.MethodPost, path+"/reports", `{"reason":"spam","comment":"zzcomment"}`, nil), http.StatusNoContent)
	}
	reading := "/api/v1/learn/readings/" + decodeAs[apigen.SharedReading](t, s.write(t, &alice, http.MethodPost, "/api/v1/learn/readings", readingBody("copy"), nil)).Id.String()
	status(t, "own reading", s.write(t, &alice, http.MethodPost, reading+"/reports", `{"reason":"spam"}`, nil), http.StatusForbidden)
	gone := message(&alice, "effacé ensuite")
	report(&bob, gone)
	report(&bob, reading)
	status(t, "alice removes her message", s.write(t, &alice, http.MethodDelete, gone, "", nil), http.StatusNoContent)
	status(t, "and her reading", s.write(t, &alice, http.MethodDelete, reading, "", nil), http.StatusNoContent)

	items := s.queue(t, &mod)
	if len(items) != 2 || items[0].Text != "effacé ensuite" || items[0].State != "gone" || items[1].State != "gone" ||
		!strings.Contains(items[1].Text, "https://blog.example/copy") {
		t.Fatalf("%+v", items)
	}
	s.decision(t, &mod, items[0], "hide", http.StatusConflict)
	s.decision(t, &mod, items[1], "hide", http.StatusConflict)
	s.decision(t, &mod, items[0], "dismiss", http.StatusNoContent)
	s.decision(t, &mod, items[0], "dismiss", http.StatusConflict)

	// A moderator neither sees nor decides on a report about their own message.
	report(&bob, message(&mod, "écrit par la modération"))
	if got := s.queue(t, &mod); len(got) != 1 {
		t.Fatalf("their own: %+v", got)
	}
	theirs := s.queue(t, &other)
	if len(theirs) != 2 {
		t.Fatalf("%+v", theirs)
	}
	s.decision(t, &mod, theirs[1], "dismiss", http.StatusForbidden)

	// Hiding without going through the queue closes the reports as well.
	if err := repo.Hide(t.Context(), "message", theirs[1].TargetId.String(), other.id, "motif", "req"); err != nil {
		t.Fatal(err)
	}
	if got := s.queue(t, &other); len(got) != 1 {
		t.Fatalf("after a direct hide: %+v", got)
	}

	texts := func() (n int) {
		t.Helper()
		if err := s.conn.QueryRow(t.Context(), `SELECT count(*) FROM content_reports WHERE quote IS NOT NULL OR comment IS NOT NULL`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	for _, step := range []struct{ days, left int }{{29, 3}, {31, 1}, {89, 1}, {91, 0}} {
		if _, err := repo.ForgetTexts(t.Context(), time.Now().AddDate(0, 0, step.days)); err != nil {
			t.Fatal(err)
		}
		if got := texts(); got != step.left {
			t.Fatalf("%d days later %d texts are left, want %d", step.days, got, step.left)
		}
	}
	if got := s.queue(t, &mod); len(got) != 1 || got[0].Text != "" {
		t.Fatalf("an open report stays without its texts: %+v", got)
	}
}

func TestReportsAreLimitedExportedAndErased(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "lim-alice", true, 231), s.signIn(t, "lim-bob", true, 232)
	talk := s.channels(t, &alice, s.createProject(t, &alice, "https://github.com/alice/limits", "public"))["discussion"]
	var paths []string
	for range 11 {
		paths = append(paths, "/api/v1/channel-messages/"+decodeAs[apigen.ChannelMessage](t, s.post(t, &alice, talk, "zzquote")).Id.String()+"/reports")
	}
	for _, path := range paths[:10] {
		status(t, "report", s.write(t, &bob, http.MethodPost, path, `{"reason":"spam","comment":"zzcomment"}`, nil), http.StatusNoContent)
	}
	assertProblem(t, s.write(t, &bob, http.MethodPost, paths[10], `{"reason":"spam"}`, nil), http.StatusTooManyRequests, "RATE_LIMITED")

	// Bob finds his reports in his data; Alice is not told of them.
	if got := s.read(t, &bob, "/api/v1/me/export").Body.String(); strings.Count(got, `"kind":"content_report"`) != 10 || strings.Contains(got, "zzquote") {
		t.Fatalf("bob: %s", got)
	}
	if got := s.read(t, &alice, "/api/v1/me/export").Body.String(); strings.Contains(got, "content_report") || strings.Contains(got, "zzcomment") {
		t.Fatalf("alice: %s", got)
	}

	count := func(column string) (n int) {
		t.Helper()
		if err := s.conn.QueryRow(t.Context(), `SELECT count(`+column+`) FROM content_reports`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	leave := func(m *member) {
		t.Helper()
		status(t, "leave", s.write(t, m, http.MethodPost, "/api/v1/me/deletion", `{"password":"correct-horse-battery"}`, nil), http.StatusAccepted)
		erasure.Once(t.Context(), repository.New(s.pool), hashName, time.Now().Add(afterTheDelay), slog.New(slog.DiscardHandler))
	}
	leave(&bob)
	if count("comment") != 0 || count("quote") != 10 {
		t.Fatalf("after the reporter left: %d comments, %d copies", count("comment"), count("quote"))
	}
	leave(&alice)
	if count("quote") != 0 || count("*") != 10 {
		t.Fatalf("after the author left: %d copies, %d reports", count("quote"), count("*"))
	}
}

// Both decide at once: one wins, the other is told.
func TestTwoModeratorsDecideTogether(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "two-alice", true, 241), s.signIn(t, "two-bob", true, 242)
	one, two := s.moderator(t, "two-one", 243), s.moderator(t, "two-two", 244)
	talk := s.channels(t, &alice, s.createProject(t, &alice, "https://github.com/alice/together", "public"))["discussion"]
	path := "/api/v1/channel-messages/" + decodeAs[apigen.ChannelMessage](t, s.post(t, &alice, talk, "x")).Id.String() + "/reports"
	status(t, "report", s.write(t, &bob, http.MethodPost, path, `{"reason":"spam"}`, nil), http.StatusNoContent)
	report := s.queue(t, &one)[0].ReportId.String()
	repo, results := moderationrepo.New(s.pool), make(chan error, 2)
	for hide, m := range map[bool]string{true: one.id, false: two.id} {
		go func() { results <- repo.DecideReport(t.Context(), report, m, hide, "motif", "req") }()
	}
	first, second := <-results, <-results
	if (first == nil) == (second == nil) || !errors.Is(errors.Join(first, second), moderationdomain.ErrStateConflict) {
		t.Fatalf("%v, %v", first, second)
	}
	// What is written agrees with the winner: an item is never hidden on a dismissed report.
	var agrees bool
	if err := s.conn.QueryRow(t.Context(), `SELECT (r.status = 'upheld') = (m.hidden_at IS NOT NULL) AND (SELECT count(*) FROM audit_log a WHERE a.target_id = m.id) = 1
		FROM content_reports r JOIN channel_messages m ON m.id = r.target_id`).Scan(&agrees); err != nil || !agrees {
		t.Fatalf("agrees %t, %v", agrees, err)
	}
}

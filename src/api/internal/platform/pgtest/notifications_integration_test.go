//go:build integration

package pgtest

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/notifications/repository"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
)

// Notifications in the site (issue #410, ADR-0024), through the router: the events are the real operations.

const (
	noticesPath  = "/api/v1/me/notifications"
	settingsPath = noticesPath + "/settings"
)

func (s *s2Stack) notices(t *testing.T, m *member, query string) apigen.NotificationPage {
	t.Helper()
	rec := s.read(t, m, noticesPath+query)
	status(t, "notifications", rec, http.StatusOK)
	return decodeAs[apigen.NotificationPage](t, rec)
}

// lines is the list in short, latest first: kind, number of events, and "read" when it is.
func (s *s2Stack) lines(t *testing.T, m *member) string {
	t.Helper()
	var out []string
	for _, n := range s.notices(t, m, "").Items {
		line := fmt.Sprintf("%s %d", n.Kind, n.Events)
		if n.Read {
			line += " read"
		}
		out = append(out, line)
	}
	return strings.Join(out, ", ")
}

func (s *s2Stack) unread(t *testing.T, m *member) int {
	t.Helper()
	rec := s.read(t, m, noticesPath+"/unread")
	status(t, "unread", rec, http.StatusOK)
	return decodeAs[apigen.NotificationCount](t, rec).Unread
}

func (s *s2Stack) wantLines(t *testing.T, what string, m *member, want string, unread int) {
	t.Helper()
	if got, n := s.lines(t, m), s.unread(t, m); got != want || n != unread {
		t.Errorf("%s: %q with %d unread, want %q with %d", what, got, n, want, unread)
	}
}

// team is a project of alice that bob has joined through a need, with nothing left to read for either.
func (s *s2Stack) team(t *testing.T, alice, bob *member, url string) (apigen.Project, apigen.ContributionNeed) {
	t.Helper()
	project := s.createProject(t, alice, url, "public")
	need := s.need(t, alice, project)
	rec := s.apply(t, bob, need, nil)
	status(t, "apply", rec, http.StatusCreated)
	status(t, "accept", s.decide(t, alice, decodeAs[apigen.Application](t, rec).Id.String(), "accepted"), http.StatusOK)
	s.exec(t, `DELETE FROM notifications`)
	return project, need
}

func TestNotificationsOfAQuestion(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob, carol := s.signIn(t, "nq-alice", true, 1), s.signIn(t, "nq-bob", true, 2), s.signIn(t, "nq-carol", true, 3)
	q := s.ask(t, &alice, "Comment paginer une API ?").Id.String()
	first := s.answer(t, &bob, q, "Avec un curseur.")
	second := s.answer(t, &carol, q, "Avec un décalage.")
	s.answer(t, &alice, q, "Merci à vous deux.") // her own answer tells her nothing
	s.wantLines(t, "alice", &alice, "answer 2", 1)
	n := s.notices(t, &alice, "").Items[0]
	if n.Title != "Comment paginer une API ?" || n.QuestionId == nil || n.QuestionId.String() != q || n.ProjectId != nil || n.ChannelId != nil {
		t.Fatalf("%+v", n)
	}
	s.wantLines(t, "bob, before", &bob, "", 0)

	// Accepting the same answer again says nothing new.
	for range 2 {
		status(t, "accept", s.accept(t, &alice, q, first.Id.String(), nil), http.StatusOK)
	}
	s.wantLines(t, "bob", &bob, "answer_accepted 1", 1)
	status(t, "read", s.write(t, &bob, http.MethodPost, noticesPath+"/"+s.notices(t, &bob, "").Items[0].Id.String()+"/read", "", nil), http.StatusNoContent)
	status(t, "accept again", s.accept(t, &alice, q, first.Id.String(), nil), http.StatusOK)
	s.wantLines(t, "bob, read", &bob, "answer_accepted 1 read", 0)
	// Another answer is accepted instead: the first line is no longer true.
	status(t, "accept the other", s.accept(t, &alice, q, second.Id.String(), nil), http.StatusOK)
	s.wantLines(t, "bob, replaced", &bob, "", 0)
	s.wantLines(t, "carol", &carol, "answer_accepted 1", 1)
	status(t, "unaccept", s.unaccept(t, &alice, q, nil), http.StatusOK)
	s.wantLines(t, "carol, cleared", &carol, "", 0)

	// A hidden answer is not counted, and a line with nothing left is gone.
	s.exec(t, `UPDATE answers SET status = 'removed', removed_at = now() WHERE id = $1`, first.Id.String())
	s.wantLines(t, "one hidden", &alice, "answer 1", 1)
	s.exec(t, `UPDATE questions SET status = 'removed', removed_at = now() WHERE id = $1`, q)
	s.wantLines(t, "question hidden", &alice, "", 0)

	// Accepting one's own answer tells nobody.
	own := s.ask(t, &alice, "Quel port pour PostgreSQL ?").Id.String()
	status(t, "own", s.accept(t, &alice, own, s.answer(t, &alice, own, "5432.").Id.String(), nil), http.StatusOK)
	s.wantLines(t, "own answer", &alice, "", 0)
}

func TestNotificationsOfApplications(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob, carol := s.signIn(t, "na-alice", true, 11), s.signIn(t, "na-bob", true, 12), s.signIn(t, "na-carol", true, 13)
	project := s.createProject(t, &alice, "https://github.com/alice/na", "public")
	need := s.need(t, &alice, project)
	apply := func(m *member) string {
		t.Helper()
		rec := s.apply(t, m, need, nil)
		status(t, "apply", rec, http.StatusCreated)
		return decodeAs[apigen.Application](t, rec).Id.String()
	}
	bobs, carols := apply(&bob), apply(&carol)
	s.wantLines(t, "alice", &alice, "application_received 2", 1)
	if n := s.notices(t, &alice, "").Items[0]; n.Title != need.Title || n.ProjectId == nil || *n.ProjectId != project.Id || n.QuestionId != nil {
		t.Fatalf("%+v", n)
	}
	// One withdrawn, then sent again: it counts from the day it was sent again.
	status(t, "withdraw", s.decide(t, &carol, carols, "withdrawn"), http.StatusOK)
	s.wantLines(t, "one withdrawn", &alice, "application_received 1", 1)
	apply(&carol)
	s.wantLines(t, "sent again", &alice, "application_received 2", 1)

	status(t, "accept", s.decide(t, &alice, bobs, "accepted"), http.StatusOK)
	status(t, "decline", s.decide(t, &alice, carols, "declined"), http.StatusOK)
	s.wantLines(t, "nothing left to decide", &alice, "", 0)
	s.wantLines(t, "bob", &bob, "application_accepted 1", 1)
	// A refusal is not notified: the issue asks for received and accepted.
	s.wantLines(t, "carol", &carol, "", 0)
	s.exec(t, `UPDATE projects SET visibility = 'private' WHERE id = $1`, project.Id.String())
	s.wantLines(t, "bob, private project", &bob, "", 0)
}

func TestNotificationsOfAProject(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob, carol := s.signIn(t, "np-alice", true, 21), s.signIn(t, "np-bob", true, 22), s.signIn(t, "np-carol", true, 23)
	project, _ := s.team(t, &alice, &bob, "https://github.com/alice/np")
	path := "/api/v1/projects/" + project.Id.String()
	s.follow(t, &carol, path)
	discussion := s.channels(t, &alice, project)["discussion"]

	// The team and the owner, never the author, nor somebody who only follows.
	for _, text := range []string{"Bonjour", "On commence lundi"} {
		status(t, "post", s.post(t, &alice, discussion, text), http.StatusCreated)
	}
	s.wantLines(t, "bob", &bob, "project_message 2", 1)
	s.wantLines(t, "alice, her own", &alice, "", 0)
	s.wantLines(t, "carol, not in the team", &carol, "", 0)
	n := s.notices(t, &bob, "").Items[0]
	if n.ChannelId == nil || *n.ChannelId != discussion.Id || n.ProjectId == nil || *n.ProjectId != project.Id || n.Title != project.Name {
		t.Fatalf("%+v", n)
	}
	status(t, "reply", s.post(t, &bob, discussion, "Entendu"), http.StatusCreated)
	s.wantLines(t, "alice", &alice, "project_message 1", 1)

	// A need reaches who follows; the team is not told unless it follows.
	s.need(t, &alice, project)
	s.wantLines(t, "carol", &carol, "followed_need 1", 1)
	s.wantLines(t, "bob, after the need", &bob, "project_message 2", 1)

	for name, tc := range map[string]struct {
		m           *member
		close, open string
	}{
		"private, member":   {&bob, `UPDATE projects SET visibility = 'private' WHERE id = $1`, `UPDATE projects SET visibility = 'public' WHERE id = $1`},
		"private, follower": {&carol, `UPDATE projects SET visibility = 'private' WHERE id = $1`, `UPDATE projects SET visibility = 'public' WHERE id = $1`},
		"hidden, member":    {&bob, `UPDATE projects SET status = 'removed', removed_at = now() WHERE id = $1`, `UPDATE projects SET status = 'published', removed_at = NULL WHERE id = $1`},
		"hidden, owner":     {&alice, `UPDATE projects SET status = 'removed', removed_at = now() WHERE id = $1`, `UPDATE projects SET status = 'published', removed_at = NULL WHERE id = $1`},
		"hidden, follower":  {&carol, `UPDATE projects SET status = 'removed', removed_at = now() WHERE id = $1`, `UPDATE projects SET status = 'published', removed_at = NULL WHERE id = $1`},
	} {
		s.exec(t, tc.close, project.Id.String())
		s.wantLines(t, name, tc.m, "", 0)
		s.exec(t, tc.open, project.Id.String())
		if got := s.unread(t, tc.m); got != 1 {
			t.Errorf("%s, open again: %d", name, got)
		}
	}

	// Hidden and removed messages are not counted.
	s.exec(t, `UPDATE channel_messages SET hidden_at = now() WHERE body_md = 'Bonjour'`)
	s.wantLines(t, "one hidden message", &bob, "project_message 1", 1)
	s.exec(t, `UPDATE channel_messages SET removed_at = now(), removed_by = author_id WHERE body_md = 'On commence lundi'`)
	s.wantLines(t, "no message left", &bob, "", 0)
	// Leaving the team and stopping to follow close it too.
	status(t, "post", s.post(t, &alice, discussion, "Encore"), http.StatusCreated)
	s.wantLines(t, "a new message", &bob, "project_message 1", 1)
	status(t, "leave", s.write(t, &bob, http.MethodDelete, path+"/members/np-bob", "", nil), http.StatusNoContent)
	s.wantLines(t, "bob has left", &bob, "", 0)
	s.unfollow(t, &carol, path)
	s.wantLines(t, "carol has stopped", &carol, "", 0)

	// In a private project, nobody but its owner is told anything.
	s.follow(t, &carol, path)
	s.exec(t, `DELETE FROM notifications`)
	s.exec(t, `INSERT INTO project_members (project_id, user_id) VALUES ($1, $2)`, project.Id.String(), bob.id)
	s.exec(t, `UPDATE projects SET visibility = 'private' WHERE id = $1`, project.Id.String())
	status(t, "post in private", s.post(t, &alice, discussion, "Pour moi"), http.StatusCreated)
	s.need(t, &alice, project)
	var n2 int
	if err := s.pool.QueryRow(t.Context(), `SELECT count(*) FROM notifications`).Scan(&n2); err != nil || n2 != 0 {
		t.Fatalf("%d written, %v", n2, err)
	}
}

// Unread, a place is one line that moves up; read, the next event opens a new one.
func TestNotificationsAreGroupedUntilRead(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "ng-alice", true, 31), s.signIn(t, "ng-bob", true, 32)
	one, two := s.ask(t, &alice, "Première question ?").Id.String(), s.ask(t, &alice, "Seconde question ?").Id.String()
	s.answer(t, &bob, one, "Un.")
	s.answer(t, &bob, two, "Deux.")
	s.answer(t, &bob, one, "Trois.")
	page := s.notices(t, &alice, "")
	if len(page.Items) != 2 || page.Items[0].Title != "Première question ?" || page.Items[0].Events != 2 || page.Items[1].Events != 1 {
		t.Fatalf("%+v", page)
	}
	first := s.notices(t, &alice, "?limit=1")
	if len(first.Items) != 1 || first.NextCursor == nil {
		t.Fatalf("first page: %+v", first)
	}
	if got := s.notices(t, &alice, "?limit=1&cursor="+*first.NextCursor); len(got.Items) != 1 || got.Items[0].Title != "Seconde question ?" || got.NextCursor != nil {
		t.Fatalf("second page: %+v", got)
	}
	status(t, "cursor of somebody else", s.read(t, &bob, noticesPath+"?cursor="+*first.NextCursor), http.StatusBadRequest)

	// Everything up to the second line: what came after it stays unread.
	upTo := func(at time.Time) string { return `{"up_to":"` + at.Format(time.RFC3339Nano) + `"}` }
	status(t, "read up to", s.write(t, &alice, http.MethodPost, noticesPath+"/read", upTo(page.Items[1].LastAt), nil), http.StatusNoContent)
	s.wantLines(t, "read up to the second", &alice, "answer 2, answer 1 read", 1)
	status(t, "read all", s.write(t, &alice, http.MethodPost, noticesPath+"/read", upTo(page.Items[0].LastAt), nil), http.StatusNoContent)
	s.wantLines(t, "all read", &alice, "answer 2 read, answer 1 read", 0)
	s.answer(t, &bob, one, "Quatre.")
	s.wantLines(t, "after reading", &alice, "answer 1, answer 2 read, answer 1 read", 1)

	// Messages sent at once to one team: one line each, and nobody waits for ever.
	carol := s.signIn(t, "ng-carol", true, 33)
	project, need := s.team(t, &alice, &bob, "https://github.com/alice/ng")
	rec := s.apply(t, &carol, need, nil)
	status(t, "apply", rec, http.StatusCreated)
	status(t, "accept", s.decide(t, &alice, decodeAs[apigen.Application](t, rec).Id.String(), "accepted"), http.StatusOK)
	s.exec(t, `DELETE FROM notifications`)
	discussion := s.channels(t, &alice, project)["discussion"]
	var wg sync.WaitGroup
	codes := make([]int, 12)
	for i := range codes {
		wg.Go(func() {
			codes[i] = s.post(t, []*member{&alice, &bob, &carol}[i%3], discussion, fmt.Sprintf("Message %d", i)).Code
		})
	}
	wg.Wait()
	if slices.ContainsFunc(codes, func(c int) bool { return c != http.StatusCreated }) {
		t.Fatalf("messages at once: %v", codes)
	}
	for _, m := range []*member{&alice, &bob, &carol} {
		s.wantLines(t, "at once", m, "project_message 8", 1)
	}
}

func TestNotificationSettings(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "ns-alice", true, 41), s.signIn(t, "ns-bob", true, 42)
	settings := func(m *member) apigen.NotificationSettings {
		t.Helper()
		rec := s.read(t, m, settingsPath)
		status(t, "settings", rec, http.StatusOK)
		return decodeAs[apigen.NotificationSettings](t, rec)
	}
	on := apigen.NotificationSettings{Answer: true, AnswerAccepted: true, ApplicationReceived: true, ApplicationAccepted: true, ProjectMessage: true, FollowedNeed: true}
	if got := settings(&alice); got != on {
		t.Fatalf("at first: %+v", got)
	}
	q := s.ask(t, &alice, "Quel ORM en Go ?").Id.String()
	s.answer(t, &bob, q, "Aucun.")
	for range 2 {
		rec := s.write(t, &alice, http.MethodPatch, settingsPath, `{"answer":false,"followed_need":true}`, nil)
		status(t, "turn off", rec, http.StatusOK)
		want := on
		want.Answer = false
		if got := decodeAs[apigen.NotificationSettings](t, rec); got != want || settings(&alice) != want {
			t.Fatalf("answers off: %+v", got)
		}
	}
	if got := settings(&bob); got != on {
		t.Fatalf("bob: %+v", got)
	}
	s.answer(t, &bob, q, "Ou sqlc.")
	s.wantLines(t, "off: what was there stays, nothing is added", &alice, "answer 1", 1)
	status(t, "turn on", s.write(t, &alice, http.MethodPatch, settingsPath, `{"answer":true}`, nil), http.StatusOK)
	if got := settings(&alice); got != on {
		t.Fatalf("on again: %+v", got)
	}
	for name, body := range map[string]string{"nothing": `{}`, "unknown kind": `{"email":true}`, "not a choice": `{"answer":"no"}`} {
		if got := s.write(t, &alice, http.MethodPatch, settingsPath, body, nil).Code; got != http.StatusUnprocessableEntity && got != http.StatusBadRequest {
			t.Errorf("%s: %d", name, got)
		}
	}
}

// Nobody reads, marks or sets anything for somebody else, and the page names nobody.
func TestNotificationsBelongToOneMember(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "no-alice", true, 51), s.signIn(t, "no-bob", true, 52)
	s.answer(t, &bob, s.ask(t, &alice, "Où héberger ?").Id.String(), "Sur un petit serveur, écrit no-bob-secret.")
	line := noticesPath + "/" + s.notices(t, &alice, "").Items[0].Id.String() + "/read"
	const body = `{"up_to":"2099-01-01T00:00:00Z"}`
	for _, tc := range []struct{ method, path, body string }{
		{http.MethodGet, noticesPath, ""}, {http.MethodGet, noticesPath + "/unread", ""}, {http.MethodGet, settingsPath, ""},
		{http.MethodPost, line, ""}, {http.MethodPost, noticesPath + "/read", body}, {http.MethodPatch, settingsPath, `{"answer":false}`},
	} {
		if got := s.write(t, nil, tc.method, tc.path, tc.body, nil).Code; got != http.StatusUnauthorized {
			t.Errorf("anonymous %s %s: %d", tc.method, tc.path, got)
		}
		if tc.method != http.MethodGet {
			status(t, "no CSRF token", s.write(t, &alice, tc.method, tc.path, tc.body, map[string]string{"X-CSRF-Token": "x"}), http.StatusForbidden)
		}
	}
	status(t, "line of somebody else", s.write(t, &bob, http.MethodPost, line, "", nil), http.StatusNotFound)
	status(t, "unknown line", s.write(t, &bob, http.MethodPost, noticesPath+"/"+unknownID+"/read", "", nil), http.StatusNotFound)
	status(t, "bob reads all of his", s.write(t, &bob, http.MethodPost, noticesPath+"/read", body, nil), http.StatusNoContent)
	s.wantLines(t, "alice, untouched", &alice, "answer 1", 1)
	for _, path := range []string{noticesPath, "/api/v1/me/export"} {
		if got := s.read(t, &alice, path).Body.String(); strings.Contains(got, "no-bob") || strings.Contains(got, bob.id) {
			t.Errorf("%s names who answered: %s", path, got)
		}
	}
	status(t, "turn off", s.write(t, &alice, http.MethodPatch, settingsPath, `{"answer":false}`, nil), http.StatusOK)
	file := s.read(t, &alice, "/api/v1/me/export").Body.String()
	if strings.Count(file, `"kind":"notification"`) != 1 || strings.Count(file, `"kind":"notification_setting"`) != 1 {
		t.Fatalf("export: %s", file)
	}
	// An account that is not in use is not written to.
	s.exec(t, `UPDATE users SET status = 'suspended' WHERE id = $1`, bob.id)
	var written int
	if err := s.pool.QueryRow(t.Context(), `SELECT count(*) FROM notifications WHERE user_id = $1`, bob.id).Scan(&written); err != nil || written != 0 {
		t.Fatalf("%d for bob, %v", written, err)
	}
}

// 30 days after reading, 90 days when nobody read it.
func TestNotificationsAreForgotten(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice := s.signIn(t, "nf-alice", true, 61)
	s.exec(t, `INSERT INTO notifications (user_id, kind, place_id, first_at, last_at, read_at) VALUES
		($1, 'answer', gen_random_uuid(), now() - interval '200 days', now() - interval '100 days', now() - interval '29 days'),
		($1, 'answer', gen_random_uuid(), now() - interval '40 days', now() - interval '40 days', now() - interval '31 days'),
		($1, 'answer', gen_random_uuid(), now() - interval '200 days', now() - interval '89 days', NULL),
		($1, 'answer', gen_random_uuid(), now() - interval '91 days', now() - interval '91 days', NULL)`, alice.id)
	repo := repository.New(s.pool)
	for i, want := range []int64{2, 0} {
		if n, err := repo.Forget(t.Context(), time.Now()); err != nil || n != want {
			t.Fatalf("run %d: %d, %v; want %d", i+1, n, err, want)
		}
	}
}

// The previous image knows nothing of these tables: the lines of an account it erased go at the next run of the job.
func TestNotificationsOfAnErasedAccountAreForgotten(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "ne-alice", true, 61), s.signIn(t, "ne-bob", true, 62)
	for _, m := range []member{alice, bob} {
		s.exec(t, `INSERT INTO notifications (user_id, kind, place_id) VALUES ($1, 'answer', gen_random_uuid())`, m.id)
		s.exec(t, `INSERT INTO notification_mutes (user_id, kind) VALUES ($1, 'project_message')`, m.id)
	}
	s.exec(t, `UPDATE users SET status = 'deleted', deleted_at = now() WHERE id = $1`, alice.id)
	if n, err := repository.New(s.pool).Forget(t.Context(), time.Now()); err != nil || n != 1 {
		t.Fatalf("%d lines forgotten, %v; want the one of alice", n, err)
	}
	s.wantNotificationRows(t, alice.id, 0)
	s.wantNotificationRows(t, bob.id, 2)
}

// A user row that is really deleted takes its lines and its settings with it, whatever the code that deletes it.
func TestNotificationsGoWithTheUserRow(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	const id = "00000000-0000-7000-8000-0000000000e1"
	s.exec(t, `INSERT INTO users (id, email) VALUES ($1, 'nc-carol@example.test')`, id)
	s.exec(t, `INSERT INTO notifications (user_id, kind, place_id) VALUES ($1, 'answer', gen_random_uuid())`, id)
	s.exec(t, `INSERT INTO notification_mutes (user_id, kind) VALUES ($1, 'answer')`, id)
	s.exec(t, `DELETE FROM users WHERE id = $1`, id)
	s.wantNotificationRows(t, id, 0)
}

// wantNotificationRows counts what the two tables hold about one account.
func (s *s2Stack) wantNotificationRows(t *testing.T, userID string, want int) {
	t.Helper()
	var n int
	if err := s.pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM notifications WHERE user_id = $1)
		+ (SELECT count(*) FROM notification_mutes WHERE user_id = $1)`, userID).Scan(&n); err != nil || n != want {
		t.Fatalf("%d rows for %s, %v; want %d", n, userID, err, want)
	}
}

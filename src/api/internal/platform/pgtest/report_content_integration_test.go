//go:build integration

package pgtest

import (
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/identity/erasure"
	"github.com/Y4NN777/Tiseo/src/api/internal/identity/repository"
	moderationrepo "github.com/Y4NN777/Tiseo/src/api/internal/moderation/repository"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apigen"
)

// Reports on questions, answers, articles and projects (ADR-0021, issue #408), through the router.

// reportable is one item of alice: where to report it, how anybody reads it, and a word of its text.
type reportable struct{ kind, id, path, read, text string }

func (s *s2Stack) reportables(t *testing.T, alice, bob *member) []reportable {
	t.Helper()
	q := s.ask(t, alice, "Zzquestion à signaler", `"snippets":[{"language":"go","code":"zzsnippet()"}]`).Id.String()
	asked := s.ask(t, bob, "Une question de Bob").Id.String()
	a := s.answer(t, alice, asked, "Zzréponse à signaler").Id.String()
	article, _, _ := s.published(t, alice, "published")
	p := s.createProject(t, alice, "https://github.com/alice/zzproject", "public").Id.String()
	const api = "/api/v1/"
	return []reportable{
		{"question", q, api + "questions/" + q, api + "questions/" + q, "zzsnippet()"},
		{"answer", a, api + "answers/" + a, api + "questions/" + asked + "/answers", "Zzréponse à signaler"},
		{"article", article.Id.String(), learnArticles + article.Id.String(), learnArticles + article.Id.String(), "Intégrer Mobile Money au Burkina"},
		{"project", p, api + "projects/" + p, api + "projects/" + p, "https://github.com/alice/zzproject"},
	}
}

func TestReportHideAndRestorePublicContent(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "pub-alice", true, 151), s.signIn(t, "pub-bob", true, 152)
	mod := s.moderator(t, "pub-mod", 153)
	for i, item := range s.reportables(t, &alice, &bob) {
		// A new reporter each time: ten reports an hour per person. Their address is not verified, and need not be.
		carol := s.signIn(t, "pub-carol-"+item.kind, false, 154+i)
		t.Run(item.kind, func(t *testing.T) {
			const body = `{"reason":"dangerous","comment":"Zzcomment."}`
			report := func(m *member, path, body string) int {
				t.Helper()
				return s.write(t, m, http.MethodPost, path+"/reports", body, nil).Code
			}
			shown := func() bool {
				t.Helper()
				rec := s.read(t, nil, item.read)
				return rec.Code == http.StatusOK && strings.Contains(rec.Body.String(), item.id)
			}
			unknown := strings.Replace(item.path, item.id, idp+"0000000000ff", 1)
			for name, got := range map[string][2]int{
				"anonymous":      {report(nil, item.path, body), http.StatusUnauthorized},
				"unknown":        {report(&carol, unknown, body), http.StatusNotFound},
				"own":            {report(&alice, item.path, body), http.StatusForbidden},
				"unknown reason": {report(&carol, item.path, `{"reason":"ugly"}`), http.StatusUnprocessableEntity},
				"no CSRF token": {s.write(t, &carol, http.MethodPost, item.path+"/reports", body, map[string]string{"X-CSRF-Token": "x"}).Code,
					http.StatusForbidden},
			} {
				if got[0] != got[1] {
					t.Errorf("%s: %d, want %d", name, got[0], got[1])
				}
			}
			if got := s.queue(t, &mod); len(got) != 0 {
				t.Fatalf("a refusal stores nothing: %+v", got)
			}
			status(t, "report", s.write(t, &carol, http.MethodPost, item.path+"/reports", body, nil), http.StatusNoContent)
			assertProblem(t, s.write(t, &carol, http.MethodPost, item.path+"/reports", body, nil), http.StatusConflict, "STATE_CONFLICT")

			raw := s.read(t, &mod, queuePath).Body.String()
			for _, secret := range []string{"pub-", alice.id, carol.id} {
				if strings.Contains(raw, secret) {
					t.Fatalf("the queue gives %q away: %s", secret, raw)
				}
			}
			items := s.queue(t, &mod)
			if len(items) != 1 || string(items[0].TargetType) != item.kind || items[0].TargetId.String() != item.id || items[0].State != "visible" ||
				!strings.Contains(items[0].Text, item.text) || *items[0].Reports[0].Comment != "Zzcomment." {
				t.Fatalf("%+v", items)
			}

			if !shown() {
				t.Fatal("not readable before the decision")
			}
			s.decision(t, &mod, items[0], "hide", http.StatusNoContent)
			if shown() || len(s.queue(t, &mod)) != 0 {
				t.Fatal("still readable, or still in the queue, once hidden")
			}
			if got := report(&bob, item.path, body); got != http.StatusNotFound {
				t.Fatalf("report on a hidden item: %d", got)
			}
			status(t, "restore", s.write(t, &mod, http.MethodPost, "/api/v1/moderation/"+item.kind+"/"+item.id+"/restore", `{"reason":"recours accepté"}`, nil), http.StatusNoContent)
			if !shown() {
				t.Fatal("not readable after the restoration")
			}
		})
	}
	// The author never learns who reported them, nor that somebody did.
	if got := s.read(t, &alice, "/api/v1/me/export").Body.String(); strings.Contains(got, "content_report") || strings.Contains(got, "Zzcomment") {
		t.Fatalf("alice: %s", got)
	}
}

// What the reporter cannot open is unknown to them.
func TestReportNeedsReadableContent(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "shut-alice", true, 161), s.signIn(t, "shut-bob", true, 162)
	mod := s.moderator(t, "shut-mod", 163)
	draft, draftPath, _ := s.published(t, &alice, "draft")
	private := "/api/v1/projects/" + s.createProject(t, &alice, "https://github.com/alice/secret", "private").Id.String()
	q := s.ask(t, &alice, "Une question masquée ensuite").Id.String()
	reply := "/api/v1/answers/" + s.answer(t, &alice, q, "Une réponse").Id.String()
	status(t, "hide the question", s.write(t, &mod, http.MethodPost, "/api/v1/moderation/question/"+q+"/hide", `{"reason":"motif"}`, nil), http.StatusNoContent)
	for name, path := range map[string]string{"draft": draftPath, "private project": private, "answer to a hidden question": reply} {
		for who, m := range map[string]*member{"bob": &bob, "the moderator": &mod} {
			if rec := s.write(t, m, http.MethodPost, path+"/reports", `{"reason":"spam"}`, nil); rec.Code != http.StatusNotFound || strings.Contains(rec.Body.String(), draft.Title) {
				t.Errorf("%s, %s: %d %s", name, who, rec.Code, rec.Body)
			}
		}
	}
	status(t, "own private project", s.write(t, &alice, http.MethodPost, private+"/reports", `{"reason":"spam"}`, nil), http.StatusForbidden)
}

// A moderator decides on nothing they wrote, reported or not, through the queue or directly.
func TestAModeratorNeverDecidesOnTheirOwnContent(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	mod, other := s.moderator(t, "own-mod", 171), s.moderator(t, "own-other", 172)
	bob := s.signIn(t, "own-bob", true, 173)
	for _, item := range s.reportables(t, &mod, &bob) {
		status(t, "report", s.write(t, &bob, http.MethodPost, item.path+"/reports", `{"reason":"spam"}`, nil), http.StatusNoContent)
		direct := "/api/v1/moderation/" + item.kind + "/" + item.id
		if got := s.queue(t, &mod); len(got) != 0 {
			t.Fatalf("%s: their own queue: %+v", item.kind, got)
		}
		queued := s.queue(t, &other)
		s.decision(t, &mod, queued[0], "dismiss", http.StatusForbidden)
		assertProblem(t, s.write(t, &mod, http.MethodPost, direct+"/hide", `{"reason":"motif"}`, nil), http.StatusForbidden, "FORBIDDEN")
		// Hiding without the queue closes the reports as well.
		status(t, "the other hides", s.write(t, &other, http.MethodPost, direct+"/hide", `{"reason":"motif"}`, nil), http.StatusNoContent)
		if got := s.queue(t, &other); len(got) != 0 {
			t.Fatalf("%s after a direct hide: %+v", item.kind, got)
		}
		assertProblem(t, s.write(t, &mod, http.MethodPost, direct+"/restore", `{"reason":"motif"}`, nil), http.StatusForbidden, "FORBIDDEN")
	}
}

// Once the copy is gone, a moderator reads only what anybody can still open; what its author took back stays gone.
func TestTheQueueAfterTheCopyIsGone(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "old-alice", true, 181), s.signIn(t, "old-bob", true, 182)
	mod := s.moderator(t, "old-mod", 183)
	items := s.reportables(t, &alice, &bob)
	reporter := s.signIn(t, "old-carol", true, 184)
	for _, item := range items {
		status(t, "report", s.write(t, &reporter, http.MethodPost, item.path+"/reports", `{"reason":"spam"}`, nil), http.StatusNoContent)
	}
	queue := func() map[string]apigen.ReportedItem {
		t.Helper()
		out := map[string]apigen.ReportedItem{}
		for _, item := range s.queue(t, &mod) {
			out[string(item.TargetType)] = item
		}
		return out
	}
	if _, err := moderationrepo.New(s.conn).ForgetTexts(t.Context(), time.Now().AddDate(0, 0, 91)); err != nil {
		t.Fatal(err)
	}
	for _, item := range items {
		if got := queue()[item.kind]; got.State != "visible" || !strings.Contains(got.Text, item.text) {
			t.Errorf("%s without its copy: %+v", item.kind, got)
		}
	}
	// Turned private: still there to hide, no longer there to read.
	if _, err := s.conn.Exec(t.Context(), `UPDATE projects SET visibility = 'private' WHERE id = $1`, items[3].id); err != nil {
		t.Fatal(err)
	}
	status(t, "alice takes her article back", s.write(t, &alice, http.MethodDelete, items[2].path, "", nil), http.StatusNoContent)
	got := queue()
	if p := got["project"]; p.State != "visible" || p.Text != "" {
		t.Fatalf("private project: %+v", p)
	}
	if a := got["article"]; a.State != "gone" || a.Text != "" {
		t.Fatalf("withdrawn article: %+v", a)
	}
	s.decision(t, &mod, got["article"], "hide", http.StatusConflict)

	// Alice leaves: her project is emptied, and no moderator brings the empty shell back.
	status(t, "leave", s.write(t, &alice, http.MethodPost, "/api/v1/me/deletion", `{"password":"correct-horse-battery"}`, nil), http.StatusAccepted)
	erasure.Once(t.Context(), repository.New(s.pool), hashName, time.Now().Add(afterTheDelay), slog.New(slog.DiscardHandler))
	if p := queue()["project"]; p.State != "gone" || p.Text != "" {
		t.Fatalf("erased project: %+v", p)
	}
	assertProblem(t, s.write(t, &mod, http.MethodPost, "/api/v1/moderation/project/"+items[3].id+"/restore", `{"reason":"motif"}`, nil), http.StatusConflict, "STATE_CONFLICT")
}

// The copy holds the longest article to its last character.
func TestTheCopyOfALongArticleIsWhole(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	alice, bob := s.signIn(t, "long-alice", true, 191), s.signIn(t, "long-bob", true, 192)
	mod := s.moderator(t, "long-mod", 193)
	article, path, _ := s.published(t, &alice, "published")
	if _, err := s.conn.Exec(t.Context(), `UPDATE learn_articles SET title = repeat('t', 200), summary = repeat('s', 500), body_md = repeat('x', 49995) || 'zzend' WHERE id = $1`, article.Id.String()); err != nil {
		t.Fatal(err)
	}
	status(t, "report", s.write(t, &bob, http.MethodPost, path+"/reports", `{"reason":"spam"}`, nil), http.StatusNoContent)
	if got := s.queue(t, &mod); len(got) != 1 || !strings.HasSuffix(got[0].Text, "zzend") || len(got[0].Text) != 50702 {
		t.Fatalf("%d items, %d characters", len(got), len(got[0].Text))
	}
}

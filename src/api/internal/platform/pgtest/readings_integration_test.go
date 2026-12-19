//go:build integration

package pgtest

import (
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Y4NN777/226os/src/api/internal/identity/erasure"
	"github.com/Y4NN777/226os/src/api/internal/identity/repository"
	"github.com/Y4NN777/226os/src/api/internal/platform/apigen"
)

// Pages members recommend (ADR-0020 part B), through the router, on a migrated database.

func readingBody(path string) string {
	return `{"url":"https://blog.example/` + path + `","title":"Titre ` + path + `","reason":"Une raison assez longue pour convaincre.","lang":"fr","theme":"data"}`
}

func TestSharedReadingsFromTheFirstToTheErasure(t *testing.T) {
	s := newBuildStack(t, &fakeGitHub{})
	const path = "/api/v1/learn/readings"
	alice := s.signIn(t, "reader-alice", true, 111)
	bob := s.signIn(t, "reader-bob", true, 112)
	unverified := s.signIn(t, "reader-carol", false, 113)
	list := func(query string) apigen.SharedReadingPage {
		t.Helper()
		rec := s.read(t, nil, path+query)
		status(t, "list "+query, rec, http.StatusOK)
		return decodeAs[apigen.SharedReadingPage](t, rec)
	}

	status(t, "anonymous", s.write(t, nil, http.MethodPost, path, readingBody("a"), nil), http.StatusUnauthorized)
	status(t, "unverified", s.write(t, &unverified, http.MethodPost, path, readingBody("a"), nil), http.StatusForbidden)
	status(t, "no CSRF token", s.write(t, &alice, http.MethodPost, path, readingBody("a"), map[string]string{"X-CSRF-Token": "x"}), http.StatusForbidden)
	status(t, "unknown theme", s.write(t, &alice, http.MethodPost, path, strings.Replace(readingBody("a"), "data", "sport", 1), nil), http.StatusUnprocessableEntity)

	rec := s.write(t, &alice, http.MethodPost, path, readingBody("a?utm_source=x"), nil)
	status(t, "share", rec, http.StatusCreated)
	first := decodeAs[apigen.SharedReading](t, rec)
	if first.Url != "https://blog.example/a" || first.Host != "blog.example" || first.SharedBy.Username != "reader-alice" {
		t.Fatalf("%+v", first)
	}
	// The same page, whoever shares it: the first one stays and the second person is told.
	assertProblem(t, s.write(t, &bob, http.MethodPost, path, readingBody("a#again"), nil), http.StatusConflict, "STATE_CONFLICT")
	status(t, "bob shares", s.write(t, &bob, http.MethodPost, path, readingBody("b"), nil), http.StatusCreated)

	one := list("?limit=1&theme=data")
	if len(one.Items) != 1 || one.Items[0].Title != "Titre b" || one.NextCursor == nil {
		t.Fatalf("%+v", one)
	}
	if next := list("?limit=1&theme=data&cursor=" + *one.NextCursor); len(next.Items) != 1 || next.Items[0].Id != first.Id || next.NextCursor != nil {
		t.Fatalf("second page %+v", next)
	}
	if got := list("?theme=ai"); len(got.Items) != 0 {
		t.Fatalf("another theme %+v", got)
	}

	// Only the member who shared it removes it, and a hidden one is out of everybody's reach.
	own := path + "/" + first.Id.String()
	status(t, "somebody else", s.write(t, &bob, http.MethodDelete, own, "", nil), http.StatusForbidden)
	hide := func(state, removedAt string) {
		t.Helper()
		if _, err := s.conn.Exec(t.Context(), `UPDATE shared_readings SET status = '`+state+`', removed_at = `+removedAt+` WHERE id = $1`, first.Id.String()); err != nil {
			t.Fatal(err)
		}
	}
	hide("removed", "now()")
	if got := list(""); len(got.Items) != 1 {
		t.Fatalf("a hidden reading is listed: %+v", got)
	}
	status(t, "hidden", s.write(t, &alice, http.MethodDelete, own, "", nil), http.StatusNotFound)
	hide("published", "NULL")
	status(t, "remove", s.write(t, &alice, http.MethodDelete, own, "", nil), http.StatusNoContent)
	status(t, "twice", s.write(t, &alice, http.MethodDelete, own, "", nil), http.StatusNotFound)

	// Five a day.
	for _, p := range []string{"1", "2", "3", "4", "5"} {
		status(t, "share "+p, s.write(t, &alice, http.MethodPost, path, readingBody(p), nil), http.StatusCreated)
	}
	assertProblem(t, s.write(t, &alice, http.MethodPost, path, readingBody("6"), nil), http.StatusTooManyRequests, "RATE_LIMITED")

	// In the member's own data, and signed « Membre supprimé » once they left.
	if body := s.read(t, &alice, "/api/v1/me/export").Body.String(); strings.Count(body, `"kind":"reading"`) != 5 || strings.Contains(body, "Titre b") {
		t.Fatalf("export: %s", body)
	}
	status(t, "leave", s.write(t, &alice, http.MethodPost, "/api/v1/me/deletion", `{"password":"correct-horse-battery"}`, nil), http.StatusAccepted)
	erasure.Once(t.Context(), repository.New(s.pool), hashName, time.Now().Add(afterTheDelay), slog.New(slog.DiscardHandler))
	after := s.read(t, nil, path).Body.String()
	if strings.Count(after, `"deleted":true`) != 5 || strings.Contains(after, "reader-alice") || strings.Contains(after, alice.id) {
		t.Fatalf("after the erasure: %s", after)
	}
}

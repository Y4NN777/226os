package transport

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/identity/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/identity/service"
)

const goodPassword = "correct-horse-battery"

// accountStore is the service.Accounts of these tests; it counts the changes really made.
type accountStore struct {
	st              *fakeStore
	closed, exports int
	entries         []domain.ExportEntry
}

func (a *accountStore) set(id, status string) {
	acct := a.st.accounts[id]
	acct.Status = status
	a.st.accounts[id] = acct
}

func (a *accountStore) CloseAccount(_ context.Context, id string, _, _ time.Time) (bool, error) {
	a.closed++
	a.set(id, "closing")
	return true, nil
}

func (a *accountStore) ReopenAccount(_ context.Context, id string, _ time.Time) (bool, error) {
	a.set(id, "active")
	return true, nil
}

func (a *accountStore) ExportEntries(context.Context, string, int) ([]domain.ExportEntry, error) {
	a.exports++
	return a.entries, nil
}

func accountStack(t *testing.T) (*Handler, *accountStore) {
	t.Helper()
	h, svc, st, _ := testStack(t, false)
	a := &accountStore{st: st}
	service.WithAccounts(a, true)(svc)
	return h, a
}

func TestRequestAccountDeletion(t *testing.T) {
	h, a := accountStack(t)
	rec := memberCall(t, h, a.st, h.RequestAccountDeletion, http.MethodPost, "/api/v1/me/deletion", `{"password":"`+goodPassword+`"}`, "gone@example.com", nil)
	if rec.Code != http.StatusAccepted || !strings.Contains(rec.Body.String(), `"erase_after":"`) || a.closed != 1 ||
		rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
	if c := rec.Result().Cookies(); len(c) != 1 || c[0].Name != "tiseo_session" || c[0].MaxAge >= 0 {
		t.Fatalf("the session cookie stays: %+v", c)
	}
	// Signing in says so; cancelling brings the account back without opening a session.
	creds := `{"email":"gone@example.com","password":"` + goodPassword + `"}`
	if rec := doJSON(t, h.SignIn, "/api/v1/auth/sign-in", creds); rec.Code != http.StatusForbidden || !strings.Contains(rec.Body.String(), "ACCOUNT_CLOSING") || len(rec.Result().Cookies()) != 0 {
		t.Fatalf("sign-in %d %s", rec.Code, rec.Body.String())
	}
	if rec := doJSON(t, h.CancelAccountDeletion, "/api/v1/auth/deletion/cancel", creds); rec.Code != http.StatusNoContent || len(rec.Result().Cookies()) != 0 {
		t.Fatalf("cancel %d %s", rec.Code, rec.Body.String())
	}
	if rec := doJSON(t, h.SignIn, "/api/v1/auth/sign-in", creds); rec.Code != http.StatusOK {
		t.Fatalf("sign-in after cancelling %d", rec.Code)
	}
}

func TestAccountOperationsRefuseABadBody(t *testing.T) {
	h, a := accountStack(t)
	if rec := memberCall(t, h, a.st, h.RequestAccountDeletion, http.MethodPost, "/api/v1/me/deletion", `[`, "body@example.com", nil); rec.Code != http.StatusBadRequest {
		t.Fatalf("deletion %d", rec.Code)
	}
	if rec := memberCall(t, h, a.st, h.RequestAccountDeletion, http.MethodPost, "/api/v1/me/deletion", `{}`, "none@example.com", nil); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("no password %d", rec.Code)
	}
	if rec := doJSON(t, h.CancelAccountDeletion, "/api/v1/auth/deletion/cancel", `[`); rec.Code != http.StatusBadRequest {
		t.Fatalf("cancel %d", rec.Code)
	}
	if rec := doJSON(t, h.CancelAccountDeletion, "/api/v1/auth/deletion/cancel", `{"email":"body@example.com","password":"wrong"}`); rec.Code != http.StatusUnauthorized {
		t.Fatalf("cancel with a wrong password %d", rec.Code)
	}
	if a.closed != 0 {
		t.Fatalf("%d accounts closed", a.closed)
	}
}

// Negative authz for POST /api/v1/me/deletion (requestAccountDeletion, member only): without a live session the answer
// is 401, whatever the subject or the password says, and no account is closed.
func TestAuthzRequestAccountDeletionAnonymous(t *testing.T) {
	h, a := accountStack(t)
	rec := doJSON(t, h.RequestAccountDeletion, "/api/v1/me/deletion", `{"password":"`+goodPassword+`"}`)
	if rec.Code != http.StatusUnauthorized || a.closed != 0 {
		t.Fatalf("%d, %d closed", rec.Code, a.closed)
	}
}

// Negative authz for GET /api/v1/me/export (exportMyData, member only): 401 without a live session, nothing read.
func TestAuthzExportMyDataAnonymous(t *testing.T) {
	h, a := accountStack(t)
	rec := call(t, h.ExportMyData, doReq(t, http.MethodGet, "/api/v1/me/export", nil))
	if rec.Code != http.StatusUnauthorized || a.exports != 0 {
		t.Fatalf("%d, %d exports", rec.Code, a.exports)
	}
}

func TestExportMyData(t *testing.T) {
	h, a := accountStack(t)
	const id = "019a0000-0000-7000-8000-0000000000aa"
	a.entries = []domain.ExportEntry{{Kind: "question", ID: id, CreatedAt: time.Now(), Data: []byte(`{"title":"Titre"}`)}}
	rec := memberCall(t, h, a.st, h.ExportMyData, http.MethodGet, "/api/v1/me/export", "", "data@example.com", func() { seedOwnProfile(t, a.st, "data@example.com") })
	body := rec.Body.String()
	if rec.Code != http.StatusOK || rec.Header().Get("Cache-Control") != "no-store" ||
		!strings.HasPrefix(rec.Header().Get("Content-Disposition"), "attachment") ||
		!strings.Contains(body, `"title":"Titre"`) || !strings.Contains(body, "data@example.com") || !strings.Contains(body, `"complete":true`) {
		t.Fatalf("%d %v %s", rec.Code, rec.Header(), body)
	}
	if strings.Contains(body, "argon2") || strings.Contains(body, "token") {
		t.Fatalf("a secret in the export: %s", body)
	}
}

func TestExportErrors(t *testing.T) {
	h, a := accountStack(t)
	for email, e := range map[string]domain.ExportEntry{
		"bid1@example.com": {Kind: "question", ID: "x", Data: []byte(`{}`)},
		"bid2@example.com": {Kind: "question", ID: "019a0000-0000-7000-8000-0000000000aa", Data: []byte(`[`)},
	} {
		a.entries = []domain.ExportEntry{e}
		rec := memberCall(t, h, a.st, h.ExportMyData, http.MethodGet, "/api/v1/me/export", "", email, func() { seedOwnProfile(t, a.st, email) })
		if rec.Code != http.StatusInternalServerError {
			t.Fatalf("%s: %d", email, rec.Code)
		}
	}
	if _, err := exportJSON(service.Export{Account: domain.Account{ID: "x"}}); err == nil {
		t.Fatal("a malformed account id must fail")
	}
	// Without a profile row the service fails: a 500, never a partial file.
	rec := memberCall(t, h, a.st, h.ExportMyData, http.MethodGet, "/api/v1/me/export", "", "miss@example.com", nil)
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("no profile: %d", rec.Code)
	}
}

func TestGetMeCarriesTheDeletionSwitch(t *testing.T) {
	h, a := accountStack(t) // open
	rec := memberCall(t, h, a.st, h.GetMe, http.MethodGet, "/api/v1/me", "", "open@example.com", func() { seedOwnProfile(t, a.st, "open@example.com") })
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"account_deletion_open":true`) {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
	closed, _, st, _ := testStack(t, false) // a server without account deletion
	rec = memberCall(t, closed, st, closed.GetMe, http.MethodGet, "/api/v1/me", "", "shut@example.com", func() { seedOwnProfile(t, st, "shut@example.com") })
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"account_deletion_open":false`) {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
}

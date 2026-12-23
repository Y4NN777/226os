package service

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/identity/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/mailer"
)

// fakeAccounts moves the status of the accounts of a fakeStore, like the repository does.
type fakeAccounts struct {
	st         *fakeStore
	err        error
	raced      bool // another request won: the change finds nothing to do
	eraseAfter time.Time
	entries    []domain.ExportEntry
	limit      int
}

func (f *fakeAccounts) move(id, from, to string) (bool, error) {
	a, ok := f.st.accounts[id]
	if f.err != nil || f.raced || !ok || a.Status != from {
		return false, f.err
	}
	a.Status = to
	f.st.accounts[id] = a
	return true, nil
}

func (f *fakeAccounts) CloseAccount(_ context.Context, id string, eraseAfter, _ time.Time) (bool, error) {
	f.eraseAfter = eraseAfter
	return f.move(id, "active", "closing")
}

func (f *fakeAccounts) ReopenAccount(_ context.Context, id string, _ time.Time) (bool, error) {
	return f.move(id, "closing", "active")
}

func (f *fakeAccounts) ExportEntries(_ context.Context, _ string, limit int) ([]domain.ExportEntry, error) {
	f.limit = limit
	return f.entries, f.err
}

func accountSvc(t *testing.T, deletion bool) (*Service, *fakeStore, *fakeMail, *fakeAccounts) {
	t.Helper()
	svc, st, mail := testSvc(t)
	acc := &fakeAccounts{st: st}
	WithAccounts(acc, deletion)(svc)
	st.accounts["u1"] = domain.Account{ID: "u1", Email: "ann@example.org", Username: "ann", Status: "active", PasswordHash: mustHash(t, testPassword)}
	return svc, st, mail, acc
}

func signIn(email, password string) SignInInput {
	return SignInInput{Email: email, Password: password, IP: "192.0.2.1"}
}

func setStatus(st *fakeStore, status string) {
	a := st.accounts["u1"]
	a.Status = status
	st.accounts["u1"] = a
}

func TestRequestDeletionClosesTheAccount(t *testing.T) {
	svc, st, _, acc := accountSvc(t, true)
	mail := mailer.NewFake() // it validates the message like the real adapter
	svc.mail = mail
	now := time.Date(2026, 12, 19, 10, 0, 0, 500, time.UTC)
	svc.now = func() time.Time { return now }
	at, err := svc.RequestDeletion(t.Context(), st.accounts["u1"], testPassword)
	if err != nil || !at.Equal(time.Date(2027, 1, 2, 10, 0, 0, 0, time.UTC)) || !acc.eraseAfter.Equal(at) || st.accounts["u1"].Status != "closing" {
		t.Fatalf("at %v (stored %v), status %s, %v", at, acc.eraseAfter, st.accounts["u1"].Status, err)
	}
	if sent := mail.Sent(); len(sent) != 1 || sent[0].To[0] != "ann@example.org" || !strings.Contains(sent[0].Text, "2027-01-02 10:00") {
		t.Fatalf("mail %+v", sent)
	}
}

func TestRequestDeletionRefused(t *testing.T) {
	for name, tc := range map[string]struct {
		password string
		off      bool
		setup    func(*Service, *fakeStore, *fakeAccounts)
		code     apperr.Code
	}{
		"switched off":   {password: testPassword, off: true, code: apperr.CodeServiceUnavailable},
		"no store":       {password: testPassword, setup: func(s *Service, _ *fakeStore, _ *fakeAccounts) { s.accounts = nil }, code: apperr.CodeServiceUnavailable},
		"wrong password": {password: "wrong", code: apperr.CodeValidation},
		"no password":    {password: "", code: apperr.CodeValidation},
		"limiter down": {password: testPassword, setup: func(_ *Service, st *fakeStore, _ *fakeAccounts) {
			st.errs = map[string]error{"Hit": errors.New("down")}
		}, code: apperr.CodeInternal},
		"store down":     {password: testPassword, setup: func(_ *Service, _ *fakeStore, a *fakeAccounts) { a.err = errors.New("down") }, code: apperr.CodeInternal},
		"already closed": {password: testPassword, setup: func(_ *Service, _ *fakeStore, a *fakeAccounts) { a.raced = true }, code: apperr.CodeUnauthenticated},
	} {
		t.Run(name, func(t *testing.T) {
			svc, st, mail, acc := accountSvc(t, !tc.off)
			if tc.setup != nil {
				tc.setup(svc, st, acc)
			}
			_, err := svc.RequestDeletion(t.Context(), st.accounts["u1"], tc.password)
			if apperrCode(t, err) != tc.code || st.accounts["u1"].Status != "active" || len(mail.sent) != 0 {
				t.Fatalf("err %v, status %s, %d mails", err, st.accounts["u1"].Status, len(mail.sent))
			}
		})
	}
}

// Guessing the password on this operation is limited, and never uses up the tries of a sign-in: somebody at an open
// session cannot lock the member out.
func TestRequestDeletionLimitIsItsOwn(t *testing.T) {
	svc, st, _, _ := accountSvc(t, true)
	for range deletionLimit {
		if _, err := svc.RequestDeletion(t.Context(), st.accounts["u1"], "wrong"); apperrCode(t, err) != apperr.CodeValidation {
			t.Fatal(err)
		}
	}
	if _, err := svc.RequestDeletion(t.Context(), st.accounts["u1"], testPassword); apperrCode(t, err) != apperr.CodeRateLimited {
		t.Fatalf("past the limit: %v", err)
	}
	if _, err := svc.SignIn(t.Context(), signIn("ann@example.org", testPassword)); err != nil {
		t.Fatalf("sign-in after the limit: %v", err)
	}
}

// The right password says that the account is closing, opens no session and cancels nothing. A wrong one, and any
// other account state, get the answer of an unknown address.
func TestSignInWhileClosing(t *testing.T) {
	svc, st, _, _ := accountSvc(t, true)
	setStatus(st, "closing")
	for range signInAccountLimit + 1 { // the right password is not a failure, so it never locks the member out
		_, err := svc.SignIn(t.Context(), signIn("ann@example.org", testPassword))
		if apperrCode(t, err) != apperr.CodeAccountClosing || len(st.sessions) != 0 || st.accounts["u1"].Status != "closing" {
			t.Fatalf("err %v, %d sessions, status %s", err, len(st.sessions), st.accounts["u1"].Status)
		}
	}
	_, unknown := svc.SignIn(t.Context(), signIn("nobody@example.org", testPassword))
	_, wrong := svc.SignIn(t.Context(), signIn("ann@example.org", "wrong"))
	if apperrCode(t, wrong) != apperr.CodeInvalidCredentials || wrong.Error() != unknown.Error() {
		t.Fatalf("wrong password %v, unknown address %v", wrong, unknown)
	}
}

func TestCancelDeletion(t *testing.T) {
	svc, st, mail, _ := accountSvc(t, false) // cancelling works even where new requests are switched off
	setStatus(st, "closing")
	if err := svc.CancelDeletion(t.Context(), signIn(" Ann@Example.org ", testPassword)); err != nil {
		t.Fatal(err)
	}
	if st.accounts["u1"].Status != "active" || len(st.sessions) != 0 || len(mail.sent) != 1 {
		t.Fatalf("status %s, %d sessions, %d mails", st.accounts["u1"].Status, len(st.sessions), len(mail.sent))
	}
	if _, err := svc.SignIn(t.Context(), signIn("ann@example.org", testPassword)); err != nil {
		t.Fatalf("sign-in after cancelling: %v", err)
	}
}

// Every refusal is the same answer, so this operation tells nothing about an address.
func TestCancelDeletionRefused(t *testing.T) {
	for name, tc := range map[string]struct {
		status, email, password string
		raced                   bool
	}{
		"unknown address": {"closing", "nobody@example.org", testPassword, false},
		"wrong password":  {"closing", "ann@example.org", "wrong", false},
		"active":          {"active", "ann@example.org", testPassword, false},
		"suspended":       {"suspended", "ann@example.org", testPassword, false},
		"erased":          {"deleted", "ann@example.org", testPassword, false},
		"just erased":     {"closing", "ann@example.org", testPassword, true},
	} {
		t.Run(name, func(t *testing.T) {
			svc, st, mail, acc := accountSvc(t, true)
			setStatus(st, tc.status)
			acc.raced = tc.raced
			err := svc.CancelDeletion(t.Context(), signIn(tc.email, tc.password))
			if err == nil || err.Error() != invalidCredentials().Error() || st.accounts["u1"].Status != tc.status || len(mail.sent) != 0 {
				t.Fatalf("err %v, status %s, %d mails", err, st.accounts["u1"].Status, len(mail.sent))
			}
		})
	}
	svc, st, _, acc := accountSvc(t, true)
	setStatus(st, "closing")
	acc.err = errors.New("down")
	if err := svc.CancelDeletion(t.Context(), signIn("ann@example.org", testPassword)); apperrCode(t, err) != apperr.CodeInternal {
		t.Fatalf("store down: %v", err)
	}
	svc.accounts = nil
	if err := svc.CancelDeletion(t.Context(), signIn("ann@example.org", testPassword)); apperrCode(t, err) != apperr.CodeServiceUnavailable {
		t.Fatalf("no store: %v", err)
	}
}

func TestPasswordResetWhileClosing(t *testing.T) {
	svc, st, mail, _ := accountSvc(t, true)
	setStatus(st, "closing")
	if err := svc.RequestPasswordReset(t.Context(), "ann@example.org", "192.0.2.1"); err != nil || len(mail.sent) != 1 || st.accounts["u1"].Status != "closing" {
		t.Fatalf("%v, %d mails, status %s", err, len(mail.sent), st.accounts["u1"].Status)
	}
}

func TestAccountMailFailureAndNoMailer(t *testing.T) {
	svc, st, mail, _ := accountSvc(t, true)
	mail.err = errors.New("smtp down")
	if _, err := svc.RequestDeletion(t.Context(), st.accounts["u1"], testPassword); err != nil {
		t.Fatalf("a lost mail must not undo the request: %v", err)
	}
	setStatus(st, "active")
	svc.mail = nil
	if _, err := svc.RequestDeletion(t.Context(), st.accounts["u1"], testPassword); err != nil {
		t.Fatal(err)
	}
}

func TestSignUpRefusesReservedNames(t *testing.T) {
	svc, st, _, _ := accountSvc(t, true)
	for _, username := range []string{"deleted-account", "private-account"} {
		for _, email := range []string{"new@example.org", "ann@example.org"} { // same answer whether or not the address is known
			err := svc.SignUp(t.Context(), SignUpInput{Email: email, Password: testPassword, Username: username, IP: "192.0.2.1"})
			var ae *apperr.Error
			if !errors.As(err, &ae) || len(ae.Violations) != 1 || ae.Violations[0].Field != "/username" || len(st.accounts) != 1 {
				t.Fatalf("%s, %s: %v, %d accounts", username, email, err, len(st.accounts))
			}
		}
	}
}

func TestExportMyData(t *testing.T) {
	svc, st, _, acc := accountSvc(t, false)
	seedProfile(st, "ann", "u1", domain.VisibilityPublic)
	acct := st.accounts["u1"]
	acc.entries = []domain.ExportEntry{{Kind: "question", ID: "q1"}}
	out, err := svc.ExportMyData(t.Context(), acct)
	if err != nil || !out.Complete || len(out.Entries) != 1 || out.Account.ID != "u1" || out.Profile.Username != "ann" || acc.limit != maxExport+1 {
		t.Fatalf("%+v %v", out, err)
	}
	acc.entries = make([]domain.ExportEntry, maxExport+1)
	if out, err := svc.ExportMyData(t.Context(), acct); err != nil || out.Complete || len(out.Entries) != maxExport {
		t.Fatalf("over the bound: complete %t, %d entries, %v", out.Complete, len(out.Entries), err)
	}
	acc.err = errors.New("down")
	if _, err := svc.ExportMyData(t.Context(), acct); apperrCode(t, err) != apperr.CodeInternal {
		t.Fatalf("store down: %v", err)
	}
	if _, err := svc.ExportMyData(t.Context(), acct); apperrCode(t, err) != apperr.CodeRateLimited {
		t.Fatalf("past the limit: %v", err)
	}
	svc, st, _, _ = accountSvc(t, false)
	if _, err := svc.ExportMyData(t.Context(), st.accounts["u1"]); apperrCode(t, err) != apperr.CodeInternal {
		t.Fatalf("no profile: %v", err)
	}
	svc.accounts = nil
	if _, err := svc.ExportMyData(t.Context(), st.accounts["u1"]); apperrCode(t, err) != apperr.CodeServiceUnavailable {
		t.Fatalf("no store: %v", err)
	}
}

// Sign-up and the erasure job must agree on the hash of a username, and the hash must depend on the secret.
func TestUsernameHasher(t *testing.T) {
	secret := []byte("0123456789abcdef0123456789abcdef")
	svc, _, _, _ := accountSvc(t, true)
	hash := UsernameHasher(secret)
	if hash("ann") != svc.usernameHash("ann") || hash("ann") == hash("bob") || hash("ann") == UsernameHasher([]byte("another secret of thirty-two byte"))("ann") {
		t.Fatal("unexpected username hash")
	}
}

// The page learns that deletion is closed before it asks for a password: the answer is the one RequestDeletion gives.
func TestGetMeSaysWhetherDeletionIsOpen(t *testing.T) {
	for _, open := range []bool{true, false} {
		svc, st, _, _ := accountSvc(t, open)
		seedProfile(st, "ann", "u1", domain.VisibilityPublic)
		view, err := svc.GetMe(t.Context(), st.accounts["u1"])
		if err != nil || view.DeletionOpen != open {
			t.Fatalf("switch %t: view says %t, %v", open, view.DeletionOpen, err)
		}
		_, err = svc.RequestDeletion(t.Context(), st.accounts["u1"], testPassword)
		if (err == nil) != open {
			t.Fatalf("switch %t: request answers %v", open, err)
		}
	}
}

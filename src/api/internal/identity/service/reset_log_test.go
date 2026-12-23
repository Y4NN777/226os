package service

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5/middleware"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/mailer"
)

// captureLogs replaces the process-wide logger: tests that use it are not parallel.
func captureLogs(t *testing.T) *bytes.Buffer {
	t.Helper()
	var logs bytes.Buffer
	prev := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
	t.Cleanup(func() { slog.SetDefault(prev) })
	return &logs
}

// An operator tells an ignored request from a failure by its request id (#374). The address is never logged, and the
// caller gets the same silence each time.
func TestPasswordResetSaysItsResultToOperators(t *testing.T) {
	refused := fmt.Errorf("smtp auth: reply 535: %w", mailer.ErrPermanent)
	for name, tc := range map[string]struct {
		email   string
		prepare func(*fakeStore, *mailer.Fake)
		want    []string
	}{
		"issued":          {"known@example.com", nil, []string{"level=INFO", "result=issued"}},
		"unknown address": {"ghost@example.com", nil, []string{"level=INFO", "result=ignored"}},
		"suspended": {"known@example.com", func(st *fakeStore, _ *mailer.Fake) {
			for id, a := range st.accounts {
				a.Status = "suspended"
				st.accounts[id] = a
			}
		}, []string{"level=INFO", "result=ignored"}},
		"lookup down": {"known@example.com", func(st *fakeStore, _ *mailer.Fake) {
			st.errs = map[string]error{"AccountByEmail": errBoom}
		}, []string{"level=WARN", "result=failed"}},
		"token write down": {"known@example.com", func(st *fakeStore, _ *mailer.Fake) {
			st.errs = map[string]error{"CreatePasswordReset": errBoom}
		}, []string{"level=WARN", "token write failed", "result=failed"}},
		"mail refused": {"known@example.com", func(_ *fakeStore, m *mailer.Fake) { m.FailWith(refused) },
			[]string{"level=WARN", "identity password reset mail failed", "smtp auth: reply 535", "result=failed"}},
		"unexpected mail error": {"known@example.com", func(_ *fakeStore, m *mailer.Fake) { m.FailWith(errors.New("no route to known@example.com")) },
			[]string{"level=WARN", "identity password reset mail failed", "*errors.errorString", "result=failed"}},
	} {
		t.Run(name, func(t *testing.T) {
			logs := captureLogs(t)
			svc, st, mail := linkSvc(t)
			seedAccount(t, st, "known@example.com")
			if tc.prepare != nil {
				tc.prepare(st, mail)
			}
			ctx := context.WithValue(t.Context(), middleware.RequestIDKey, "req-374")
			if err := svc.RequestPasswordReset(ctx, tc.email, "203.0.113.9"); err != nil {
				t.Fatalf("the caller learns something: %v", err)
			}
			out := logs.String()
			for _, want := range append(tc.want, "request_id=req-374") {
				if !strings.Contains(out, want) {
					t.Errorf("no %q in:\n%s", want, out)
				}
			}
			if strings.Contains(out, "@example.com") || (name != "issued" && strings.Contains(out, "result=issued")) {
				t.Errorf("an address, or a wrong result:\n%s", out)
			}
		})
	}
}

func TestSignUpLogsALostVerification(t *testing.T) {
	for name, tc := range map[string]struct {
		prepare func(*fakeStore, *mailer.Fake)
		want    string
	}{
		"mail":  {func(_ *fakeStore, m *mailer.Fake) { m.FailWith(mailer.ErrNotConfigured) }, "identity verification mail failed"},
		"token": {func(st *fakeStore, _ *mailer.Fake) { st.errs = map[string]error{"CreateEmailVerification": errBoom} }, "identity verification token write failed"},
	} {
		t.Run(name, func(t *testing.T) {
			logs := captureLogs(t)
			svc, st, mail := linkSvc(t)
			tc.prepare(st, mail)
			if err := svc.SignUp(t.Context(), SignUpInput{Email: "new@example.com", Password: testPassword, Username: "newbie", UIlang: "en", IP: "203.0.113.1"}); err != nil {
				t.Fatal(err)
			}
			if out := logs.String(); !strings.Contains(out, tc.want) || strings.Contains(out, "@example.com") {
				t.Fatalf("want %q without an address:\n%s", tc.want, out)
			}
		})
	}
}

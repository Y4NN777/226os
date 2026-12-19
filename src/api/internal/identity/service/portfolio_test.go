package service

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/Y4NN777/Tiseo/src/api/internal/identity/domain"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
)

func portfolioPatch(v *string) domain.ProfileWrite {
	return domain.ProfileWrite{Portfolio: domain.PatchField[string]{Present: true, Value: v}}
}

// An accepted link is stored exactly as given: nothing is normalised.
func TestUpdateMyProfilePortfolioAccepted(t *testing.T) {
	prefix := "https://ann.example.org/"
	for _, raw := range []string{
		"https://ann.dev",
		"https://www.example.org/Work/?tab=all#top",
		"https://example.org:8443/a%20b",
		"https://xn--cole-9oa.example",
		prefix + strings.Repeat("a", maxPortfolioRunes-len(prefix)),
	} {
		t.Run(raw[:min(len(raw), 40)], func(t *testing.T) {
			svc, st, _ := testSvc(t)
			seedProfile(st, "ann", "u1", domain.VisibilityPublic)
			prof, err := svc.UpdateMyProfile(context.Background(), "u1", portfolioPatch(&raw))
			if err != nil {
				t.Fatal(err)
			}
			if prof.Portfolio == nil || *prof.Portfolio != raw {
				t.Fatalf("portfolio = %v, want %q unchanged", prof.Portfolio, raw)
			}
		})
	}
}

func TestUpdateMyProfilePortfolioCleared(t *testing.T) {
	svc, st, _ := testSvc(t)
	rec := seedProfile(st, "ann", "u1", domain.VisibilityPublic)
	rec.Portfolio = strp("https://ann.dev")
	st.profiles["ann"] = rec
	prof, err := svc.UpdateMyProfile(context.Background(), "u1", portfolioPatch(nil))
	if err != nil || prof.Portfolio != nil {
		t.Fatalf("portfolio = %v, %v; want cleared", prof.Portfolio, err)
	}
}

func TestUpdateMyProfilePortfolioRefused(t *testing.T) {
	for name, tc := range map[string]struct{ raw, code string }{
		"empty":                {"", "invalid_format"},
		"http":                 {"http://ann.dev", "invalid_format"},
		"javascript":           {"javascript:alert(1)", "invalid_format"},
		"javascript with host": {"javascript://ann.dev/%0aalert(1)", "invalid_format"},
		"data":                 {"data:text/html,<b>x</b>", "invalid_format"},
		"scheme in capitals":   {"HTTPS://ann.dev", "invalid_format"},
		"relative":             {"/ann", "invalid_format"},
		"no scheme":            {"ann.dev", "invalid_format"},
		"scheme relative":      {"//ann.dev", "invalid_format"},
		"opaque":               {"https:ann.dev", "invalid_format"},
		"no host":              {"https:///work", "invalid_format"},
		"host without a dot":   {"https://intranet", "invalid_format"},
		"localhost":            {"https://localhost", "invalid_format"},
		"under localhost":      {"https://app.localhost", "invalid_format"},
		"ipv4":                 {"https://192.0.2.1/", "invalid_format"},
		"ipv4 short":           {"https://127.1", "invalid_format"},
		"ipv4 hexadecimal":     {"https://0x7f.0x1", "invalid_format"},
		"ipv6":                 {"https://[2001:db8::1]/", "invalid_format"},
		"user and password":    {"https://ann:secret@ann.dev", "invalid_format"},
		"user":                 {"https://github.com@ann.dev", "invalid_format"},
		"empty user":           {"https://@ann.dev", "invalid_format"},
		"leading space":        {" https://ann.dev", "invalid_format"},
		"trailing space":       {"https://ann.dev ", "invalid_format"},
		"inner space":          {"https://ann.dev/a b", "invalid_format"},
		"no-break space":       {"https://ann.dev/a\u00a0b", "invalid_format"},
		"new line":             {"https://ann.dev/\nx", "invalid_format"},
		"tab":                  {"https://ann.dev/\tx", "invalid_format"},
		"NUL":                  {"https://ann.dev/\x00", "invalid_format"},
		"text direction mark":  {"https://ann.dev/\u202egpj", "invalid_format"},
		"invalid UTF-8":        {"https://ann.dev/\xff", "invalid_format"},
		"backslash":            {"https://ann.dev\\@evil.example", "invalid_format"},
		"look-alike letters":   {"https://\u0430nn.dev", "invalid_format"},
		"empty label":          {"https://ann..dev", "invalid_format"},
		"trailing dot":         {"https://ann.dev.", "invalid_format"},
		"empty port":           {"https://ann.dev:", "invalid_format"},
		"port out of range":    {"https://ann.dev:70000", "invalid_format"},
		"bad escape":           {"https://ann.dev/%zz", "invalid_format"},
		"too long":             {"https://ann.dev/" + strings.Repeat("a", maxPortfolioRunes), "too_long"},
	} {
		t.Run(name, func(t *testing.T) {
			svc, st, _ := testSvc(t)
			seedProfile(st, "ann", "u1", domain.VisibilityPublic)
			_, err := svc.UpdateMyProfile(context.Background(), "u1", portfolioPatch(&tc.raw))
			var ae *apperr.Error
			if !errors.As(err, &ae) || ae.Code != apperr.CodeValidation {
				t.Fatalf("err = %v, want a validation error", err)
			}
			if want := (apperr.Violation{Field: "/portfolio_url", Code: tc.code}); len(ae.Violations) != 1 || ae.Violations[0] != want {
				t.Fatalf("violations = %+v, want only %+v", ae.Violations, want)
			}
			if st.profiles["ann"].Portfolio != nil {
				t.Fatal("a refused link was stored")
			}
		})
	}
}

// The link follows its own audience, exactly like the GitHub field.
func TestGetProfilePortfolioAudiences(t *testing.T) {
	for _, tc := range []struct {
		audience                 domain.Visibility
		anonymous, member, owner bool
	}{
		{domain.VisibilityPublic, true, true, true},
		{domain.VisibilityMembers, false, true, true},
		{domain.VisibilityPrivate, false, false, true},
	} {
		t.Run(string(tc.audience), func(t *testing.T) {
			svc, st, _ := testSvc(t)
			rec := seedProfile(st, "ann", "u1", domain.VisibilityPublic)
			rec.Portfolio = strp("https://ann.dev")
			rec.VisPortfolio = tc.audience
			st.profiles["ann"] = rec
			for caller, want := range map[string]bool{"": tc.anonymous, "u2": tc.member, "u1": tc.owner} {
				pub, err := svc.GetProfile(context.Background(), "ann", caller)
				if err != nil {
					t.Fatal(err)
				}
				if got := pub.Portfolio != nil; got != want {
					t.Errorf("caller %q sees the link = %t, want %t", caller, got, want)
				}
			}
		})
	}
}

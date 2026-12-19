package config_test

import (
	"testing"

	"github.com/Y4NN777/226os/src/api/internal/platform/config"
)

// ACCOUNT_DELETION is off in every environment unless somebody writes true (ADR-0019).
func TestLoadAccountDeletion(t *testing.T) {
	for value, want := range map[string]struct{ on, err bool }{
		"": {}, "false": {}, "true": {on: true}, "1": {err: true}, "TRUE": {err: true},
	} {
		got, err := config.LoadAccountDeletion(func(string) string { return value })
		if got != want.on || (err != nil) != want.err {
			t.Errorf("%q: %v %v", value, got, err)
		}
	}
	for _, appEnv := range []string{"local-dev", "staging-test", "production-live"} {
		env := map[string]string{
			"APP_ENV": appEnv, "DATABASE_URL": "postgres://u@h/db", "CURSOR_KEY": keyURL, "APP_BASE_URL": "https://staging.example",
		}
		cfg, err := config.Load(func(k string) string { return env[k] })
		if err != nil || cfg.AccountDeletion {
			t.Fatalf("%s: deletion %v, %v; want off", appEnv, cfg.AccountDeletion, err)
		}
		env["ACCOUNT_DELETION"] = "maybe"
		if _, err := config.Load(func(k string) string { return env[k] }); err == nil {
			t.Fatalf("%s: an invalid value fails the load", appEnv)
		}
	}
}

package weburl_test

import (
	"testing"

	"github.com/Y4NN777/226os/src/api/internal/platform/weburl"
)

func TestValid(t *testing.T) {
	for raw, want := range map[string]bool{
		"https://ann.dev":                  true,
		"https://example.org:8443/a%20b#x": true,
		"https://xn--cole-9oa.example/":    true,
		"http://ann.dev":                   false,
		"HTTPS://ann.dev":                  false,
		"javascript:alert(1)":              false,
		"https://me:pw@ann.dev":            false,
		"https://ann.dev:":                 false,
		"https://ann.dev:0":                false,
		"https://ann.dev:99999":            false,
		"https://127.0.0.1/":               false,
		"https://[::1]/":                   false,
		"https://[::1":                     false,
		"https://localhost/":               false,
		"https://app.localhost/":           false,
		"https://école.example/":           false,
		"https://ann.dev/a b":              false,
		"https://ann.dev/\u202egnp.exe":    false,
		"https://ann.dev\\@evil.example":   false,
		"https://ann.dev/\xff":             false,
	} {
		if got := weburl.Valid(raw); got != want {
			t.Errorf("%q: %v", raw, got)
		}
	}
}

func TestCleanWritesTheSamePageTheSameWay(t *testing.T) {
	for raw, want := range map[string]string{
		"https://Blog.Example:443": "https://blog.example/",
		"https://blog.example/a?utm_source=x&id=3&UTM_Medium=y&fbclid=z#top": "https://blog.example/a?id=3",
		"https://blog.example/a?":         "https://blog.example/a",
		"https://blog.example/a?b=2&a=1":  "https://blog.example/a?b=2&a=1",
		"https://blog.example///2026//a/": "https://blog.example/2026/a/",
		"https://blog.example//":          "https://blog.example/",
		"https://blog.example/a%2Fb":      "https://blog.example/a%2Fb",
	} {
		got, host, ok := weburl.Clean(raw)
		if !ok || got != want || host != "blog.example" {
			t.Errorf("%q: %q %q %v, want %q", raw, got, host, ok, want)
		}
	}
	if _, _, ok := weburl.Clean("http://blog.example"); ok {
		t.Error("an address without https was accepted")
	}
}

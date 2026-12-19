package feed

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Y4NN777/Tiseo/src/api/internal/industry/domain"
)

// testServer answers locally; the returned client has no dial guard, which refuses loopback and is tested on its own.
func testServer(t *testing.T, h http.HandlerFunc) (*Client, string) {
	t.Helper()
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return &Client{http: newHTTPClient(nil)}, srv.URL
}

func TestFetchIsConditionalAndAnonymous(t *testing.T) {
	var got http.Header
	c, base := testServer(t, func(w http.ResponseWriter, r *http.Request) {
		got = r.Header.Clone()
		if r.Header.Get("If-None-Match") == `"v1"` {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		w.Header().Set("ETag", `"v1"`)
		w.Header().Set("Last-Modified", strings.Repeat("x", maxValidator+1))
		_, _ = w.Write([]byte("<rss/>"))
	})
	first, err := c.Fetch(t.Context(), base, domain.Validators{})
	if err != nil || string(first.Body) != "<rss/>" || first.NotModified || first.Validators != (domain.Validators{ETag: `"v1"`}) {
		t.Fatalf("%+v %v", first, err)
	}
	if got.Get("If-None-Match") != "" || got.Get("If-Modified-Since") != "" {
		t.Fatalf("a first request is not conditional: %v", got)
	}
	v := domain.Validators{ETag: `"v1"`, LastModified: "Fri, 18 Dec 2026 10:30:00 GMT"}
	second, err := c.Fetch(t.Context(), base, v)
	if err != nil || !second.NotModified || second.Validators != v || got.Get("If-Modified-Since") != v.LastModified {
		t.Fatalf("%+v %v %v", second, err, got)
	}
	for _, name := range []string{"Cookie", "Referer", "From"} {
		if got.Get(name) != "" {
			t.Errorf("%s was sent", name)
		}
	}
	if ua := got.Get("User-Agent"); ua != userAgent || strings.Contains(strings.ToLower(ua), "stack") || strings.Contains(ua, "@") {
		t.Errorf("User-Agent %q", ua)
	}
}

func TestFetchRefusesRedirectsErrorsAndLargeBodies(t *testing.T) {
	c, base := testServer(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/missing":
			http.NotFound(w, r)
		case "/moved":
			http.Redirect(w, r, "http://169.254.169.254/", http.StatusFound)
		case "/short":
			w.Header().Set("Content-Length", "100")
			_, _ = w.Write([]byte("cut")) // the body ends before its length: a read error
		default:
			_, _ = w.Write([]byte(strings.Repeat("x", maxBody+1)))
		}
	})
	for _, address := range []string{base + "/missing", base + "/moved", base + "/short", base + "/big", "http://[::1]:0", "http://bad host"} {
		if _, err := c.Fetch(t.Context(), address, domain.Validators{}); err == nil {
			t.Errorf("%s: want an error", address)
		}
	}
}

func TestDialGuardRefusesInternalAddresses(t *testing.T) {
	for _, addr := range []string{
		"127.0.0.1:443", "10.0.0.1:443", "169.254.169.254:443", "[::1]:443", "[fe80::1%eth0]:443", "[::ffff:10.0.0.1]:443",
		"100.64.0.1:443", "192.0.2.1:443", "8.8.8.8:80", "nonsense", "host:443",
	} {
		if err := control("tcp", addr, nil); !errors.Is(err, errBlockedAddress) {
			t.Errorf("%s: %v", addr, err)
		}
	}
	if err := control("tcp", "185.199.108.133:443", nil); err != nil {
		t.Fatalf("public address: %v", err)
	}
	// The production client dials through the guard: a loopback server is refused.
	srv := httptest.NewTLSServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	defer srv.Close()
	c := New()
	if c.http.Transport.(*http.Transport).Proxy != nil || c.http.Timeout != requestTimeout {
		t.Fatal("no proxy, and a timeout")
	}
	if _, err := c.Fetch(context.Background(), srv.URL, domain.Validators{}); !errors.Is(err, errBlockedAddress) {
		t.Fatalf("loopback through the guard: %v", err)
	}
}

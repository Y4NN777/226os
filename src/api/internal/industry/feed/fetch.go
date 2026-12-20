package feed

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"syscall"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/industry/domain"
)

const (
	requestTimeout = 20 * time.Second
	dialTimeout    = 5 * time.Second
	maxBody        = 2 << 20
	maxValidator   = 200 // industry_sources checks on etag and last_modified
	// userAgent says what the request is, and nothing about who sends it.
	userAgent = "Mozilla/5.0 (compatible; feed reader)"
)

var errBlockedAddress = errors.New("industry: address not allowed")

// blocked are special-purpose ranges that netip still calls global unicast (RFC 6890 and successors).
// The same guard protects identity/committers and build/github.
var blocked = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"),
	netip.MustParsePrefix("100.64.0.0/10"),
	netip.MustParsePrefix("192.0.0.0/24"),
	netip.MustParsePrefix("192.0.2.0/24"),
	netip.MustParsePrefix("198.18.0.0/15"),
	netip.MustParsePrefix("198.51.100.0/24"),
	netip.MustParsePrefix("203.0.113.0/24"),
	netip.MustParsePrefix("240.0.0.0/4"),
	netip.MustParsePrefix("64:ff9b::/96"),
	netip.MustParsePrefix("2001::/32"),
	netip.MustParsePrefix("2001:db8::/32"),
	netip.MustParsePrefix("2002::/16"),
}

// Response is a feed as its source sent it. NotModified means it did not change since the validators given.
type Response struct {
	Body        []byte
	Validators  domain.Validators
	NotModified bool
}

// Client reads the feeds of the list.
type Client struct{ http *http.Client }

// New returns the production client: no redirect, no proxy, no cookie, and a dial check that lets only public unicast
// addresses on port 443 through.
func New() *Client { return &Client{http: newHTTPClient(control)} }

func newHTTPClient(check func(network, address string, c syscall.RawConn) error) *http.Client {
	dialer := &net.Dialer{Timeout: dialTimeout, Control: check}
	return &http.Client{
		Timeout: requestTimeout,
		Transport: &http.Transport{
			Proxy:                  nil,
			DialContext:            dialer.DialContext,
			ForceAttemptHTTP2:      true,
			TLSHandshakeTimeout:    dialTimeout,
			ResponseHeaderTimeout:  requestTimeout,
			MaxResponseHeaderBytes: 16 << 10,
			MaxIdleConns:           2,
			IdleConnTimeout:        30 * time.Second,
		},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
}

// control runs after name resolution on the address actually dialled, so a name that resolves to an internal address is
// refused too.
func control(_, address string, _ syscall.RawConn) error {
	host, port, err := net.SplitHostPort(address)
	if err != nil || port != "443" {
		return errBlockedAddress
	}
	ip, err := netip.ParseAddr(host)
	if err != nil {
		return errBlockedAddress
	}
	ip = ip.Unmap()
	if !ip.IsGlobalUnicast() || ip.IsPrivate() || ip.Zone() != "" {
		return errBlockedAddress
	}
	for _, p := range blocked {
		if p.Contains(ip) {
			return errBlockedAddress
		}
	}
	return nil
}

// Fetch reads one feed, only if it changed since v. Anything but a 304 or a 200 of at most 2 MiB is an error: a moved
// feed is corrected in the list, not followed.
func (c *Client) Fetch(ctx context.Context, address string, v domain.Validators) (Response, error) {
	ctx, cancel := context.WithTimeout(ctx, requestTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return Response{}, fmt.Errorf("industry: request: %w", err)
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Accept", "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8")
	if v.ETag != "" {
		req.Header.Set("If-None-Match", v.ETag)
	}
	if v.LastModified != "" {
		req.Header.Set("If-Modified-Since", v.LastModified)
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return Response{}, fmt.Errorf("industry: fetch: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode == http.StatusNotModified {
		return Response{NotModified: true, Validators: v}, nil
	}
	if resp.StatusCode != http.StatusOK {
		return Response{}, fmt.Errorf("industry: status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBody+1))
	if err != nil {
		return Response{}, fmt.Errorf("industry: read: %w", err)
	}
	if len(body) > maxBody {
		return Response{}, errors.New("industry: feed larger than 2 MiB")
	}
	return Response{Body: body, Validators: domain.Validators{
		ETag: validator(resp.Header.Get("ETag")), LastModified: validator(resp.Header.Get("Last-Modified")),
	}}, nil
}

// validator drops a header too long to be stored: the next request is then simply not conditional.
func validator(h string) string {
	if len(h) > maxValidator {
		return ""
	}
	return h
}

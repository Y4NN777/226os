// Package weburl is the one rule for a web address given by somebody else: a portfolio, a shared reading, the link of
// a feed. Nothing here opens an address.
package weburl

import (
	"net/url"
	"path"
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

// domainName is a name in ASCII: two labels or more, the last one starting with a letter, so no IPv4 address in any
// notation passes. An accented name is written in its xn-- form, which also keeps look-alike letters out.
var domainName = regexp.MustCompile(`^(?i:(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?)$`)

// Valid accepts an absolute https address on a public-looking domain name: no password, no IP address, no invisible or
// control character, no backslash.
func Valid(raw string) bool {
	_, ok := parse(raw)
	return ok
}

func parse(raw string) (*url.URL, bool) {
	if !strings.HasPrefix(raw, "https://") || !utf8.ValidString(raw) ||
		strings.ContainsFunc(raw, func(r rune) bool {
			return r == '\\' || unicode.IsSpace(r) || unicode.In(r, unicode.Cc, unicode.Cf)
		}) {
		return nil, false
	}
	u, err := url.Parse(raw)
	if err != nil || u.User != nil || strings.HasSuffix(u.Host, ":") {
		return nil, false
	}
	if p := u.Port(); p != "" {
		if n, err := strconv.ParseUint(p, 10, 16); err != nil || n == 0 {
			return nil, false
		}
	}
	host := strings.ToLower(u.Hostname())
	return u, domainName.MatchString(host) && !strings.HasSuffix(host, ".localhost")
}

// trackers are query parameters that say where a reader comes from. utm_ is matched as a prefix.
var trackers = map[string]bool{
	"fbclid": true, "gclid": true, "dclid": true, "msclkid": true, "yclid": true, "igshid": true, "mc_cid": true, "mc_eid": true,
	"_hsenc": true, "_hsmi": true, "ref_src": true, "cmpid": true,
}

// Clean returns a valid address in one form, so that the same page is written the same way: host in lower case, no
// default port, no repeated slash, no fragment and no tracking parameter. host is its domain name. ok is false when the
// address is not valid.
func Clean(raw string) (address, host string, ok bool) {
	u, ok := parse(raw)
	if !ok {
		return "", "", false
	}
	kept := []string{}
	for _, part := range strings.Split(u.RawQuery, "&") {
		name, _, _ := strings.Cut(part, "=")
		if lower := strings.ToLower(name); part != "" && !trackers[lower] && !strings.HasPrefix(lower, "utm_") {
			kept = append(kept, part)
		}
	}
	u.RawQuery, u.ForceQuery, u.Fragment, u.RawFragment = strings.Join(kept, "&"), false, "", ""
	u.Host = strings.TrimSuffix(strings.ToLower(u.Host), ":443")
	if strings.Contains(u.Path, "//") {
		slash := strings.HasSuffix(u.Path, "/")
		if u.Path, u.RawPath = path.Clean(u.Path), ""; slash && u.Path != "/" {
			u.Path += "/"
		}
	}
	if u.Path == "" {
		u.Path = "/"
	}
	return u.String(), u.Hostname(), true
}

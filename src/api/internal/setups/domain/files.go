package domain

import (
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

// MaxPath is the longest path of a file, in characters.
const MaxPath = 240

// Kind is what a file is for, read from its path alone.
type Kind string

// The kinds of file. KindOther is everything that is kept without being counted as a piece.
const (
	KindSkills   Kind = "skills"
	KindAgents   Kind = "agents"
	KindHooks    Kind = "hooks"
	KindCommands Kind = "commands"
	KindMCP      Kind = "mcp"
	KindRules    Kind = "rules"
	KindOther    Kind = "other"
)

// kinds is tried in order: the first pattern that matches wins.
var kinds = []struct {
	kind    Kind
	pattern *regexp.Regexp
}{
	{KindSkills, regexp.MustCompile(`(?i)(^|/)SKILL\.md$`)},
	{KindAgents, regexp.MustCompile(`(?i)(^|/)agents/[^/]+\.(md|toml|ya?ml)$`)},
	{KindHooks, regexp.MustCompile(`(?i)(^|/)hooks?/[^/]+$`)},
	{KindCommands, regexp.MustCompile(`(?i)(^|/)commands/.+\.md$`)},
	{KindMCP, regexp.MustCompile(`(?i)(^|/)\.?mcp\.json$`)},
	{KindRules, regexp.MustCompile(`(?i)(^|/)(AGENTS|CLAUDE|GEMINI)\.md$|(^|/)\.cursorrules$|\.mdc$|(^|/)rules/.+\.md$`)},
}

// Classify tells what a file is for.
func Classify(path string) Kind {
	for _, k := range kinds {
		if k.pattern.MatchString(path) {
			return k.kind
		}
	}
	return KindOther
}

var drive = regexp.MustCompile(`^[A-Za-z]:/`)

// ValidPath accepts a relative path with "/" between its parts: no absolute path, no "." or ".." part, no empty part,
// no backslash and no character that is invisible or reorders the text.
func ValidPath(path string) bool {
	if utf8.RuneCountInString(path) > MaxPath || drive.MatchString(path) || strings.ContainsFunc(path, hidden) {
		return false
	}
	for _, part := range strings.Split(path, "/") {
		if part == "" || part == "." || part == ".." {
			return false
		}
	}
	return true
}

func hidden(r rune) bool {
	return r == '\\' || r == utf8.RuneError || unicode.IsControl(r) || Reorders(r)
}

// Reorders reports whether r is a bidirectional control, which can make a text read as something else.
func Reorders(r rune) bool {
	return r >= '\u202a' && r <= '\u202e' || r >= '\u2066' && r <= '\u2069'
}

var private = regexp.MustCompile(`(?i)(^|/)(\.env[^/]*|id_(rsa|ed25519)[^/]*|credentials[^/]*)$|\.(pem|key|p12|pfx|kdbx)$`)

// PrivateName reports whether the name of a file says that it holds keys or passwords.
func PrivateName(path string) bool { return private.MatchString(path) }

// space stands for the \s of JavaScript, wider than the one of Go.
const space = `[\s\v\p{Z}\x{feff}]*`

// secret is the pattern the browser also uses.
var secret = regexp.MustCompile(`(?i)\bsk-[\w-]{16,}|gh[pousr]_\w{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|xox[abp]-[\w-]{10,}|` +
	`(?:api[_-]?key|token|secret|password)["']?` + space + `[:=]` + space + `["']?[\w-]{16,}`)

// LooksSecret reports whether a text seems to hold a key, a token or a password.
func LooksSecret(text string) bool { return secret.MatchString(text) }

// IsText reports whether a decoded content was text. The JSON decoder writes U+FFFD for bytes that are not UTF-8, as a
// browser does when it reads a binary file, so that character means the original is lost.
func IsText(content string) bool {
	return !strings.ContainsAny(content, "\x00\uFFFD")
}

// maxURL is the longest address of a repository or folder, in characters.
const maxURL = 500

var gitHubURL = regexp.MustCompile(`^https://github\.com/([A-Za-z0-9][A-Za-z0-9-]{0,38})/([\w.-]{1,100})((?:/tree(?:/[\w.-]+)+)?)/?$`)

// CleanGitHubURL returns the address of a public repository, or of one of its folders, without a final slash or ".git".
// It refuses any other host, page, query or fragment. The address is never opened.
func CleanGitHubURL(raw string) (string, bool) {
	m := gitHubURL.FindStringSubmatch(raw)
	if m == nil || len(raw) > maxURL {
		return "", false
	}
	repo := strings.TrimSuffix(m[2], ".git")
	if repo == "" {
		return "", false
	}
	address := m[1] + "/" + repo + m[3]
	return "https://github.com/" + address, ValidPath(address)
}

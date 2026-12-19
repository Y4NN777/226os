package domain

import (
	"strings"
	"testing"
)

func TestClassify(t *testing.T) {
	for path, want := range map[string]Kind{
		"SKILL.md":                   KindSkills,
		"skills/review/skill.MD":     KindSkills,
		"rules/SKILL.md":             KindSkills, // the first pattern wins
		"skills/review/notes.md":     KindOther,
		"agents/lead.md":             KindAgents,
		".claude/agents/lead.toml":   KindAgents,
		"agents/lead.yml":            KindAgents,
		"agents/AGENTS.md":           KindAgents,
		"agents/lead.py":             KindOther,
		"agents/team/lead.md":        KindOther,
		"my-agents/lead.md":          KindOther,
		"hook/stop.sh":               KindHooks,
		".claude/hooks/stop.py":      KindHooks,
		"hooks/a/b.py":               KindOther,
		"commands/git/commit.md":     KindCommands,
		"commands/commit.sh":         KindOther,
		".mcp.json":                  KindMCP,
		"conf/mcp.json":              KindMCP,
		"conf/amcp.json":             KindOther,
		"AGENTS.md":                  KindRules,
		"web/CLAUDE.md":              KindRules,
		"GEMINI.md":                  KindRules,
		".cursorrules":               KindRules,
		".cursor/anything/style.mdc": KindRules,
		"rules/go/errors.md":         KindRules,
		"MY-AGENTS.md":               KindOther,
		"README.md":                  KindOther,
	} {
		if got := Classify(path); got != want {
			t.Errorf("%s: %s, want %s", path, got, want)
		}
	}
}

func TestValidPath(t *testing.T) {
	for path, want := range map[string]bool{
		"AGENTS.md":                        true,
		".claude/agents/équipe du soir.md": true,
		"a..b/..c/d...":                    true,
		strings.Repeat("é", MaxPath):       true,
		strings.Repeat("a", MaxPath+1):     false,
		"":                                 false,
		"/etc/passwd":                      false,
		"../secret.md":                     false,
		"a/../../b.md":                     false,
		"a/..":                             false,
		"./a.md":                           false,
		"a//b.md":                          false,
		"a/":                               false,
		`..\windows`:                       false,
		"C:/windows":                       false,
		"a\x00.md":                         false,
		"a\n.md":                           false,
		"a\u0085.md":                       false,
		"a\u202edm.exe":                    false,
		"a\u2066b.md":                      false,
		"a\uFFFD.md":                       false,
	} {
		if got := ValidPath(path); got != want {
			t.Errorf("%q: %v", path, got)
		}
	}
}

func TestPrivateName(t *testing.T) {
	for path, want := range map[string]bool{
		".env": true, "api/.env.local": true, ".ENV": true, "id_rsa": true, "ssh/id_rsa.pub": true, "id_ed25519": true,
		"credentials": true, "aws/credentials.json": true, "tls/site.pem": true, "a.KEY": true, "a.p12": true, "a.pfx": true, "a.kdbx": true,
		"env.md": false, "docs/environment.md": false, "keys.md": false, "a.key.md": false, "my-credentials.md": false, ".env/readme.md": false,
	} {
		if got := PrivateName(path); got != want {
			t.Errorf("%s: %v", path, got)
		}
	}
}

func TestLooksSecret(t *testing.T) {
	run := strings.Repeat("a1", 10)
	for text, want := range map[string]bool{
		"sk-" + run:                           true,
		"SK-" + run:                           true,
		"ghp_" + run:                          true,
		"ghs_" + run:                          true,
		"AKIA" + "ABCDEFGHIJKLMNOP":           true,
		"-----BEGIN " + "RSA PRIVATE KEY":     true,
		"-----BEGIN " + "PRIVATE KEY-----":    true,
		"xoxb-" + run:                         true,
		"API_KEY=" + run:                      true,
		`"apiKey": "` + run + `"`:             true,
		"password\u00a0: '" + run:             true, // a space of JavaScript, not of Go
		"token\v=\u2028" + run:                true,
		"secret = ${MY_LONG_VARIABLE_NAME_1}": false,
		"token: short":                        false,
		"sk-short":                            false,
		"task-coordination-strategies":        false,
		"-----BEGIN PUBLIC KEY-----":          false,
		"Never commit a password or a token.": false,
	} {
		if got := LooksSecret(text); got != want {
			t.Errorf("%q: %v", text, got)
		}
	}
}

func TestIsText(t *testing.T) {
	for content, want := range map[string]bool{"": true, "a\tb\r\n\x1b[0m é": true, "a\x00b": false, "a\uFFFDb": false} {
		if got := IsText(content); got != want {
			t.Errorf("%q: %v", content, got)
		}
	}
}

func TestCleanGitHubURL(t *testing.T) {
	for raw, want := range map[string]string{
		"https://github.com/Org/My.Repo":                                      "https://github.com/Org/My.Repo",
		"https://github.com/org/repo/":                                        "https://github.com/org/repo",
		"https://github.com/org/repo.git":                                     "https://github.com/org/repo",
		"https://github.com/org/repo/tree/main":                               "https://github.com/org/repo/tree/main",
		"https://github.com/org/repo/tree/feat/x/.claude/Agents/":             "https://github.com/org/repo/tree/feat/x/.claude/Agents",
		"http://github.com/org/repo":                                          "",
		"https://www.github.com/org/repo":                                     "",
		"https://github.com.evil.example/org/repo":                            "",
		"https://gitlab.com/org/repo":                                         "",
		"https://me:pw@github.com/org/repo":                                   "",
		"https://github.com:443/org/repo":                                     "",
		"https://github.com/org":                                              "",
		"https://github.com/org/repo/blob/main/a.md":                          "",
		"https://github.com/org/repo/tree/":                                   "",
		"https://github.com/org/repo?tab=readme":                              "",
		"https://github.com/org/repo#readme":                                  "",
		"https://github.com/org/..":                                           "",
		"https://github.com/org/.git":                                         "",
		"https://github.com/org/repo/tree/main/../x":                          "",
		"https://github.com/org/repo\n":                                       "",
		"javascript:alert(1)//https://github.com/org/repo":                    "",
		"https://github.com/org/repo/tree/" + strings.Repeat("a/", 250) + "a": "",
	} {
		if got, ok := CleanGitHubURL(raw); ok != (want != "") || ok && got != want {
			t.Errorf("%q: %q %v", raw, got, ok)
		}
	}
}

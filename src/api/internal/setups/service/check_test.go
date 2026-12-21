package service

import (
	"errors"
	"fmt"
	"reflect"
	"strings"
	"testing"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups/domain"
)

// key looks like a secret for the check; it is built here so that no scanner takes the source for a leak.
var key = "ghp_" + strings.Repeat("a1", 12)

func files(list ...domain.File) domain.Draft {
	d := draft()
	d.Source, d.Files = domain.SourceFiles, list
	return d
}

func file(path, content string) domain.File { return domain.File{Path: path, Content: content} }

func draft() domain.Draft {
	return domain.Draft{
		Title: "Mes notebooks relus par un agent", Summary: "Moins d’erreurs avant chaque envoi.", Professions: []string{"data"},
		Tools: []string{"Cursor"}, Steps: []string{"Je décris la tâche", "Je relis le plan"}, Source: domain.SourceText,
	}
}

func with(f func(*domain.Draft)) domain.Draft {
	d := draft()
	f(&d)
	return d
}

func TestCheckCleansAndClassifies(t *testing.T) {
	d := files(file("skills/review/SKILL.md", "Lis avant."), domain.File{Path: "notes.md", Kind: domain.KindSkills, Content: ""})
	d.Title, d.Lesson, d.GitHubURL = "  Mes notebooks\n relus\u202e ", " Trop\tlong. ", "https://github.com/Org/repo/"
	got, err := check(d)
	want := domain.NewSetup{
		Title: "Mes notebooks relus", Summary: d.Summary, Lesson: "Trop long.", GitHubURL: "https://github.com/Org/repo",
		Professions: d.Professions, Tools: d.Tools, Steps: d.Steps, Source: domain.SourceFiles,
		Files:      []domain.File{{Path: "skills/review/SKILL.md", Kind: domain.KindSkills, Content: "Lis avant."}, {Path: "notes.md", Kind: domain.KindOther}},
		Visibility: domain.VisibilityProfile, // unless the member says otherwise
	}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("%+v %v", got, err)
	}
}

func TestCheckSources(t *testing.T) {
	if got, err := check(draft()); err != nil || len(got.Files) != 0 {
		t.Fatalf("steps alone: %+v %v", got, err)
	}
	got, err := check(with(func(d *domain.Draft) { d.Steps, d.Text = nil, "Toujours un test d’abord.\r\n" }))
	if err != nil || len(got.Files) != 1 || got.Files[0] != (domain.File{Path: "AGENTS.md", Kind: domain.KindRules, Content: "Toujours un test d’abord.\r\n"}) {
		t.Fatalf("text: %+v %v", got, err)
	}
	got, err = check(with(func(d *domain.Draft) {
		d.Source, d.GitHubURL = domain.SourceGitHub, "https://github.com/org/repo/tree/main/skills"
	}))
	if err != nil || len(got.Files) != 0 || got.GitHubURL != "https://github.com/org/repo/tree/main/skills" {
		t.Fatalf("github: %+v %v", got, err)
	}
}

// Every refusal names the field or the file, and no answer repeats what was found.
func TestCheckRefusals(t *testing.T) {
	many := make([]domain.File, maxFiles+1)
	heavy := make([]domain.File, 11)
	for i := range heavy {
		heavy[i] = file(fmt.Sprintf("%d.md", i), strings.Repeat("a", maxFileBytes))
	}
	for name, tc := range map[string]struct {
		in                  domain.Draft
		field, code, detail string
	}{
		"short title":         {with(func(d *domain.Draft) { d.Title = "Court" + strings.Repeat(" ", 20) }), "/title", "too_short", ""},
		"long summary":        {with(func(d *domain.Draft) { d.Summary = strings.Repeat("é", maxSummary+1) }), "/summary", "too_long", ""},
		"secret in title":     {with(func(d *domain.Draft) { d.Title = "Ma clé est " + key }), "/title", "invalid_value", ""},
		"split secret":        {with(func(d *domain.Draft) { d.Title = "Ma clé est " + key[:6] + "\u202e" + key[6:] }), "/title", "invalid_value", ""},
		"secret in summary":   {with(func(d *domain.Draft) { d.Summary = "Ma clé est " + key }), "/summary", "invalid_value", ""},
		"secret in lesson":    {with(func(d *domain.Draft) { d.Lesson = key }), "/lesson", "invalid_value", ""},
		"secret in a tool":    {with(func(d *domain.Draft) { d.Tools = []string{"Cursor", key} }), "/tools/1", "invalid_value", ""},
		"secret in a step":    {with(func(d *domain.Draft) { d.Steps = []string{"Je relis", key} }), "/steps/1", "invalid_value", ""},
		"secret in the text":  {with(func(d *domain.Draft) { d.Text = "a\nAPI_KEY=" + key }), "/text", "invalid_value", ""},
		"secret in address":   {with(func(d *domain.Draft) { d.GitHubURL = "https://github.com/org/" + key }), "/github_url", "invalid_value", ""},
		"blank tool":          {with(func(d *domain.Draft) { d.Tools = []string{" "} }), "/tools/0", "too_short", ""},
		"tool twice":          {with(func(d *domain.Draft) { d.Tools = []string{"Cursor", " Cursor"} }), "/tools/1", "duplicate", ""},
		"blank step":          {with(func(d *domain.Draft) { d.Steps = []string{"\n", "b"} }), "/steps/0", "too_short", ""},
		"no text":             {with(func(d *domain.Draft) { d.Steps, d.Text = d.Steps[:1], " \n" }), "/text", "required", ""},
		"long text":           {with(func(d *domain.Draft) { d.Text = strings.Repeat("é", maxText+1) }), "/text", "too_long", ""},
		"NUL in the text":     {with(func(d *domain.Draft) { d.Text = "a\x00" }), "/text", "invalid_format", ""},
		"no address":          {with(func(d *domain.Draft) { d.Source = domain.SourceGitHub }), "/github_url", "required", ""},
		"another host":        {with(func(d *domain.Draft) { d.GitHubURL = "https://evil.example/org/repo" }), "/github_url", "invalid_format", ""},
		"files, wrong source": {with(func(d *domain.Draft) { d.Files = []domain.File{file("a.md", "a")} }), "/files", "invalid_value", ""},
		"text, wrong source": {with(func(d *domain.Draft) {
			d.Source, d.Files, d.Text = domain.SourceFiles, []domain.File{file("a.md", "a")}, "x"
		}), "/text", "invalid_value", ""},
		"no file":          {files(), "/files", "required", ""},
		"too many files":   {files(many...), "/files", "too_many_items", ""},
		"path traversal":   {files(file("ok.md", ""), file("../../etc/passwd", "")), "/files/1/path", "invalid_format", "files[1]"},
		"absolute path":    {files(file("/etc/passwd", "")), "/files/0/path", "invalid_format", "files[0]"},
		"duplicate path":   {files(file("a/b.md", "1"), file("a/b.md", "2")), "/files/1/path", "duplicate", "a/b.md"},
		"private name":     {files(file("api/.env.local", "")), "/files/0/path", "invalid_value", "api/.env.local"},
		"secret in a path": {files(file(key+".md", "")), "/files/0/path", "invalid_value", "files[0]"},
		"secret in a file": {files(file("a.md", ""), file("conf/x.json", `{"token": "`+key+`"}`)), "/files/1/content", "invalid_value", "conf/x.json"},
		"NUL in a file":    {files(file("a.md", "a\x00b")), "/files/0/content", "invalid_format", "a.md"},
		"not UTF-8":        {files(file("a.md", "a\uFFFDb")), "/files/0/content", "invalid_format", "a.md"},
		"file over 200 kB": {files(file("a.md", strings.Repeat("é", maxFileBytes/2+1))), "/files/0/content", "too_long", "a.md"},
		"over 2 MB in all": {files(heavy...), "/files", "too_long", ""},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := check(tc.in)
			var ae *apperr.Error
			if !errors.As(err, &ae) || ae.Code != apperr.CodeValidation || !reflect.DeepEqual(ae.Violations, []apperr.Violation{{Field: tc.field, Code: tc.code}}) {
				t.Fatalf("%v", err)
			}
			if !strings.Contains(ae.Detail, tc.detail) || strings.Contains(ae.Detail, key) || len([]rune(ae.Detail)) > 500 {
				t.Fatalf("detail %q", ae.Detail)
			}
		})
	}
}

func TestCheckSaysEverythingUpToABound(t *testing.T) {
	list := make([]domain.File, maxViolations+5)
	for i := range list {
		list[i] = file(fmt.Sprintf("%d.pem", i), "")
	}
	_, err := check(files(list...))
	var ae *apperr.Error
	if !errors.As(err, &ae) || len(ae.Violations) != maxViolations || !strings.HasPrefix(ae.Detail, "0.pem ") {
		t.Fatalf("%v", err)
	}
}

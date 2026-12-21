package service

import (
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups/domain"
)

const (
	// Bounds of setups, in characters unless the name says bytes. The contract checks most of them before the spaces are
	// trimmed, and in characters where the limit is in bytes.
	minTitle, maxTitle     = 12, 90
	minSummary, maxSummary = 15, 180
	maxTool, maxStep       = 40, 200
	maxLesson, maxText     = 200, 6000
	maxFiles               = 300
	maxFileBytes           = 200_000
	maxTotalBytes          = 2_000_000
	// minSteps is how many steps say enough without any other content.
	minSteps = 2

	// textPath is where the text of a text source is kept: a rule given to an agent, in the open format for it.
	textPath = "AGENTS.md"

	// maxViolations bounds one answer.
	maxViolations = 20
)

// findings collects what is wrong with a draft. A finding names a field or a file, never a value.
type findings struct {
	detail     string
	violations []apperr.Violation
}

func (f *findings) add(field, code, detail string) {
	if len(f.violations) == 0 {
		f.detail = detail
	}
	if len(f.violations) < maxViolations {
		f.violations = append(f.violations, apperr.Violation{Field: field, Code: code})
	}
}

func (f *findings) err() error {
	if len(f.violations) == 0 {
		return nil
	}
	return apperr.New(apperr.CodeValidation, f.detail).WithViolations(f.violations...)
}

// line checks a text of one line and returns it clean.
func (f *findings) line(field, raw string, least, most int) string {
	s := oneLine(raw)
	switch n := utf8.RuneCountInString(s); {
	case n < least:
		f.add(field, "too_short", field+" is too short.")
	case n > most:
		f.add(field, "too_long", field+" is too long.")
	case domain.LooksSecret(s):
		f.secret(field, field)
	}
	return s
}

func (f *findings) secret(field, name string) {
	f.add(field, "invalid_value", name+" looks like it holds a key or a password.")
}

// check turns a draft into a setup to store, or says everything that is wrong with it.
func check(d domain.Draft) (domain.NewSetup, error) {
	var f findings
	out := domain.NewSetup{
		Title:       f.line("/title", d.Title, minTitle, maxTitle),
		Summary:     f.line("/summary", d.Summary, minSummary, maxSummary),
		Lesson:      f.line("/lesson", d.Lesson, 0, maxLesson),
		Professions: d.Professions,
		Source:      d.Source,
		GitHubURL:   f.address(d),
		Cover:       d.Cover,
		Visibility:  d.Visibility,
		KeepFiles:   d.KeepFiles,
	}
	if out.Visibility == "" {
		out.Visibility = domain.VisibilityProfile
	}
	seen := map[string]bool{}
	for i, raw := range d.Tools {
		field := fmt.Sprintf("/tools/%d", i)
		tool := f.line(field, raw, 1, maxTool)
		if seen[tool] {
			f.add(field, "duplicate", field+" is there twice.")
		}
		seen[tool] = true
		out.Tools = append(out.Tools, tool)
	}
	for i, raw := range d.Steps {
		out.Steps = append(out.Steps, f.line(fmt.Sprintf("/steps/%d", i), raw, 1, maxStep))
	}
	switch {
	case d.Source != domain.SourceFiles && len(d.Files) > 0:
		f.add("/files", "invalid_value", "files belong to a files source only.")
	case d.Source == domain.SourceFiles && !d.KeepFiles:
		out.Files = f.files(d.Files)
	}
	switch {
	case d.Source != domain.SourceText && d.Text != "":
		f.add("/text", "invalid_value", "text belongs to a text source only.")
	case d.Source == domain.SourceText && !d.KeepFiles:
		out.Files = f.text(d.Text, len(d.Steps))
	}
	return out, f.err()
}

// address checks the GitHub address, which any source may have and a github source must have.
func (f *findings) address(d domain.Draft) string {
	if d.GitHubURL == "" {
		if d.Source == domain.SourceGitHub {
			f.add("/github_url", "required", "github_url is required for a github source.")
		}
		return ""
	}
	address, ok := domain.CleanGitHubURL(d.GitHubURL)
	switch {
	case !ok:
		f.add("/github_url", "invalid_format", "github_url must be https://github.com/<owner>/<repository>, or one of its folders.")
	case domain.LooksSecret(address):
		f.secret("/github_url", "github_url")
	}
	return address
}

func (f *findings) text(text string, steps int) []domain.File {
	if strings.TrimSpace(text) == "" {
		if steps < minSteps {
			f.add("/text", "required", "text is required unless there are at least two steps.")
		}
		return nil
	}
	if utf8.RuneCountInString(text) > maxText {
		f.add("/text", "too_long", "text must have 6000 characters at most.")
	}
	f.content("/text", "text", text)
	return []domain.File{{Path: textPath, Kind: domain.Classify(textPath), Content: text}}
}

func (f *findings) content(field, name, content string) {
	switch {
	case !domain.IsText(content):
		f.add(field, "invalid_format", name+" is not UTF-8 text.")
	case domain.LooksSecret(content):
		f.secret(field, name)
	}
}

func (f *findings) files(files []domain.File) []domain.File {
	switch n := len(files); {
	case n == 0:
		f.add("/files", "required", "files are required for a files source.")
		return nil
	case n > maxFiles:
		f.add("/files", "too_many_items", "300 files at most.")
		return nil
	}
	out := make([]domain.File, len(files))
	seen, total := map[string]bool{}, 0
	for i, file := range files {
		pathField := fmt.Sprintf("/files/%d/path", i)
		// A path that is refused for its characters, or that looks like a secret, is not repeated in the answer.
		name := fmt.Sprintf("files[%d]", i)
		switch {
		case !domain.ValidPath(file.Path):
			f.add(pathField, "invalid_format", name+" must have a relative path, without \"..\" or control characters.")
		case domain.LooksSecret(file.Path):
			f.secret(pathField, "The path of "+name)
		default:
			name = file.Path
			if domain.PrivateName(file.Path) {
				f.add(pathField, "invalid_value", name+" has the name of a private file.")
			}
			if seen[file.Path] {
				f.add(pathField, "duplicate", name+" is there twice.")
			}
		}
		seen[file.Path] = true
		total += len(file.Content)
		contentField := fmt.Sprintf("/files/%d/content", i)
		if len(file.Content) > maxFileBytes {
			f.add(contentField, "too_long", name+" is over 200 kB.")
		} else {
			f.content(contentField, name, file.Content)
		}
		out[i] = domain.File{Path: file.Path, Kind: domain.Classify(file.Path), Content: file.Content}
	}
	if total > maxTotalBytes {
		f.add("/files", "too_long", "The files are over 2 MB in all.")
	}
	return out
}

// oneLine puts a text on one line without the characters that could hide or reorder it.
func oneLine(raw string) string {
	return strings.Join(strings.Fields(strings.Map(func(r rune) rune {
		switch {
		case unicode.IsSpace(r):
			return ' '
		case unicode.IsControl(r), domain.Reorders(r):
			return -1
		}
		return r
	}, raw)), " ")
}

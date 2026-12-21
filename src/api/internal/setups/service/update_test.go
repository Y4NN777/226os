package service

import (
	"errors"
	"reflect"
	"testing"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/apperr"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cover"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups/domain"
)

func ptr[T any](v T) *T { return &v }

// stored is what the database holds before a change.
func stored(source domain.Source, files int) domain.Setup {
	return domain.Setup{
		Title: "Mes notebooks relus par un agent", Summary: "Moins d’erreurs avant chaque envoi.", Lesson: "Trop long.",
		GitHubURL: "https://github.com/org/repo", Professions: []string{"data"}, Tools: []string{"Cursor"}, Steps: []string{"Je relis"},
		Source: source, FileCount: files, Cover: &cover.Cover{Variant: 4}, Visibility: domain.VisibilityEveryone,
	}
}

// A field that is not sent stays, an empty one that may be empty goes.
func TestUpdateChangesOnlyWhatIsSent(t *testing.T) {
	st, l := &fakeStore{stored: stored(domain.SourceFiles, 3)}, &limiter{}
	svc := New(st, codec(t), l)
	if got, err := svc.Update(t.Context(), alice, firstID, domain.Change{Title: ptr("  Un tout autre\n titre ")}); err != nil || got.ID != firstID || st.viewer != "alice" {
		t.Fatalf("%+v %v", got, err)
	}
	want := domain.NewSetup{
		Title: "Un tout autre titre", Summary: st.stored.Summary, Lesson: "Trop long.", GitHubURL: "https://github.com/org/repo",
		Professions: []string{"data"}, Tools: []string{"Cursor"}, Steps: []string{"Je relis"}, Source: domain.SourceFiles,
		Cover: &cover.Cover{Variant: 4}, Visibility: domain.VisibilityEveryone, KeepFiles: true,
	}
	if !reflect.DeepEqual(st.updated, []domain.NewSetup{want}) || len(l.scopes) != 1 || l.scopes[0] != publishScope {
		t.Fatalf("%+v, scopes %v", st.updated, l.scopes)
	}
	_, err := svc.Update(t.Context(), alice, firstID, domain.Change{
		Lesson: ptr(""), GitHubURL: ptr(""), Cover: cover.Patch{Present: true}, Summary: ptr("Un résumé bien différent."),
		Professions: &[]string{"web"}, Tools: &[]string{"Aider"}, Steps: &[]string{"Un", "Deux"}, Files: &[]domain.File{file("a.md", "a")},
		Visibility: ptr(domain.VisibilityProfile),
	})
	want = domain.NewSetup{
		Title: st.stored.Title, Summary: "Un résumé bien différent.", Professions: []string{"web"}, Tools: []string{"Aider"}, Steps: []string{"Un", "Deux"},
		Source: domain.SourceFiles, Files: []domain.File{{Path: "a.md", Kind: domain.KindOther, Content: "a"}}, Visibility: domain.VisibilityProfile,
	}
	if err != nil || !reflect.DeepEqual(st.updated[1], want) {
		t.Fatalf("%+v %v", st.updated[1], err)
	}
}

// The stored files never outlive the source they came with, and a setup is never left without content.
func TestUpdateAndTheStoredFiles(t *testing.T) {
	two := &[]string{"Je décris", "Je relis"}
	for name, tc := range map[string]struct {
		stored domain.Setup
		change domain.Change
		keeps  bool
		files  int
		field  string // of the refusal, empty when it is accepted
	}{
		"text kept":                {stored: stored(domain.SourceText, 1), change: domain.Change{Steps: two}, keeps: true},
		"text replaced":            {stored: stored(domain.SourceText, 1), change: domain.Change{Text: ptr("Un test.")}, files: 1},
		"text removed, steps stay": {stored: stored(domain.SourceText, 1), change: domain.Change{Text: ptr(""), Steps: two}},
		"nothing would be left":    {stored: stored(domain.SourceText, 1), change: domain.Change{Text: ptr("")}, field: "/text"},
		"one step of two removed":  {stored: stored(domain.SourceText, 0), change: domain.Change{Lesson: ptr("x")}, field: "/text"},
		"files to a link":          {stored: stored(domain.SourceFiles, 3), change: domain.Change{Source: ptr(domain.SourceGitHub)}},
		"files to a text":          {stored: stored(domain.SourceFiles, 3), change: domain.Change{Source: ptr(domain.SourceText), Text: ptr("Un test.")}, files: 1},
		"text to files, none sent": {stored: stored(domain.SourceText, 1), change: domain.Change{Source: ptr(domain.SourceFiles)}, field: "/files"},
		"no file any more":         {stored: stored(domain.SourceFiles, 3), change: domain.Change{Files: &[]domain.File{}}, field: "/files"},
		"files beside a text":      {stored: stored(domain.SourceText, 1), change: domain.Change{Files: &[]domain.File{file("a.md", "a")}}, field: "/files"},
		"a text beside files":      {stored: stored(domain.SourceFiles, 3), change: domain.Change{Text: ptr("Un test.")}, field: "/text"},
		"a secret":                 {stored: stored(domain.SourceFiles, 3), change: domain.Change{Files: &[]domain.File{file("a.md", "token="+key)}}, field: "/files/0/content"},
		"a private file":           {stored: stored(domain.SourceFiles, 3), change: domain.Change{Files: &[]domain.File{file(".env", "")}}, field: "/files/0/path"},
	} {
		st := &fakeStore{stored: tc.stored}
		_, err := New(st, codec(t), &limiter{}).Update(t.Context(), alice, firstID, tc.change)
		if tc.field != "" {
			var ae *apperr.Error
			if !errors.As(err, &ae) || ae.Code != apperr.CodeValidation || ae.Violations[0].Field != tc.field || len(st.updated) != 0 {
				t.Errorf("%s: %v, stored %+v", name, err, st.updated)
			}
			continue
		}
		if err != nil || st.updated[0].KeepFiles != tc.keeps || len(st.updated[0].Files) != tc.files {
			t.Errorf("%s: %+v %v", name, st.updated, err)
		}
	}
}

func TestUpdateRefusals(t *testing.T) {
	change := domain.Change{Title: ptr("Un titre assez long")}
	for name, tc := range map[string]struct {
		sub  subject.Subject
		l    limiter
		st   fakeStore
		want apperr.Code
	}{
		"anonymous":       {want: apperr.CodeUnauthenticated},
		"unverified":      {sub: subject.Subject{UserID: "bob"}, want: apperr.CodeEmailNotVerified},
		"budget":          {sub: alice, l: limiter{refuse: true}, want: apperr.CodeRateLimited},
		"somebody else's": {sub: alice, st: fakeStore{err: domain.ErrNotFound}, want: apperr.CodeNotFound},
		"read back":       {sub: alice, st: fakeStore{stored: stored(domain.SourceFiles, 1), getErr: domain.ErrNotFound}, want: apperr.CodeNotFound},
	} {
		if _, err := New(&tc.st, codec(t), &tc.l).Update(t.Context(), tc.sub, firstID, change); code(err) != tc.want {
			t.Errorf("%s: %v", name, err)
		}
	}
}

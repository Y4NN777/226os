package service

import (
	"context"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/subject"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups/domain"
)

// Update changes a setup the caller published, with the checks and the budget of a publication. Somebody else's, and one
// hidden by a moderator, are answered like one that does not exist.
func (s *Service) Update(ctx context.Context, sub subject.Subject, id string, change domain.Change) (domain.Setup, error) {
	if err := s.mayPublish(ctx, sub); err != nil {
		return domain.Setup{}, err
	}
	err := s.store.Update(ctx, id, sub.UserID, func(stored domain.Setup) (domain.NewSetup, error) {
		return check(merge(stored, change))
	})
	if err != nil {
		return domain.Setup{}, mapped(err)
	}
	return s.Get(ctx, sub, id)
}

// merge is the whole setup as it would be after the change, so that a rule on two fields sees both. The stored files stay
// when the source does and the change brings no other content.
func merge(stored domain.Setup, c domain.Change) domain.Draft {
	d := domain.Draft{
		Title: or(c.Title, stored.Title), Summary: or(c.Summary, stored.Summary), Lesson: or(c.Lesson, stored.Lesson),
		GitHubURL: or(c.GitHubURL, stored.GitHubURL), Text: or(c.Text, ""), Source: or(c.Source, stored.Source),
		Professions: or(c.Professions, stored.Professions), Tools: or(c.Tools, stored.Tools), Steps: or(c.Steps, stored.Steps),
		Files: or(c.Files, nil), Cover: stored.Cover, Visibility: or(c.Visibility, stored.Visibility),
	}
	if c.Cover.Present {
		d.Cover = c.Cover.Cover
	}
	d.KeepFiles = d.Source == stored.Source && stored.FileCount > 0 &&
		(d.Source == domain.SourceFiles && c.Files == nil || d.Source == domain.SourceText && c.Text == nil)
	return d
}

// or is what p points at, or the other value.
func or[T any](p *T, other T) T {
	if p == nil {
		return other
	}
	return *p
}

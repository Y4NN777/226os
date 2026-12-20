// Package setups is how a member works, as they publish it: agents, skills, rules and steps, with text files or the
// address of a public repository (ADR-0023). It is a part of their profile, not a section of the site.
package setups

import (
	"log/slog"

	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups/repository"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/setups/transport"
)

// NewHandler wires the setups. A nil logger discards logs.
func NewHandler(db repository.Beginner, codec *cursor.Codec, limiter service.Limiter, logger *slog.Logger) *transport.Handler {
	return transport.New(service.New(repository.New(db), codec, limiter), logger)
}

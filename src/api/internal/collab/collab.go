// Package collab is the collaboration module (ADR-0017): the team of a project, its channels and
// their messages.
package collab

import (
	"log/slog"

	"github.com/Y4NN777/Tiseo/src/api/internal/collab/repository"
	"github.com/Y4NN777/Tiseo/src/api/internal/collab/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/collab/transport"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
)

// NewHandler wires teams and channels. A nil logger discards logs.
func NewHandler(db repository.Beginner, codec *cursor.Codec, limiter service.Limiter, logger *slog.Logger) *transport.Handler {
	return transport.New(service.New(repository.New(db), codec, limiter), logger)
}

// Package follow lets a member follow a project or a person (issue #410). A follow is private to the follower: no
// operation says who follows, only how many follow a project.
package follow

import (
	"log/slog"

	"github.com/Y4NN777/Tiseo/src/api/internal/follow/repository"
	"github.com/Y4NN777/Tiseo/src/api/internal/follow/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/follow/transport"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/dbgen"
)

// NewHandler wires the follows. demoPeople also opens demo accounts, as their profiles do (local-dev only). A nil logger
// discards logs.
func NewHandler(db dbgen.DBTX, codec *cursor.Codec, limiter service.Limiter, demoPeople bool, logger *slog.Logger) *transport.Handler {
	return transport.New(service.New(repository.New(db, demoPeople), codec, limiter), logger)
}

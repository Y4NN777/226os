// Package readings is « Lectures partagées » (ADR-0020 part B): pages published elsewhere that members recommend. It is
// separate from the automatic links of the industry package, and works whether or not those are switched on.
package readings

import (
	"log/slog"
	"time"

	"github.com/Y4NN777/226os/src/api/internal/platform/cursor"
	"github.com/Y4NN777/226os/src/api/internal/platform/dbgen"
	"github.com/Y4NN777/226os/src/api/internal/readings/repository"
	"github.com/Y4NN777/226os/src/api/internal/readings/service"
	"github.com/Y4NN777/226os/src/api/internal/readings/transport"
)

// NewHandler wires the shared readings. A nil logger discards logs.
func NewHandler(db dbgen.DBTX, codec *cursor.Codec, limiter service.Limiter, logger *slog.Logger) *transport.Handler {
	return transport.New(service.New(repository.New(db), codec, limiter, time.Now), logger)
}

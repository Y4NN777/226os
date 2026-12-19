// Package industry is « À suivre » (ADR-0020): recent links to what openly licensed sources publish.
package industry

import (
	"context"
	"log/slog"
	"time"

	"github.com/Y4NN777/Tiseo/src/api/internal/industry/feed"
	"github.com/Y4NN777/Tiseo/src/api/internal/industry/repository"
	"github.com/Y4NN777/Tiseo/src/api/internal/industry/service"
	"github.com/Y4NN777/Tiseo/src/api/internal/industry/transport"
	"github.com/Y4NN777/Tiseo/src/api/internal/platform/cursor"
)

// NewHandler wires the public read. Not enabled, it always answers an empty page and never reads db.
func NewHandler(db repository.Beginner, codec *cursor.Codec, enabled bool, logger *slog.Logger) *transport.Handler {
	return transport.New(service.New(repository.New(db), codec, enabled, feed.Retention, time.Now), logger)
}

// StartFeed runs the refresh job until the returned function is called, which waits for it. Not enabled, it starts
// nothing: no source is ever contacted.
func StartFeed(ctx context.Context, enabled bool, db repository.Beginner, logger *slog.Logger) (stop func()) {
	if !enabled {
		return func() {}
	}
	return feed.Start(ctx, feed.NewJob(feed.New(), repository.New(db), logger))
}

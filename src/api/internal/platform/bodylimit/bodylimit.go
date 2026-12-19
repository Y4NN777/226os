// Package bodylimit is the one place that says how large a request body may be. The contract validator, the JSON decoder
// and the idempotency middleware each read a body, so they share it.
package bodylimit

import (
	"net/http"

	"github.com/go-chi/chi/v5"
)

const (
	// Default is the limit of every route that has none of its own: 1 MiB.
	Default = 1 << 20
	// Setups is the limit of the two operations that carry files, POST /setups and PATCH /setups/{setupId}. 2 MB of files is up to twice that once quotes and line breaks are escaped in
	// JSON, and the paths and fields come on top.
	Setups = 5 << 20
)

// Of is the limit in bytes for r. It reads the route pattern, so it is only right once routing has ended.
func Of(r *http.Request) int64 {
	if rc := chi.RouteContext(r.Context()); rc != nil {
		switch r.Method + " " + rc.RoutePattern() {
		case "POST /api/v1/setups", "PATCH /api/v1/setups/{setupId}":
			return Setups
		}
	}
	return Default
}

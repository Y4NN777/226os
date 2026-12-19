#!/usr/bin/env bash
# The one-time free Learn series (scripts/content/free-series.sql, S4, B5/H19); it refuses a second run.
# Usage: OWNER_USERNAME=<username> scripts/content/run-free-series.sh <profile>; the gate is in run-content.sh.
set -euo pipefail
exec "$(dirname "${BASH_SOURCE[0]}")/run-content.sh" free-series "$@"

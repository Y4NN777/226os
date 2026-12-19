#!/usr/bin/env bash
# Every variable the API reads at start-up (src/api/internal/platform/config) must be handed over by compose.yaml: one
# that is missing can be set in an environment file and still change nothing.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
pass=0 fail=0
names="$(grep -rhoE 'getenv\("[A-Z][A-Z0-9_]+"\)' "$root/src/api/internal/platform/config" --include='*.go' --exclude='*_test.go' |
  sed -E 's/.*"([A-Z0-9_]+)".*/\1/' | sort -u)"
[ -n "$names" ] || { printf 'FAIL - no variable found in the configuration package\n'; exit 1; }
while IFS= read -r name; do
  if grep -qE "^[[:space:]]+$name:" "$root/compose.yaml"; then
    pass=$((pass + 1))
  else
    printf 'FAIL - compose.yaml does not hand %s over to the API\n' "$name"
    fail=$((fail + 1))
  fi
done <<<"$names"
printf '%d passed, %d failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ]

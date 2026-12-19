#!/usr/bin/env bash
# Print the image tag for the current checkout: the full revision SHA, with a -dirty suffix
# when the working tree has uncommitted changes (a tag must never claim a revision it does not match).
# Shared by scripts/build-images.sh and scripts/image-scan.sh.
# Usage: scripts/image-tag.sh (no arguments, any working directory; it moves to the repository root itself).
# Output: the tag on stdout. Read-only: only runs `git rev-parse` and `git status`. Exit code: non-zero when git fails.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
sha="$(git rev-parse HEAD)"
if [ -n "$(git status --porcelain --untracked-files=normal)" ]; then
  printf '%s-dirty\n' "$sha"
else
  printf '%s\n' "$sha"
fi

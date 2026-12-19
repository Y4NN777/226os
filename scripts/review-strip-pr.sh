#!/usr/bin/env bash
# Strip the pull request tree the deep review reads (stage 2, .github/workflows/code-review.yml job `deep`) of every
# file Claude Code would load as instructions or settings when it reads inside it: CLAUDE.md, CLAUDE.local.md,
# AGENTS.md, .mcp.json and .claude/ directories, at any depth. The code under review stays. The deep job runs this right
# after checking the pull request head out under pr/ (actions/checkout cannot put it outside the workspace).
# Usage: scripts/review-strip-pr.sh DIR
# Side effects: deletes files and directories under DIR (never inside a .git directory). Exit codes: 0 stripped and
# verified; 1 a matching file is still present afterwards; 2 DIR is missing or not a directory.
set -euo pipefail

dir="${1:-}"
[ -n "$dir" ] && [ -d "$dir" ] || { echo "review-strip-pr: BLOCKED: no directory '$dir'" >&2; exit 2; }
# pr/.git is pruned (never entered); a .claude directory is pruned too and removed whole after the walk.
find "$dir" -name .git -prune -o -type d -name .claude -prune -print0 | xargs -0 -r rm -rf
find "$dir" \( -name .git -prune \) -o \( \( -name CLAUDE.md -o -name CLAUDE.local.md -o -name AGENTS.md -o -name .mcp.json \) -exec rm -rf {} + \)
left="$(find "$dir" \( -name .git -prune \) -o \( -name CLAUDE.md -o -name CLAUDE.local.md -o -name AGENTS.md -o -name .mcp.json -o -name .claude \) -print)"
[ -z "$left" ] || { echo "review-strip-pr: FAIL: still present: $left" >&2; exit 1; }
echo "review-strip-pr: OK (no instruction or settings file left under $dir)"

#!/usr/bin/env bash
# Runs one reviewed content script (scripts/content/<name>.sql) on a profile, on purpose, by a person. No deployment
# calls it. Scripts: free-series (S4, B5/H19), starting-content (docs/runbooks/starting-content.md).
#   local-dev:                 runs it directly (rehearsal).
#   staging-test / production: refused unless CONTENT_CONFIRM equals the profile AND BACKUP_EVIDENCE is the
#                              path of an existing, non-empty, non-symlink regular file (scripts/backup.sh
#                              prints it), as for migrate-up. Run on staging-test first, then production-live.
# OWNER_USERNAME is the username of the real account the content is attributed to (looked up in SQL).
# Each SQL file is one DO block: it writes everything or nothing.
# Usage: OWNER_USERNAME=<username> scripts/content/run-content.sh <name> <profile>
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
name="${1-}"
profile="${2-}"
refuse() { printf 'REFUSED: %s %s\n' "$name" "$*" >&2; exit 2; }

case "$name" in
  free-series | starting-content) ;;
  *) refuse "unknown content script (free-series or starting-content)" ;;
esac

owner="${OWNER_USERNAME-}"
# Same rule as profiles_username_ck; it also keeps the value safe inside PGOPTIONS.
[[ "$owner" =~ ^[a-z0-9][a-z0-9_-]{2,29}$ ]] || refuse "needs OWNER_USERNAME=<username of the owner's real account>"

case "$profile" in
  local-dev) ;;
  staging-test | production-live)
    [ "${CONTENT_CONFIRM-}" = "$profile" ] || refuse "outside local-dev needs CONTENT_CONFIRM=${profile}"
    evidence="${BACKUP_EVIDENCE-}"
    if [ -z "$evidence" ] || [ -L "$evidence" ] || [ ! -f "$evidence" ] || [ ! -s "$evidence" ]; then
      refuse "outside local-dev needs BACKUP_EVIDENCE=<path to an existing non-empty regular file recording the backup>"
    fi
    printf '%s: profile=%s owner=%s backup evidence=%s\n' "$name" "$profile" "$owner" "$evidence"
    ;;
  *) refuse "unknown profile '${profile}'" ;;
esac

exec "$root/scripts/compose.sh" "$profile" exec -T -e "PGOPTIONS=-c content.owner_username=${owner}" postgres \
  sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <"$root/scripts/content/$name.sql"

#!/usr/bin/env bash
# Static guard (ADR-0022): the branch protection of develop requires a check named "Review gate". Until the owner removes
# it there, one job of that exact name must run and succeed on every pull request into develop, and must not claim that a
# review was done. Delete this test with .github/workflows/review-gate.yml.
# Usage: scripts/tests/required-check_test.sh
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../.." && pwd)"
# shellcheck source=scripts/tests/lib.sh
source "$here/lib.sh"

# check EXPRESSION LABEL: the expression sees `holders`, the (file, workflow, job) entries of jobs named "Review gate".
check() {
  if python3 -I - "$root/.github/workflows" "$1" <<'PY'
import glob, os, sys, yaml
holders = []
for path in sorted(glob.glob(os.path.join(sys.argv[1], "*.y*ml"))):
    with open(path, encoding="utf-8") as fh:
        w = yaml.safe_load(fh)
    holders += [(path, w, j) for k, j in w["jobs"].items() if j.get("name", k) == "Review gate"]
w, job = (holders[0][1], holders[0][2]) if holders else ({}, {})
on = w.get(True, w.get("on")) or {}
steps = job.get("steps", [])
runs = "\n".join(s.get("run", "") for s in steps)
sys.exit(0 if eval(sys.argv[2]) else 1)
PY
  then ok "$2"; else ko "$2"; fi
}
check 'len(holders) == 1' "exactly one job is named Review gate"
check 'on == {"pull_request": {"branches": ["develop"]}}' "it runs on every pull request into develop (no path or type filter)"
check 'steps and not {"if", "needs", "strategy"} & set(job) and "concurrency" not in w and "concurrency" not in job' "nothing can skip, cancel or rename it"
check 'w.get("permissions") == {} and "permissions" not in job and "environment" not in job and "${{" not in str(holders[0][1])' "no permission, no secret, no expression"
check 'all(set(s) <= {"name", "run"} for s in steps)' "no action is used"
check '"No review is done" in runs' "its log says that no review is done"

rc=0
out="$(python3 -I - "$root/.github/workflows/review-gate.yml" <<'PY' 2>/dev/null | bash -eo pipefail 2>&1
import sys, yaml
with open(sys.argv[1], encoding="utf-8") as fh:
    print("\n".join(s["run"] for j in yaml.safe_load(fh)["jobs"].values() for s in j["steps"]))
PY
)" || rc=$?
[ "$rc" -eq 0 ] && grep -q 'No review is done' <<<"$out" && ok "its commands succeed" || ko "commands (rc=$rc $out)"

finish

#!/usr/bin/env python3
"""Write the AI review comment of ONE RUN on a pull request (stdlib only), deterministically.

LEVEL SPEC (invariants; scripts/tests/review-comment_test.sh runs the table of scripts/tests/review-comment-levels.py):
  I1. Final Triage level = max(the level stage 1 declared this run, the level of ALL blocking findings in the final
      ledger, carried and deep-sourced ones included). Nothing else lowers or raises it. A blocking finding (`blocking`) is
      an open one (an unknown or missing status is open), or a HIGH or CRITICAL one not marked `fixed`: answered or
      accepted never removes a HIGH or CRITICAL (the owner settles it). An unknown or untrimmed sev is MEDIUM. A finding
      whose validated class is `prose` never blocks unless it is CRITICAL (or a deep CRITICAL lowered to HIGH, flagged
      `critical_claim`): ADR-0015 point 7, prose goes to the batch.
  I5. Class (ADR-0015 point 2, owner decision D1): the model proposes `class` (executable, static or prose) and, for
      static, `rule` (`tool:id`); the script keeps it only when it holds, else prose (a downgrade, never an upgrade):
      executable needs OBSERVED evidence and a verified line > 0 in src/ or db/queries/; static needs a rule of a gate
      tool (`known_rule`); a missing or unknown class is prose. A re-list of an unfixed finding takes the strongest class
      of its two versions that still holds for the evidence block it ends up with (`settle_class`).
  I2. CRITICAL only with a blocking OBSERVED CRITICAL entry with a file and a line > 0; any other CRITICAL counts as HIGH
      (a declared CRITICAL without that evidence becomes HIGH).
  I3. An entry's status changes only by an explicit status from a COMPLETED run (stage 1, or a deep run that is PASS); a
      NOT RUN, crashed or empty run changes no status, and a stage 1 ledger that is missing or unusable (broken JSON,
      findings not a list) keeps the previous ledger; an entry a run omits is carried OPEN, `carried` +1 exactly once per
      run (stage 1 counts it; the deep merge does not count again). The deep merge never improves a stage 1 entry's
      status (an entry of the same id with a better status is ignored); it can only make it worse. While a finding is not
      marked fixed, a re-list (stage 1 or deep) never lowers its severity nor turns it into a note, and the stronger
      version (severity, then OBSERVED, then a real file:line) keeps its evidence, file, line and location.
  I4. A crashed or empty deep job leaves the stage 1 comment, which already satisfies I1.
  Accepted consequence: if stage 1 declared a level only because of a carried entry that the deep run then marks fixed, the
  line stays at that level until the next push (the safe failure: auto-merge refuses).

The review returns its text; this script, run by the workflow from the BASE branch, posts it:
  - line 1 stays the `Triage:` verdict (the Review gate reads it), line 2 is the hidden marker MARKER, line 3 the fixed
    `Tool:` line of the preview step (a `Tool:` line written by the model is dropped), line 4
    `Reviewed: <head sha7> (<range>) at <HH:MM> UTC` (REVIEW_RANGE, the time it is written; REVIEW_NOW for tests), line 5
    the `Deep:` line when the run has a deep stage, then a blank line (the header ends there);
  - every run CREATES a new comment (the timeline stays visible) and writes its id to GITHUB_OUTPUT (comment_id); then
    every OLDER bot review comment (marker, or a `Triage:` first line) is minimized as OUTDATED, never deleted, never a
    human's comment. Every reader takes the NEWEST CREATED marker comment;
  - the new ledger starts from the previous comment's: entries the model left out keep their id and status (fixed
    ones are dropped);
  - the ledger `sha` is always PR_HEAD_SHA (validated), never what the model wrote. Every reader and writer takes the
    LAST fenced ledger block; any other ledger-looking block in the model's text is defanged (never parsed). A missing,
    bare (no <details>), hidden-comment or broken ledger (invalid JSON, findings not a list) is never replaced by an empty
    one at the head: the previous ledger is kept (one block), or with none the next run is `first`.
No usable review text (empty, invalid, timed out, no `Triage:` first line): the marker comment becomes
`Triage: NOT RUN | <reason>` and carries the PREVIOUS ledger unchanged (or none), so nothing looks reviewed and the
commits not reviewed are reviewed on the next run. The Review gate reads no verdict from it, except after a CRITICAL:
then line 1 stays the CRITICAL verdict and its evidence is kept, so a push that exhausts the review never lifts a block.
Line 5 is `Deep: PENDING (...)` when DEEP_PENDING is true (a P0 path is touched; the deep job replaces it).

Ledger entries (the register detail): every entry the model writes carries `detail` (the proof and reasoning, at most
600 characters) and `fix` (one line, at most 300; for a note it may be "none: accept" with a reason). A missing or
blank one is filled with "not recorded by the review" and the comment names the ids on line 2 of the text: the Triage
level and every entry stay (a missing field never lowers or hides a verdict; the deep review does the same and keeps
its level, an invalid deep entry is dropped and named, the level stays). The script, never the model, sets `source` (review or deep),
`first_sha` (the head the entry was first raised at, kept when the entry is listed again with the same file and line or
carried forward), `location` (verified, mismatch or unverified: the file exists at that commit, the line is inside it and an identifier the text names in backticks is within 40 lines of it; `mismatch` when none is but one is elsewhere, `probable` then gives that file:line; read as
git objects from LOCATION_REPO, else the current directory, else `pr/`) and `redacted`. `detail`, `fix` and the
scenario are cut, neutralised (no @mention, `#N` disarmed with a zero-width space, no HTML, one line) and replaced by
"[redacted: looked like a secret]" when they match a secret shape; the `id` is neutralised the same way (at most 40
characters) and `file` is kept only as a plain path (FILE_OK: letters, digits and `_./@+-`, at most 300, else empty). The status and sev are stored
normalised (norm_status, norm_sev).

Subcommand `deep` (stage 2): merges the deep review's structured output (DEEP_JSON: level, blast_radius, summary,
findings) into the comment and ledger of the SAME run (REVIEW_COMMENT_ID, else the marker comment whose ledger sha is
PR_HEAD_SHA); when a newer review comment exists it edits nothing (NOT RUN, stale). A new entry is tagged `"source":"deep"`; when the deep review repeats an id already in the stage 1 ledger, the stage 1
entry keeps `"source":"review"`, gains a `deep` sub-field with the deep detail, fix and location, and takes the worse
severity of the two (never overwritten; when a deep CRITICAL promotes it, the deep file, line and location replace the
stage 1 ones and its permalink is this head); line 5 becomes `Deep: PASS (...)` or `Deep: NOT RUN (<reason>)`; the Triage
line follows I1 (max of the stage 1 line and every blocking entry of the merged ledger: the deep declared level never
sets it); a deep run that declares a level above what its valid entries support is NOT RUN with that reason named (the
declared level is never discarded silently). A NOT RUN verdict stays NOT RUN; the ledger records
`"deep":{"status":"PASS"|"NOT RUN","sha":PR_HEAD_SHA}` and keeps its own sha; the deep summary is free text, defanged
(it can never carry a ledger); the merge is idempotent.
Subcommand `deep-needed`: prints `true` when the pull request touches a P0 path (.github/sensitive-paths.txt plus
.github/deep-review-paths.txt under ROOT, default the repository of this script), else `false` (also on any error).
Subcommand `repin` (the review decided `skip`: the base branch was merged and the branch has no own change): when the
previous review comment is a completed review whose ledger sha is an ancestor of PR_HEAD_SHA and no commit of the branch
itself changed a file since (git, BASE_REF, LOCATION_REPO), a new marker comment carries the same verdict and ledger with
the ledger sha and the deep sha moved to the head and line 4 `Reviewed: <sha7> (base merged, no own change) at <time>`.
This is a policy choice: the own diff the deep review read is unchanged. Anything else repins nothing.
Fails OPEN: a GitHub error prints NOT RUN and exits 0, so it never turns the pull request red.

Usage: review-comment.py [deep | repin | deep-needed]; with no argument it writes the stage 1 comment.
Side effects: creates (stage 1, repin) or edits (deep) comments of the pull request through gh and minimizes older ones;
appends `comment_id=<id>` to GITHUB_OUTPUT when set. Exit code: always 0 (every error prints NOT RUN or "not repinned");
`deep-needed` prints `true` or `false` on stdout and its reason on stderr.

Environment: REPO (owner/name), PR_NUMBER (both required), REVIEW_JSON (the review's structured output, {"body": "..."})
or REVIEW_BODY_FILE (a file with the text, for a local run), TOOL_LINE (the preview step's `Tool:` line), PR_HEAD_SHA (the
pull request head, 40 hex characters), REVIEW_RANGE (line 4 range), REVIEW_NOW (HH:MM override for tests), REVIEW_OUTCOME
(the review step's outcome, for the NOT RUN reason), DEEP_PENDING, DEEP_JSON and REVIEW_COMMENT_ID (subcommand deep),
ROOT (P0 lists; subcommands deep and deep-needed, default the repository of this script), BASE_REF (default develop) and
LOCATION_REPO (a git checkout to read, else the current directory, else `pr/`; subcommand repin and location checks),
GITHUB_OUTPUT, GH_BIN (default gh).
"""
import datetime
import fnmatch
import json
import os
import re
import subprocess
import sys
import tempfile

BOT_LOGINS = {"github-actions[bot]", "github-actions"}
MARKER = "<!-- 226os-ai-review -->"
VERDICT = re.compile(r"^Triage:\s*(CRITICAL|HIGH|MEDIUM|NONE)\s*\|\s*blast radius:\s*\S.*$")
TOOL = re.compile(r"^Tool: (PASS \(\d+ files?\)|NOT RUN \([^()\n]{1,200}\))$")
FULL_SHA = re.compile(r"^[0-9a-f]{40}$")
FENCED = re.compile(r"(<details>\s*<summary>[^<]*ledger[^<]*</summary>.*?```json\s*)(\{.*?\})(\s*```)", re.S | re.I)
HIDDEN = re.compile(r"<!--\s*review-ledger\s+\{.*?\}\s*-->", re.S)
LEDGER_BLOCK = re.compile(r"<details>\s*<summary>[^<]*ledger[^<]*</summary>.*?```json\s*\{.*?\}\s*```\s*</details>", re.S | re.I)
NOT_RUN = re.compile(r"^Triage:\s*NOT RUN\b")
DEEP_START = "<!-- 226os-deep-review -->"
DEEP_END = "<!-- /226os-deep-review -->"
ANY_LEDGER = re.compile(r"<details>\s*<summary>[^<]*ledger[^<]*</summary>.*?</details>", re.S | re.I)
LEDGER_JSON = re.compile(r"<details>\s*<summary>[^<]*ledger[^<]*</summary>.*?```json\s*(\{.*?\})\s*```", re.S | re.I)
DEEP_SECTION = re.compile(re.escape(DEEP_START) + r".*?" + re.escape(DEEP_END), re.S)
DEEP_PENDING_LINE = "Deep: PENDING (a P0 path is touched: the deep review runs next)"
LEVELS = ["NONE", "MEDIUM", "HIGH", "CRITICAL"]
SEVERITIES = {"CRITICAL", "HIGH", "MEDIUM", "LOW"}
STATUSES = {"open", "answered", "accepted", "fixed"}
P0_LISTS = (".github/sensitive-paths.txt", ".github/deep-review-paths.txt")
DEEP_MAX_ENTRIES = 8
SEV_RANK = {"LOW": 0, "MEDIUM": 1, "HIGH": 2, "CRITICAL": 3}
STATUS_RANK = {"open": 0, "answered": 1, "accepted": 1, "fixed": 2}
REDACTED = "[redacted: looked like a secret]"
# Secret shapes (private key blocks, AWS, GitHub and Slack tokens, sk- keys, JWT, an Authorization header WITH a value).
# The same list is in scripts/review-context.py: this script must stay one standalone file (the workflow copies it alone).
SECRET_SHAPES = [re.compile(p) for p in (
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----",
    r"\b(?:AKIA|ASIA|AGPA|AIDA|AROA|ANPA)[0-9A-Z]{16}\b",
    r"\bgh[pousr]_[A-Za-z0-9]{30,}",
    r"\bgithub_pat_[A-Za-z0-9_]{20,}",
    r"\bxox[abposr]-[A-Za-z0-9-]{10,}",
    r"\bsk-[A-Za-z0-9_-]{20,}",
    r"\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}",
    r"(?i)\bauthorization\s*[:=]\s*[\"']?(?:(?:bearer|basic|token)\s+)?[A-Za-z0-9._~+/=-]{16,}",
)]
ZWSP = chr(0x200B)
DETAIL_MAX = 600
FIX_MAX = 300
SCENARIO_MAX = 400
FILE_OK = re.compile(r"^[\w./@+-]{1,300}$")
LOCATE_MAX_BYTES = 5000000
SCRIPT_OWNED = ("source", "first_sha", "location", "probable", "redacted", "deep", "carried", "critical_claim", "p0")
MINIMIZE = "mutation($id: ID!) { minimizeComment(input: {subjectId: $id, classifier: OUTDATED}) { minimizedComment { isMinimized } } }"


class GitHubError(Exception):
    """GitHub could not be read or written: the step says NOT RUN and goes on."""


def gh(binary, args, payload=None):
    path = None
    try:
        if payload is not None:
            fd, path = tempfile.mkstemp(suffix=".json")
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(payload, fh)
            args = args + ["--input", path]
        done = subprocess.run([binary] + args, capture_output=True, text=True, timeout=60, check=False)
    except (OSError, subprocess.SubprocessError) as exc:
        raise GitHubError(str(exc)) from exc
    finally:
        if path:
            os.unlink(path)
    if done.returncode != 0:
        raise GitHubError("gh %s failed" % " ".join(a for a in args[:3] if not a.startswith("{")))
    return done.stdout


def parse_pages(text):
    decoder = json.JSONDecoder()
    items, i = [], 0
    text = text.strip()
    while i < len(text):
        obj, end = decoder.raw_decode(text, i)
        items.extend(obj if isinstance(obj, list) else [obj])
        i = end
        while i < len(text) and text[i].isspace():
            i += 1
    return items


def first_line(body):
    body = (body or "").strip()
    return body.splitlines()[0] if body else ""


def is_bot(c):
    return (c.get("user") or {}).get("login") in BOT_LOGINS


def created_key(c):
    """Order of creation: created_at, then the id (ids grow)."""
    try:
        cid = int(c.get("id") or 0)
    except (TypeError, ValueError):
        cid = 0
    return (c.get("created_at") or c.get("updated_at") or "", cid)


def review_comment(comments):
    """The current review comment: the NEWEST CREATED bot comment with the marker (one comment per run, older ones are
    minimized), else the newest updated bot comment whose first line is a `Triage:` verdict (a pull request reviewed
    before the marker existed), else None."""
    stamp = lambda c: c.get("updated_at") or c.get("created_at") or ""
    bots = [c for c in comments if is_bot(c)]
    marked = [c for c in bots if MARKER in (c.get("body") or "")]
    if marked:
        return max(marked, key=created_key)
    triage = [c for c in bots if VERDICT.match(first_line(c.get("body")))]
    return max(triage, key=stamp) if triage else None


def looks_secret(text):
    return any(p.search(text or "") for p in SECRET_SHAPES)


def defuse(text, limit=None):
    """One line that cannot act when written to an issue or a prompt: no HTML tag or comment (a forged marker must not
    parse), `<` escaped, an @mention and a #N reference broken with a zero-width space, whitespace collapsed."""
    text = " ".join(str(text or "").split())
    text = re.sub(r"<!--.*?-->|</?[A-Za-z!][^>]*>", "", text)
    text = text.replace("<!--", "").replace("<", "&lt;")
    text = re.sub(r"@(?=[A-Za-z0-9_-])", "@" + ZWSP, text)
    text = re.sub(r"#(?=\d)", "#" + ZWSP, text)
    text = " ".join(text.split())
    return text if limit is None or len(text) <= limit else text[:limit - 3] + "..."


def clean_field(text, limit):
    """(text, redacted): a secret shape replaces the whole text; otherwise it is defused and cut."""
    raw = " ".join(str(text or "").split())
    if looks_secret(raw):
        return REDACTED, True
    return defuse(raw, limit), False


def slug_id(identifier):
    """An id as it may appear in a verdict line: letters, digits, underscore and dash only."""
    return re.sub(r"[^\w-]+", "-", str(identifier or "?"))[:40] or "?"


def is_blank(value):
    return not isinstance(value, str) or not value.strip()


MISSING_FIELD = "not recorded by the review"


def fill_missing(text):
    """(text, ids): the review text with every blank `detail` or `fix` of its fenced ledger entries set to MISSING_FIELD,
    and the slug ids that were filled. A missing field never lowers or hides the verdict: the Triage line and every entry
    stay, the comment says which ids lack text. No usable ledger: the text is returned as it is."""
    m = last_match(FENCED, text)
    if not m:
        return text, []
    try:
        data = json.loads(m.group(2))
    except ValueError:
        return text, []
    ids = []
    for f in data.get("findings") if isinstance(data, dict) and isinstance(data.get("findings"), list) else []:
        if isinstance(f, dict) and (is_blank(f.get("detail")) or is_blank(f.get("fix"))):
            ids.append(slug_id(f.get("id")))
            for key in ("detail", "fix"):
                if is_blank(f.get(key)):
                    f[key] = MISSING_FIELD
    if not ids:
        return text, []
    return text[:m.start(2)] + json.dumps(data) + text[m.end(2):], ids


def missing_notice(ids):
    return "Detail or fix not recorded by the review (the verdict is unchanged): %s." % ", ".join("`%s`" % i for i in ids)


def location_dirs():
    env = os.environ.get("LOCATION_REPO")
    return [env] if env else [".", "pr"]


BACKTICKED = re.compile(r"`([^`\n]{3,80})`")
WINDOW = 40  # lines each side of the cited line: a function or step the text names is within about a screen of it


def named_identifiers(text, path):
    """The identifiers a text names in backticks (function, variable, step, file names): no spaces (a command is not an
    identifier), a trailing `()` or `:line` removed, never the cited file itself."""
    out = []
    for token in BACKTICKED.findall(text or ""):
        token = re.sub(r"(\(\)|:\d+(-\d+)?)$", "", token.strip())
        if len(token) >= 3 and not re.search(r"\s", token) and token != path and token != os.path.basename(path) and token not in out:
            out.append(token)
    return out[:8]


def probable_location(head, path, idents):
    """`file:line` of the first identifier found anywhere in commit `head` (git grep, fixed strings; the caller already
    found none inside the window), or ''."""
    for folder in location_dirs():
        for ident in idents:
            try:
                done = subprocess.run(["git", "-C", folder, "grep", "-n", "-F", "-I", "-m", "1", "-e", ident, head, "--"],
                                      capture_output=True, text=True, timeout=20, check=False)
            except (OSError, subprocess.SubprocessError):
                return ""
            for hit in done.stdout.splitlines():
                m = re.match(r"^[0-9a-f]{40}:(.+?):(\d+):", hit)
                if m and not re.search(r"[\x00-\x1f]", m.group(1)):
                    return "%s:%s" % (m.group(1), m.group(2))
    return ""


def locate(head, path, line, text=""):
    """(location, probable). `verified`: `path` exists at the commit `head`, `line` is inside it (no line: the file only)
    and, when `text` names identifiers in backticks, at least one appears within WINDOW lines of the cited line (anywhere
    in the file when there is no line). `mismatch`: the file and line exist but none of the named identifiers is near
    them and one is elsewhere (`probable` is that file:line). `unverified`: no file, no line, no repository to
    read, or the identifiers are nowhere. The commit is read as git objects (cat-file, an argument list, a size cap):
    nothing of the pull request is executed or checked out."""
    if (not FULL_SHA.match(head or "") or not isinstance(path, str) or not path or len(path) > 300 or path.startswith(("/", "-"))
            or ".." in path.split("/") or re.search(r"[\x00-\x1f]", path)):
        return "unverified", ""
    line = line if isinstance(line, int) and not isinstance(line, bool) else 0
    spec = "%s:%s" % (head, path)
    for folder in location_dirs():
        try:
            size = subprocess.run(["git", "-C", folder, "cat-file", "-s", spec], capture_output=True, text=True, timeout=20, check=False)
            if size.returncode != 0:
                continue
            if int(size.stdout.strip() or "0") > LOCATE_MAX_BYTES:
                return "unverified", ""
            blob = subprocess.run(["git", "-C", folder, "cat-file", "blob", spec], capture_output=True, timeout=20, check=False)
        except (OSError, subprocess.SubprocessError, ValueError):
            return "unverified", ""
        if blob.returncode != 0:
            continue
        lines = blob.stdout.decode("utf-8", "replace").split("\n")
        if lines and lines[-1] == "":
            lines.pop()
        if not 0 <= line <= len(lines):
            return "unverified", ""
        idents = named_identifiers(text, path)
        if not idents:
            return "verified", ""
        lo, hi = (max(0, line - 1 - WINDOW), line + WINDOW) if line else (0, len(lines))
        near = "\n".join(lines[lo:hi])
        if any(i in near for i in idents):
            return "verified", ""
        elsewhere = probable_location(head, path, idents)
        return ("mismatch", elsewhere) if elsewhere else ("unverified", "")
    return "unverified", ""


def clean_file(path):
    """A cited file as a plain repository path (letters, digits, `_./@+-`, at most 300 characters), else ''."""
    return path if isinstance(path, str) and FILE_OK.match(path) else ""


EVIDENCE_BLOCK = ("evidence", "file", "line", "location", "probable", "first_sha")

# ADR-0015 point 2, owner decision D1: the model proposes a class, this script validates it, a downgrade only.
CLASSES = ("prose", "static", "executable")  # ascending strength
CLASS_RANK = {c: i for i, c in enumerate(CLASSES)}
EXECUTABLE_PREFIXES = ("src/", "db/queries/")
# D4: a static finding names a rule of a tool already in the gates (make lint-go, lint-web, typecheck, security), as
# `tool:id`. The semgrep ids are those of scripts/semgrep/web-rules.yml and the linters those golangci-lint runs
# (the `standard` set plus the enable list of .golangci.yml); review-comment_test.sh fails when they drift apart.
# This script must stay one standalone file, so the lists are written here.
SEMGREP_RULES = frozenset((
    "226os.js.no-eval", "226os.js.no-new-function", "226os.js.string-timer", "226os.react.no-dangerously-set-inner-html",
    "226os.dom.no-inner-html-assignment", "226os.dom.no-document-write", "226os.dom.postmessage-wildcard-origin",
    "226os.storage.token-in-web-storage", "226os.react.target-blank-without-noopener"))
GOLANGCI_LINTERS = frozenset(("errcheck", "govet", "ineffassign", "staticcheck", "unused", "errorlint", "bodyclose",
                              "noctx", "depguard", "gosec", "gofmt"))
RULE_SHAPES = {
    "gosec": re.compile(r"^G\d{3}$"),
    "tsc": re.compile(r"^TS\d{4,5}$"),
    # ESLint rule names are checked by shape only (core rules and the plugins of src/web/eslint.config.js).
    "eslint": re.compile(r"^(?:(?:react-hooks|jsx-a11y|@typescript-eslint|react-refresh)/)?[a-z][a-z0-9-]{1,60}$"),
}


def known_rule(rule):
    """True when RULE is `tool:id` for a rule one of the existing gates reports (D4)."""
    if not isinstance(rule, str) or ":" not in rule:
        return False
    tool, ident = rule.split(":", 1)
    if tool == "semgrep":
        return ident in SEMGREP_RULES
    if tool == "golangci-lint":
        return ident in GOLANGCI_LINTERS
    shape = RULE_SHAPES.get(tool)
    return bool(shape and shape.fullmatch(ident))


def class_holds(f, cls):
    """D1 for one entry as it stands: `executable` needs OBSERVED evidence and a verified line (> 0) in src/ or
    db/queries/; `static` needs a known rule; `prose` always holds."""
    if cls == "executable":
        line = f.get("line")
        return (str(f.get("evidence", "")).upper() == "OBSERVED" and f.get("location") == "verified"
                and isinstance(line, int) and not isinstance(line, bool) and line > 0
                and str(f.get("file") or "").startswith(EXECUTABLE_PREFIXES) and ".." not in str(f.get("file")))
    if cls == "static":
        return known_rule(f.get("rule"))
    return cls == "prose"


def proposed_class(f):
    """(class, rule) an entry claims; an unknown or missing class is prose (ADR-0015 point 2)."""
    if not isinstance(f, dict):
        return "prose", None
    cls = str(f.get("class") or "").strip().lower()
    return (cls if cls in CLASS_RANK else "prose"), f.get("rule")


def class_of(f):
    """The class an entry holds when read: its own claim, validated (D1); prose when the claim does not hold."""
    cls, rule = proposed_class(f)
    probe = dict(f, rule=rule) if isinstance(f, dict) else {}
    return cls if class_holds(probe, cls) else "prose"


P0_CACHE = {}


def p0_or_none():
    """The P0 patterns of the base lists under ROOT (default: the repository of this script), or None when either list
    cannot be read: the caller then treats every path as P0 (fail closed, owner answer (b))."""
    root = os.environ.get("ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    if root not in P0_CACHE:
        out = []
        for rel in P0_LISTS:
            try:
                with open(os.path.join(root, rel), encoding="utf-8") as fh:
                    out += [l.strip() for l in fh if l.strip() and not l.lstrip().startswith("#")]
            except OSError:
                out = None
                break
        P0_CACHE[root] = out
    return P0_CACHE[root]


def on_p0(f):
    """True when entry F's file (or its probable file) matches a P0 pattern, or when the lists cannot be read."""
    patterns = p0_or_none()
    if patterns is None:
        return True
    paths = [str(f.get("file") or ""), str(f.get("probable") or "").split(":", 1)[0]]
    return bool(p0_hits([p for p in paths if p], patterns))


def settle_class(f, *others):
    """Write the validated class (and the rule of a static one) into entry F: the strongest class among F's own
    proposal and the classes of OTHERS (the previous version of a re-listed finding) that holds for F as it now stands.
    A downgrade only: nothing the evidence block of F does not back is ever written."""
    candidates = [proposed_class(f)] + [proposed_class(o) for o in others if isinstance(o, dict)]
    candidates.sort(key=lambda c: CLASS_RANK[c[0]], reverse=True)
    f.pop("rule", None)
    f.pop("p0", None)  # rewritten last, so the key order (and the comment body) is the same on every merge
    for cls, rule in candidates:
        if class_holds(dict(f, rule=rule), cls):
            f["class"] = cls
            if cls == "static":
                f["rule"] = rule
            f["p0"] = on_p0(f)
            return f
    f["class"] = "prose"
    f["p0"] = on_p0(f)
    return f


def evidence_key(f):
    """How strong one version of an entry is: its severity first, then OBSERVED over INFERRED, then a real file:line over
    none (line 0)."""
    line = f.get("line")
    located = bool(f.get("file")) and isinstance(line, int) and not isinstance(line, bool) and line > 0
    return (SEV_RANK[norm_sev(f.get("sev"))], str(f.get("evidence", "")).upper() == "OBSERVED", located)


def relist_applies(new, old):
    """True when `new` re-lists `old`, a finding not marked fixed, and `new` is not fixed either (I3)."""
    return bool(old) and str(old.get("kind", "finding")).lower() != "note" and status_of(old) != "fixed" and status_of(new) != "fixed"


def relist_floor(new, old):
    """I3 for a re-list of an unfixed finding (stage 1 refine_entry and the deep merge): when `old` is a finding not marked
    fixed and `new` is not `fixed`, `new` stays a finding at no lower severity, and when the old version is the stronger
    one (evidence_key) it keeps the old version's whole evidence block (sev, evidence, file, line, location, probable,
    first_sha), so an OBSERVED CRITICAL at a.go:10 re-listed as an INFERRED note at line 0 stays an OBSERVED CRITICAL at
    a.go:10. Returns True when the old block was kept."""
    if not relist_applies(new, old):
        return False
    stronger = evidence_key(old) > evidence_key(new)
    new["kind"] = "finding"
    new["sev"] = max(norm_sev(new.get("sev")), norm_sev(old.get("sev")), key=lambda v: SEV_RANK[v])
    if stronger:
        for key in EVIDENCE_BLOCK:
            new.pop(key, None)
            if old.get(key) is not None:
                new[key] = old[key]
    return stronger


def refine_entry(f, previous, head):
    """The model's entry with the fields the script owns: normalised status and sev (norm_status, norm_sev), cleaned
    detail, fix and scenario, a plain file path; source, first_sha, location and the deep sub-field from the previous
    ledger when it listed the same id (first_sha only while the file and line are the same: the permalink must keep
    pointing at the right place), else the head. A finding the previous ledger had and this run does not mark fixed keeps
    at least its previous severity and stays a finding, with the evidence block of the stronger version (relist_floor)."""
    for key in SCRIPT_OWNED:
        f.pop(key, None)
    f["status"] = norm_status(f.get("status"))
    f["sev"] = norm_sev(f.get("sev"))
    previous = previous if isinstance(previous, dict) else {}
    if "file" in f:
        f["file"] = clean_file(f["file"])
    # The class the previous version held carries forward with the re-list (validated again at the end).
    prior = previous if relist_applies(f, previous) else None
    if relist_floor(f, previous):
        # The previous version is the stronger one: its evidence block (location and permalink included) stands as is.
        f["first_sha"] = previous["first_sha"] if FULL_SHA.match(str(previous.get("first_sha") or "")) else head
        f["location"] = previous.get("location") if previous.get("location") in ("verified", "mismatch", "unverified") else "unverified"
        kept = {k: f.get(k) for k in ("first_sha", "location", "probable") if f.get(k) is not None}
    else:
        kept = None
    f["detail"], hit1 = clean_field(f.get("detail"), DETAIL_MAX)
    f["fix"], hit2 = clean_field(f.get("fix"), FIX_MAX)
    hit3 = False
    if "scenario" in f:
        f["scenario"], hit3 = clean_field(f["scenario"], SCENARIO_MAX)
    if hit1 or hit2 or hit3:
        f["redacted"] = True
    f["source"] = previous.get("source") if previous.get("source") in ("review", "deep") else "review"
    if isinstance(previous.get("deep"), dict):
        f["deep"] = previous["deep"]
    if kept is not None:
        f.update(kept)
        return settle_class(f, prior)
    text = "%s %s" % (f.get("scenario") or "", f.get("detail") or "")
    if FULL_SHA.match(str(previous.get("first_sha") or "")) and previous.get("file") == f.get("file") and previous.get("line") == f.get("line"):
        f["first_sha"] = previous["first_sha"]
    else:
        f["first_sha"] = head
        previous = {}
    f["location"], probable = locate(f["first_sha"], f.get("file"), f.get("line"), text)
    if f["location"] == "unverified" and previous.get("location") in ("verified", "mismatch"):
        # The reviewed commit may no longer be in this checkout (a force push): keep what was established before.
        f["location"], probable = previous["location"], previous.get("probable", "")
    if probable:
        f["probable"] = probable
    return settle_class(f, prior)


def pin_ledger(text, head, previous_ledger=None):
    """The text with its (last) fenced ledger's sha set to head (findings kept, ids neutralised). Anything else is no
    usable ledger and nothing is invented: a hidden-comment ledger (it would carry the model's sha) is removed, a bare or
    broken one (invalid JSON, findings not a list) is left as text for keep_previous_ledger, and none is added.
    Unchanged when head is not a full sha (a local run)."""
    if not FULL_SHA.match(head or ""):
        return text
    text = HIDDEN.sub("", text)
    m = last_match(FENCED, text)
    if m:
        try:
            data = json.loads(m.group(2))
        except ValueError:
            data = None
        if isinstance(data, dict) and isinstance(data.get("findings"), list):
            data.pop("last_reviewed_commit", None)
            data.pop("commit", None)
            # Only the script writes `deep`, `source`, `first_sha`, `location` and `redacted`: a model-written one would
            # forge a deep review PASS or a permalink.
            data.pop("deep", None)
            before = {x.get("id"): x for x in (previous_ledger or {}).get("findings", []) if isinstance(x, dict)}
            for f in data["findings"]:
                if isinstance(f, dict):
                    if f.get("id") is not None:
                        f["id"] = defuse(f["id"], 40)
                    refine_entry(f, before.get(f.get("id")), head)
            data["sha"] = head
            return text[:m.start(2)] + json.dumps(data) + text[m.end(2):]
    return text


def tool_or_default(tool_line):
    return tool_line if TOOL.match(tool_line or "") else "Tool: NOT RUN (the preview step gave no result)"


def reviewed_line(head, rng, done=True):
    """Line 4: what this run reviewed (head, range from the pack, both shortened) and when the comment was written."""
    sha7 = head[:7] if FULL_SHA.match(head or "") else "unknown"
    rng = re.sub(r"\b([0-9a-f]{7})[0-9a-f]{33}\b", r"\1", one_line(rng, 120)) or "range unknown"
    now = os.environ.get("REVIEW_NOW") or datetime.datetime.now(datetime.timezone.utc).strftime("%H:%M")
    if done:
        return "Reviewed: %s (%s) at %s UTC" % (sha7, rng, now)
    return "Reviewed: none, NOT RUN on %s (%s) at %s UTC" % (sha7, rng, now)


def carry_forward(text, previous_ledger):
    """The previous comment's ledger entries the model left out are carried into the new ledger with their id and
    status (fixed ones are dropped: they were reported fixed already). Nothing is added when the text has no usable
    ledger (no ledger is ever invented)."""
    if not isinstance(previous_ledger, dict):
        return text
    m = last_match(FENCED, text)
    if not m:
        return text
    try:
        data = json.loads(m.group(2))
    except ValueError:
        return text
    if not isinstance(data, dict) or not isinstance(data.get("findings"), list):
        return text
    ids = {f.get("id") for f in data["findings"] if isinstance(f, dict)}
    carried = []
    for f in previous_ledger.get("findings", []):
        if isinstance(f, dict) and f.get("id") and f.get("id") not in ids and status_of(f) != "fixed":
            f = dict(f)
            if status_of(f) == "open":
                # Still open and not mentioned by this review: the model made no new decision. Counted and named in the
                # comment, so a stale entry that keeps blocking auto-merge is visible and a person can settle it.
                f["carried"] = int(f.get("carried") or 0) + 1 if isinstance(f.get("carried"), int) else 1
                carried.append(slug_id(f["id"]))
            data["findings"].append(settle_class(f))
    out = text[:m.start(2)] + json.dumps(data) + text[m.end(2):]
    if carried:
        notice = "Carried forward without a new decision (this review did not mention them: fix, answer or accept them): %s.\n\n" % ", ".join("`%s`" % c for c in carried)
        out = out[:m.start(1)] + notice + out[m.start(1):]
    return out


def norm_status(value):
    """A status read trimmed and lower-case (`Open` is open); anything but answered, accepted or fixed (an unknown or
    missing status) is open: a status the script cannot read never hides an entry."""
    value = str(value or "").strip().lower()
    return value if value in ("answered", "accepted", "fixed") else "open"


def norm_sev(value):
    """A severity read upper-case; anything that is not exactly CRITICAL, HIGH, MEDIUM or LOW (unknown, untrimmed or
    missing) is MEDIUM, the same rule as review-context.py `parse_finding` and the deep entries."""
    value = str(value or "MEDIUM").upper()
    return value if value in SEVERITIES else "MEDIUM"


def status_of(f):
    """An entry's status, normalised (norm_status); '' when it is not an entry."""
    return norm_status(f.get("status")) if isinstance(f, dict) else ""


def blocking(f):
    """True when an entry holds the level, auto-merge and the owner ping: never a note; a finding while it is open; a HIGH
    or CRITICAL finding until a review marks it `fixed` (answered or accepted is not enough: the owner settles it). A
    finding whose validated class is prose (class_of) never blocks unless its severity is CRITICAL (ADR-0015 point 7),
    with two owner exceptions: (a) an entry with no `class` field (a ledger written before phase 1) keeps blocking until a
    new review writes one; (b) a prose HIGH keeps blocking unless the script stamped it `p0: false` (off every P0 path)."""
    if not isinstance(f, dict) or str(f.get("kind", "finding")).lower() == "note":
        return False
    sev = norm_sev(f.get("sev"))
    if ("class" in f and sev != "CRITICAL" and f.get("critical_claim") is not True and class_of(f) == "prose"
            and not (sev == "HIGH" and f.get("p0") is not False)):
        # ADR-0015 point 7: a prose finding goes to the batch and never blocks; a CRITICAL is never downgraded by class.
        return False
    status = norm_status(f.get("status"))
    return status == "open" or (status != "fixed" and norm_sev(f.get("sev")) in ("HIGH", "CRITICAL"))


def last_match(pattern, text):
    """The LAST match of pattern in text, or None: every reader and writer of a ledger takes the last block, so a block
    forged earlier in free text is never the ledger."""
    found = None
    for found in pattern.finditer(text or ""):
        pass
    return found


def defang(text):
    """Free text that can never parse as a ledger block or a hidden comment: `<details`, `<summary` and `<!--` are
    escaped, a ```json fence becomes ```text."""
    text = re.sub(r"(?i)<(/?(?:details|summary))", r"&lt;\1", text or "")
    text = text.replace("<!--", "&lt;!--")
    return re.sub(r"(?i)```(\s*)json", r"```\1text", text)


PEM_BEGIN = re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")
PEM_END = re.compile(r"-----END [A-Z ]*PRIVATE KEY-----")


def redact_lines(text):
    """Every line of free text that looks like a secret is replaced by REDACTED (the other lines stay); a private key block is
    replaced whole, from its BEGIN line to its END line (or to the end of the text when it never ends)."""
    out, in_pem = [], False
    for l in (text or "").split("\n"):
        if in_pem:
            if PEM_END.search(l):
                in_pem = False
            continue
        if PEM_BEGIN.search(l):
            out.append(REDACTED)
            in_pem = not PEM_END.search(l)
        else:
            out.append(REDACTED if looks_secret(l) else l)
    return "\n".join(out)


def neutralise_free(text):
    """The model's text with every ledger-looking block defanged except the LAST fenced ledger block (up to its
    </details>), the one every reader takes."""
    m = last_match(FENCED, text)
    if not m:
        return redact_lines(defang(text))
    end = text.find("</details>", m.end())
    end = len(text) if end < 0 else end + len("</details>")
    return redact_lines(defang(text[:m.start()])) + text[m.start():end] + redact_lines(defang(text[end:]))


def effective_level(declared, entries):
    """The verdict level the ledger supports. Never the model's declared level alone: a CRITICAL needs a blocking OBSERVED
    CRITICAL finding with file and line (else it is at most HIGH, the rule the gate and review-ping apply), and a blocking
    finding (`blocking`: open, or a HIGH or CRITICAL not marked fixed) raises the level to its own severity (a CRITICAL
    without that evidence counts as HIGH). Notes never count."""
    top = 0
    qualified = False
    for f in entries:
        if not blocking(f):
            continue
        sev = norm_sev(f.get("sev"))
        line = f.get("line")
        if sev == "CRITICAL":
            if str(f.get("evidence", "")).upper() == "OBSERVED" and f.get("file") and isinstance(line, int) and not isinstance(line, bool) and line > 0:
                qualified = True
            else:
                sev = "HIGH"
        top = max(top, {"MEDIUM": 1, "HIGH": 2, "CRITICAL": 3}.get(sev, 0))
    level = declared
    if level == "CRITICAL" and not qualified:
        level = "HIGH"
    return max(level, LEVELS[top], key=LEVELS.index)


def usable_ledger(text):
    """(match, data) of the LAST fenced ledger of `text` when it parses to {"findings": [...]}, else (None, None)."""
    m = last_match(FENCED, text)
    if not m:
        return None, None
    try:
        data = json.loads(m.group(2))
    except ValueError:
        return None, None
    return (m, data) if isinstance(data, dict) and isinstance(data.get("findings"), list) else (None, None)


def keep_previous_ledger(text, previous_ledger, head):
    """A review with a verdict line but no usable ledger is an INCOMPLETE run: the previous ledger is kept (no status
    changed, open entries stay open with `carried` +1, fixed ones dropped) and line 2 of the text says so, so a carried
    CRITICAL is never lost (I3). Unchanged when there is nothing to keep."""
    m, _ = usable_ledger(text)
    if m or not isinstance(previous_ledger, dict) or not FULL_SHA.match(head or ""):
        return text
    kept, ids = [], []
    for f in previous_ledger.get("findings", []):
        if isinstance(f, dict) and f.get("id") and status_of(f) != "fixed":
            f = dict(f)
            if status_of(f) == "open":
                f["carried"] = int(f.get("carried") or 0) + 1 if isinstance(f.get("carried"), int) and not isinstance(f.get("carried"), bool) else 1
                ids.append(slug_id(f["id"]))
            kept.append(settle_class(f))
    if not kept:
        return text
    # The unusable block (and any other ledger-looking block) goes: the comment carries exactly ONE ledger, the kept one.
    text = HIDDEN.sub("", ANY_LEDGER.sub("", text)).rstrip()
    lines = text.split("\n")
    gap = lines.index("") if "" in lines else len(lines)  # after the header lines (verdict, marker, Tool, Reviewed, Deep)
    notice = "The review wrote no usable ledger: the previous one is kept unchanged (open entries stay open, nothing is marked fixed): %s." % (", ".join("`%s`" % i for i in ids) or "none open")
    return "\n".join(lines[:gap] + ["", notice] + lines[gap:]) + "\n\n" + ledger_section({"sha": head, "findings": kept})


def pin_level(text):
    """The text with its first line's level set to the one its own ledger supports (blast radius text kept): invariant I1,
    every open finding counts, the carried ones and the deep-sourced ones included. No usable ledger: no entry, so a declared
    CRITICAL (which needs an OBSERVED entry) is HIGH; any other declared level stays."""
    first = (text or "").split("\n", 1)[0]
    v = VERDICT.match(first.strip())
    if not v:
        return text
    _, data = usable_ledger(text)
    level = effective_level(v.group(1), data["findings"] if data else [])
    if level == v.group(1):
        return text
    return first.replace(v.group(1), level, 1) + text[len(first):]


DECORATION = " \t*_`#>"


def readable_verdict(text):
    """The review text with a readable first line, or the text unchanged. A decorated verdict line (`**Triage: ...**`,
    a heading) is stripped of its decoration; with no verdict line at all, a valid ledger that has a blocking entry rebuilds
    one (`Triage: <level the ledger supports> | blast radius: ...`) so a CRITICAL the review found is never lost to NOT RUN.
    A ledger with nothing blocking stays NOT RUN (nothing to lose)."""
    lines = (text or "").strip().splitlines()
    if not lines or VERDICT.match(lines[0].strip()):
        return text
    stripped = lines[0].strip(DECORATION)
    if VERDICT.match(stripped):
        return "\n".join([stripped] + lines[1:])
    _, data = usable_ledger(text)
    level = effective_level("NONE", data["findings"]) if data else "NONE"
    if level == "NONE":
        return text
    return "\n".join(["Triage: %s | blast radius: unknown (verdict line rebuilt from the ledger: the review wrote none)" % level, ""] + lines)


def compose(text, tool_line, head="", deep_line=None, reviewed=None, previous_ledger=None):
    """The comment body: verdict, marker, Tool line, then the review without any marker or Tool line of its own, its
    ledger pinned to head. None when the text does not start with a valid verdict (the gate could not read it)."""
    lines = (text or "").strip().splitlines()
    if not lines or not VERDICT.match(lines[0].strip()):
        return None
    rest = [l for l in lines[1:] if l.strip() != MARKER and not l.startswith(("Tool:", "Deep:", "Reviewed:"))]
    while rest and not rest[0].strip():
        rest.pop(0)
    first = lines[0].strip()
    if looks_secret(first):
        # The verdict line stays a valid verdict; only its blast radius text (the free part) is replaced.
        first = VERDICT.match(first) and re.sub(r"(blast radius:).*$", r"\1 " + REDACTED, first)
    top = [first, MARKER, tool_or_default(tool_line)] + ([reviewed] if reviewed else []) + ([deep_line] if deep_line else [])
    # Only the last fenced ledger block is a ledger: any other one in the free text is defanged (never parsed, never read).
    rest = neutralise_free(HIDDEN.sub("", "\n".join(rest))).split("\n")
    text = pin_ledger("\n".join(top + [""] + rest), head, previous_ledger)
    text = keep_previous_ledger(text, previous_ledger, head)
    if FULL_SHA.match(head or ""):
        text = carry_forward(text, previous_ledger)
    return pin_level(text) + "\n"


COMMENT_LIMIT = 60000  # GitHub refuses a comment over 65536 characters


def cap(body, limit=COMMENT_LIMIT):
    """The body under `limit` characters, never losing the header or an entry of the ledger: the free text between the
    header and the ledger is cut first (with a note); a ledger that is still too big loses the long fields (scenario, detail,
    fix) of its non-blocking entries, then of every entry. Never an entry, never a status, never the Triage line."""
    if len(body) <= limit:
        return body
    m = last_match(LEDGER_BLOCK, body)
    if not m:
        return body[:limit]
    head_end = body.find("\n\n")
    head_end = head_end + 2 if 0 <= head_end < m.start() else 0
    header, middle, tail = body[:head_end], body[head_end:m.start()], body[m.start():]
    room = limit - len(header) - len(tail) - 200
    ledger = ledger_of(tail)
    if room < 0 and ledger:
        for pass_ in (1, 2):
            for f in ledger["findings"]:
                if isinstance(f, dict) and (pass_ == 2 or not blocking(f)):
                    for key in ("scenario", "detail", "fix"):
                        if key in f:
                            f[key] = ""
            tail = tail[:last_match(LEDGER_JSON, tail).start(1)] + json.dumps(ledger, ensure_ascii=False) + tail[last_match(LEDGER_JSON, tail).end(1):]
            room = limit - len(header) - len(tail) - 200
            if room >= 0:
                break
    if room < 0:
        return header + tail
    cut = middle[:room].rsplit("\n", 1)[0] if len(middle) > room else middle
    note = "\n\n[the free text was cut: the comment would exceed GitHub's size limit; the header and the ledger are whole]\n\n" if len(middle) > room else ""
    if DEEP_START in cut and DEEP_END not in cut:
        note = "\n" + DEEP_END + note
    return header + cut + note + tail


def not_run(reason, tool_line, previous, reviewed=None):
    """The NOT RUN marker comment: no verdict the gate reads, and the previous review comment's ledger block unchanged
    (none when it had none), so the unreviewed commits stay unreviewed in the ledger."""
    note = ("The AI review produced no result on this run (%s): nothing in the new commits was reviewed. Push again or "
            "add the label `ai-review` to retry." % reason)
    old = ((previous or {}).get("body") or "").strip().splitlines()
    m = VERDICT.match(old[0].strip()) if old else None
    if m and m.group(1) == "CRITICAL":
        # A CRITICAL is never lifted by a review that did not run: keep the verdict and its evidence, add the reason.
        rest = [l for l in old[1:] if l.strip() != MARKER and not l.startswith(("Tool:", "Reviewed:", "Deep:"))]
        while rest and not rest[0].strip():
            rest.pop(0)
        return "\n".join([old[0].strip(), MARKER, tool_or_default(tool_line)] + ([reviewed] if reviewed else [])
                         + ["", "NOT RUN on the latest push. " + note, ""] + rest) + "\n"
    m = last_match(LEDGER_BLOCK, (previous or {}).get("body") or "")
    body = ["Triage: NOT RUN | %s" % reason, MARKER, tool_or_default(tool_line)] + ([reviewed] if reviewed else []) + ["", note]
    if m:
        body += ["", m.group(0)]
    return "\n".join(body) + "\n"


def review_text():
    path = os.environ.get("REVIEW_BODY_FILE")
    if path:
        try:
            with open(path, encoding="utf-8") as fh:
                return fh.read()
        except OSError:
            return None
    try:
        data = json.loads(os.environ.get("REVIEW_JSON") or "")
    except ValueError:
        return None
    body = data.get("body") if isinstance(data, dict) else None
    return body if isinstance(body, str) else None


def main():
    repo, pr = os.environ.get("REPO", ""), os.environ.get("PR_NUMBER", "")
    binary = os.environ.get("GH_BIN", "gh")
    if not repo or not re.match(r"^\d+$", pr):
        print("review-comment: NOT RUN (REPO and PR_NUMBER are required)")
        return 0
    tool_line = os.environ.get("TOOL_LINE", "")
    head = os.environ.get("PR_HEAD_SHA", "")
    rng = os.environ.get("REVIEW_RANGE", "")
    text = review_text()
    deep_line = DEEP_PENDING_LINE if os.environ.get("DEEP_PENDING") == "true" else None
    bad_head = bool(head) and not FULL_SHA.match(head)  # unset = a local run; set but not 40 hex = NOT RUN (never a model sha)
    if text is not None and not bad_head:
        text = readable_verdict(text)
    try:
        comments = parse_pages(gh(binary, ["api", "repos/%s/issues/%s/comments" % (repo, pr), "--paginate"]))
    except (GitHubError, ValueError) as exc:
        print("review-comment: NOT RUN (%s)" % exc)
        return 0
    previous = review_comment(comments)
    first = (text or "").strip().splitlines()[:1]
    filled = []
    if first and VERDICT.match(first[0].strip()):
        text, filled = fill_missing(text)
        if filled:
            lines = text.strip().splitlines()
            text = "\n".join(lines[:1] + [missing_notice(filled), ""] + lines[1:])
    body = None if bad_head else compose(text, tool_line, head, deep_line, reviewed_line(head, rng), ledger_of((previous or {}).get("body")))
    if body is None:
        outcome = re.sub(r"[^a-z_]", "", os.environ.get("REVIEW_OUTCOME", "").lower())[:20]
        if bad_head:
            reason = "PR_HEAD_SHA is not a full commit sha, so the review cannot be pinned to a head"
        elif text is None or not text.strip():
            reason = "the review step ended with %s and returned no text" % (outcome or "an unknown outcome")
        else:
            reason = "the review text has no Triage first line"
        body = not_run(reason, tool_line, previous, reviewed_line(head, rng, done=False))
        print("review-comment: the review gave no usable text (%s): writing a NOT RUN comment" % reason)
    # One comment PER RUN: always a new comment, then every older bot review comment is collapsed.
    body = cap(body)
    try:
        created = create_and_collapse(binary, repo, pr, comments, body)
    except (GitHubError, ValueError, KeyError, TypeError) as exc:
        print("review-comment: NOT RUN (%s)" % exc)
        return 0
    out = os.environ.get("GITHUB_OUTPUT")
    if out and created.get("id"):
        try:
            with open(out, "a", encoding="utf-8") as fh:
                fh.write("comment_id=%s\n" % int(created["id"]))
        except (OSError, ValueError, TypeError):
            pass
    return 0


def ledger_section(ledger):
    return "<details><summary>Review ledger</summary>\n\n```json\n%s\n```\n\n</details>" % json.dumps(ledger, ensure_ascii=False)


def one_line(text, limit=160):
    text = " ".join(str(text or "").split()).replace("|", "/")
    return text[:limit]


def ledger_of(body):
    """The ledger dict of a comment body (the LAST fenced JSON block inside <details>), or None. A ledger whose findings
    is not a list is unusable (None), never an empty ledger."""
    m = last_match(LEDGER_JSON, body)
    if not m:
        return None
    try:
        data = json.loads(m.group(1))
    except ValueError:
        return None
    if not isinstance(data, dict) or not isinstance(data.get("findings"), list):
        return None
    return data


def is_review_comment(c):
    """A bot review comment of any run: with the marker, or (older pull requests) a `Triage:` first line."""
    return is_bot(c) and (MARKER in (c.get("body") or "") or bool(VERDICT.match(first_line(c.get("body")))))


def create_and_collapse(binary, repo, pr, comments, body):
    """Create the comment of this run, then minimize every OLDER bot review comment as OUTDATED (never delete, never a
    human's comment). Returns the created comment. Raises GitHubError."""
    created = json.loads(gh(binary, ["api", "-X", "POST", "repos/%s/issues/%s/comments" % (repo, pr)], {"body": body}) or "{}")
    created = created if isinstance(created, dict) else {}
    print("review-comment: created comment %s" % created.get("id", "?"))
    for c in comments:
        if c.get("id") == created.get("id") or not c.get("node_id") or not is_review_comment(c):
            continue
        try:
            gh(binary, ["api", "graphql", "-f", "query=%s" % MINIMIZE, "-f", "id=%s" % c["node_id"]])
            print("review-comment: minimized the older review comment %s as outdated" % c.get("id"))
        except GitHubError as exc:
            print("review-comment: could not minimize comment %s (%s)" % (c.get("id"), exc))
    return created


def edit(binary, repo, target, body):
    gh(binary, ["api", "-X", "PATCH", "repos/%s/issues/comments/%s" % (repo, int(target["id"]))], {"body": body})
    print("review-comment: edited comment %s" % target["id"])


def fetch_comments(binary, repo, pr):
    return parse_pages(gh(binary, ["api", "repos/%s/issues/%s/comments" % (repo, pr), "--paginate"]))


def target_env():
    repo, pr = os.environ.get("REPO", ""), os.environ.get("PR_NUMBER", "")
    if not repo or not re.match(r"^\d+$", pr):
        return None
    return repo, pr, os.environ.get("GH_BIN", "gh")


# --- stage 2: the deep review merges into the same comment and ledger ---

def deep_entry(f, head=""):
    """One deep ledger entry, normalised and tagged source deep, or None when it is not valid (an unknown status makes
    the entry invalid here: the deep review is then NOT RUN, never a guess)."""
    status = str(f.get("status") or "").strip().lower() if isinstance(f, dict) else ""
    if not isinstance(f, dict) or not isinstance(f.get("id"), str) or not f["id"].strip() or status not in STATUSES:
        return None
    kind = "note" if str(f.get("kind", "finding")).lower() == "note" else "finding"
    evidence = str(f.get("evidence", "")).upper()
    evidence = evidence if evidence in ("OBSERVED", "INFERRED") else "INFERRED"
    sev = "LOW" if kind == "note" else norm_sev(f.get("sev"))
    line = f.get("line") if isinstance(f.get("line"), int) and not isinstance(f.get("line"), bool) else 0
    path = clean_file(f.get("file"))
    claimed = sev == "CRITICAL"
    if sev == "CRITICAL" and not (evidence == "OBSERVED" and path and line > 0):
        sev = "HIGH"  # a CRITICAL must be OBSERVED with file:line
    detail, hit1 = clean_field(f.get("detail"), DETAIL_MAX)
    fix, hit2 = clean_field(f.get("fix"), FIX_MAX)
    scenario, hit3 = clean_field(f.get("scenario"), SCENARIO_MAX)
    entry = {"id": defuse(f["id"].strip(), 40), "kind": kind, "evidence": evidence, "sev": sev, "file": path, "line": line,
             "scenario": scenario, "status": status, "detail": detail, "fix": fix, "source": "deep"}
    if hit1 or hit2 or hit3:
        entry["redacted"] = True
    if claimed and sev != "CRITICAL":
        # A CRITICAL lowered to HIGH here is still never downgraded by its class (it keeps blocking, as HIGH).
        entry["critical_claim"] = True
    if FULL_SHA.match(head or ""):
        entry["first_sha"] = head
        entry["location"], probable = locate(head, path, line, "%s %s" % (scenario, detail))
        if probable:
            entry["probable"] = probable
    entry["class"], entry["rule"] = proposed_class(f)
    return settle_class(entry)


def deep_output(head=""):
    """(data, None) or (None, reason) from DEEP_JSON."""
    raw = os.environ.get("DEEP_JSON") or ""
    if not raw.strip():
        return None, "the deep review returned no structured output"
    try:
        data = json.loads(raw)
    except ValueError:
        return None, "the deep review output is not valid JSON"
    if not isinstance(data, dict) or str(data.get("level", "")).upper() not in LEVELS or not isinstance(data.get("findings"), list):
        return None, "the deep review output has no level or findings"
    filled = []
    for f in data["findings"]:
        if deep_entry(f, "") is not None and (is_blank(f.get("detail")) or is_blank(f.get("fix"))):
            filled.append(slug_id(f.get("id")))
            for key in ("detail", "fix"):
                if is_blank(f.get(key)):
                    f[key] = MISSING_FIELD
    raw_entries = [deep_entry(f, head) for f in data["findings"]]
    entries, why, claimed = [e for e in raw_entries if e], None, []
    if not all(raw_entries):
        # An invalid entry is dropped and named; it never sets the level. When it claimed HIGH or CRITICAL the line says so
        # explicitly, so a human looks at it.
        for f, e in zip(data["findings"], raw_entries):
            if e is None and isinstance(f, dict) and str(f.get("sev", "")).upper() in ("HIGH", "CRITICAL"):
                claimed.append(str(f.get("sev")).upper())
        why = "the deep review output had an invalid entry (dropped)" + (
            "; it claimed %s: a human must read the deep review" % "/".join(sorted(set(claimed))) if claimed else "")
    if len(entries) > DEEP_MAX_ENTRIES:
        # Keep the most severe (findings before notes), list them, and say NOT RUN: the review did not respect its cap.
        entries = sorted(entries, key=lambda e: (e["kind"] != "finding", -SEV_RANK.get(e["sev"], 0)))[:DEEP_MAX_ENTRIES]
        why = "too many findings"
    declared = str(data["level"]).upper()
    supported = effective_level("NONE", entries)
    if LEVELS.index(declared) > LEVELS.index(supported):
        # The declared level is never discarded silently: a deep run whose valid entries do not back it is NOT RUN.
        over = "the deep review declared %s but its valid entries support %s" % (declared, supported)
        why = "%s; %s" % (why, over) if why else over
    level = effective_level(declared, entries)
    return {"level": level, "blast": one_line(data.get("blast_radius")) or "unknown",
            "summary": str(data.get("summary") or ""), "entries": entries, "filled": filled}, why


def plural(n, word):
    return "%d %s%s" % (n, word, "" if n == 1 else "s")


def strip_body(body):
    """The free text of a review comment: without the first line, marker, Tool and Deep lines, deep section and ledger."""
    body = ANY_LEDGER.sub("", DEEP_SECTION.sub("", body or ""))
    lines = body.strip().splitlines()[1:]
    lines = [l for l in lines if l.strip() != MARKER and not l.startswith(("Tool:", "Deep:", "Reviewed:"))]
    return "\n".join(lines).strip()


def clean_summary(text):
    """The deep summary as free text: no ledger block, no header line, no marker, and nothing left that parses as a
    ledger or a hidden comment (defang)."""
    text = ANY_LEDGER.sub("", DEEP_SECTION.sub("", text or ""))
    keep = [l for l in text.strip().splitlines()
            if not l.startswith(("Triage:", "Tool:", "Deep:", "Reviewed:")) and l.strip() != MARKER and DEEP_START not in l and DEEP_END not in l]
    return redact_lines(defang("\n".join(keep).strip()))


def merge_deep(base, data, why, head):
    """The merged comment body from the current review comment body and the deep output (or its NOT RUN reason)."""
    lines = (base or "").strip().splitlines()
    first = lines[0].strip() if lines else ""
    tool = lines[2].strip() if len(lines) > 2 and TOOL.match(lines[2].strip()) else tool_or_default("")
    reviewed = [lines[3].strip()] if len(lines) > 3 and lines[3].startswith("Reviewed:") else []
    ledger = ledger_of(base) or {"sha": "", "findings": []}
    if data is not None:
        # A deep entry never overwrites a stage 1 entry of the same id: the stage 1 entry keeps its source (review), gains
        # a `deep` sub-field and takes the worse severity. The deep review can never mark a stage 1 finding fixed,
        # answered or accepted: an entry with a better status than the stage 1 entry is ignored.
        stage1 = {f.get("id"): f for f in ledger["findings"] if isinstance(f, dict) and f.get("source") != "deep"}
        before = {f.get("id"): f for f in ledger["findings"] if isinstance(f, dict) and f.get("source") == "deep"}
        standalone = []
        for e in data["entries"]:
            s1 = stage1.get(e["id"])
            if s1 is None and why:
                # A NOT RUN deep output changes no status of an existing entry: the old entry stays as it was, a new
                # valid OPEN entry is added.
                old = before.get(e["id"])
                if old is not None:
                    if status_of(old) != "fixed":
                        standalone.append(old)
                elif e["status"] == "open":
                    standalone.append(e)
                continue
            if s1 is None:
                old = before.get(e["id"]) or {}
                if FULL_SHA.match(str(old.get("first_sha") or "")) and old.get("file") == e["file"] and old.get("line") == e["line"]:
                    e["first_sha"], e["location"] = old["first_sha"], old.get("location", e.get("location", "unverified"))
                # I3, as in refine_entry: while a deep finding is not fixed, a re-list (an open note, an answered or
                # accepted LOW) never lowers its severity nor turns it into a note, and the stronger version keeps its
                # evidence block (relist_floor).
                prior = old if relist_applies(e, old) else None
                relist_floor(e, old)
                standalone.append(settle_class(e, prior))
                continue
            if STATUS_RANK[e["status"]] > STATUS_RANK.get(s1.get("status"), 0):
                continue
            sub = {k: e.get(k) for k in ("detail", "fix", "sev", "file", "line", "location", "probable") if e.get(k) is not None}
            if e.get("redacted"):
                sub["redacted"] = True
            s1["source"] = s1.get("source") if s1.get("source") in ("review", "deep") else "review"
            s1["deep"] = sub
            s1["kind"] = "finding" if "finding" in (s1.get("kind", "finding"), e["kind"]) else "note"
            s1_line = s1.get("line")
            s1_critical = (norm_sev(s1.get("sev")) == "CRITICAL" and str(s1.get("evidence", "")).upper() == "OBSERVED" and s1.get("file")
                           and isinstance(s1_line, int) and not isinstance(s1_line, bool) and s1_line > 0)
            worst = max(norm_sev(s1.get("sev")), e["sev"], key=lambda v: SEV_RANK.get(v, 0))
            s1["sev"] = "LOW" if s1["kind"] == "note" else worst
            if s1["sev"] == "CRITICAL" and e["sev"] == "CRITICAL":
                s1["evidence"] = "OBSERVED"
                if not s1_critical:
                    # The deep CRITICAL promotes the entry: its evidence is the deep file and line (and a permalink at
                    # this head), never the stage 1 location that did not back a CRITICAL.
                    for key in ("file", "line", "location", "first_sha"):
                        if e.get(key) is not None:
                            s1[key] = e[key]
                    s1.pop("probable", None)
                    if e.get("probable"):
                        s1["probable"] = e["probable"]
            if not why:
                s1["status"] = e["status"]
            # The merged entry holds the stronger class of the two versions that its final evidence block backs.
            settle_class(s1, e)
        # An earlier deep entry the new output leaves out stays open (I3): only an explicit `fixed` from a COMPLETED deep run
        # closes it. Stage 1 already counted it (`carried` +1 once per run). A fixed one is dropped, as before.
        listed = {e["id"] for e in data["entries"]}
        for f in ledger["findings"]:
            if isinstance(f, dict) and f.get("source") == "deep" and f.get("id") not in listed and status_of(f) != "fixed":
                standalone.append(settle_class(dict(f)))
        old_findings = ledger["findings"]
        ledger["findings"] = [f for f in old_findings if not (isinstance(f, dict) and f.get("source") == "deep")] + standalone
        ledger["deep"] = {"status": "NOT RUN" if why else "PASS", "sha": head}
        found = sum(1 for e in data["entries"] if e["kind"] == "finding")
        if why:
            deep_line = "Deep: NOT RUN (%s)" % one_line(why)
        else:
            deep_line = "Deep: PASS (%s, %s)" % (plural(found, "finding"), plural(len(data["entries"]) - found, "note"))
        # Invariant I1: final = max(the stage 1 line as written this run, the level every open finding of the merged ledger
        # supports). The deep merge never lowers the line (a deep run that marks a carried entry fixed leaves the line where
        # stage 1 put it until the next push: the safe failure).
        m = VERDICT.match(first)
        if m:
            current = m.group(1)
            level = max(current, effective_level("NONE", ledger["findings"]), key=LEVELS.index)
            if level != current:
                blast = data["blast"] if LEVELS.index(level) > LEVELS.index(current) else (re.search(r"blast radius:\s*(.*)$", first) or [None, data["blast"]])[1]
                first = "Triage: %s | blast radius: %s" % (level, blast)
        summary = clean_summary(data["summary"]) or "(no text)"
        if data.get("filled"):
            summary = missing_notice(data["filled"]) + "\n\n" + summary
    else:
        ledger["deep"] = {"status": "NOT RUN", "sha": head}
        deep_line = "Deep: NOT RUN (%s)" % one_line(why)
        summary = "The deep review did not run (%s): this is not a pass." % one_line(why)
    rest = strip_body(base)
    out = [first, MARKER, tool] + reviewed + [deep_line, ""] + ([rest, ""] if rest else [])
    out += [DEEP_START, "### Deep review (P0 paths, adversarial)", "", summary, DEEP_END, "", ledger_section(ledger)]
    return cap("\n".join(out) + "\n")


def deep_main():
    env = target_env()
    if env is None:
        print("review-comment deep: NOT RUN (REPO and PR_NUMBER are required)")
        return 0
    repo, pr, binary = env
    head = os.environ.get("PR_HEAD_SHA", "")
    head = head if FULL_SHA.match(head) else ""
    data, why = deep_output(head)
    try:
        comments = fetch_comments(binary, repo, pr)
    except (GitHubError, ValueError) as exc:
        print("review-comment deep: NOT RUN (%s)" % exc)
        return 0
    # The comment of THIS run: by the id the review job wrote (REVIEW_COMMENT_ID), else the newest marker comment whose
    # ledger sha is this head. A newer review comment (a newer push) means this run is stale: edit nothing.
    marked = [c for c in comments if is_bot(c) and MARKER in (c.get("body") or "")]
    cid = os.environ.get("REVIEW_COMMENT_ID", "")
    if re.match(r"^\d+$", cid):
        own = [c for c in marked if str(c.get("id")) == cid]
    else:
        own = [c for c in marked if head and (ledger_of(c.get("body")) or {}).get("sha") == head]
    if not own:
        print("review-comment deep: NOT RUN (no review comment of this run)")
        return 0
    target = max(own, key=created_key)
    newest = review_comment(comments)
    if newest is not None and newest.get("id") != target.get("id"):
        print("review-comment deep: NOT RUN (stale: a newer review comment %s exists; comment %s is left as it is)" % (newest.get("id"), target.get("id")))
        return 0
    body = merge_deep(target.get("body") or "", data, why, head)
    print("review-comment deep: %s" % next((l for l in body.splitlines()[:6] if l.startswith("Deep:")), "Deep: ?"))
    try:
        edit(binary, repo, target, body)
    except (GitHubError, ValueError, KeyError, TypeError) as exc:
        print("review-comment deep: NOT RUN (%s)" % exc)
    return 0


def own_change(folder, since, head, base):
    """True when the branch's OWN commits changed a file in since..head (commits reachable from origin/<base> are left out,
    a merge commit counts only for what it changed itself), or when git cannot tell (the safe answer: no repin)."""
    argv = ["git", "-C", folder, "log", "--format=", "--name-only", "--cc", "%s..%s" % (since, head), "--not", "origin/%s" % base]
    try:
        done = subprocess.run(argv, capture_output=True, text=True, timeout=30, check=False)
    except (OSError, subprocess.SubprocessError):
        return True
    return done.returncode != 0 or bool(done.stdout.strip())


def is_ancestor(folder, old, head):
    try:
        done = subprocess.run(["git", "-C", folder, "merge-base", "--is-ancestor", old, head], capture_output=True, timeout=30, check=False)
    except (OSError, subprocess.SubprocessError):
        return False
    return done.returncode == 0


def repin_body(body, head, rng="base merged, no own change"):
    """The review comment body with its ledger sha (and the deep sha when it was the ledger's) moved to head and line 4
    rewritten; None when the body has no usable ledger. Findings, statuses and every other line are untouched."""
    m, data = usable_ledger(body)
    if not m:
        return None
    old = data.get("sha")
    data["sha"] = head
    if isinstance(data.get("deep"), dict) and data["deep"].get("sha") == old:
        data["deep"]["sha"] = head
    body = body[:m.start(2)] + json.dumps(data) + body[m.end(2):]
    lines = body.split("\n")
    line4 = reviewed_line(head, rng)
    if len(lines) > 3 and lines[3].startswith("Reviewed:"):
        lines[3] = line4
    else:
        lines.insert(3, line4)
    return "\n".join(lines)


def repin_main():
    """The base branch was merged into the pull request and nothing of its own changed (the review decided `skip`): the
    previous review still covers the head, so a new marker comment carries the same verdict and ledger pinned to the head
    (auto-merge and the Review gate need the ledger sha to be the head). Fails OPEN to NOT RUN: nothing is repinned when
    the previous comment is no completed review, the ledger is not an ancestor of the head, or an own change exists."""
    env = target_env()
    head = os.environ.get("PR_HEAD_SHA", "")
    if env is None or not FULL_SHA.match(head):
        print("repin: not repinned (REPO, PR_NUMBER and a full PR_HEAD_SHA are required)")
        return 0
    repo, pr, binary = env
    base = re.sub(r"[^\w./-]", "", os.environ.get("BASE_REF", "develop")) or "develop"
    try:
        comments = fetch_comments(binary, repo, pr)
    except (GitHubError, ValueError) as exc:
        print("repin: not repinned (NOT RUN: %s)" % exc)
        return 0
    previous = review_comment(comments)
    body = (previous or {}).get("body") or ""
    ledger = ledger_of(body)
    if previous is None or not VERDICT.match(first_line(body)) or not ledger:
        print("repin: not repinned (no completed review with a ledger to carry)")
        return 0
    old = ledger.get("sha")
    folder = location_dirs()[0]
    if not isinstance(old, str) or not FULL_SHA.match(old) or old == head:
        print("repin: not repinned (the ledger sha is already the head, or is unusable)")
        return 0
    if not is_ancestor(folder, old, head) or own_change(folder, old, head, base):
        print("repin: not repinned (the reviewed commit is not an ancestor of the head, or the branch has its own change)")
        return 0
    new = repin_body(body, head)
    if new is None:
        print("repin: not repinned (no usable ledger)")
        return 0
    try:
        created = create_and_collapse(binary, repo, pr, comments, new)
    except (GitHubError, ValueError, KeyError, TypeError) as exc:
        print("repin: not repinned (NOT RUN: %s)" % exc)
        return 0
    out = os.environ.get("GITHUB_OUTPUT")
    if out and created.get("id"):
        try:
            with open(out, "a", encoding="utf-8") as fh:
                fh.write("comment_id=%s\n" % int(created["id"]))
        except (OSError, ValueError, TypeError):
            pass
    print("repin: ledger and deep sha moved from %s to %s (base merged, no own change)" % (old[:7], head[:7]))
    return 0


def p0_patterns(root):
    """The P0 path patterns: the sensitive paths plus the deep-review paths under root (missing files are empty)."""
    out = []
    for rel in P0_LISTS:
        try:
            with open(os.path.join(root, rel), encoding="utf-8") as fh:
                out += [l.strip() for l in fh if l.strip() and not l.lstrip().startswith("#")]
        except OSError:
            continue
    return out


def changed_paths(items):
    """Every path a pull request touches, from the pulls/N/files answer: the new name and, for a rename, the old one
    (a rename out of a P0, sensitive or pipeline path touches it)."""
    out = []
    for f in items:
        for key in ("filename", "previous_filename"):
            if isinstance(f, dict) and f.get(key):
                out.append(f[key])
    return out


def p0_hits(files, patterns):
    return sorted(f for f in files if any(fnmatch.fnmatchcase(f, p) for p in patterns))


def deep_needed_main():
    env = target_env()
    root = os.environ.get("ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    if env is None:
        print("false")
        return 0
    repo, pr, binary = env
    try:
        files = changed_paths(parse_pages(gh(binary, ["api", "repos/%s/pulls/%s/files" % (repo, pr), "--paginate"])))
    except (GitHubError, ValueError) as exc:
        print("deep-needed: NOT RUN (%s): no deep review" % exc, file=sys.stderr)
        print("false")
        return 0
    hits = p0_hits(files, p0_patterns(root))
    print("deep-needed: %s" % (", ".join(hits[:6]) if hits else "no P0 path touched"), file=sys.stderr)
    print("true" if hits else "false")
    return 0


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "deep":
        sys.exit(deep_main())
    if len(sys.argv) > 1 and sys.argv[1] == "repin":
        sys.exit(repin_main())
    if len(sys.argv) > 1 and sys.argv[1] == "deep-needed":
        sys.exit(deep_needed_main())
    sys.exit(main())

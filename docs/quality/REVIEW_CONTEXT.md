# Review context (for whoever reads a change)

What to look at first in a pull request, and what is already decided. No automation reads this file and no merge waits for a review ([ADR-0022](../decisions/0022-no-ai-in-repository-automations.md)); it helps a person who reads a change, with or without an assistant. Keep it short and true: when the owner decides something, add one line here in the same PR.

## Phase (update when it changes)

- Feature freeze on `develop`: Sun 15 Nov 2026, 12:00 GMT at the latest (owner decision 2026-11-15). After it, only fixes for failing gates or smoke checks; staging and production are deployed on separate servers, then the project is submitted before 17:00 GMT.
- The team has one afternoon per slice: keep each finding short and actionable. Missing a real defect on a P0 path costs more than one extra MEDIUM.

## What matters, in this order

1. Authorization and data exposure: IDOR, a route without an authorization decision, a private or removed object reachable, an email or token in a response, log or URL.
2. Concurrency and database invariants in the SQL itself: an INSERT where a unique key exists and no `ON CONFLICT`; a read-then-write that is wrong under READ COMMITTED (two requests can both pass the check); delete-then-insert replacements that can interleave; a limit enforced only in application code; a transaction missing around a multi-table write. Read every `db/queries/*.sql` and migration in the diff.
3. Contract drift: `api/openapi.yaml` against the server, status codes and problem codes (ADR-0004), generated files out of sync.
4. Secrets, destructive or irreversible changes, gates that can pass silently.
5. Correctness of the P0 journeys (sign up, sign in, ask, answer, discover, search).

Do NOT spend findings on: wording, naming, comment style, `AI_USAGE.md` bookkeeping (see below), things CI already proves (lint, coverage, generated drift), or anything in the lists below.

## Severity calibration

- CRITICAL: OBSERVED with `file:line`; harms users, data or the whole team. HIGH: wrong on a P0 path or forces rework on someone else. MEDIUM: only with a concrete failing scenario (input, then wrong result). On a P0 path (authentication, sessions, tokens, CSRF, rate limits, authorization, money or data writes, concurrency), an INFERRED concern with a plausible failing scenario (input, then wrong result) is a MEDIUM finding marked INFERRED, not a note. Elsewhere, an INFERRED worry without a scenario is a one-line note, not a finding.
- At most 5 findings plus at most 3 notes. If there is nothing above notes, the level is NONE. Say so and stop.
- Never re-raise a finding the author or the owner already answered in the pull request, unless the code still contradicts the answer (then quote the answer and say what is still wrong).

## Decided or accepted: do not raise again (source: ROADMAP.md decisions, ADRs, owner)

- Authz gate B1: every mounted route is in exactly one of `scripts/public-routes.txt`, `scripts/unimplemented-routes.txt` or `scripts/authz-tests.txt`. `/readyz` is not routed at the edge (B2). Per-route timeouts in one table (B3).
- Search: `q` keeps `maxLength: 200` in the contract; the server cuts at 100 runes on a word boundary (C4). Anonymous search is limited to 60 per minute per /24 or /48 and fails OPEN; writes and auth limits fail CLOSED (ADR-0003). Members are not limited on search at P0.
- Rate limits: `rate_limit_buckets` is UNLOGGED (accepted residual risk, ADR-0003). Client IP is the right-most `X-Forwarded-For` entry because the API port is not published and Traefik is the only ingress. One shared write budget `write:user` (60 per minute). Buckets are purged opportunistically; a failed purge is logged, never fatal.
- Identity: sign-in limits 5 failures per account per 15 min by one atomic hit before the lookup (over the limit is 429 without a password check, known and unknown emails alike) and a give-back on success (issue 97, owner decision 2026-11-14); a skipped give-back errs on the strict side, and more than 5 simultaneous correct sign-ins to one account can briefly get 429 (accepted). Reset request and sign-up answer 202 whether or not the account exists, and the token write runs in the background. Subkeys (rate limit, CSRF) are derived from `CURSOR_KEY` per purpose. A verified email is required to publish and to report.
- Profiles (C14, C14a, C14b): profile and field visibility as implemented; `languages` accepts only 2 to 3 letter codes on purpose (the contract also allows `fr-BF`; to be widened after the freeze); `bio_language` is always `en` (owner decision); `open_to_collab_visibility` has no contract member.
- Reports: a duplicate open report returns the existing one with 201 (no 409 in the contract); migration 00013 adds `source_id`. Migrations belong to `mibienpanjoe` only, forward-only, immutable after merge.
- Demo data: accounts with a `demo-` prefix and `provenance='demo'` (C15). The public URL is `https://tiseo.tech` (the DNS records are still to be created; `https://226os.tech` stays and will redirect). Licences are verified in `THIRD_PARTY_NOTICES.md`.
- Process: `AI_USAGE.md` records stay `closure: "open"` and `license_review: "PENDING"` until the owner closes them; contributors never close their own record, and that is not a finding. A record's date is the day it was written. Commit authors are the human identities; no AI trailer is ever added.
- Frontend (S7): the UI never grants authority; French copy is idiomatic; no token in browser storage; sign-in and sign-up are standalone pages.

## Known follow-ups already tracked: do not raise as new findings

- Unify the identity limiter and client-IP helpers with `platform/ratelimit` and `httpx.ClientIPKey` (issue 98, after the freeze).
- `ui_lang` has no column and `sessions.csrf_token_hash` is never read (needs a migration, issue 65).
- `deriveBioLanguage` hard-codes `en`.

## Who decides what (ADR-0008)

- Owner `Y4NN777`: ADRs, risky decisions, releases, review of frontend. `mibienpanjoe`: backend, the only migration writer. `NICE-DEV226`: backend. `PANK4SS`: frontend. Nobody reviews a pull request they wrote.
- Ping the owner (`@Y4NN777`) only for a CRITICAL.

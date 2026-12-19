# ADR-0019: a member deletes their account and downloads their data

- **Status:** PROPOSED (for the owner `Y4NN777` to accept)
- **Date:** 2026-12-19
- **Approver:** `Y4NN777`, repository owner
- **Scope:** the API, the database and the erasure job. The screens are a later unit. Nothing is erased in any environment until `ACCOUNT_DELETION=true` is set there.
- **Amends:** [ADR-0003](0003-authentication-sessions-csrf-rate-limits.md) (sign-in of an account that waits for its erasure). [ADR-0005](0005-data-model-migrations-search.md) point 15 and [DATABASE_DESIGN](../spec-kit/DATABASE_DESIGN.md) 1.1 already say how a deleted account looks: they are applied, not changed.
- **Related:** migrations `00017_account_closing.sql` and `00018_username_reservations.sql`; `db/queries/account.sql`; `src/api/internal/identity`; [`AUTHORIZATION_MATRIX.md`](../spec-kit/AUTHORIZATION_MATRIX.md).

## Context

ADR-0005 promises that personal data goes within 30 days of the request and that published content stays, shown as "membre supprimé". No operation did it, and bylines never hid a deleted author.

## Decision

### Asking, and changing one's mind

1. **Request.** `POST /me/deletion` with the current password, from the member's own session, with CSRF. 5 tries per account per 15 minutes, in a bucket of its own: a wrong password there never uses up the sign-in tries. The answer gives the date, an e-mail confirms it.
2. **State.** The account becomes `closing` with `erase_after` 14 days later (well inside the 30 days of ADR-0005). Every session ends at once. The profile, the directory and the bylines stop showing the person at once, because every read already asks for an `active` account and bylines now do too.
3. **Cancelling.** Signing in with the right password answers 403 `ACCOUNT_CLOSING` and changes nothing. `POST /auth/deletion/cancel` with the e-mail and the password makes the account active again, and an e-mail says so. Cancelling works until the erasure has run. A forgotten password can still be reset, which cancels nothing.
4. **No oracle, no lock-out.** A wrong password, an unknown address, a suspended or an erased account and an account that is not closing all get the same `INVALID_CREDENTIALS`, after the same password work. Only somebody who knows the password learns that an account is closing. Cancelling shares the sign-in limits. A suspended member has no session and asks by mail.

### Erasing

5. **Job.** It runs in the API process, like the other periodic jobs: every hour, at most 50 accounts, one atomic statement per account. The statement only acts on an account that is `closing` and due, so running it twice, or in two processes, changes nothing more.
6. **What goes:** e-mail, password hash, sessions, verification and reset codes, stored replies (`idempotency_keys`), names, every profile field and link, skills, team memberships, the text of applications and error reports, article drafts and archived articles.
7. **What stays without its author:** published questions, answers, articles, series and channel messages. The API shows "Membre supprimé" with a fixed username and an empty id, the same for everybody, so two texts of one person cannot be linked through the API. Votes stay as counts. `audit_log` stays (DATABASE_DESIGN 1.1) and holds no name.
8. **GitHub login.** A login that was public on the profile joins `github_developer_optouts`: otherwise the person would come back in the directory as an external GitHub entry (ADR-0016). Nothing links that line to the account.

### Projects owned alone

| Option | For | Against |
|---|---|---|
| A. Remove every project | nothing is left | deletes the work and the conversations of the team |
| B. Give them to the first member | somebody can manage them | a person becomes responsible without having agreed |
| C. Keep every project | nothing is lost | a project nobody else ever joined stays online forever without a responsible person |
| **D. Keep what others took part in, remove the rest** | keeps other people's work, leaves no orphan | a kept project has no responsible person |

9. **Chosen: D.** A public project stays if somebody else joined it, applied to it or wrote in it. Its open needs close, because nobody can accept an answer any more. Every other project, and every private one (nobody but its owner could see it, ADR-0017), is removed and its texts are emptied. Messages written there by other people are not touched.

10. **The repository address stays** on a kept project (owner `Y4NN777`, 2026-12-19): without it the team loses the project. It often contains the owner's login, so the screen says it before the person leaves, and suggests making the project private first.

### The freed username

11. **Reserved for one year** from the erasure (owner `Y4NN777`, 2026-12-19), so that nobody takes the place of somebody who left; free again after that. Signing up with it gets the answer of a taken username, so it tells nobody that a person left.
12. The erasure statement itself writes the reservation. `username_reservations` holds only a hash of the name and an end date: no name, no account, no reason. The hash is keyed with the existing `CURSOR_KEY` under a label of its own, like the other identity keys. Changing that key forgets the reservations, which is accepted.
13. An expired reservation never blocks, even when the job is off. The job removes it.

### Downloading

14. `GET /me/export` gives the member a JSON file of their account, their profile and what they wrote. Only for themselves, 3 times per hour, `Cache-Control: no-store`. It names nobody else, and holds no hash, token, address or device. The list is bounded at 10 000 entries and `complete` says whether everything is in it.

### Switch

15. `ACCOUNT_DELETION` is `false` unless set to `true`, in every environment. While it is off the job does not start and `POST /me/deletion` answers 503, so that nobody is promised an erasure that would not happen. `GET /me` says it in `account_deletion_open`, so the page never asks for a password in vain. Cancelling and downloading always work.

## Consequences

- The previous image treats `closing` as not active: after a rollback the person stays hidden and cannot sign in, and nothing is erased.
- Backups keep the data until they expire. The privacy page must say so.

## Question for the owner

- **Texts.** A name written by the person inside their own published text stays. Only they know it is there, and the download helps them find it.

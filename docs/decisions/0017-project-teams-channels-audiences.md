# ADR-0017: a project has a team and channels, and every one of them has an audience the owner chooses and the server enforces

- **Status:** ACCEPTED (owner `Y4NN777`, 2026-12-19)
- **Date:** 2026-12-19
- **Approver:** `Y4NN777`, repository owner
- **Scope:** teams, channels and messages of a project, and what is private by default in them. It does not add real-time delivery.
- **Evidence:** the clickable mockup validated by the owner on 2026-12-19; the draft `docs/research/community-spaces/` of PR #379.
- **Related:** migration `00015_project_channels.sql`; `db/queries/collab.sql`; `src/api/internal/collab`; `api/openapi.yaml` (tag `projects`); [`AUTHORIZATION_MATRIX.md`](../spec-kit/AUTHORIZATION_MATRIX.md).

## Context

An accepted application led nowhere: the person had no place to work with the maintainer. The owner wants the project to be where people meet, show their work and collaborate. The owner also asked that privacy come first: a member does not want everything to be public, and what is hidden must be hidden by the server, not only by the page.

## Decision

1. **Team.** Accepting an application adds the applicant to `project_members`, in the same transaction. The owner is not a row: ownership stays `projects.owner_id`. A `project_maintainers` row still grants nothing (C1).
2. **Channels.** Every project has `announcements` and `discussion`, and every contribution need has its own. The owner may open up to 20 more. The word in the interface is « Canaux » in French and "Channels" in English.
3. **Audience.** Each channel is `public` (everyone), `members` (any signed-in account) or `team` (owner and members). Defaults: announcements `public`, everything else `members`. Only the owner changes it.
4. **One rule, one place.** `collab/domain.ChannelAccess` decides who reads and who writes; its test is the whole matrix. The list query applies the same rule in SQL, so a hidden channel is never loaded. An unknown audience is read by the team only.
5. **Hidden means absent.** A channel or a private project the caller may not read answers 404, like one that does not exist. A private project is its owner's alone, even for its team.
6. **Announcements** are written by the owner only. An archived channel is read and no longer written.
7. **A message belongs to its author.** Removing one's own message erases its text from the table. A message the owner removes disappears for everyone and keeps its text, so moderation can still judge it.
8. **Being in a team is the member's information.** A member chooses whether to be listed outside the team. Unlisted, the member leaves the public team list, and the role badge leaves their byline for everyone outside the team; the byline itself stays (SPEC, author signature).
9. **Application messages** stay between the applicant and the owner, as before.
10. **Limits.** Writing a message needs a verified email, 20 messages per minute per user, and an `Idempotency-Key` protects a retry. Bodies are Markdown, at most 4000 characters, rendered by the sanitising renderer of the web app.

## Consequences

- Three new tables; nothing existing changes. Existing projects, needs and accepted applications are backfilled by the migration.
- Reading a channel is a page load or a refetch. Server-sent events are a later decision, with a measured need.
- A moderator has no access to team channels. Reporting a message, with a moderator reading only what was reported, is the next step and needs its own rule.

### Accepted risks and limits

- A message copied by a reader before it was erased cannot be taken back.
- Backups keep erased text until they expire.
- Moving a channel from `members` to `public` makes past messages public. The interface must say so before the owner confirms.

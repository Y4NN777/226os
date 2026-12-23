# Tiseo P0 Authentication and Authorization Matrix

**Status:** ACCEPTED (ADR-0003, 2026-11-11, approver `Y4NN777`)
**Subject roles:** anonymous, member, moderator, owner. `owner` always means ownership of the specific resource, not a global administrator. "Collaborator" is **not** a role: it is a resource-scoped relationship (an applicant whose application was accepted on a project, ADR-0005). A `project_maintainers` row grants no right at P0: project actions belong to the project owner only (C1, ROADMAP section 10; the project rows below).
**Paths** are the `api/openapi.yaml` paths under `/api/v1`.

## Authentication and session policy

The policy (Argon2id parameters, session lifetimes, cookie and CSRF rules, token lifetimes, 401/403/404 rule, unverified-email limits, rate limits) is owned by [ADR-0003](../decisions/0003-authentication-sessions-csrf-rate-limits.md) and is not repeated here. Rule used below: 403 if the object is visible to the caller, 404 if its existence must not leak. Publishing needs a verified email (403 `EMAIL_NOT_VERIFIED`).

**Status (2026-12-19):** 41 routes have a mapped negative authorization test (`scripts/authz-tests.txt`), 34 are public by design with a reason (`scripts/public-routes.txt`, health probes included), and 4 P1 routes answer 501 (`scripts/unimplemented-routes.txt`). Every mounted route is in exactly one of the three lists (checked by `scripts/check-authz-routes.sh`).

## Matrix

Legend: `A` allowed, `D` denied (401 for anonymous, 403 or 404 per the rule above), `O` allowed only for the resource owner, `M` moderator-scoped, `C` authenticated member (verified email when the action publishes), `V` visibility-dependent public read, `P1` not built yet (501).

| Capability / endpoint (OpenAPI) | Anonymous | Member | Owner | Moderator | Required negative cases |
|---|---:|---:|---:|---:|---|
| `GET /search`, public `GET /questions`, `/resources`, `/projects`, `/learn/*` | V | V | V | V | private, unpublished and removed content never leaks; the `tags` of a hit are active ones only, never one a moderator hid |
| `GET /questions/{questionId}`, `GET /questions/{questionId}/answers` (getQuestion, listAnswers) | V | V | V | V | non-published question is 404 |
| `GET /resources/{resourceId}/sources` (listResourceSources) | V | V | V | V | a stale source is never shown as verified |
| `GET /resources/{resourceId}/reviews` (listResourceReviews) | P1 | P1 | P1 | P1 | P1 read, minimal |
| `team` and `team_count` in `GET /projects` and `GET /projects/{projectId}` | V | V | V | V | the rule of the members operation (ADR-0017), narrowed to the profiles the caller may open: an unlisted member, a `private` profile, a `members` profile for an anonymous caller and a closing account are neither shown nor counted |
| `owner` in `GET /projects`, `GET /projects/{projectId}`, the members and the messages of a project | V | V | V | V | the `GET /profiles/{username}` rule: a `private` profile, a `members` profile for an anonymous caller and a suspended account give no name, username or id (`private: true`, the same for everybody), being in the team changes nothing; the project stays readable; `owner=<hidden username>` answers like an unknown one |
| `GET /projects/{projectId}/contribution-needs` (listContributionNeeds) | V | V | V | V | follows project visibility; private project 404 |
| `GET /contribution-needs` (listOpenNeeds) | V | V | V | V | open needs of published public projects; one of a private or removed project is listed for nobody, its owner included; `viewer_application` is the caller's own only |
| `member` filter of `GET /projects` | empty | V (own teams) | V (own teams) | V (own teams) | about the session subject only, no parameter names somebody else; a project the caller owns is left out, `owner` lists those; a private project stays with its owner, so a member does not find it here; `total` counts the same rows |
| `GET /learn/industry-links` (listIndustryLinks, ADR-0020) | V | V | V | V | public; titles and addresses of posts published elsewhere, from a fixed list of sources; no text, image, author or reader data; unknown `theme` and `limit` above 50 are 422, a tampered cursor or one of another theme 400; empty while `INDUSTRY_FEED` is off |
| `GET /learn/readings` (listSharedReadings, ADR-0020) | V | V | V | V | published only; signed like an article (`deleted` shows no name); one hidden by a moderator is never listed |
| `POST /learn/readings` (shareReading, ADR-0020) | D | C (verified) | C | C | anonymous 401, unverified 403; http, IP address, password or localhost in the address 422; title or reason too short once trimmed 422; an address already there 409 and the first one stays; 5 a day per member then 429; the server never opens the address |
| `DELETE /learn/readings/{id}` (removeSharedReading, ADR-0020) | D | C (own) | C (own) | C (own) | somebody else's 403, moderator included (they hide through `/moderation`); unknown or hidden 404 |
| `GET /learn/series`, `/learn/series/{seriesId}` | V | V | V | V | public; `my_progress` only with a session |
| `GET /auth/csrf`, `POST /auth/sign-up`, `/auth/sign-in`, `/auth/password-reset/*`, `/auth/verify-email`, `/auth/verify-email/resend` | A | A | A | A | rate limit, generic errors, no enumeration, CSRF |
| `POST /auth/sign-out`, `GET /auth/session` | D / A (session state) | A | A | A | cannot revoke another user's session |
| `GET /me`, `PATCH /me/profile` | D | C | C | C | anonymous and cross-user access denied; `portfolio_url` other than https on a domain name is 422 and the server never opens it |
| `POST /me/deletion` (requestAccountDeletion, ADR-0019) | D | C (own account, current password again) | C | C | anonymous 401; wrong password 422 and nothing changes; 429 past 5 tries in 15 minutes, in a bucket apart from sign-in; every session ends; 503 while `ACCOUNT_DELETION` is off |
| `POST /auth/deletion/cancel` (cancelAccountDeletion, ADR-0019) | A (e-mail and password) | A | A | A | unknown address, wrong password, and an account that is active, suspended or erased: the same 401 `INVALID_CREDENTIALS`; sign-in limits shared; opens no session |
| `GET /me/export` (exportMyData, ADR-0019) | D | C (own data) | C | C | anonymous 401; no name, id or text of another person, no hash, token or address; `no-store`; 429 past 3 per hour |
| `GET /profiles/{username}` | V | V | V | V | every field of a new profile is private until its member opens it (`00019`); field visibility respected, `portfolio_url` included (absent when `field_visibility.portfolio` hides it from the caller); email never returned; a demo seed account (`provenance = 'demo'`) is the same 404 as an unknown username outside `local-dev`; `ranking` (ADR-0016) only when the `github` field is visible to the caller and the login has not opted out |
| `GET /profiles` (listProfiles; E5 directory, C14b) | V | V | V | V | listed only if the account is active, `profile_visibility` allows the caller, `open_to_collab` is true and `open_to_collab_visibility` allows the caller; deleted and suspended never; demo seed accounts (`provenance = 'demo'`) only in `local-dev`; each field per `field_visibility` for the caller, a filter on a hidden field never matches; no `email` key; `limit` above 50 is 422, a tampered cursor 400; 429 with `Retry-After` past 60 per minute per client network (anonymous) or per user (member); ADR-0016: `source` = `all` (default), `members` or `github`; external committers.top entries (`external`, no account, public GitHub data only, shown by login: a real name is never returned, ADR-0018) follow the members, never include an opted-out login, and drop a login that a member listable for the caller shows with a `github` field visible to that caller (a hidden `github` never decides it); `source=members` returns the member page unchanged; a cursor of another `source` is 400 |
| `GET /setups` (listSetups, ADR-0023) | V | V | V | V | a setup is listed exactly when the account of its author is active and either their profile is readable by the caller (`public`, `members` for a member, or one's own) or the setup is `visibility = everyone`; in that second case alone the author is the username, without id, name, country or link; `visibility` itself is returned to the author only; one hidden by a moderator never; an unknown or hidden `author` gives an empty page; a malformed `repository` 422 |
| `GET /setups/{id}` (getSetup, ADR-0023) | V | V | V | V | same rule; otherwise the 404 of an unknown setup |
| `POST /setups` (createSetup, ADR-0023) | D | C (verified) | C | C | anonymous 401, unverified 403; traversal, repeated path, private file name, content that is not text, secret in any field or file 422 without the value; `pieces`, `kind` or `file_count` in the request 422; over 5 MiB 413; 20 tries an hour then 429; an eleventh setup 409 |
| `PATCH /setups/{id}` (updateSetup, ADR-0023) | D | C (own, verified) | C (own) | C (own) | `visibility` included; anonymous 401, unverified 403; somebody else's, moderator included, unknown or hidden: the same 404; same refusals, body limit and hourly budget as createSetup; files replaced only when files or a text are sent |
| `DELETE /setups/{id}` (deleteSetup, ADR-0023) | D | C (own) | C (own) | C (own) | somebody else's, moderator included, unknown or hidden: the same 404 |
| `GET /projects/{projectId}/follow`, `GET /profiles/{username}/follow` (getProjectFollow, getProfileFollow) | D | C | C | C | anonymous 401; about the caller only; `followers` on a project is a number, never a name, and a profile has none; private or unknown 404 |
| `PUT /projects/{projectId}/follow` (followProject) | D | C (can open it) | D (own) | C (can open it) | anonymous 401, an unverified member may; own project 403; private, hidden or unknown 404, moderator included; twice 204; 429 past the shared write budget |
| `PUT /profiles/{username}/follow` (followProfile) | D | C (can open it) | D (oneself) | C (can open it) | anonymous 401; oneself 403; a private profile, an account not active, a demo account outside local-dev, unknown: the same 404; the person is not told |
| `DELETE /projects/{projectId}/follow`, `DELETE /profiles/{username}/follow` (unfollowProject, unfollowProfile) | D | C (own follow) | C | C | anonymous 401; the same 204 whether or not it was followed, is private or exists |
| `GET /me/follows` (listMyFollows) | D | C (own list) | C | C | anonymous 401; no parameter names somebody else and the cursor is bound to the caller; what the caller can no longer open is left out; `no-store` |
| `GET /me/notifications`, `GET /me/notifications/unread` (listMyNotifications, countMyNotifications) | D | C (own) | C | C | anonymous 401; the cursor is bound to the caller; each line under the read rules of today: hidden content, a private project, a team one has left or a project no longer followed gives nothing; nobody is named; `no-store` |
| `POST /me/notifications/{notificationId}/read`, `POST /me/notifications/read` (readMyNotification, readMyNotifications) | D | C (own) | C | C | anonymous 401; a line of somebody else 404, like an unknown one; 429 past the shared write budget |
| `GET /me/notifications/settings`, `PATCH /me/notifications/settings` (getMyNotificationSettings, updateMyNotificationSettings) | D | C (own) | C | C | anonymous 401; no parameter names somebody else; an unknown kind 422 |
| `POST /questions` | D | C (verified) | C | C | unauthenticated, unverified, CSRF, invalid body |
| `POST /assistant/answers` (askAssistant; ADR-0012) | D (401) | C (verified) | C | C | unauthenticated 401; unverified 403 `EMAIL_NOT_VERIFIED`; missing or wrong CSRF 403; malformed JSON 400, oversized body 413, unknown field or `question` outside 3 to 1000 characters 422; 11th call in the hour 429 `RATE_LIMITED` with `Retry-After` (`assistant:user`, 10 per member per hour), or past 3 provider calls in the hour for one member (`assistant:share`); 503 `SERVICE_UNAVAILABLE` when disabled, on provider error, provider 429, timeout (20 s) or empty output (`Retry-After: 30`), when the global guard is spent (`assistant:global`, 12 provider calls per hour, with `Retry-After`) or when the limiter fails (fail closed); the 400, 401, 403, 413, 422 and 429 answers, the disabled and spent-guard 503 and `no_source` never call the provider, and a provider failure is one call, never retried; private, removed, draft and archived content is never retrieved or cited; no `questions`, `answers` or `votes` row |
| `PATCH /questions/{questionId}` | D | O | O | D (moderators never edit others' content) | non-owner 403 on a visible object; `If-Match` required |
| `DELETE /questions/{id}` | not in P0 | not in P0 | not in P0 | hide only (below) | no delete endpoint at P0 |
| `POST /questions/{questionId}/answers` | D | C (verified) | C | C | unauthenticated, unverified, CSRF, closed question |
| `PATCH/DELETE /answers/{id}` | not in P0 | not in P0 | not in P0 | hide only (below) | no answer edit or delete endpoint at P0 |
| `POST /questions/{questionId}/accept`, `/unaccept` | D | O (question author) | O | D | third party 403; one accepted answer invariant |
| `POST /votes`, `DELETE /votes` | D | C, one per target; not own content | C | C | duplicate vote, self-vote 403 `SELF_VOTE_FORBIDDEN`, CSRF |
| `POST /resources/{resourceId}/error-reports` | D | C | C | C | reporter privacy, rate limit |
| `POST /resources`, `PATCH /resources/{id}` | not in P0 | not in P0 | not in P0 | not in P0 | no P0 story needs a member-facing create/edit; the owner loads catalogue content outside the API; moderators only hide |
| `POST /resources/{resourceId}/reviews` | P1 | P1 | P1 | P1 | one review per user and resource |
| `POST /projects` | D | C (verified) | C | C | invalid GitHub URL, SSRF, rate limit |
| `PATCH /projects/{projectId}` | D | O (owner only, C1) | O | D | non-owner cannot mutate (403 public, 404 private); a `project_maintainers` row grants nothing |
| `DELETE /projects/{id}` | not in P0 | not in P0 | not in P0 | hide only (below) | no delete endpoint at P0 |
| `POST /projects/{projectId}/contribution-needs` | D | O (owner only, C1) | O | D | only the owner publishes a need (403 public, 404 private) |
| `PATCH /contribution-needs/{needId}` (updateContributionNeed) | D | O (owner only, C1) | O | D | only the project owner closes or reopens a need (403 public, 404 private or unknown); a refusal changes nothing; a need that is not open takes no application |
| `POST /contribution-needs/{needId}/applications` | D | C (verified, not the project owner) | C | C | duplicate application, closed need, re-apply only after own withdrawal |
| `GET /projects/{projectId}/applications` | D | O (owner only, C1) | O | D | third party denied; no count or data leak |
| `PATCH /applications/{applicationId}` | D | applicant (withdraw) or project owner (accept, decline; C1) | O | D | cross-project IDOR, invalid state transition, no re-apply after decline |
| `GET /projects/{projectId}/channels` (listProjectChannels, ADR-0017) | V | V | V | V | only the channels whose audience includes the caller; private project 404 to all but the owner |
| `POST /projects/{projectId}/channels` | D | D | O | D | 403 on a public project, 404 on a private one |
| `PATCH /channels/{channelId}` | D | D | O | D | 403 on a readable channel, 404 on one the caller cannot read |
| `GET /channels/{channelId}/messages` | V | V | V | V | public: everyone; members: signed in; team: owner and members, else 404; the role of an unlisted member is shown to the team only |
| `POST /channels/{channelId}/messages` | D | C | O | C | verified email; announcements: owner only; archived: 409; unreadable: 404 |
| `DELETE /channel-messages/{messageId}` | D | author | O | D | the author erases the text; third party 403 on a readable channel, else 404; one hidden by a moderator 404 to everybody but its author |
| `GET /projects/{projectId}/members` | V | V | V | V | a member who chose not to be listed is returned to the team only |
| `PATCH /projects/{projectId}/members/me` | D | member of the team | D | D | subject from session only; not in the team 404 |
| `DELETE /projects/{projectId}/members/{username}` | D | oneself | O | D | third party 403 whether or not the person is in the team |
| `GET /learn/series/{seriesId}/lessons/{lessonId}/progress`, `PUT` (lesson progress) | P1 | P1 | P1 | P1 | table deferred to a later migration |
| `POST /learn/articles` | D (401) | C (verified) | C | C | unauthenticated 401, unverified 403, CSRF |
| `PATCH /learn/articles/{id}` (updateLearnArticle) | D (401) | C (own, verified) | C (own) | C (own) | unverified 403, CSRF; somebody else's, moderator included, unknown, or hidden by a moderator: the same 404 whatever tag `If-Match` holds, a stale one included; 428 without the header, 412 when one's own tag is stale |
| `DELETE /learn/articles/{id}` (deleteLearnArticle) | D (401) | C (own, verified) | C (own) | C (own) | unverified 403, CSRF; same 404; a moderator cannot restore it (409) |
| content relations via `links[]` on create/update | D | C: only the author of the source item, only to published public targets | O of source | remove only (below) | dangling/private target, non-author link |
| `POST /moderation/{targetType}/{targetId}/hide`, `/restore` | D | D | D | M (not own) | audit row in the same transaction; own item 403, reported or not (ADR-0021); non-moderator 403 |
| `POST /channel-messages/{messageId}/reports` (reportChannelMessage, ADR-0021) | D | C (readable) | D (own) | C (readable) | anonymous 401, an unverified member may; what the caller cannot read, unknown, removed or hidden 404, moderator included; own message 403; a second report 409; 10 an hour, shared by every kind of report, then 429; nobody is told who reported |
| `POST /learn/readings/{readingId}/reports` (reportSharedReading, ADR-0021) | D | C | D (own) | C | same rules; a hidden or removed reading 404 |
| `POST /setups/{setupId}/reports` (reportSetup, ADR-0023) | D | C (readable) | D (own) | C (readable) | same rules; a setup the caller cannot read 404 |
| `POST /questions/{questionId}/reports` (reportQuestion, ADR-0021) | D | C | D (own) | C | same rules; unknown or hidden 404 |
| `POST /answers/{answerId}/reports` (reportAnswer, ADR-0021) | D | C | D (own) | C | same rules; unknown, hidden, or under a hidden question 404 |
| `POST /learn/articles/{articleId}/reports` (reportLearnArticle, ADR-0021) | D | C | D (own) | C | same rules; unknown, draft, archived, taken back or hidden 404 |
| `POST /projects/{projectId}/reports` (reportProject, ADR-0021) | D | C (readable) | D (own) | C (readable) | same rules; unknown, hidden, or the private project of somebody else 404, moderator included |
| `GET /moderation/content-reports` (listContentReports, ADR-0021) | D | D | D | M | the reported text, its state and the reasons only; never the reporter, the author, the project or the channel; the moderator's own items are left out; non-moderator 403 |
| `POST /moderation/content-reports/{reportId}/decision` (decideContentReport, ADR-0021) | D | D | D | M (not own) | audit row in the same transaction; closes every open report of the item; own item 403; already decided, or hiding what is gone or hidden, 409; non-moderator 403 |
| `POST /moderation/error-reports/{reportId}/resolve` | D | D | D | M | audit row in the same transaction; non-moderator 403 |
| tag merge/rename | not in P0 | not in P0 | not in P0 | P1 (policy: moderators) | not exposed at P0 |

## Moderator scope at P0

Hide and restore content (questions, answers, resources, projects, articles, content relations, channel messages, shared readings, setups), resolve error reports, and decide on reported messages, readings, setups, questions, answers, articles and projects (ADR-0021), except on what they wrote themselves. Nothing else. A report shows the reported text only: not the channel around it, nor who reported it. Every action writes an `audit_log` row in the same transaction. Moderators never edit others' content. The role is granted by the repository owner (ADR-0003).

## Required authorization properties

1. Every sensitive endpoint identifies the acting subject on the server from the session, never from a client-supplied owner ID.
2. Resource ownership, visibility, status and relation target are checked in the same transaction or authorization boundary as the mutation or read.
3. Denied access follows the rule: 403 if the object is visible to the caller, 404 if its existence must not leak.
4. Moderator access is narrow, audited and never inferred from a frontend role flag.
5. All state-changing browser requests require CSRF validation and same-origin checks.
6. Duplicate writes are safe under retries through database uniqueness and, where needed, idempotency keys.

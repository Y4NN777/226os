# ADR-0023: a member says how they work, and the server only keeps text

- **Status:** PROPOSED (for the owner `Y4NN777` to accept)
- **Date:** 2026-12-19
- **Approver:** `Y4NN777`, repository owner
- **Scope:** publishing, reading, reporting and erasing a "setup": the agents, skills, rules and steps a member works with. The pages are a separate change.
- **Extends:** [ADR-0021](0021-reporting-member-content.md) (one more kind of reported item) and [ADR-0019](0019-account-deletion-and-data-download.md) (one more thing erased and downloaded). Neither changes otherwise.
- **Related:** migration `00025_setups.sql`; `db/queries/setups.sql`; `src/api/internal/setups`; [`AUTHORIZATION_MATRIX.md`](../spec-kit/AUTHORIZATION_MATRIX.md).

## Context

People share how they work with coding agents as folders, archives or links. Such files often hold keys, private paths or instructions that harm whoever copies them. The site must show them without opening, installing or running anything.

## Decision

1. **A part of a person, not a section of the site.** A setup is read exactly when the profile of its author is: active account, and a public profile, or a members one for a member, or one's own. Otherwise the list leaves it out and its address answers the 404 of an unknown one. This is stricter than projects, whose byline still names an owner with a private profile.
2. **Three sources:** a GitHub address, files, or a text. The address is stored and shown, never opened, so its pieces are zero. A text is kept as one file named `AGENTS.md`. At least two steps can stand alone.
3. **Text only.** The browser reads the folder or the archive; the server receives a list of paths and texts. At most 300 files, 200 kB each, 2 MB in all. The server computes the kind of each file from its path and never takes it from the request.
4. **A body of 5 MiB on this operation only,** because escaping line breaks and quotes in JSON can double 2 MB. Every other operation keeps 1 MiB (`platform/bodylimit`).
5. **Refused with 422:** a path that leaves the folder, is absolute, repeated or holds a control character; the usual names of private files; a content that is not UTF-8 text; anything that looks like a key, a token or a password, in any field, path or file. The answer points at the field or the file. The value found is neither returned nor logged.
6. **Limits:** 10 setups kept per member, and 20 tries an hour whether accepted or not, because reading 2 MB for secrets costs a fraction of a second.
7. **Taking back.** Only the author deletes, files included. Anybody else, moderators too, gets a 404. Moderators hide and restore through `/moderation` with the kind `setup`; a hidden setup stays out of its author's reach.
8. **Reports** follow ADR-0021. The copy holds the member's words, then the files, up to 4000 characters.
9. **Leaving.** A setup disappears as soon as the account closes, is suspended or is deleted, and the erasure deletes every setup with its files, hidden ones included. It describes a person, so it does not stay under "Membre supprimé" as an answer does. The download contains the setups and their files.

## Threats

| Threat | Answer |
|---|---|
| A key published by mistake | refused by the browser, then again by the server with the same pattern |
| Path traversal in whatever writes the files later | only relative paths without `..`, checked by the service and by the database |
| A script or markup in a file | content is data in JSON; pages show it as text |
| A harmful instruction in a skill | a person reports it; the page says to read before using |
| Finding out that a hidden person published | same empty page and same 404 as for nothing |
| Filling memory or storage | limits of points 3, 4 and 6 |

## Consequences and limits

- The pattern finds common secrets, not all of them, and refuses some harmless texts such as a long example password.
- U+FFFD is refused in files: it is what bytes that are not UTF-8 become when they are read.
- The contract validator reads a body before it knows who sends it, so an anonymous request of 5 MiB is parsed, then refused.
- The server reads a request for 15 seconds at most: 2 MB needs about 1.1 Mbit/s of upload.
- After a rollback the previous image does not erase setups: keep account deletion off while it runs.

## Question for the owner

- Should a setup stay readable by everyone when the profile of its author is for members only or private, as a project does?

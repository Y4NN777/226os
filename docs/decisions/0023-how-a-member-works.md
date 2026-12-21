# ADR-0023: a member says how they work, and the server only keeps text

- **Status:** PROPOSED (for the owner `Y4NN777` to accept)
- **Date:** 2026-12-19
- **Approver:** `Y4NN777`, repository owner
- **Scope:** publishing, editing, reading, reporting and erasing a "setup": the agents, skills, rules and steps a member works with. The pages are a separate change.
- **Extends:** [ADR-0021](0021-reporting-member-content.md) (one more kind of reported item) and [ADR-0019](0019-account-deletion-and-data-download.md) (one more thing erased and downloaded). Neither changes otherwise.
- **Related:** migrations `00025_setups.sql`, `00026_covers.sql` and `00027_setup_visibility.sql`; `db/queries/setups.sql`; `src/api/internal/setups`; [`AUTHORIZATION_MATRIX.md`](../spec-kit/AUTHORIZATION_MATRIX.md).

## Context

People share how they work with coding agents as folders, archives or links. Such files often hold keys, private paths or instructions that harm whoever copies them. The site must show them without opening, installing or running anything.

## Decision

1. **A part of a person, not a section of the site.** A setup is read exactly when the profile of its author is: active account, and a public profile, or a members one for a member, or one's own. Otherwise the list leaves it out and its address answers the 404 of an unknown one. This is stricter than projects, which stay readable, unsigned since 2026-12-21 when the profile of their owner is hidden.
   - **The author can open one setup to everybody** (added on 2026-12-21, #413). Each setup follows the profile (`profile`, the default, and what every setup already published keeps) or is `everyone`. It is then read by anybody while the account is active. A reader who may not open the profile gets the username alone: no name, no country, no id, no link.
   - The choice is returned to the author only. The username of a hidden profile shows with the setup: that is what the author chooses.
2. **Three sources:** a GitHub address, files, or a text. The address is stored and shown, never opened, so its pieces are zero. A text is kept as one file named `AGENTS.md`. At least two steps can stand alone.
3. **Text only.** The browser reads the folder or the archive; the server receives a list of paths and texts. At most 300 files, 200 kB each, 2 MB in all. The server computes the kind of each file from its path and never takes it from the request.
4. **A body of 5 MiB on the two operations that carry files only,** publishing and editing, because escaping line breaks and quotes in JSON can double 2 MB. Every other operation keeps 1 MiB (`platform/bodylimit`).
5. **Refused with 422:** a path that leaves the folder, is absolute, repeated or holds a control character; the usual names of private files; a content that is not UTF-8 text; anything that looks like a key, a token or a password, in any field, path or file. The answer points at the field or the file. The value found is neither returned nor logged.
6. **Limits:** 10 setups kept per member, and 20 tries an hour to publish or edit, whether accepted or not, because reading 2 MB for secrets costs a fraction of a second.
7. **Editing and taking back.** Only the author edits or deletes, files included. Anybody else, moderators too, gets a 404. Moderators hide and restore through `/moderation` with the kind `setup`; a hidden setup stays out of its author's reach, for both.
   - Editing is a merge patch: an absent field stays, `null` removes the lesson, the address or the cover. The setup is checked as a whole, as it would be after the change, with every rule of a publication.
   - The files change only when files or a text are sent, and then all of them. They are removed when the source changes, since they came with the former one.
   - Added on 2026-12-19: without it, correcting a word meant deleting the setup, its address and the reports on it, then publishing again.
8. **Reports** follow ADR-0021. The copy holds the member's words, then the files, up to 4000 characters. It keeps what was reported: an edit neither changes it nor closes the report.
9. **Leaving.** A setup disappears as soon as the account closes, is suspended or is deleted, and the erasure deletes every setup with its files, hidden ones included. It describes a person, so it does not stay under "Membre supprimé" as an answer does. The download contains the setups and their files.

## Threats

| Threat | Answer |
|---|---|
| A key published by mistake | refused by the browser, then again by the server with the same pattern |
| Path traversal in whatever writes the files later | only relative paths without `..`, checked by the service, by the database, and by the browser before it writes a zip |
| A script or markup in a file | content is data in JSON; the page shows it as text, or reads Markdown without HTML, scripts or images, and links only to web addresses |
| A harmful instruction in a skill | a person reports it; the page says to read before using |
| Finding out that a hidden person published | same empty page and same 404 as for nothing, except for what they opened to everybody themselves |
| Publishing something harmless, then changing it | every rule of a publication applies again; a report can be made at any time |
| Filling memory or storage | limits of points 3, 4 and 6 |

## Consequences and limits

- The pattern finds common secrets, not all of them, and refuses some harmless texts such as a long example password.
- U+FFFD is refused in files: it is what bytes that are not UTF-8 become when they are read.
- A member reports a setup once: somebody who has already reported it cannot report what an edit added.
- An edit leaves no history and the page does not say that there was one.
- The contract validator reads a body before it knows who sends it, so an anonymous request of 5 MiB is parsed, then refused.
- The server reads a request for 15 seconds at most: 2 MB needs about 1.1 Mbit/s of upload.
- After a rollback the previous image does not erase setups: keep account deletion off while it runs.

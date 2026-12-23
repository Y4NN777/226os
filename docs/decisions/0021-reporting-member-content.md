# ADR-0021: a member reports a message or a reading, and a moderator reads only what was reported

- **Status:** ACCEPTED (owner `Y4NN777`, 2026-12-19)
- **Date:** 2026-12-19
- **Approver:** `Y4NN777`, repository owner
- **Scope:** reports on channel messages and on shared readings (and, since 2026-12-23, on questions, answers, articles and projects), the moderator's queue, and how long the texts of a report are kept. Reports on the catalogue (`error_reports`) are about a mistake in an entry and do not change.
- **Follows:** [ADR-0017](0017-project-teams-channels-audiences.md) ("a moderator reading only what was reported, is the next step and needs its own rule") and [ADR-0020](0020-industry-feed.md) part B ("one report for all member content").
- **Related:** migration `00023_content_reports.sql`; `db/queries/moderation.sql`; `src/api/internal/moderation`; [`AUTHORIZATION_MATRIX.md`](../spec-kit/AUTHORIZATION_MATRIX.md); [the runbook](../runbooks/moderation.md).

## Context

Channels cannot open to the public while nobody can report a message. A moderator has no access to the channels of a team, and must not get one: a report must give sight of one message, not of a conversation.

## Decision

### Reporting

1. **Who and what.** Any signed-in member, verified or not, reports a message they can read or a published reading. What they cannot read answers 404, like something that does not exist. Their own answers 403.
2. **How.** One reason among five (advertising, insults or harassment, personal information, dangerous link or content, other) and, if they wish, a sentence of at most 500 characters.
3. **Once** per person and per item, for good: a second report answers 409. At most 10 attempts an hour.
4. **Discretion.** The author is not told that a report exists, and nobody is ever told who reported: neither the author, nor the project owner, nor the moderator.

### Deciding

5. **The queue** shows one entry per reported item, the oldest first: the text of the item, the reasons and sentences, the dates, and whether the item is still there. It does not name the author, the project, the channel or the reporter, and gives no identifier that opens the channel. There is no operation to read more.
6. **Two decisions,** each with a written reason that goes to `audit_log` in the same transaction: hide the item, or dismiss the reports. Both close every open report on that item.
7. **A moderator does not judge their own item:** it is not in their queue and deciding on it answers 403.
8. **Hidden message.** It leaves the channel for everybody, like a removed one. Only its author still sees it, with the words "hidden by moderation"; they may still remove it. A moderator can restore it (`POST /moderation/message/{id}/restore`). `hidden_at` is apart from `removed_at`, so restoring never brings back a message that its author removed.
9. **Hidden reading.** As ADR-0020 says: it leaves the list, for its author too.

### The copy of the text

| Option | For | Against |
|---|---|---|
| A. No copy | nothing more is kept | an insult removed by its author a minute later can no longer be judged, and repeating it has no consequence |
| **B. A copy in the report, for a limited time** | a fair decision, for both sides | an erased text lives on for a while |
| C. Delay the removal while a report is open | one text only | the author learns that they were reported, and their removal is not respected |

10. **Chosen: B.** The report keeps the text as it was, at most **90 days** after the report and **30 days** after the decision, whichever comes first. The reporter's sentence goes at the same time. What stays is the fact: item, reason, decision, dates and accounts, like `audit_log`.
11. An open report whose copy is gone is still in the queue, and shows the item if it still exists.
12. The removal runs in the API process every hour, in every environment, with no switch.

### Erasure and download (ADR-0019)

13. **Erasing an account** empties the sentences of the reports the person wrote and the copies of what they wrote, at once. The messages that a moderator had hidden are emptied too.
14. **Download.** A member finds the reports they made: item, reason, sentence, state. They are not told of a report about them: that would betray the discretion of point 4.

### The table

15. This replaces the draft of `content_reports` in DATABASE_DESIGN (one foreign key per kind of content): a member may delete the reading that was reported, and the report must outlive it.

## Threats

| Threat | Answer |
|---|---|
| A moderator uses reports to read a private channel | only the reported message is returned, without any link to the channel; a moderator in no team cannot report there either, because they get 404 |
| Finding out whether a private message exists | unknown, hidden, removed and unreadable all answer the same 404 |
| Flooding the queue | one report per person and per item, 10 an hour, one entry per item, at most 20 reasons shown |
| Reporting to silence somebody | a report hides nothing: a person decides |
| Harmful text in the queue | shown as plain text: no Markdown, no link, no image |

## Consequences and limits

- The only moderator cannot judge what is reported about them. The runbook has the query that shows such reports to whoever operates the database.
- A member whose report was dismissed cannot report the same item again.
- Backups keep the copies until they expire.
- Rolling back to the previous image shows hidden messages again.
- Questions, answers, articles and projects cannot be reported yet. The table takes another kind of item by widening one check. *(Done on 2026-12-23, see below.)*

## Note of 2026-12-23: questions, answers, articles and projects (#408)

The decision does not change; it now covers the four kinds left out above (migration `00028_report_content.sql`).

- **Who.** Any signed-in member, verified or not, on what they can read: a published question or article, an answer that is published under a published question, a public project. A private project is 404 for everybody but its owner. The 10 attempts an hour are shared with messages, readings and setups.
- **The copy is whole.** Its limit goes from 4,000 to 60,000 characters, so that the longest article fits: harmful words are not always at the start. The page shows the first 600 characters, and the rest on demand.
- **After the copy is gone,** the queue shows the item only if anybody can still open it. An article that its author took back, or a project emptied with the account of its owner, is shown as gone and cannot be restored.
- **Point 7 is now true everywhere.** `POST /moderation/{type}/{id}/hide` and `/restore` also answer 403 to the author of the item, whether or not somebody reported it. Before, only the queue refused. Catalogue entries and links between contents have no author in this sense and do not change.

## Questions for the owner

- Are 90 and 30 days right?
- Should the author of a hidden reading also be told, as for a message?

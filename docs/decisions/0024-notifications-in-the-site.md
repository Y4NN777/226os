# ADR-0024: notifications in the site keep no text and show only what one can still read

- **Status:** ACCEPTED (owner `Y4NN777`, 2026-12-23, review of #424)
- **Date:** 2026-12-23
- **Approver:** `Y4NN777`, repository owner
- **Scope:** what is notified inside the site, how it is grouped, how long it is kept, and how it is erased (issue #410, part 2). E-mail and push are out of scope: they need another decision.
- **Extends:** [ADR-0019](0019-account-deletion-and-data-download.md) (one more thing erased and downloaded). It does not change otherwise.
- **Related:** migration `00030_notifications.sql`; `db/queries/notifications.sql`; `src/api/internal/notifications`; [`AUTHORIZATION_MATRIX.md`](../spec-kit/AUTHORIZATION_MATRIX.md).

## Context

Nothing brings a member back to a question or a project that interests them. A notification copies something from one place to another, so it can outlive the right to read it: a hidden answer, a project made private, a team one has left. A busy channel can also bury everything else.

## Options

| Option | For | Against |
|---|---|---|
| A. One row per event, with its text | simple to list | copies texts that must then be hidden, reported and erased a second time; one row per message and per member |
| B. No table: compute everything at reading | nothing to erase | "read" still has to be kept somewhere, and every page load reads six domains |
| **C. One row per person, kind and place while it is unread, without any text** | few rows, nothing to erase twice, always follows the rights of today | the list reads the content again each time |

## Decision

1. **Chosen: C.** A row says who, which kind, which place, from when to when, and read or not. The title and the number are read at display time from the content itself.
2. **Six kinds**, each with its place:

   | Kind | Who | Place (one group) |
   |---|---|---|
   | `answer` | the author of the question | the question |
   | `answer_accepted` | the author of the answer | the answer |
   | `application_received` | the owner of the project | the need |
   | `application_accepted` | the applicant | the application |
   | `project_message` | the owner and the team | the channel |
   | `followed_need` | who follows the project | the project |

   Nobody is notified of what they did themselves.
3. **Only what the person can still read.** The list, and the number on the bell, apply the read rules of today: a hidden answer is not counted, a private or removed project, a team one has left or a project one no longer follows gives nothing. A group with nothing left to read is not shown. It says nothing about what is missing.
4. **Grouping.** While a group is unread, a new event in the same place moves it up instead of adding a line. Once read, the next event opens a new one. So one busy channel is one line.
5. **No name.** A line says "3 new answers" and the title of the question. Who wrote is on the page, under its own rules (ADR-0017, #405).
6. **Written with the event**, in the same transaction: no notification without its event, no lost one, and no queue to run.
7. **Kept for 30 days after it is read, 90 days otherwise**, then deleted by an hourly job. It has no switch, like the one of ADR-0021.
8. **A setting per kind**, all on at first. A kind that is off writes nothing. What was already there stays until it is read or too old.
9. **Leaving.** The erasure deletes the notifications and the settings of the account. Nothing of the person is left in those of others, which hold no name and no text. Both tables also go with the `users` row (`ON DELETE CASCADE`), but the erasure keeps that row, emptied (ADR-0019), so the hourly job deletes what an erased account still has. The download holds the kind, the place and the dates of each, and the settings.
10. **No live connection.** The number is read when a page opens and when the window comes back. At this size, an open connection per visitor costs more than it gives.

## Consequences and limits

- A message to a team of 200 writes up to 200 small rows in its own transaction. If that write fails, the message fails too, and its author sees it. If this gets slow, the next step is a "last read" date per member and channel, with nothing written per recipient; the kinds with one recipient keep their row. That needs its own ADR.
- The place has no foreign key, because it points at six tables. A place that disappears gives an empty group, which is not shown, and the job deletes the row.
- The bell counts lines, not events, and stops at 99.
- An application that is handled or withdrawn leaves the list: there is nothing left to decide.
- After a rollback, the previous image writes no notification and does not erase those that exist. They hold no text and no name, and the job deletes them within the hour once this image is back, so account deletion can stay on as far as notifications are concerned. The setups of ADR-0023 still ask for it to be off.

## Answers of the owner (2026-12-23)

Both recommendations are accepted, to be adapted to the feedback of members.

- **Durations.** 30 and 90 days: the 90 days are those of the copies of ADR-0021. Kept.
- **Messages.** On by default for the whole team. Kept, because a channel gives one line at most, and the setting is one click away.

# Starting content

What a visitor finds before the members have written anything: 12 catalogue entries that exist, 6 articles, 11 questions with an answer. The text is in `scripts/content/starting-content.sql`, reviewed like code. A person loads it, on purpose; no deployment does.

## The account that signs

One account of the team signs everything. No person signs this content, and nobody is invented to sign it. The script refuses any account that is not shown as « Équipe Open Stack ».

1. Sign up in the site with an address the team reads, the pseudonym `equipe-open-stack` and the shown name `Équipe Open Stack`.
2. Confirm the address. In `local-dev` the message is in Mailpit, `http://127.0.0.1:8025`.

Answers and comments on this content reach that account, so somebody must look at it.

## Load it

The database must be migrated up to `00022` or later: the subjects come from there.

On a developer's machine:

```sh
OWNER_USERNAME=equipe-open-stack scripts/content/run-content.sh starting-content local-dev
```

On a shared environment, after the approval of the owner, staging first. The command refuses without the confirmation and without the path of an existing backup record, which `scripts/backup.sh` prints:

```sh
OWNER_USERNAME=equipe-open-stack CONTENT_CONFIRM=staging-test BACKUP_EVIDENCE=<path> \
  scripts/content/run-content.sh starting-content staging-test
```

It writes everything or nothing, and prints how many entries, articles and questions the account signs.

## Run it again

A second run is safe. Every row has a fixed identifier: what is already there is left as it is, even if it was edited, hidden or removed since. A question that is already published under the same title, as in the demo data, is skipped.

Four of the articles are also in the demo data of `local-dev` and `staging-test`. If the demo was loaded first, run `make seed` again after this script: the demo copies go away.

To change a text that is already loaded, edit it in the site with the team account. Changing the script only changes the next empty environment.

## Before a run on a shared environment

- The catalogue says « Vérifié le 19 décembre 2026 »: on that day the repository, the licence and the summary of each entry were compared with the source. If the run comes much later, check them again and change `v_read_on`.
- Entries owned by one person show the public name of the repository's account only. A person who asks for their entry to be removed is right: remove it ([moderation](moderation.md)).
- Nothing marked as demo becomes real: the fictional entries of `db/seeds/` keep their mark and are never loaded in production.

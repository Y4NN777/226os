# ADR-0018: a person without an account is shown by login only

- **Status:** PROPOSED (for the owner `Y4NN777` to accept)
- **Date:** 2026-12-19
- **Approver:** `Y4NN777`, repository owner
- **Scope:** amends points 4 and 7 of [ADR-0016](0016-connect-github-developers.md), which stay as written; nothing else in it changes.
- **Related:** `db/queries/connect.sql`; `src/api/internal/identity/committers`; `api/openapi.yaml` (`ExternalDeveloper`).

## Context

The directory lists public GitHub developers who never signed up. ADR-0016 stored and returned the `name` that committers.top gives, which is often a real name. The owner's rule (2026-12-19) is pseudonym first: many developers keep to their login, and somebody who is not a member never chose to have their name shown here.

## Decision

1. The API never returns the real name of a person without an account. `ExternalDeveloper.name` stays in the contract and repeats the login, so existing clients keep working.
2. The importer does not read the name from the source file, and writes the login in the `name` column.
3. No query reads the `name` column. What older rows hold can therefore not be shown, filtered or searched.
4. No migration rewrites stored rows. A country's rows are replaced at its next import, which happens once the source publishes a newer `generated` date. Until then the old names stay in the database, unread. Erasing them sooner is a separate step that the owner approves.

## Consequences

- Nobody can be found by a real name they never gave to Open Stack.
- The column is redundant. Dropping it, and dropping `name` from the contract, can follow once no client reads it.
- The photo and the organisations still come from public GitHub data. Whether the photo stays in the response is open: the directory page is moving to initials.
- Database backups made before this change keep the names until they expire.

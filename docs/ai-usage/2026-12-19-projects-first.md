## Projects first: needs, teams, account deletion, projects pages and home

```yaml
date: "2026-12-19"
contributor: "Y4NN777"
tool_or_model: "Claude Code (Claude Opus 5.5)"
purpose: "Slice S14, projects and people: level, time and state of a need; portfolio link; login only for people without an account (ADR-0018); account deletion and data download (ADR-0019); private defaults of a new profile; purpose and team on a project; the projects page, the project page and the signed-in home of the approved mockup."
repository_or_source_context: "branch feature/build/projects-first from a22f852"
files_or_sections_affected: ["db/migrations/00016 to 00019", "db/queries/{account,build,collab,connect,identity,learn,solve}.sql", "src/api/internal/{app,build,collab,identity,learn,platform,solve}", "api/openapi.yaml", "src/web/src/features/{build,home}", "docs/decisions/0018 and 0019", "docs/SPEC.md", "docs/spec-kit/AUTHORIZATION_MATRIX.md", "docs/spec-kit/DATABASE_DESIGN.md", "TODO.md"]
third_party_sources_consulted: []
license_review: "NOT APPLICABLE: no dependency added, no third-party code copied"
closure: "open"
human_reviewers: []
tests_or_evidence: ["Go unit suite with the race detector, 100 % of first-party statements", "integration tests on PostgreSQL 18: erasure with a marker in every personal column, audiences, teams on a card", "Vitest on features/build, features/home, features/collab and features/settings", "screens checked at 1440 and 360 px with a mocked API, light and dark"]
open_risks: ["ADR-0018 and ADR-0019 wait for the owner", "Account deletion stays off until ACCOUNT_DELETION=true", "Names imported from GitHub before ADR-0018 stay in the database, unread, until the next import of their country"]
```

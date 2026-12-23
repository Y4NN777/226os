## Notifications in the site

```yaml
date: "2026-12-23"
contributor: "mibienpanjoe"
tool_or_model: "Claude Code (Claude Opus 5.6)"
purpose: "Issue #410, second of two pull requests: tell a member, inside the site, what happened where they take part. ADR-0024 comes with it."
repository_or_source_context: "branch feature/platform/notifications"
files_or_sections_affected: ["docs/decisions/0024-notifications-in-the-site.md", "api/openapi.yaml", "db/migrations/00030_notifications.sql", "db/queries/{notifications,account}.sql", "src/api/internal/notifications", "src/api/internal/{solve,build,collab}/repository", "src/api/internal/app", "src/api/internal/platform/pgtest", "src/web/src/features/{notifications,settings,legal}", "src/web/src/app", "scripts/authz-tests.txt", "docs", "TODO.md"]
third_party_sources_consulted: []
license_review: "no dependency added"
closure: "open"
human_reviewers: []
tests_or_evidence: ["pgtest/notifications_integration_test.go on PostgreSQL 18, written before the module", "make quality steps: see the pull request"]
open_risks: ["a message writes one row per member of the team: read cursors are the next step if it gets slow (ADR-0024)"]
```

## How a member works, server side

```yaml
date: "2026-12-19"
contributor: "Y4NN777"
tool_or_model: "Claude Code (Claude Opus 5.5)"
purpose: "Slice S14: publish, read, report, moderate, download and erase how a member works (ADR-0023, migration 00025)."
repository_or_source_context: "branch feature/connect/setups-server from ff42f0a"
files_or_sections_affected: ["db/migrations/00025_setups.sql", "db/queries", "api/openapi.yaml", "src/api/internal/{setups,moderation,app}", "src/api/internal/platform", "docs/decisions/0023-how-a-member-works.md", "docs/spec-kit", "docs/SPEC.md", "scripts/{public-routes,authz-tests}.txt", "TODO.md"]
third_party_sources_consulted: []
license_review: "no dependency added and no third-party code copied"
closure: "open"
human_reviewers: []
tests_or_evidence: ["go test on setups, bodylimit, httpx, idempotency, moderation and app with full statement coverage", "pgtest/setups_integration_test.go on PostgreSQL 18"]
open_risks: ["The secret pattern finds common keys, not all of them", "The visibility rule is stricter than the one of projects: the owner decides"]
```

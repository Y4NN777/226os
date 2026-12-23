## The author of a way of working chooses who sees it

```yaml
date: "2026-12-21"
contributor: "mibienpanjoe"
tool_or_model: "Claude Code (Claude Opus 5.6)"
purpose: "Issue #413: a setup follows the profile of its author or is open to everybody (ADR-0023, migration 00027)."
repository_or_source_context: "branch feature/setups/visible-to-all, on top of fix/build/private-owner-byline"
files_or_sections_affected: ["db/migrations/00027_setup_visibility.sql", "db/queries/{setups,account}.sql", "api/openapi.yaml", "src/api/internal/setups", "src/api/internal/platform/byline", "src/web/src/components/usePerson.ts", "docs", "TODO.md"]
third_party_sources_consulted: []
license_review: "no dependency added"
closure: "open"
human_reviewers: []
tests_or_evidence: ["TestASetupOpenToEverybody on PostgreSQL 18", "make quality steps: see the pull request"]
open_risks: ["the GitHub address or the files of a setup may name their author", "the username of a private profile shows with a setup open to everybody"]
```

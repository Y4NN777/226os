## A member reports a question, an answer, an article or a project

```yaml
date: "2026-12-23"
contributor: "mibienpanjoe"
tool_or_model: "Claude Code (Claude Opus 5.6)"
purpose: "Issue #408: the four kinds of content that ADR-0021 left out go through the same table, queue and decisions."
repository_or_source_context: "branch feature/platform/report-content"
files_or_sections_affected: ["api/openapi.yaml", "db/migrations/00028_report_content.sql", "db/queries/moderation.sql", "src/api/internal/moderation", "src/api/internal/app", "src/api/internal/platform/pgtest", "src/web/src/features/{moderation,solve,learn,build}", "scripts/authz-tests.txt", "docs", "TODO.md"]
third_party_sources_consulted: []
license_review: "no dependency added"
closure: "open"
human_reviewers: []
tests_or_evidence: ["pgtest/report_content_integration_test.go on PostgreSQL 18, failing before the change", "make quality steps: see the pull request"]
open_risks: ["with a single moderator, a report about their own content waits for whoever operates the database (runbook)"]
```

## An author corrects or takes back an article

```yaml
date: "2026-12-21"
contributor: "mibienpanjoe"
tool_or_model: "Claude Code (Claude Opus 5.6)"
purpose: "Issue #407: PATCH and DELETE /learn/articles/{articleId} for the author only."
repository_or_source_context: "branch feature/learn/edit-article"
files_or_sections_affected: ["api/openapi.yaml", "db/queries/{learn,moderation,account}.sql", "src/api/internal/learn", "src/api/internal/app", "src/api/internal/platform/pgtest", "scripts/authz-tests.txt", "docs", "TODO.md"]
third_party_sources_consulted: []
license_review: "no dependency added"
closure: "open"
human_reviewers: []
tests_or_evidence: ["pgtest/learn_edit_integration_test.go on PostgreSQL 18, failing before the change", "make quality steps: see the pull request"]
open_risks: ["an article taken back keeps its text in the database, and in the export of its author, until the account is erased"]
```

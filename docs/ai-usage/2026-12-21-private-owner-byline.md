## A project does not name an owner with a hidden profile

```yaml
date: "2026-12-21"
contributor: "mibienpanjoe"
tool_or_model: "Claude Code (Claude Opus 5.6)"
purpose: "Issue #405: the signature of a project follows the visibility of the profile of its owner."
repository_or_source_context: "branch fix/build/private-owner-byline"
files_or_sections_affected: ["db/queries/build.sql", "db/queries/collab.sql", "src/api/internal/build", "src/api/internal/collab", "src/api/internal/identity/service", "src/api/internal/platform/byline", "src/web/src/components", "api/openapi.yaml", "docs", "TODO.md"]
third_party_sources_consulted: []
license_review: "no dependency added"
closure: "open"
human_reviewers: []
tests_or_evidence: ["TestProjectOwnerFollowsTheProfile on PostgreSQL 18, failing before the change", "make quality steps: see the pull request"]
open_risks: ["the GitHub address of a project may contain the login of its owner"]
```

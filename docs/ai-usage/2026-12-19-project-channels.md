## Project teams and channels, server side

```yaml
date: "2026-12-19"
contributor: "Y4NN777"
tool_or_model: "Claude Code (Claude Opus 5.5)"
purpose: "Slice S13, server part (ADR-0017): the team of a project, its channels with an audience chosen by the owner, their messages, and the member's choice to be listed. The owner chose the direction (projects at the centre, « Canaux », privacy first) on a clickable mockup."
repository_or_source_context: "branch feature/build/project-channels from a9c238e"
files_or_sections_affected: ["db/migrations/00015_project_channels.sql", "db/queries/collab.sql", "api/openapi.yaml", "src/api/internal/collab", "src/api/internal/build/repository", "src/api/internal/app", "src/api/internal/platform/pgtest", "docs/decisions/0017-project-teams-channels-audiences.md", "docs/SPEC.md", "docs/spec-kit/AUTHORIZATION_MATRIX.md", "TODO.md"]
third_party_sources_consulted: []
license_review: "NOT APPLICABLE: no dependency added, no third-party code copied"
closure: "open"
human_reviewers: []
tests_or_evidence: ["unit tests of the module at 100 % statement coverage", "integration tests on PostgreSQL 18: audiences, erased messages, unlisted members", "one negative authorization test per non-public route"]
open_risks: ["A message cannot be reported yet", "A channel made public exposes its past messages: the interface must warn first"]
```

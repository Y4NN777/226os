## The open needs of all public projects

```yaml
date: "2026-12-21"
contributor: "mibienpanjoe"
tool_or_model: "Claude Code (Claude Opus 5.6)"
purpose: "Issue #409: listOpenNeeds, and the member filter of listProjects."
repository_or_source_context: "branch feature/build/open-needs"
files_or_sections_affected: ["api/openapi.yaml", "db/queries/build.sql", "src/api/internal/build", "src/api/internal/app", "scripts/public-routes.txt", "docs", "TODO.md"]
third_party_sources_consulted: []
license_review: "no dependency added"
closure: "open"
human_reviewers: []
tests_or_evidence: ["TestOpenNeedsOfAllPublicProjects and TestListProjectsOfMyTeams on PostgreSQL 18", "make quality steps: see the pull request"]
open_risks: ["a team member does not find a private project with member=true, because getProject gives it to its owner only"]
```

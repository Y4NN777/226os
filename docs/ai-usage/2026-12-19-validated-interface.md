## The approved interface, joined

```yaml
date: "2026-12-19"
contributor: "Y4NN777"
tool_or_model: "Claude Code (Claude Opus 5.5)"
purpose: "Slice S14: bring the approved interface to every page, with consent, account deletion and download, reports, readings, ways of working, woven thumbnails and the starting content."
repository_or_source_context: "branch feature/platform/validated-mockup, joined from the feature branches of S14"
files_or_sections_affected: ["src/web/src", "src/web/e2e", "src/api/internal", "db/migrations/00016 to 00025", "db/seeds", "scripts/content", "api/openapi.yaml", "docs", "README.md", "TODO.md"]
third_party_sources_consulted: ["public facts of the catalogue entries, read on their own repositories"]
license_review: "no runtime dependency added in this step; official technology marks are used to name the technology only"
closure: "open"
human_reviewers: []
tests_or_evidence: ["Go unit suite and full PostgreSQL 18 suite on 905c9c7", "web suite: 1231 of 1232, the last one fixed and rerun", "Playwright journeys on a local deployment"]
open_risks: ["ADR-0018 to ADR-0021 and ADR-0023 are PROPOSED", "no test yet on a real phone or with a screen reader"]
```

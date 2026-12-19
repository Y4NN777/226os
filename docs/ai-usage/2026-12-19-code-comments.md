## Code comments brought to one standard

```yaml
date: "2026-12-19"
contributor: "Y4NN777"
tool_or_model: "Claude Code (Claude Opus 5.5, Claude Sonnet)"
purpose: "Every hand-written file reviewed against one comment standard (Go doc comments, TSDoc, script headers): missing comments added, wrong or vague ones rewritten. Requested by the owner, existing comments included."
repository_or_source_context: "branch docs/platform/code-comments from feature/solve/core-journey"
files_or_sections_affected: ["src/api", "src/web", "scripts", "Makefile", "compose.yaml", "Dockerfiles", "src/web/nginx"]
third_party_sources_consulted: ["WCAG 2.2, https://www.w3.org/TR/WCAG22/#page-titled"]
license_review: "NOT APPLICABLE: no dependency added, no third-party code copied"
closure: "open"
human_reviewers: []
tests_or_evidence: ["a syntax comparison of every changed file against its base shows no code change, except one duplicate catalogue line removed in its own commit", "lint, types, unit tests and coverage: see the pull request"]
open_risks: ["The RFC citations that were already in the code were not checked again: the RFC sites were unreachable", "Comments inside SQL queries were not reviewed: sqlc copies them into generated code"]
```

## Core journey: search by tag, assistant panel, member home, asking

```yaml
date: "2026-12-19"
contributor: "Y4NN777"
tool_or_model: "Claude Code (Claude Opus 5.5)"
purpose: "Slice S12. Search finds content by its tag, the assistant answers beside the page, the home page knows the member, close content and tags are suggested while a question is written, and finding a solution is the main action. The owner chose the direction on a clickable mockup."
repository_or_source_context: "branch feature/solve/core-journey, on top of feature/platform/ui-foundations"
files_or_sections_affected: ["db/queries/search.sql", "src/api/internal/search", "src/web/src/features/{assistant,home,search,solve}", "src/web/src/app", "docs/brand", "TODO.md"]
third_party_sources_consulted: []
license_review: "NOT APPLICABLE: no dependency added, no third-party code copied"
closure: "open"
human_reviewers: []
tests_or_evidence: ["see the pull request: commands and results"]
open_risks: ["No real answer of the assistant was seen: no provider key in the local environment", "Not tried with a screen reader or on a real phone"]
```

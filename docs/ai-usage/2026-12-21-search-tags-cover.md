## Tags and covers on search hits

```yaml
date: "2026-12-21"
contributor: "mibienpanjoe"
tool_or_model: "Claude Code (Claude Opus 5.6)"
purpose: "Issue #406: SearchHit carries its first three active tags and the cover its author chose."
repository_or_source_context: "branch feature/search/tags-cover"
files_or_sections_affected: ["api/openapi.yaml", "db/queries/search.sql", "src/api/internal/search", "src/web/src/features/search", "docs", "TODO.md"]
third_party_sources_consulted: []
license_review: "no dependency added"
closure: "open"
human_reviewers: []
tests_or_evidence: ["TestSearchHitsCarryTheirTagsAndCover on PostgreSQL 18", "GET /search service call, 6000 rows and 4 tags a row in each of the four groups, 200 calls each way: median 3.7 ms before and 4.2 ms after at 5 per group, 4.7 ms and 5.3 ms at 20 per group", "make quality steps: see the pull request"]
open_risks: ["the medallion of a hit uses its first three tags, so a logo carried by a later tag shows in the list and not in the search", "a catalogue entry is coloured by its category in the catalogue, and by its tags in the search"]
```

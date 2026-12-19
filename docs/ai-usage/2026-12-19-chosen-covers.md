## Covers chosen by their author, and editing a setup

```yaml
date: "2026-12-19"
contributor: "Y4NN777"
tool_or_model: "Claude Code (Claude Opus 5.5)"
purpose: "Slice S14: the author of a project, an article or a setup chooses its cover (migration 00026), and the author of a setup edits it (ADR-0023)."
repository_or_source_context: "branch feature/platform/chosen-covers from f1e7bff"
files_or_sections_affected: ["db/migrations/00026_covers.sql", "db/queries", "api/openapi.yaml", "src/api/internal/{build,learn,setups,app}", "src/api/internal/platform", "src/web/src/components/CoverField.tsx", "src/web/src/features/{landing,build,learn,setups,home}", "docs/decisions/0023-how-a-member-works.md", "docs/spec-kit", "docs/SPEC.md", "scripts/authz-tests.txt", "TODO.md"]
third_party_sources_consulted: []
license_review: "no dependency added and no third-party code copied"
closure: "open"
human_reviewers: []
tests_or_evidence: ["go test with full statement coverage on the changed packages", "pgtest/covers_integration_test.go and pgtest/setups_integration_test.go on PostgreSQL 18", "vitest on the changed features", "pages read at 1280 and 360 px, light and dark, on the production build with mocked data"]
open_risks: ["An article already published cannot change its cover: no operation edits an article", "Search results keep the cloth of their title: the contract gives them no cover", "A chosen cloth is woven from the title, so a new title changes it"]
```

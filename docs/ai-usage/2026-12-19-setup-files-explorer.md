## The files of a setup as an explorer

```yaml
date: "2026-12-19"
contributor: "Y4NN777"
tool_or_model: "Claude Code (Claude Opus 5.5)"
purpose: "Slice S18: the page of a setup shows its files in a tree by kind with one reader, renders Markdown safely, and downloads one file or a zip written in the browser (ADR-0023)."
repository_or_source_context: "branch feature/connect/file-explorer from 5ef359e"
files_or_sections_affected: ["src/web/src/features/setups", "src/web/src/app/router.tsx", "src/web/src/components/icons.tsx", "docs/decisions/0023-how-a-member-works.md", "TODO.md"]
third_party_sources_consulted: ["PKWARE APPNOTE (zip format)", "CommonMark specification"]
license_review: "no dependency added and no third-party code copied"
closure: "open"
human_reviewers: []
tests_or_evidence: ["vitest on features/setups", "zip read back by the import reader and by unzip", "production build with mocked data at 1280, 820, 390 and 360 px, light and dark", "300 files and 2 MB measured in Chrome: every choice of a file painted in less than 0.35 s, files built to be slow included"]
open_risks: ["Not tried with a screen reader nor on a real phone", "A block of Markdown over 24,000 characters is shown as plain text, and over 100 blocks of code lose their colours", "No end-to-end journey: it would depend on a published setup"]
```

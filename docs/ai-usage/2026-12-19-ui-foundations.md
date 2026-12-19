## Interface foundations: controls, code, fields, editor and site search

```yaml
date: "2026-12-19"
contributor: "Y4NN777"
tool_or_model: "Claude Code (Claude Opus 5.5)"
purpose: "Slice S11. Shared controls used by every page: control heights from tokens and field states without a halo, code blocks on the night surface, TagField (tags, skills, languages with suggestions), MarkdownField (one editor with preview and pasted code in a block), QuickSearch (Ctrl K). The owner chose the direction from a UX audit and a clickable mockup made with the same tool, and asked for finer controls and no focus halo."
repository_or_source_context: "branch feature/platform/ui-foundations from develop 8bce0e8"
files_or_sections_affected: ["DESIGN.md", "TODO.md", "src/web/src/theme", "src/web/src/styles", "src/web/src/components", "src/web/src/i18n", "src/web/src/app/Shell.tsx", "src/web/src/features/{build,connect,learn,profile,search,solve}", "src/web/src/test"]
third_party_sources_consulted: ["the installed Astryx 0.7.14 type declarations and styles"]
license_review: "NOT APPLICABLE: no dependency added, no third-party code copied"
closure: "open"
human_reviewers: []
tests_or_evidence: ["see the pull request: commands, results and captures"]
open_risks: ["Formatting buttons and the pasted code block replace the text through React state, so the browser undo history does not cover them", "The suggested tags are a fixed list in the web code: the API has no tag list operation", "Not tried with a screen reader or on a real phone"]
```

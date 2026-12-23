## A failed account mail leaves a trace

```yaml
date: "2026-12-21"
contributor: "mibienpanjoe"
tool_or_model: "Claude Code (Claude Opus 5.6)"
purpose: "Issue #374: an operator can tell an ignored password reset request from a failure."
repository_or_source_context: "branch fix/identity/reset-observability"
files_or_sections_affected: ["src/api/internal/identity/service", "src/api/internal/platform/mailer", "db/queries/identity.sql", "docs/spec-kit/DATABASE_DESIGN.md", "TODO.md"]
third_party_sources_consulted: []
license_review: "no dependency added"
closure: "open"
human_reviewers: []
tests_or_evidence: ["TestPasswordResetSaysItsResultToOperators and TestSignUpLogsALostVerification, failing before the change"]
open_risks: []
```

## Go 1.27.5 and nginx 1.30.9

```yaml
date: "2026-12-19"
contributor: "Y4NN777"
tool_or_model: "Claude Code (Claude Opus 5.5)"
purpose: "Clear the two failing security gates: 6 Go standard library vulnerabilities fixed in 1.27.5, and 6 nginx CVEs (4 CRITICAL) fixed in 1.30.7. The web image moves from nginxinc/nginx-unprivileged, which stopped at 1.30.6, to the official nginx:stable-alpine-slim."
repository_or_source_context: "branch fix/platform/go-nginx-security from develop 8bce0e8"
files_or_sections_affected: ["go.mod", "mk/00-config.mk", ".github/workflows/quality.yml", "scripts", "src/api/Dockerfile", "src/web/Dockerfile", "THIRD_PARTY_NOTICES.md", "docs/architecture/ARCHITECTURE.md", "TODO.md"]
third_party_sources_consulted: ["go.dev/dl", "the published image manifests of golang and nginx"]
license_review: "nginx and the official image recipe are BSD-2-Clause; the owner confirms in review"
closure: "open"
human_reviewers: []
tests_or_evidence: ["RED: gates security-govulncheck and security-images failed on PR #395 (run 50422794795)", "GREEN: make security-govulncheck, 0 vulnerabilities; make security-images, PASS on api, migrate and web", "the web image run read-only, without capabilities, as uid 101: pages, SPA fallback, 404 on a missing asset and health check"]
open_risks: []
```

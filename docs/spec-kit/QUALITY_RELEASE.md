# Tiseo Quality and Release Evidence

**Status:** G1 to G4 run in CI, in parallel groups that cover the steps of `make quality` (ADR-0010). G5 is partial: a Playwright suite (`make test-e2e`) runs against a deployed site, outside `make quality`; the accessibility audit is not built. G6 is NOT IMPLEMENTED. G7 is a manual gate, proved for one SHA at a time; its state is in [TODO.md](../../TODO.md). The gate matrix, thresholds and commands are owned by [docs/TEST.md](../TEST.md); the exclusion policy by [docs/quality/COVERAGE_SCOPE.md](../quality/COVERAGE_SCOPE.md).

No `NOT RUN` or `NOT IMPLEMENTED` result is a pass. No exclusion, threshold or exception may be created to hide a failure.

## Evidence record

Each task/PR evidence record identifies:

```yaml
story_ids: []
commit_sha: ""
environment: ""
commands: []
result: PASS | FAIL | NOT RUN | BLOCKED
coverage: {}
security_checks: []
performance_measurements: []
reviewer: ""
known_risks: []
```

Evidence is retained with the target SHA. Screenshots, traces and reports must not contain credentials, tokens, private user data or secrets.

## Release prerequisites

The runbook in `docs/SHIP.md` is authoritative. Before any release decision: Datacloud account/product eligibility, DNS/TLS, secrets outside Git, protected production approval, immutable image references, database backup, restore evidence, migration plan, post-deploy smoke, and an honest P1/P2 status.

# ADR-0022: no AI in the repository's automations; a person merges when the deterministic checks are green

- **Status:** ACCEPTED (owner `Y4NN777`, 2026-12-19)
- **Date:** 2026-12-19
- **Approver:** `Y4NN777`, repository owner
- **Scope:** the GitHub workflows, scripts and Make targets of this repository, and who merges a pull request into `develop`. The assistant of the product ([ADR-0011](0011-ai-assistant-provider.md), [ADR-0012](0012-ai-assistant-integration.md)) and the development helpers people start themselves (`.claude/`) are not concerned.
- **Supersedes:** [ADR-0014](0014-ai-review-merges-develop.md) and [ADR-0015](0015-autofix-by-proof.md) entirely; of [ADR-0013](0013-default-branch-develop.md), decision 3 (pipeline paths) and everything about stages 3 to 5.
- **Related:** `.github/workflows/review-gate.yml`, `close-merged-issues.yml`, `sync-main-into-develop.yml`; `scripts/tests/required-check_test.sh`, `review-agent-triggers_test.sh`; [`GIT_WORKFLOW.md`](../GIT_WORKFLOW.md).

## Context

Since November a pipeline reviewed each push with a model, fixed what it found, merged into `develop` and filed the rest in batches and digests. The owner decided on 2026-12-19 that no automation of the repository uses AI and that only deterministic ones stay. The workflows were disabled and the variables `CODE_REVIEW_ENABLED`, `AUTO_FIX` and `AUTO_MERGE` turned off the same day; this decision removes the files.

## Decision

1. **No workflow, script or Make target of the repository calls a model.** The review, the deep review, the auto-fix, the auto-merge, the batch, the digest and the findings register are removed, with their scripts, tests, path lists, commands, agent and skill, and the local `make review`.
2. **A person merges a pull request into `develop` when the required checks are green.** No review is awaited, by a model or by the reviewer of the area: the review rule of [ADR-0008](0008-team-work-areas-and-ownership.md) that ADR-0014 had amended (the "Reviews" paragraph of decision 2, the last sentence of decision 5) does not come back as a condition of the merge. An author may ask anyone for a review. An agent never merges.
3. **Unchanged:** the owner decisions of ADR-0008 decision 3 (ADRs, dependencies, migrations on live data, secrets, costs, production, the G4 and G7 reviews), the human reviews that [`CONTRIBUTING.md`](../../CONTRIBUTING.md) requires, and the promotion of `develop` to `main` with G7 evidence and the owner's approval.
4. **The deterministic automations stay:** Quality, Branch policy, the three deploy workflows, the back-merge of `main` into `develop`, and the closing of the issues a merged pull request names.
5. **"Review gate" stays as a placeholder.** The branch protection of `develop` requires a check of that name, and a required check that never reports blocks every merge. `review-gate.yml` reports it, checks nothing, and its log says that no review is done. When the owner removes the check from the protection, the workflow and `required-check_test.sh` are deleted.
6. **Still in force from ADR-0013:** decision 1 (the default branch is `develop`), the part of decision 2 that limits the `review-agent` environment to `develop`, decision 4 (`review-agent-triggers_test.sh` keeps its token out of pull request events) and decision 5 (closing keywords). The environment and `REVIEW_AGENT_TOKEN` now serve one job, the back-merge: a pull request opened with `GITHUB_TOKEN` starts no workflow, so its required checks would never run. Their names are kept, because renaming them is a change of settings.

## Consequences

- Merging costs no model call and waits for no model. Defects only a reader would see are no longer looked for automatically: the tests, the gates and the people are what is left.
- **The delivery files have no automatic guard.** The path lists only served the removed pipeline. `.github/`, `mk/`, `scripts/` and `deploy/` stay the owner's area by `CODEOWNERS` and ADR-0008, a convention the protection does not enforce. A change merged there can use the back-merge token.
- The back-merge still arms GitHub's own auto-merge on its pull request. That is deterministic: GitHub merges it when the required checks pass.
- The issues the pipeline opened (batch, digest, dashboard, follow-ups) are no longer updated. People close them.
- The records of the period (`docs/ai-usage/`, the archives, the bodies of the old ADRs) are history and keep the names of the removed files.

## Alternatives considered

- **Keep the files, disabled.** Rejected: dead code to maintain and test, and documents that still tell people to wait for a review.
- **Keep the gate's path rules without the model.** Not kept: the sensitive-path rule makes a merge wait for an approval, which decision 2 ends, and the stray-path rule never left report mode.
- **Remove "Review gate" with the rest.** Not possible from a pull request: the protection is a setting only the owner changes.

## Evidence / verification required

`scripts/tests/required-check_test.sh` (RED on the old workflow, then GREEN), `close-merged-issues_test.sh`, `sync-main-into-develop_test.sh`, `review-agent-triggers_test.sh`, `make_test.sh`, the harness tests and `scripts/check-docs.py`. NOT RUN before the merge: the workflows on GitHub.

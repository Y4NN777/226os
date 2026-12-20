# Tiseo Requirements Traceability

**Status:** SPECIFIED. G1 to G4 run in CI; what is built and what is not is in [TODO.md](../../TODO.md).

Story-level traceability (every `US-*`, its API/module, minimum BDD cases and gate) lives only in [SPEC.md section 8](../SPEC.md#8-traceability-map). This file maps domains, differentiators and journeys to scope IDs and tasks.

## Domain and differentiator coverage

| Stable scope ID | PRD scope | CADEV/P0 slice | SPEC/BDD | Initial task | Gates |
|---|---|---|---|---|---|
| DOM-SOLVE | Solve | Q&A, snippets, tags, votes, accepted answer, search, relations | US-SOLVE-001 | TASK-API-001, TASK-WEB-001 | G0-G5 |
| DOM-DISCOVER | Discover | catalogue, country/category filters, sourced resource detail, relations | US-DISCOVER-001 | TASK-DATA-001, TASK-API-001, TASK-WEB-001 | G0-G6 |
| DOM-BUILD | Build | public GitHub URL, project, contribution need, unique application, private applications, chosen cover; team and channels (ADR-0017) | US-BUILD-001, US-COLLAB-001 | TASK-DATA-001, TASK-API-001, TASK-WEB-001 | G0-G5 |
| DOM-LEARN | Learn (PRD 5.9, amendment 3.1; priorities approved by the owner on 2026-11-11) | read/publish articles of three kinds, Comprendre, Mettre en œuvre, Expérimenter (Markdown, code, tags, level, language), relations, public series to follow in order; APPROVED (amendment 3.2, 2026-11-12): ask a question about an article, topic threads; amendment 3.4 (2026-12-19): « À suivre », shared readings, « Où s'informer » (ADR-0020) | US-LEARN-001; US-LEARN-002 (APPROVED, PRD 3.2) | TASK-DATA-001, TASK-API-001, TASK-WEB-001 | G0-G5 |
| DOM-IDENTITY | Identity & Community | account, session, minimum profile, shared identity; pseudonym enough, private defaults, data download, account deletion off by default (ADR-0019), cookie choice | US-IDENTITY-001 | TASK-SEC-001, TASK-API-001, TASK-WEB-001 | G0-G5 |
| DOM-CONNECT | Connect | roadmap contract; no false CADEV promise; APPROVED (amendment 3.2, 2026-11-12): read-only member directory (`listProfiles`, backend PR #193, `connect` page PR #213); public GitHub developers as labelled entries (ADR-0016); amendment 3.4: how a member works (`/setups`, ADR-0023 proposed) | US-CONNECT-001 (PRD 3.2 and 3.4); PRD 5.5, 8 | TASK-SPEC-001 | G0-G5 |
| DOM-LANGUAGE | Language | FR/EN UI, original content preserved; translation/search later | US-IDENTITY-001; PRD 5.6 | TASK-WEB-001, TASK-SPEC-001 | G0, G5 |
| DOM-ACCESS | Access | responsive, low-bandwidth P0, cards or list, the list kept on screen while the next filter loads; offline drafts later | US-ACCESS-001 | TASK-WEB-001, TASK-OPS-001 | G0, G5, G6 |
| DOM-INTELLIGENCE | Intelligence | deterministic PostgreSQL search and context links; sourced assistant is P0 per the PRD (APPROVED, amendment 3.2, 2026-11-12; integrated in PR #161 and disabled by configuration, `AI_ENABLED`, until the owner enables it); semantic search and summaries later (P2) | US-DISCOVER-001, US-IDENTITY-001; US-INTEL-001 (APPROVED, PRD 3.2); PRD 5.8 | TASK-DATA-001, TASK-API-001 | G0-G6 |

LEARN P1/P2 (progress in a series, author highlights, richer formats; certificates, interactive exercises) and the other P1/P2 domains remain in the product vision. They are roadmap scope, not hidden deletions, and must not be represented by fake UI. Rows marked APPROVED come from PRD amendment 3.2 (approved 2026-11-12). Their contract changes for Learn (topic code, PR #79) and the assistant (`askAssistant`, PR #81) are merged; the Connect directory (`listProfiles`) is merged too: contract and backend in PR #193, the `connect` page in PR #213 (2026-11-14).

## Differentiating experiences

| ID | Experience | Observable P0 slice | Evidence |
|---|---|---|---|
| DIFF-01 | African Integration Intelligence | A resource shows supported countries, category, source, verification date, docs link, and related Solve content. | API response, UI trace, seeded fixture, G5/G6 report |
| DIFF-02 | Problem-to-Project | A question can expose a related resource and project; the relation resolves in both directions where authorized. | Relation invariant, E2E trace, G3/G5 |
| DIFF-03 | Cross-Border Collaboration | A project need can be discovered by skills/country context; UI is available in FR and EN without changing original content. | E2E locale/mobile trace, G5 |
| DIFF-04 | Evidence-Based Technical Knowledge | Questions/resources/projects expose source, version/context when available, verification date, and confirmation state without implying official endorsement. | DTO/schema, UI state tests, provenance review, G3-G5 |

## Journey coverage

| Journey | Required cases | Existing source | Planned evidence |
|---|---|---|---|
| A Solve | nominal, invalid input, unauthorized accept, duplicate vote, search retrieval | PRD 7A, SPEC US-SOLVE-001 | API integration, BDD, E2E |
| B Discover | country/category filter, source display, stale/unknown data honesty | PRD 7B, SPEC US-DISCOVER-001 | search integration, E2E, provenance fixture |
| C Build | public GitHub URL, unique application, private application denial | PRD 7C, SPEC US-BUILD-001 | SSRF/security tests, API integration, E2E |
| D Cross-domain | question/resource/project relations resolve and remain bounded | PRD 7D, SPEC US-IDENTITY-001 | relation constraints, E2E |
| E Language | FR/EN UI, original text preserved, no implicit auto-translation | PRD 7E, SPEC US-IDENTITY-001 | locale E2E and text-preservation test |
| F Access | 360px mobile, slow network, loading/empty/error, no essential heavy media | PRD 7F, SPEC US-ACCESS-001 | throttled E2E, a11y, performance report |
| G Learn | public read, authenticated publish, unauthenticated publish denied, original FR/EN content preserved | PRD 7G, SPEC US-LEARN-001 | API integration, authz negative test, locale E2E |

## Traceability rule

No implementation task is eligible for `GREEN` until it points to a stable scope ID, an acceptance example, an API/data/UI contract, a test-first plan, and a gate evidence path. The normative contracts are accepted (ADR-0003 to ADR-0007); a task missing any of them is not eligible.

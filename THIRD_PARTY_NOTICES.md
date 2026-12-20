# Tiseo Third-Party Notices

**Status:** Policy in force (ADR-0001, 2026-11-11). Direct-dependency inventory recorded 2026-11-12 (below); licences verified on 2026-11-13 against the upstream licence files (see "Verification" below); the few items that could not be verified are named there.

## Licence of original code

Original Tiseo code is licensed under Apache-2.0 (`LICENSE`, `NOTICE`). Third-party components keep their own licences, listed below.

## Policy

Every direct and transitive runtime/build dependency must be pinned in a lockfile, identified by package and version, mapped to an SPDX license, and reviewed against CADEV rules before release. Do not copy application source from reference repositories. References in `docs/research/REFERENCES.md` are research inputs, not declared dependencies.

The final inventory must include notices, source/license links, modification status, attribution requirements, and any reciprocal-license or trademark obligations. Vulnerability and license reports are evidence-bearing artifacts tied to the target SHA.

## Planned inventory categories

- Frontend: React, TypeScript, Vite, TanStack packages, Meta Astryx, styling and test tooling.
- Backend: Go runtime libraries, Chi, pgx, sqlc tooling, migration and test tooling.
- Infrastructure: Docker/Traefik images and action dependencies.
- Reference material: Apache Answer, Flarum, Nuxt HackerNews, 225 Open Source, and other research sources; no code integration is asserted by this file.

## Current status

The Go module file, the npm manifests and `pnpm-lock.yaml` now exist, so the "no lockfile" statement of earlier revisions no longer holds. The inventory below covers **direct** dependencies and base images only. The complete, regenerable inventory is the output of `make licenses` (`scripts/licenses.sh`), which writes `reports/licenses/` (git-ignored, tied to the target SHA); it covers Go modules and npm production dependencies, not container-image OS packages. Release compliance: see "Verification" below. `make licenses` result for the whole tree: NOT RUN by the author of this record; the figures below were read from an existing local `reports/licenses/` output (allowed list Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, MIT, Unlicense; 47 dependencies checked; result PASS), not re-run.

## Go direct modules (`go.mod`, runtime `require` block)

| Module | Version | Licence | Basis |
|---|---|---|---|
| `github.com/getkin/kin-openapi` | v0.149.0 | MIT | `reports/licenses/go-licenses.csv` |
| `github.com/go-chi/chi/v5` | v5.5.0 | MIT | `reports/licenses/go-licenses.csv` |
| `github.com/google/uuid` | v1.6.0 | BSD-3-Clause | LICENSE in the local Go module cache, read 2026-11-15 (also in `reports/licenses/go-licenses.csv`) |
| `github.com/jackc/pgx/v5` | v5.13.0 | MIT | `reports/licenses/go-licenses.csv` |
| `github.com/oapi-codegen/runtime` | v1.9.0 | Apache-2.0 | `reports/licenses/go-licenses.csv` |
| `github.com/pressly/goose/v3` | v3.30.0 | MIT | LICENSE header in the local Go module cache (not in the generated report) |
| `go.yaml.in/yaml/v3` | v3.0.6 | Apache-2.0, with MIT portions ported from libyaml (upstream `LICENSE` and `NOTICE`, read 2026-11-13) | not in the generated report; v3.0.6 not in the local module cache |
| `golang.org/x/crypto` | v0.58.0 | BSD-3-Clause | LICENSE in the local Go module cache, read 2026-11-15 (not in the generated report) |

Transitive Go modules are listed in `reports/licenses/` (`make licenses`) and are not itemised here.

## npm direct dependencies (`package.json`, `src/web/package.json`)

Exact versions are pinned in the manifests and `pnpm-lock.yaml`.

- Runtime (`src/web`): `@astryxdesign/core` (Meta Astryx), `@stylexjs/stylex`, `@tanstack/react-form`, `@tanstack/react-query`, `@tanstack/react-router`, `openapi-fetch`, `react`, `react-dom`.
- Tooling (root): `@redocly/cli`, `openapi-typescript`, `typescript`. Tooling (`src/web`): `@astryxdesign/cli`, `@playwright/test` 1.64.1 (Apache-2.0, `LICENSE` and `package.json` of the installed package read 2026-11-15; end-to-end suite, browsers are downloaded locally and never committed), ESLint and plugins, Vite and its React plugin, Vitest and coverage, Testing Library, jsdom, Prettier, `typescript-eslint`, `globals`, `@types/*`. These are build and test tools, not shipped in the web image.
- Licence summary recorded in `docs/quality/ASTRYX_REPORT.md` (`pnpm licenses list --filter web --prod`, 30 production packages): MIT 28; BSD-3-Clause 1 (`intl-messageformat`, pulled by Astryx core); Unlicense 1 (`isbot`, pulled by TanStack Router). Development dependencies (`pnpm licenses list --dev`, run 2026-11-13, not shipped): MIT 364, Apache-2.0 20, ISC 18, BSD-2-Clause 16, BSD-3-Clause 4, MPL-2.0 2, BlueOak-1.0.0 2, and one each of Python-2.0, CC-BY-4.0, CC0-1.0, 0BSD and (MIT OR CC0-1.0); none is strong copyleft.
- **Owner decision 2026-11-12:** `isbot` (Unlicense, a public-domain dedication) is accepted. Unlicense is on the allowed list of `scripts/check-licenses.py`, so `make licenses` passes it. Residual risk: the CADEV organiser has not ruled on it.

## Container base images (`compose.yaml`, `src/api/Dockerfile`, `src/web/Dockerfile`)

Tags and digests are those pinned in the files. The licence column is the licence of the upstream project, read from its licence file on 2026-11-13. An image also contains operating-system packages (Debian or Alpine) under their own licences, including GPL and LGPL ones: that is the base-image decision below, and those packages are not listed one by one.

| Image (tag@digest prefix) | Purpose | Licence |
|---|---|---|
| `postgres:18@sha256:e3d24f69...` | database (compose) | PostgreSQL License (`COPYRIGHT` of postgres/postgres); the image recipe (docker-library/postgres) is MIT |
| `axllent/mailpit@sha256:aef2aacc...` | local-dev mail catcher | MIT (as recorded in `AI_USAGE.md`, S0 mailer record) |
| `traefik:v3.6@sha256:31267173...` | edge and local-dev router | MIT (traefik/traefik) |
| `busybox:stable-musl@sha256:3c6ae800...` | one-shot `acme-init` helper in Compose (staging/production). **No longer in the API image** (removed 2026-11-12; the API image ships its own `/healthcheck` command) | GPL-2.0 per `TODO.md` S8 (observed fact); see the owner decision below |
| `golang:1.27.5-alpine@sha256:8a75a689...` | API build stage (not shipped) | BSD-3-Clause (golang/go) |
| `gcr.io/distroless/static-debian13:nonroot@sha256:25ac8f0c...` | API and migrate runtime base | Apache-2.0 (GoogleContainerTools/distroless); contains a minimal set of Debian files under their own licences |
| `node:26-alpine@sha256:6bd9ab43...` | web build stage (not shipped) | Node.js licence, MIT-style with bundled third-party notices (`LICENSE` of nodejs/node) |
| `nginx:stable-alpine-slim@sha256:21922466...` | web runtime base | nginx and the official image recipe are BSD-2-Clause (nginx/nginx, nginx/docker-nginx) |

**Owner decision 2026-11-12:** runtime base images (including busybox, GPL-2.0, in the `acme-init` helper, and Alpine packages in the web image) are treated as deployed container images, not as bundled project code, so the GPL/LGPL ban of CADEV article 6 is read as applying to the project's own source and its declared dependencies. Residual risk: the organiser has not confirmed this reading. Optional follow-ups in `TODO.md` S8: ask the organiser (cadev@systalink.com), produce a licence report of the built images `api`, `migrate`, `web`. Busybox is already out of the API image. No image licence report exists yet.

## Fonts and icons

- Fonts: system font stack only (`DESIGN.md`); no remote font is loaded and none is bundled.
- Icons: the prototype uses its own CSS sprite; no third-party icon set is declared.
- Technology marks (`src/web/src/components/techLogos.ts`): ten vector paths copied unmodified from [Simple Icons](https://github.com/simple-icons/simple-icons) 16.41.0, compared with the upstream files on 2026-12-19. The collection is CC0-1.0, which requires no notice; it does not cover trademarks.
  - Git: Git Logo by [Jason Long](https://git-scm.com/community/logos), CC-BY-3.0 (https://creativecommons.org/licenses/by/3.0/), unmodified.
  - The others (Docker, Go, Linux, Model Context Protocol, OpenAPI, PostgreSQL, Python, React, TypeScript) have no separate licence recorded in the Simple Icons data file.
  - These marks belong to their owners. They are shown beside the name of the technology only to identify it, and imply no endorsement.
  - Left out: GNU Bash, because its sources disagree (MIT in the Simple Icons data, Free Art License in the logo repository).
- AGENTS.md mark (same file, entry `agentsmd`): redrawn as three strokes measured on `public/favicon-light.png` of [agentsmd/agents.md](https://github.com/agentsmd/agents.md) at commit d001185d792eb6402a58e4cbef1c228b309ec25d, which publishes it as a picture only. MIT, licence file read on 2026-12-19:

  > MIT License
  >
  > Copyright (c) 2025 OpenAI
  >
  > Permission is hereby granted, free of charge, to any person obtaining a copy
  > of this software and associated documentation files (the "Software"), to deal
  > in the Software without restriction, including without limitation the rights
  > to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
  > copies of the Software, and to permit persons to whom the Software is
  > furnished to do so, subject to the following conditions:
  >
  > The above copyright notice and this permission notice shall be included in all
  > copies or substantial portions of the Software.
  >
  > THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
  > IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
  > FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
  > AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
  > LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
  > OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
  > SOFTWARE.

## Brand assets

The Tiseo mark (`docs/brand/`, `src/web/src/components/Brand.tsx`) is an original drawing; its wordmark uses the self-hosted Geist font (SIL Open Font License, `src/web/public/fonts/OFL-Geist.txt`; record: `docs/ai-usage/2026-12-19-name-tiseo.md`). No trademark search has been made on the name.

The former 226os logo, symbol and app icons, no longer used, were produced with an AI image generator by the repository owner and resized with tooling (record: "Brand assets (concept D) record" in `AI_USAGE.md`). Copyright and trademark status: closed by the owner on 2026-11-13, no further review; not independently verified.

## Build and CI tooling (not distributed)

- Go `tool` entries in `go.mod`: golangci-lint, go-licenses, oapi-codegen, goose, sqlc, govulncheck, staticcheck. Used to build, check and generate; not part of the shipped binaries as tools. Licences read from the upstream repositories on 2026-11-13: golangci-lint **GPL-3.0**, go-licenses Apache-2.0, oapi-codegen Apache-2.0, goose MIT (`LICENSE` header read), sqlc MIT, govulncheck (golang/vuln) BSD-3-Clause, staticcheck (dominikh/go-tools) MIT, gosec Apache-2.0. golangci-lint is GPL-3.0: it is a build and check tool, run with `go tool`, never linked into or shipped with the product (go-licenses reports runtime dependencies only).
- `anthropics/claude-code-action` (pinned by commit SHA to v1.0.275 in `.github/workflows/code-review.yml`, off by default): runs Claude Code in CI for the advisory review; MIT (anthropics/claude-code-action, read 2026-11-13); not distributed.
- 2026-12-19 (ADR-0022): `anthropics/claude-code-action` (line above) and open-code-review (line below) are no longer used; their files, the adapted `delegate-review.md` included, are removed from the repository.
- GitHub Actions in `.github/workflows/` are pinned by commit SHA (version in the trailing comment of each `uses:` line). Not distributed.
- open-code-review (`@alibaba-group/open-code-review`, Apache-2.0 read from the upstream LICENSE file on 2026-11-15, pinned to 1.13.8 in `scripts/review.sh`): optional AI code review helper run through `npx`, never installed globally and not distributed. `.claude/commands/delegate-review.md` is adapted from its `delegate-review.md` (commit 4236c871fe8130aa840a2a1c0922f469e87e0416, Apache-2.0, Copyright 2026 Alibaba; changes listed in the file header). With `make review` it sends the diff to the LLM provider the user configures; with `/delegate-review` the reviewer is Claude Code. Licence read from the package metadata (`npm view`) and the repository page, not re-verified from the source tree.
- Other tooling named in Make targets, read from the upstream repositories on 2026-11-13: SOPS MPL-2.0, age BSD-3-Clause, gitleaks MIT, Trivy Apache-2.0, Semgrep **LGPL-2.1**, ShellCheck **GPL-3.0**. They run in CI or on a developer machine and are not distributed or linked into the product.

## Verification (2026-11-13)

- **Method.** For each upstream project the licence was read from the GitHub licence API of its repository (default branch) and, where the API answered NOASSERTION (PostgreSQL, Node.js, goose), from the licence file itself. The Go and npm runtime dependencies come from `make licenses`, which fails on any licence outside the allowed list.
- **Limits.** This is the upstream project's licence today, not a re-read of the exact pinned tag; licences rarely change between releases but this was not diffed. Operating-system packages inside the container images were not listed one by one (base-image decision above).
- **Strong-copyleft tools.** golangci-lint (GPL-3.0), ShellCheck (GPL-3.0) and Semgrep (LGPL-2.1) are used only as build, check or CI tools, run as separate programs, not linked into or distributed with the product.
- **Not verifiable by a tool.** The copyright status of the AI-generated brand assets (logo, symbol, icons) stays an owner decision, closed on 2026-11-13.

## Original-work statement and regenerable inventory

- Original-work statement (FR and EN, confirmed by the owner on 2026-11-13): `docs/research/REFERENCES.md`, section "Déclaration d'originalité".
- AI use and provenance: `AI_USAGE.md`.
- Regenerable inventory: `make licenses` writes `reports/licenses/` (git-ignored).

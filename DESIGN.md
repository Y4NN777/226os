# Tiseo — Design System & Frontend Experience Specification

**Status:** Approved direction; implementation subject to validation gates  
**Version:** 1.2 · 19 December 2026
**Owner:** Y4NN777 · Tiseo  
**Applies to:** `src/web`, shared UI packages, documentation and agent-authored UI  
**Related:** `docs/PRD.md`, `docs/SPEC.md`, `docs/architecture/ARCHITECTURE.md`, `docs/DEV.md`, `docs/TEST.md`, `docs/RULES.md`, `AGENTS.md`

> **Decision record.** The team selected the **Graphite & Lime** direction shown in the Tiseo dashboard exploration and chose **Meta Astryx** as the primary UI design system for **React 19 + TypeScript + Vite**. This document is the implementation contract, not a request to recreate the mockup pixel by pixel. Further visual polish must follow this system and explicit review. The illustrated dashboard, its people, numbers, imagery and events are illustrative—not shipped data or approved brand assets.

> **Change note 1.1.** The public landing is now the visual reference for the signed-in product. Its self-hosted Geist family, spacing, layout, shape, elevation and motion scales are shared application foundations; page-by-page adoption is separate work.

> **Change note 1.2.** This document now describes the interface as built: the Tiseo mark, woven thumbnails and covers, content pills, cards or list, Djéli, the file explorer, and the layer of a page.

## 1. Product context and design intent

Tiseo connects African developers through technical questions, shared knowledge, African APIs and tools, open-source projects, collaboration, communities, mentorship, careers, multilingual access, and context-aware assistance. The interface must make these experiences feel like one product, not nine unrelated applications.

**Design attributes:** capable, clear, welcoming, technically credible, contemporary, purposeful.  
**Avoid:** generic admin-template aesthetics, dense decorative graphics, culture-as-decoration, neon overload, exaggerated shadows, fake activity, inaccessible brand-colored text, and layouts that collapse on mobile.  
**Forbidden:** decorative bars and edges: a coloured line on the side, top or bottom of a card, button, quote or notice, a patterned strip, an underline that marks the current tab. Colour lives in a whole surface, a pill or a real logo. A line is only used to separate rows or to outline a field.

The name **Tiseo** belongs to no country, so that nobody feels left out; the domain is `tiseo.tech` (the former `226os.tech` stays and will redirect). Tiseo serves developers across Africa and beyond. Design and copy must not imply that one country represents the continent. The interface is **French/English**, responsive, keyboard-usable, and mindful of low-bandwidth users from day one.

### Experience principles

1. **Tasks before decoration.** Solving a question, finding a relevant API, contributing to a project and contacting another developer are the primary journeys.
2. **Knowledge stays readable.** Code, long-form answers, metadata, documentation and search results take precedence over dashboard ornaments.
3. **Connection across domains.** Surface meaningful links between a question, an API, a project and its contributors.
4. **Progressive disclosure.** Advanced options should not obscure core tasks.
5. **Accessible by default.** Semantic controls, contrast, focus, touch targets and reduced motion are mandatory.
6. **Performance is a product feature.** No heavy media or animation is necessary for core flows.
7. **Honest UI.** Do not manufacture metrics, endorsements, events, contributions, AI answers or content availability.

### The mark

- A **T woven from four bands**, each one over and then under the others. `BrandMark` in `src/web/src/components/Brand.tsx` draws it: the bar takes the text colour and the two greens come from the theme, so it follows light, dark and night surfaces.
- `BrandLogo` is the mark followed by the name as text; `Brand` links it to the home. The mark is decorative and hidden from assistive technology: the name is the text.
- Files for use outside the site are in `docs/brand/`: `tiseo-mark.svg`, `tiseo-logo.png`, their `-white` versions for a dark surface, and `tiseo-social-preview.png`. Do not redraw, recolour or stretch them.

## 2. Approved color direction — Graphite & Lime

The following are **Tiseo brand foundation colors**. Semantic CSS tokens are the actual API for application components.

| Role | Token | Hex | Use |
| --- | --- | --- | --- |
| Graphite | `brand.graphite` | `#1D2420` | Primary text, dark ink and technical tone |
| Deep green | `brand.forest` | `#2B440E` | Promotional surfaces, dark-green hero treatments |
| Primary green | `brand.primary` | `#4D721D` | Primary actions, navigation selection, interactive emphasis |
| Lime accent | `brand.lime` | `#BDE874` | Limited dark-surface highlights, not body text on white |
| Warm orange | `brand.orange` | `#C67C35` | Secondary highlights, occasional labels and illustrations |
| Warm paper | `brand.canvas` | `#F6F7F4` | Light application background |
| White | `brand.white` | `#FFFFFF` | Cards and high-contrast content surfaces |
| Night canvas | `--color-night-canvas` | `#0B0F0C` | Landing header, hero, closing band and footer; exceptional immersive app surfaces |
| Night text | `--color-night-text` | `#F4F7EF` | Primary text on the night canvas |
| Night secondary text | `--color-night-text-secondary` | `#C1CCB9` | Supporting text on the night canvas |
| Night lime | `--color-night-accent` | `#BDE874` | Actions and restrained highlights on the night canvas |
| Night lime highlight | `--color-night-accent-strong` | `#D9F5A8` | Hover and graphical highlights on the night canvas |
| On night lime | `--color-night-on-accent` | `#16220E` | Text and icons on night-lime actions |
| Night focus | `--color-night-focus` | `#9CC4FF` | Keyboard focus indicator on night surfaces |
| Night line | `--color-night-line` | `rgb(244 247 239 / 0.4)` | Control outlines on night surfaces |
| Night hairline | `--color-night-hairline` | `rgb(244 247 239 / 0.12)` | Quiet separators on night surfaces |

**Contrast observations, not full certification:** `#4D721D` against white is approximately **5.61:1** (acceptable for normal text); `#C67C35` against white is **3.31:1**, so orange must **not** be used for ordinary white-text buttons. Use graphite-on-orange, or an approved darker orange for white text. Every actual pairing and state must still be measured automatically.

### 2.1 Semantic tokens — reference design values

These are **Tiseo target values** to map onto Astryx token slots. They are not a claim that the names below are built-in Astryx variables. Do not replace Astryx internal token definitions or introduce two competing systems.

| Semantic role | Light mode | Dark mode | Notes |
| --- | --- | --- | --- |
| App background | `#F6F7F4` | `#111710` | Quiet canvas |
| Primary surface | `#FFFFFF` | `#1B241A` | Cards, panels and dialogs |
| Raised surface | `#FFFFFF` | `#243021` | Menus and elevated surfaces |
| Subtle surface | `#EDF2E7` | `#2C3926` | Selected backgrounds and tags |
| Primary text | `#1D2420` | `#F4F7EF` | Body and headings |
| Secondary text | `#576454` | `#C1CCB9` | Metadata and secondary copy |
| Border | `#DCE3D6` | `#43503C` | Containers and dividers |
| Brand action | `#4D721D` | `#BDE874` | Action foreground/background only in contrast-safe pairings |
| On brand action | `#FFFFFF` | `#16220E` | Paired with brand action |
| Secondary accent | `#C67C35` | `#E6AA66` | Use sparingly; test text contrast |
| On secondary accent | `#1D2420` | `#1D2420` | Never default to white |
| Focus indicator | `#275DCA` | `#9CC4FF` | Visibly distinct from brand green |
| Success | `#28683F` | `#8CDEA0` | Status, not a second primary brand |
| Warning | `#8A540D` | `#F3C46F` | Status plus icon/text |
| Error | `#B42318` | `#FFB0A8` | Error, not orange brand accent |

**Dark mode** is an approved design requirement, but the exact dark token set is a **proposed implementation baseline** until contrast, component and usability checks pass. The selected brand direction itself is final; refinements to semantic values are allowed only with documented evidence and design review.

### 2.2 Color usage rules

- Main primary action: solid green; one dominant CTA per region.
- Orange: complementary emphasis, never a substitute for warning or error.
- Lime: never used as ordinary text against the light canvas; reserve for highlights on deep green / dark surfaces where contrast is proven.
- White / neutral surfaces should remain predominant. Do not fill every card with colored backgrounds.
- Focus ring must be evident for keyboard users even on green buttons.
- Never rely on green/orange alone to indicate state; include label, icon or shape.
- Gradients are optional and restricted to limited promotional or onboarding areas—not data tables, code samples or forms.
- Code blocks use the night canvas in light and dark mode, with the syntax colors of `codeColors` (`src/web/src/theme/tiseoTheme.ts`), each at 4.5:1 or more.
- The night canvas belongs to the public header, hero, closing band and footer. In the signed-in app it is reserved for an intentional immersive region, not ordinary cards, forms, tables or every page header.
- Night surfaces use the dedicated night text, line, focus and accent tokens. They do not depend on the visitor's light/dark preference; the sections between them continue to use semantic Astryx theme tokens.
- Never infer country identity solely from color or flags.

## 3. Official component framework: Meta Astryx

**Decision:** Astryx is the **primary** accessible component foundation. Do not scaffold a parallel shadcn/ui library or recreate Astryx components unless a documented capability gap is demonstrated. This supersedes the previous unresolved Astryx-vs-shadcn comparison. Keep Tailwind only for layout and site-specific styling when useful, not as a second component system.

**Compatibility:** React **19+**, Vite, TypeScript. Use precompiled Astryx CSS first; **no dedicated StyleX compiler or Vite plugin is required** for this consumer path. Astryx itself is built using StyleX; that does not require Tiseo to compile all its component source. Astryx is MIT-licensed; the final dependency inventory and transitive licenses must still pass the CADEV policy checks.

### 3.1 Installation and implementation contract

```bash
# Run within src/web (or via workspace tooling).
pnpm add @astryxdesign/core @stylexjs/stylex
pnpm add -D @astryxdesign/cli
```

`@astryxdesign/theme-neutral` is not used: it brings a remote font that conflicts with the system-fonts rule (see `docs/quality/ASTRYX_REPORT.md`). Pin: see `src/web/package.json` and ADR-0007. Use a **pinned, reviewed** release recorded in the lockfile. Verify the specific component API with its installed CLI before generating code, because Astryx is currently in beta and APIs may change.

```css
/* src/web/src/styles/index.css — conceptual import order */
@import '@astryxdesign/core/reset.css';
@import '@astryxdesign/core/astryx.css';
/* Then the Tiseo theme (src/web/src/theme) and app styles. */
```

For a Tailwind integration, follow **Astryx's official cascade-layer order** and use its optional `tailwind-theme.css` token bridge. Never guess the order: the upstream docs demonstrate that a wrong cascade can silently override components. The Astryx `Theme` provider should wrap the application once, using a Tiseo theme created with the supported `defineTheme()` API and an explicit light/dark/system mode strategy.

**Theme authoring guidance (illustrative; verify against installed release):**

```tsx
import {defineTheme} from '@astryxdesign/core/theme';

export const tiseoTheme = defineTheme({
  name: 'tiseo',
  tokens: {
    '--color-accent': ['#4D721D', '#BDE874'],
    '--color-background-surface': ['#FFFFFF', '#1B241A'],
    '--color-text-primary': ['#1D2420', '#F4F7EF'],
  },
});
```

The tokens above illustrate how to map an approved palette; **confirm token support and the generated output** using `astryx docs theme` and `astryx docs tokens` from the pinned release. Compile a production static theme when supported using `astryx theme build`. Do not paste guessed component props or fabricate component names.

### 3.2 Agent-first Astryx workflow

Before an agent authors a UI component:

1. Read this file plus the relevant requirement in `docs/SPEC.md` and the existing UI patterns.
2. Inspect the **installed** Astryx CLI documentation: `pnpm exec astryx component --detail brief` (or `--list`), `pnpm exec astryx docs tokens`, `pnpm exec astryx docs theme`, and a targeted `pnpm exec astryx component <ComponentName>`.
3. Prefer verified Astryx primitives and compositions; use typed, composable props and CSS variable overrides.
4. Build reusable **Tiseo product components** out of Astryx primitives instead of patching vendor code.
5. If an Astryx component is missing or deficient, record the gap, evaluation and outcome before a custom accessible component is approved. `swizzle` is an exceptional escape hatch that brings ongoing maintenance and attribution responsibilities.
6. Add interaction, keyboard and visual tests; do not call a component complete because it renders.
7. Keep version-specific examples synchronized with the installed lockfile.

Useful upstream commands (verify current syntax against the installed CLI): `astryx component`, `astryx docs`, `astryx init`, `astryx theme build`, `astryx gap-report`, `astryx upgrade`.

## 4. Product foundations

### Typography

- **Product:** self-hosted variable Geist (`/fonts/Geist-Variable.woff2`) through `--font-product`, used by body and heading Astryx slots across the landing and signed-in app.
- **Fallback:** metric-adjusted local Arial (`Geist Fallback`), then `system-ui`, `-apple-system`, `Segoe UI`, `Roboto`, sans-serif. `font-display: swap` keeps text available during font loading.
- **Code:** system monospace, e.g. `ui-monospace`, `SFMono-Regular`, `Consolas`, `Liberation Mono`, monospace.
- No remote font download is used. Any replacement font needs licensing, glyph coverage, bandwidth, fallback-metric and accessibility review.
- Body: 16px baseline, 1.5–1.6 line-height; secondary UI text 14px minimum where practical. Use 12px only for ancillary captions that remain readable.
- Indicative type scale: 12 / 14 / 16 / 20 / 24 / 32 / 40; use semantic headings and meaningful hierarchy. Do not use all-caps on long text.

### Spacing, sizing and shape

- Shared spacing steps are **4, 8, 12, 16, 24, 32, 48, 64, 96 and 128px** (`--sp-1` through `--sp-10`). Pages compose these tokens instead of adding local spacing scales.
- Shape roles: **20px** cards and tiles (`--radius-card` / Astryx `--radius-container`), **13px** inputs and selectors (`--radius-field`), **28px** media and large visual frames (`--radius-media` / Astryx `--radius-page`), and **fully rounded** buttons, link-buttons and segmented controls (`--radius-button` / Astryx `--radius-full`). Portraits remain circles.
- Elevation is sparse. Ordinary content uses spacing and surface contrast; borders remain for inputs and tables. `--elevation-raised` is for overlays or media that must separate from a surface, and `--elevation-night-header` is for the scrolled night header.
- Interactive targets: aim for 44 × 44px where feasible on touch devices; never below WCAG 2.2's minimum target requirements without an applicable exception.
- Control heights come from `--control-sm`, `--control-md` and `--control-lg` (`src/web/src/styles/tokens.css`): 34, 40 and 46px with a mouse from 1024px; 36, 44 and 52px below 1024px or with a coarse pointer. Text inputs and selectors use the medium height. Segmented controls use the same overall height, with fully rounded tracks and items.
- A field shows hover and focus by a darker outline only: no ring, halo, movement or size change. `prefers-contrast: more` uses the focus colour. Error, warning and success keep their own outline. Buttons and links keep the focus ring.
- Content widths: generous for dashboards, constrained for reading and discussion detail pages; max reading line length ~70–85 characters.
- Layering: app shell < sticky navigation < menus < dialogs < notifications; avoid arbitrary `z-index` values. `.shell-page` (`styles/shell.css`) sets `isolation: isolate`: whatever a page stacks stays inside its own layer, under the bars. A page never raises a `z-index` to come above the shell.

### Motion

- Shared easing curves are `--ease-reveal` (`cubic-bezier(0.16, 1, 0.3, 1)`), `--ease-float` (`cubic-bezier(0.45, 0, 0.55, 1)`) and `--ease-draw` (`cubic-bezier(0.65, 0, 0.35, 1)`).
- Shared durations are 175ms for direct feedback, 300ms for surface changes, 450ms for exits, 700/800ms for reveal opacity/transform, 900ms for entrances, 1400ms for long entrances or line drawing, and 2800ms for sparse ambient loops.
- Page reveals and decorative sequences may animate only `transform`, `opacity` and SVG `stroke-dashoffset`. Direct interaction feedback may transition color or background color; it must remain short and must not be the only state cue. Do not animate layout, dimensions or scroll position continuously.
- Motion is progressive enhancement. Under `prefers-reduced-motion: reduce`, reveals render in their final state, ambient loops stop, press scaling stops and programmatic section scrolling is not smooth. Off-screen landing loops pause.

### Woven thumbnails and covers

- A content has a picture without an image file: a cloth woven in SVG from its title and its subjects (`features/landing/weave.tsx`). The same title always gives the same cloth; the families of its tags give the colours.
- `Thumbnail` (84 × 63px in a row, 60 × 60px on a phone, the top of a card in the card view) has a white medallion with the official logo of the first technology, or the sign of the kind of content. `Illustration` is the large version, on a card or as a banner; its medallion always has the sign of the kind. Both are decorative: the row says all of it in words.
- The author may choose the cover of a project, an article or a setup (`CoverField`): six cloths at a time, twelve colours, « D’autres tissus » and « Par défaut », with the preview. The choice replaces the cloth, never the medallion.
- Only official technology logos, never an invented one.

### Content pills

- `ContentPill` says what an item is with the same word, icon and colour pair on every page: question, answer, announcement, discussion, need, message, article, listing, project, and the three kinds of article, Comprendre, Mettre en œuvre and Expérimenter. The word carries the meaning, not the colour.
- Green is for needs, answers and « Mettre en œuvre »; red is kept for danger.

### Djéli

- Djéli is the face of the agent (`components/Djeli.tsx`), a woven head with a headband: `normal`, `thinking` while it searches, `doubt` when it has no source. The `mini` form has one colour and follows the text.
- Its colours belong to the drawing, not to the theme. No other sign, sparkle included, stands for the assistant.
- The round button that opens its panel moves away from a control it would cover, and the focus goes back to it when the panel closes. All of its motion stops with `prefers-reduced-motion`.

### Iconography and illustrations

- Use a coherent icon family via Astryx-supported patterns (Lucide-style icons are acceptable). Consistent stroke and optical sizing.
- No AI-generated or decorative images are required for implementation. The previous mockup's African-map hero and illustrations are **optional references only**, not mandated assets.
- SVG and CSS should cover most decorative needs. Avoid enormous hero images, stock photos and culturally reductive symbolism.
- All meaningful images need alt text; purely decorative images need empty alt text and must not distract screen readers.

## 5. Layout and responsive behavior

### Navigation model

- The public landing header and the signed-in app header are two compositions of the same foundations: Geist, Graphite & Lime, shared gutters, target sizes, full-radius actions and restrained motion. The public header stays night and anchor-led; the app header keeps search, account and task navigation and follows the active app theme.
- One flat list of areas, in this order: Accueil, Projets, Résoudre, Découvrir, Apprendre, Connect (`src/web/src/app/navigation.ts`). The phone bottom bar shows the first four, then « Plus ».
- Desktop: stable left navigation plus global search; top-right account controls and an intentional creation action.
- Tablet: compact or collapsible rail; search remains accessible.
- Mobile: one-row app header with logo, an accessible expandable search trigger and the account action or member menu; secondary preferences live in the existing navigation drawer.
- Group pages by user intent, not internal backend module names.
- Unimplemented areas must be clearly labeled as planned/preview or hidden. No dead navigation or fake buttons.

### Page frame and rhythm

- Primary page content uses `--content-max: 1200px`, centered in the available shell area. Reading surfaces may use a narrower measure.
- Horizontal gutters use `--page-gutter`: 24px below 768px, 32px from 768px and 48px from 1280px. A component may use a smaller token only when the viewport cannot accommodate the standard gutter without harming the task.
- Major landing-like sections use one `--section-y` rhythm: 64px below 768px, 96px from 768px and 128px from 1280px. Signed-in pages use the same spacing scale but do not need to imitate a marketing section sequence.
- Shell navigation, page content and full-width app regions align to the same 1200px content frame where the shell layout permits it. Full-bleed color or media does not move its inner content off that grid.

### Product surfaces

| Surface | Required pattern | Avoid |
| --- | --- | --- |
| Dashboard / Explore | Relevant feed, active projects, recent solutions, meaningful next actions | Arbitrary counters, repeated promo boxes |
| Solve | Search and filters → question → answer/code → accepted resolution | Tiny code typography, overflow traps |
| Discover / API Hub | Country/service/technology filters → resource detail with sources and supported regions | Unverified provider claims |
| Build / Open Source | Project listing → detail → contribution needs → application/interest | Project cards with no concrete next step |
| Profile / Community | Skills, contributions, country, visible privacy settings | Reputation without a defined meaning |
| Mentorship / Careers | Opportunity criteria and honest availability | Fictional jobs, mentors or matching |
| Intelligence | Source-linked assistance and transparent limitations | Unattributed claims, invented answers |

### Lists, filters and files

- **Cards or list.** Projets, Résoudre, Découvrir, Apprendre and Connect offer `ViewToggle`, two buttons with `aria-pressed`. The default is cards for Projets and Connect, a list for the texts; each page remembers the choice in the browser (`useListView`).
- **Keep the list on screen.** While the next filter loads, the current list stays (`placeholderData: keepPreviousData`). A change of filter never empties the page or makes it jump.
- **File explorer** of a setup (`features/setups/FilesExplorer.tsx`): a tree grouped by kind, with counts and groups that fold, beside one open file, stacked on a phone. The address holds the open file, so a link and the back button work. Markdown reads as a page, without HTML, scripts or images; the plain text, a copy, the download of one file or of all in a zip are one action away.

### Responsive checkpoints

Test at **360px**, **768px**, **1024px**, **1440px**, and at 200% browser zoom. No unintended horizontal document scrolling; code blocks may horizontally scroll within their own labeled region. Dialogs, tables and menus must remain usable at 360px.

## 6. Interaction, content and accessibility

Each actionable component must consider: **default, hover, focus-visible, active, disabled, loading, success, error, empty** (where relevant).

- Use accessible field labels, descriptions, validation summaries and error recovery.
- Favor native semantics; preserve keyboard navigation, escape behavior, dialog focus management and screen-reader announcements.
- Communicate status through text + semantics, not color alone.
- Respect `prefers-reduced-motion`, `prefers-contrast` when feasible, and OS text scaling.
- Do not auto-translate public user content without disclosure; original text remains accessible.
- Language switch must not discard form edits or context.
- Code snippets: readable syntax, copy controls, language label, horizontal scroll where needed, and sanitization for untrusted Markdown.
- User-generated avatars, external logos and links require privacy/security and performance review.
- Localized empty/loading/error states must be authored, not generic placeholders.

**WCAG 2.2 AA targets:** normal text **≥ 4.5:1**, large text **≥ 3:1**, and meaningful non-text UI states **≥ 3:1**. These are **release gates**, not an assertion that the entire design is already compliant.

## 7. Frontend implementation conventions

Approved frontend stack: **React 19 + TypeScript + Vite, TanStack Router, Query and Form, Astryx, Tailwind only where complementary**.

Actual `src/web/src` layout (adapt only through reviewed changes):

```text
src/web/src/
  app/                  # app shell, providers, code-based router (router.tsx)
  api/                  # generated OpenAPI client and typed fetch helpers
  components/           # shared product components (Brand, Thumbnail, ContentPill, ViewToggle, Djeli...)
  features/             # one folder per feature: build, collab, learn, setups, connect, consent...
  i18n/                 # French and English message catalogs and provider
  styles/               # application CSS and Astryx imports
  test/                 # test setup and render helpers
  theme/                # Tiseo theme and ThemeProvider
```

- Prefer Astryx source of truth for component behavior and CSS properties. UI compositions live in app code, not in a private fork of Astryx.
- Product components are domain-agnostic only when reused meaningfully; avoid abstraction solely for aesthetic consistency.
- Use TanStack Router for navigation, TanStack Query for server state and TanStack Form for forms; do not independently invent parallel state-management layers.
- Never bypass established API contracts for convenience.
- No arbitrary per-component hex colors; use semantic Tiseo theme mappings. Local visualization colors require deliberate exceptions.
- Avoid ad hoc `!important`, inline spacing hacks and copying identical markup across pages.
- Build dark mode from the same semantic system, not a parallel stylesheet maintained by hand.

## 8. Quality gates and measurable acceptance

A design/UX pull request is eligible for review only when:

- [ ] The UI satisfies an identified PRD/SPEC requirement and shows a usable user journey.
- [ ] Existing Astryx components were evaluated before custom primitives were added.
- [ ] No unauthorized change to shared palette, token roles, Astryx dependency or global layout foundations occurred.
- [ ] Light and dark variants render correctly; no contrast violations in mandatory user journeys.
- [ ] Keyboard-only navigation, screen-reader labeling, focus and responsive behavior were verified.
- [ ] French and English strings are present and layout is checked for text expansion.
- [ ] Loading, empty, success and error states are tested as relevant.
- [ ] Automated component/accessibility checks and a human review of representative flows are recorded.
- [ ] Frontend coverage **exceeds 70%** under `docs/TEST.md` (including approved metric definitions) and no critical flow is untested.
- [ ] No critical or high vulnerabilities, unsafe content rendering or exposed secrets remain.
- [ ] Measured page weight, LCP/INP/CLS and relevant API latency conform to **approved** budgets; do not fabricate measurements or silently invent thresholds.
- [ ] Existing approved visual baselines, if available, are reviewed for regressions.

Quality gates must run through the documented `make` targets and GitHub Actions as defined in `docs/TEST.md` and `docs/SHIP.md`. Evidence includes command, environment, exit status, coverage/a11y reports and screenshots only when needed for review. Agents may propose exceptions but cannot approve their own.

## 9. Governance and change control

| Decision | Status | Scope |
| --- | --- | --- |
| DES-01 Graphite & Lime brand direction | **Approved** | Palette family and visual character |
| DES-02 Meta Astryx as primary component system | **Approved direction**; verification gaps in `docs/quality/ASTRYX_REPORT.md` | React/Vite UI foundations |
| DES-03 Detailed light semantic palette | **Baseline; validate in implementation** | Contrast and component-state refinements |
| DES-04 Detailed dark semantic palette | **Proposed baseline; approval after checks** | Contrast and usability |
| DES-05 Self-hosted Geist product typography | **Approved** | Shared landing and app foundation; change via evidence-backed review |
| DES-06 Logo | **In use** since 2026-12-19: the woven T of `docs/brand/`; trademark search still open | No other identity asset |
| DES-08 Woven covers, content pills, Djéli, cards or list | **In use** since 2026-12-19 | One drawing and one word per kind, on every page |
| DES-07 Content and performance budgets | **Pending measured baselines** | TEST/SHIP alignment |

Changes to **approved** brand color roles or the primary component library require a human-approved ADR. Routine fixes for failing accessibility tests may adjust mapped token values with documented before/after evidence and review, without re-opening the entire brand direction.

### Required validation sequence

1. Review official Astryx docs and lock compatible versions.
2. Implement Tiseo theme mapping and minimal UI foundations.
3. Test three representative flows: **Solve question detail**, **Discover API detail**, **Build contribution request** (light and dark, desktop and mobile).
4. Run automated accessibility/contrast and frontend test gates, plus keyboard and mobile manual checks.
5. Record deviations, supported token mappings, measured performance and design decision evidence.
6. Proceed to wider implementation only after the shared components and flows pass review.

## 10. Authoritative references

- Meta Astryx repository, license and project overview: https://github.com/meta/astryx
- Astryx core quick start (React, Vite, CSS import order): https://github.com/meta/astryx/blob/main/packages/core/README.md
- Astryx system architecture and theming: https://github.com/meta/astryx/wiki/System-Architecture
- Astryx distribution and agent-readable docs: https://github.com/meta/astryx/wiki/Distribution
- Astryx API conventions and component patterns: https://github.com/meta/astryx/wiki/API-Conventions
- Astryx docs and component catalog: https://astryx.atmeta.com/
- WCAG 2.2: https://www.w3.org/TR/WCAG22/
- TanStack Router: https://tanstack.com/router/latest

**Agent directive:** This file governs the Tiseo UI. Read it before making frontend changes; implement the selected direction through the installed Astryx version, not by copying the mockup or inventing UI APIs. On conflict, flag the disagreement with file evidence and request a design decision rather than silently changing architecture or product scope.

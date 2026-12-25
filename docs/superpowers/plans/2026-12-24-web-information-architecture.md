# Web Information Architecture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One checked source of truth for the web app's information architecture, and the clear defects fixed.

**Architecture:** Markdown in `apps/web/ia`, loaded through `AGENTS.md`/`CLAUDE.md`. Breadcrumb and title rules move into pure functions in `lib/`, tested against the real route tree.

**Tech Stack:** Next.js 16, React 19, Jest (`lib/*.spec.ts`), Playwright component tests.

**Spec:** `docs/superpowers/specs/2026-12-24-web-information-architecture-design.md`

## Global Constraints

- The working tree holds other people's uncommitted work: change only the lines a task needs, commit nothing.
- `en.json` and `de.json` keep the same keys in the same order.
- No renames of product terms.

## Review Focus

- A crumb on a nested create or edit page opens a page that exists.
- A glossary term key that looks nothing like an id still gets its own name.
- A new route without a tab title or a line in `map.md` fails a test.
- An unknown or lowercase severity still gets a colour.

### Task 1: Breadcrumbs

**Files:** Create `lib/breadcrumbs.ts`, `lib/breadcrumbs.spec.ts`; modify `components/app-header.tsx`.
**Produces:** `isIdSegment(segment: string): boolean`, `isRecordSegment(segments: string[], index: number): boolean`, `crumbTrail(segments: string[]): { index: number; path: string }[]`.

- [ ] Test: for every page under the workspace, each crumb's path is an existing page
- [ ] Test: `settings/ai/providers/new` gives `/settings`, `/settings?tab=ai`, `/settings/ai/providers/new`
- [ ] Implement, use in the header, run `lib/breadcrumbs.spec.ts`

### Task 2: Tab titles

**Files:** Create `lib/route-titles.ts`, `lib/route-titles.spec.ts`; modify `components/document-title-updater.tsx` and the detail pages that announce no name (agent, detector, inquiry, data product, workflow).
**Produces:** `routeTitleKey(path: string): TranslationKey | null`.

- [ ] Test: every workspace page that is not a redirect has a title key that exists in `en.json`
- [ ] Implement, announce the missing record names

### Task 3: Headings, severity colours, unused code

**Files:** `components/page-title.tsx` (`PageHeading`, `record` prop), all page `h1`s; `packages/ui/src/lib/finding-severity.ts` (`findingSeverityColor(severity: string): string`) and its five copies; delete `cases-table.tsx`, `asset-card.tsx`, `source-card.tsx`, `detector-card.tsx`, three unused `nav` keys.

- [ ] Replace, delete, type check

### Task 4: IA docs, AI wiring, guard

**Files:** `apps/web/ia/*.md`, `apps/web/AGENTS.md`, `apps/web/CLAUDE.md`, `packages/ui/AGENTS.md`, root `CLAUDE.md`, `lib/ia-map.spec.ts`.

- [ ] Test: routes, sidebar (order, English and German labels) and settings tabs in `map.md` equal the code; gap ids are unique with a known status
- [ ] Write the docs until it passes

### Task 5: Verify

- [ ] Type check, lint, unit tests, component tests, breadcrumbs in the running app

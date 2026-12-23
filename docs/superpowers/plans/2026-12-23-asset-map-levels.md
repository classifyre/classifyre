# Asset map, one level at a time: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Discover Assets overview with a readable, one-level-at-a-time lineage map.

**Architecture:** The API answers one level (cards, outside neighbours, the rest as counts). The web lays it out with ELK and draws it with React Flow; a side list pages through every asset of the level.

**Tech Stack:** NestJS, Prisma raw SQL, Next.js, @xyflow/react 13, elkjs, jest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-asset-map-levels-design.md`

## Global Constraints

- No new dependency. Flat 4px frames, no offset shadows. All words in `en.json` and `de.json`.
- `SHOW_ALL = 60`, `CARDS = 40`, `DIRECT = 40`, `OUTSIDE_MAX = 12`.
- Commit to `develop`, few commits, never push. Targeted tests only beside the stack.

## Review Focus

- `at` names a place the filter no longer matches: say so and offer the way out.
- A place both feeding and fed by the level: one card, no crash in the layout.
- A lineage cycle: lighting a path ends.
- A picked asset outside the level: ignored, not drawn elsewhere.
- Trackpad momentum after opening a card: must not open or leave another level.

### Task 1: one level from the API

**Files:** `apps/api/src/explore/explore-overview.ts`, `explore-overview.service.ts`, `explore.dto.ts`, `explore.controller.ts`; tests beside them; regenerate `openapi.json` and `packages/api-client`.

**Produces:** `resolveLevel(at, groups)` → `{ at, shows: 'source'|'schema'|'asset', scope, trail }`; `chooseGroups(nodes)` → `{ cards, rest }`; `foldOutside(nodes, edges)`; response `{ total, ranked, at, shows, trail, level, nodes, rest, more, edges }`, node fields plus `outside`, `upstream`, `downstream`.

- [ ] Failing tests: single source skipped; only-"no schema" skipped; ≤ 40 assets shown directly; unknown place gives an empty level; 61 groups give 40 cards and 21 in `rest`; 13+ outside places fold into one with summed edges; an edge with neither end in the level is dropped.
- [ ] Implement; counts from one joined query. `cd apps/api && bun test -- explore-overview` passes.
- [ ] Time every level of `firmenbuch-austria`, `scale-lab`, `data-products` on the stack.

### Task 2: layout

**Files:** create `apps/web/lib/asset-map.ts`, `asset-map.spec.ts`; `runElk` exported from `case-board/hooks/elk-layout.ts`.

**Produces:** `layoutMap(level, run): Promise<MapLayout>`, `pathOf(key, edges): Set<string>`.

- [ ] Failing tests (real elkjs): no two cards overlap; arrows run left to right; outside feeders left, consumers right, both-way placed once; unlinked under the flow; `pathOf` ends on a cycle and does not take siblings.
- [ ] Implement; tests pass.

### Task 3: canvas, list, page

**Files:** create `components/discover/asset-map.tsx`, `asset-map-nodes.tsx`, `level-list.tsx`, `map-trail.tsx`; modify `use-overview.ts`, `explore-assets-view.tsx`, `assets-table.tsx` (`filtersOnly`), `asset-tab-cards.tsx` (`compact`), assets `page.tsx`, `url-filters.ts`, `use-full-bleed-height.ts`, `explore-workspace.tsx`, `explore-canvas.tsx` (`onZoomedOut`), both i18n files. Delete `overview-map.tsx`, `discover-layout.ts` and its spec, and the list props only they used.

- [ ] Component test for map and list (enter, pick, trail, more).
- [ ] Implement; typecheck, lint, i18n and unit tests pass.

### Task 4: prove it

- [ ] Drive six workspaces in a browser on the stack: screenshots light/dark, zoom in/out, click, search, Back, close-up; smoke tests that touch the page.
- [ ] Docs (`explore.mdx`, `in-the-app.mdx`), changelog fragment, commit.

# Data Products UX Implementation Plan

> **For agentic workers:** execute task by task (superpowers:executing-plans). Steps use `- [ ]`.

**Goal:** Make Data Products look and work like the rest of the app, without changing what they do.

**Architecture:** An output port lives inside its product (`/data-products/<id>?tab=ports&port=<name>&view=<sub-tab>`); its asset page redirects there. Creating is a full page with the source stepper. Suggestions are a pure ranking over tables the person can already see. Link suggestions are built into the shared canvas.

**Tech Stack:** Next.js 16, React 19, NestJS, Prisma, `@xyflow/react`, zod, jest, Playwright CT.

**Spec:** `docs/superpowers/specs/2026-12-17-data-products-ux-design.md`

**Status (2026-12-17):** all seven tasks are built. See the changelog fragments and tests; nothing is committed yet.

## Global Constraints

- Reuse existing components; flat 4px frames, no offset shadows, square canvas nodes, toolbar rows like the assets filter bar.
- All text in `en.json` and `de.json`; `bun run test:i18n` passes.
- Never name a table or column the person cannot see, including in suggestions and reasons.
- After DTO changes: `bun run --cwd apps/api openapi:generate`, then `bun run --cwd packages/api-client codegen`.
- A `changelog.d/` fragment and the docs change with the UI.

## Review Focus

- Port asset opened by someone who cannot load the product: keep the plain asset page, no redirect loop.
- `?port=` naming a removed or renamed port: select the first port, no blank page.
- Draft-only port (no `backingAssetId`): show Definition and "Open builder", no Data sub-tab.
- Embeddings off: suggestions still come from words, foreign keys and lineage.
- Dismissed link whose table was removed and added again: suggest it again (table ids are new).

## Facts found while planning

- `GET audit-events?resource=` takes one value (`resources: { has }` in `audit-trail.service.ts:216`). Product events carry `data_product:<id>`. Per the comment in `audit-resources.ts`, input reads made through a port carry `data_product:` and `output_port:`; a read of the port itself is an `asset:<backingAssetId>` event. So product activity needs several resources at once.
- `create()` writes product and first port in one transaction, so a failed port cannot leave an empty product. Audience grants run *after* it (`grantGroupInternal`): if one fails, the product stays and a retry hits "slug already exists". Possible cause of the 0-port drafts in `data-products-test`; not confirmed.
- `VisualQuerySpecSchema` drops unknown keys, and `portDraft()` parses with it, so dismissed links need a schema field to survive saving.
- `QueryAssetTab` already has the wanted sub-tabs, but loads its own catalog table and shows access controls.
- The CT config replaces `@/components/stepper-nav` with a mock (`tests/component-mocks/stepper-nav.mock.tsx`).
- `AiClientService` is provided in `app.module.ts`, not exported by a module `data-products` imports.

## Task 1: Product activity over all ports

**Files:** `apps/api/src/identity/{audit.controller,audit-trail.service}.ts`, `apps/web/components/audit-history.tsx`, specs beside them.
**Produces:** `resource` accepts a comma-separated list, matched with `hasSome`; `AuditFilter.resource?: string | string[]`.

- [ ] Test: `resource=data_product:p1,asset:a1` returns events having either; one value behaves as before.
- [ ] Implement, then run both specs.

## Task 2: Product page

**Files:** create `apps/web/components/data-products/{product-canvas,output-port-view,product-access-tab,product-activity-tab}.tsx`; modify `data-product-detail.tsx`, `assets/[id]/page.tsx`, `query-asset-tab.tsx`.
**Produces:**
- `ProductCanvas({ product, onOpenPort })`: inputs, product, output ports, left to right; consent status on input nodes, health on ports.
- `OutputPortView({ product, port, view, onViewChange })`: sub-tabs `data | overview | definition | governance | connections` inside `WorkbenchObjectShell`, no access or exposure controls.
- `portPath(product, port, view?)` in `lib/data-products.ts`; `portViewForAssetTab(tab)` maps asset tabs to sub-tabs.
- Tabs: Overview, Output ports, Access, Activity, Versions. Inputs move to Overview and each port's Governance.

- [ ] Unit tests: `portPath`, `portViewForAssetTab`, unknown port falls back to the first.
- [ ] Component tests: canvas click opens the port; no access button in the port view; draft-only port; access tab lists port-only grants.
- [ ] Extract the Access tab. Port-only grants = asset grants on a `backingAssetId` with no matching product grant; mark with the port and allow removal.
- [ ] Redirect a port's asset page once its product has loaded; otherwise stay.

## Task 3: Input suggestions API

**Files:** create `apps/api/src/data-products/suggest-inputs.ts` and `suggest-inputs.spec.ts`; modify the service, controller and DTOs.
**Produces:**
- `rankInputSuggestions({ candidates, textHits, relations, lineage, picked, limit }): InputSuggestion[]`, with `reasons: { kind: 'text' | 'foreign_key' | 'lineage' | 'key_column'; via?: string }[]`.
- `POST data-products/suggest-inputs { name, description, pickedAssetIds }`.

- [ ] Ranking tests: foreign key to a picked table beats text only; reasons add up; picked tables never return; stable order on ties; empty text with picks still works; a hit outside `candidates` is dropped.
- [ ] Candidates come only from `catalog.catalog()` of the caller; text hits from the hybrid asset search, words only when embeddings are off.
- [ ] Optional AI step reorders and explains returned ids only; unknown ids are discarded, and a failure returns the plain ranking.

## Task 4: Create and edit as a page

**Files:** create `apps/web/components/data-products/create/*`; modify `data-products/new/page.tsx`, storefront, detail, builder, `query/page.tsx`; remove `publish-data-product-sheet.tsx` once unused (keep `productPath`).
**Produces:** `/data-products/new?product=<id>` for adding a port; steps Basics, Suggested data, Design, Access, Review, with `VerticalStepperNav`/`HorizontalStepperNav` and `StickyActionToolbar` as in `sources/new`.

- [ ] Port the assertions of `publish-data-product-sheet.spec.tsx` (slug, domain, consent badge, proposal without team or SQL) to the page.
- [ ] Workbench "Publish" hands SQL or canvas over through `sessionStorage`, not the URL.
- [ ] A failed audience grant opens the created product with the error instead of inviting a retry.

## Task 5: Link suggestions on the canvas

**Files:** `packages/schemas/src/visual-query.ts`, `visual-schema/lib/{spec-reducer,find-links}.ts`, `visual-schema-canvas.tsx`, `visual-schema-workspace.tsx`, `types.ts`, `query-schema-store.ts`, `use-query-schema-adapter.tsx`.
**Produces:** `dismissedLinks?: string[]` in the spec, `linkKey(link)` (same for both directions), adapter `dismissLinks(keys)`.

- [ ] Tests: key ignores direction; dismissed links leave the prompt but count in the badge; removing a table drops its keys; old specs still parse; generated SQL is unchanged by dismissals.
- [ ] Dashed suggested edges, the prompt "These tables look connected. Link them?", and the badge that opens the Relations panel.

## Task 6: List

**Files:** `data-products.service.ts` `list()`, DTOs, `data-product-storefront.tsx`.
**Produces:** summary fields `createdAt`, `usage: { reads, readers, previousReads, daily: number[] }` over 30 days, from `audit_events` by backing asset, in one query for all products.

- [ ] API test: reads of two ports add up, one person on two ports counts once, no reads gives zeros.
- [ ] Remove the health rail and `UsageChartCard`; sort by most used (default), rising, newest, name; same columns in the table view.

## Task 7: Finish

- [ ] Docs, changelog fragment, en/de texts, typecheck, lint, targeted tests.
- [ ] Check live in the dev stack (`http://mac.local:3000`, workspace `data-products-test`) with screenshots.

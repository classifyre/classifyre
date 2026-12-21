# Data Products design-first Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** One flow from proposal to published data product, with owner consent on inputs, current Bitol exports, and no data requests.

**Architecture:** An output port has a live part (backing asset, SQL) and a `draft` JSON part (canvas, SQL, inputs). Consent is one
row per product and input asset; the read-time resolver adds consented assets to the owning group's `data.query` grants for that
product only. The builder page reuses the visual schema workspace and its spec store.

**Tech Stack:** NestJS, Prisma, hand-written SQL migrations, Next.js, zustand, `@xyflow/react`, ajv, yaml.

**Spec:** `docs/superpowers/specs/2026-12-17-data-products-design-first-design.md`

## Global Constraints

- ODPS `v1.1.0`, ODCS `v3.2.0`; every export validates against the vendored official JSON Schema.
- Port type is `live_sql` only. No dbt, Python or materialized engines.
- Consent statuses: `not_required`, `auto_approved`, `pending`, `approved`, `rejected`.
- Lifecycles: `proposed`, `draft`, `active`, `deprecated`, `retired`.
- New strings in both `en.json` and `de.json`. Flat 4px frames, no offset shadows.
- Migrations are idempotent SQL, in new files (the branch's earlier ones may be applied on dev stacks).
- Not committed until the user asks. No full CLI test suite beside the stack.

## Review Focus

1. A table becomes governed after a live port already reads it: the live port keeps working, the next publish asks for consent. (Task 2)
2. The owning group changes after consent: refused unless the new group or the person qualifies for each consented input. (Task 2)
3. A builder without access sees columns but never rows, and hidden columns stay hidden. (Task 2)
4. Two people edit the same draft: the second save gets 409, nothing is overwritten silently. (Task 3)
5. Upgrade with open data requests whose titles collide as slugs or have empty canvases. (Task 1)

---

### Task 1: Data model and migrations
**Files:** `apps/api/prisma/schema.prisma`; create `migrations/20261217100000_data_product_drafts_and_consents`, `20261217100100_remove_data_requests`.
**Produces:** `DataProductInputConsent {dataProductId, assetId, status, reason, basisRole?, basisRef?, requestedBy?, requestedAt, decidedBy?, decidedAt?, note?}` unique on product+asset;
`DataProductOutputPort.backingAssetId?`, `.owningGroupId?`, `.draft?`, `.draftVersion`; `DataProduct.owningGroupId?`; `governed_table` columns dropped; `CaseKind`, `DataRequest*` gone.
- [ ] Write both migrations; convert open requests to `proposed` products with one draft port; existing inputs of governed tables become `approved` / `existing_use`.
- [ ] Apply to a scratch Postgres twice (idempotent) with seeded requests, including colliding titles and an empty spec. Expected: no error, unique slugs.
- [ ] `bunx prisma generate`.

### Task 2: Consent rules, service and read path
**Files:** create `data-product-consent-rules.ts` (+spec), `data-product-consents.service.ts` (+spec); modify `data-product-resolver.ts`, `data-principal.ts`.
**Produces:** `evaluateConsent(input): ConsentEvaluation`; `withConsentedAssets(principal, assetIds): DataPrincipal`;
`DataProductConsentsService.evaluate / request / decide / pendingFor / assertGroupChange`.
- [ ] Tests first: ungoverned, person owner/steward/custodian, group role, upstream product owner/steward/group, pending, kept approval, re-ask after rejection on new save.
- [ ] Resolver tests: consented asset readable without a grant and only for that product; blocked still refuses.

### Task 3: Drafts, proposals, claim, publish
**Files:** `data-products.service.ts`, `.dto.ts`, `.controller.ts`, specs.
**Produces:** `PUT :id/output-ports/:portId/draft {spec, sql, sqlEdited, baseVersion}`, `POST :id/output-ports/:portId/publish`, `POST :id/claim {owningGroupId}`,
`POST :id/input-consents/:assetId/decide {decision, note}`, `GET input-options`, `GET pending-decisions`. `governed_table` removed.
- [ ] Tests first for each, then implement. A stale `baseVersion` returns 409.

### Task 4: Standards
**Files:** vendored schemas, `data-products-odps.ts`, `odcs.ts`, `data-product-bundle.ts`, specs.
**Produces:** `buildOdpsManifest` v1.1.0, `GET :id/bundle` (ZIP), schema validation on import, `validateOdps(doc) / validateOdcs(doc): string[]`.
- [ ] Failing tests that validate real exporter output with ajv, then fix both exporters.

### Task 5: Remove data requests (API)
**Files:** delete `apps/api/src/data-requests/`; clean cases, events, MCP, agents, capabilities; rename `packages/schemas/src/data-request.ts` to `visual-query.ts`.
- [ ] `grep -riE "data.?request"` over `apps packages` returns only history. API typecheck, lint and affected tests pass.
- [ ] Regenerate OpenAPI and the API client.

### Task 6: Builder UI
**Files:** `components/data-products/builder/*`, `app/.../data-products/[id]/build/page.tsx`, `schema-catalog-rail.tsx`, `query-schema-store.ts`, `query-schema-tab.tsx`.
- [ ] Rail groups Catalog / Governed / Data Products with consent badges; SQL tab editable with "rebuild from canvas"; inputs tab; autosave with conflict notice; publish.
- [ ] New product dialog (propose or create), claim, proposal filter.

### Task 7: Consent and connect UI
**Files:** `consuming-data-products-card.tsx`, `output-port-cards.tsx`, dashboard waiting card, `sql-connections/connect-tool-button.tsx`, new `mcp/connect-mcp.tsx`.
- [ ] Approve / reject with reason; one Connect window (SQL, MCP) on sources, assets and products.

### Task 8: Remove data requests (web), docs, release notes
- [ ] Delete pages, components, strings; update docs, marketing mentions, showcase scripts; changelog fragments; DP PRD.

### Task 9: Verify
- [ ] Typecheck, lint, unit and component tests; live run on the dev stack if it is up; screenshots of the builder.

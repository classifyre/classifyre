# 04 · Component Reuse, Enterprise Architecture & Ontology/Glossary Fit

Part of [Feature & Code Review](README.md). Evaluates (1) how well the branch reuses existing frontend and backend components versus building custom/duplicated code, (2) whether placing Ossie's ontology inside Classifyre's Glossary & Entity model fits cleanly or feels too custom, and (3) Enterprise Architecture, C4 model, ADR, and `gaps.md` impact.

---

## 1. Component Reuse Scorecard

### 1.1 Frontend Reuse (`05-web.md §9` Claims vs Reality)

PRD `05-web.md §9` claimed *"About two thirds exist. Really new are the metric editor, Try it and the drawing of business objects."* In practice, several core surfaces were rebuilt standalone rather than extending existing shared components:

| Surface | Planned Reuse (`05-web.md §9`) | Actual Implementation | Verdict |
| --- | --- | --- | --- |
| **Import & Export dialogs** | Extract shared import dialog from glossary | Extracted `components/files/file-import-dialog.tsx` & `file-preview.tsx`, reused cleanly across Glossary, Metrics, Standard Files, and Ossie Export. *(Minor: `ImportOdpsDialog` not migrated yet.)* | **Excellent reuse** |
| **Proposals & AI assistant** | `proposals-panel.tsx`, `useEmbeddedAssistant` | Cleanly reused (+1 line in `proposals-panel.tsx`; reused assistant hooks/UI, aside from the `dockedOnly` Sheet workaround). | **Good reuse** |
| **Metrics tab & Overview card** | `data-product-detail.tsx` tabs | Cleanly wired into `data-product-detail.tsx`. | **Good reuse** |
| **Metrics table & filters** | `data-table-parts.tsx`, `data-table-footer.tsx`, filter bar, `lib/url-filters.ts`, `lib/status-tone.ts` | Partial `data-table-parts.tsx` (no `SortHeadButton`, no `DataTableUpdating`); **`data-table-footer.tsx` omitted**; un-debounced `SearchInput`; raw toggle `Button`; tone maps private in `metric-words.tsx`. | **Partial** |
| **Metric editor** | Drawer + `SqlEditor` + `GlossaryTermsPicker` | Reused `SqlEditor` (with `catalog={null}` so no autocomplete!), `GlossaryTermsPicker`, `ChoiceTiles`, `ConfirmDialog`. **Missed** `GovernanceSteps` / `VerticalStepperNav` / `StepCard` / `StickyActionToolbar` because it was built as a `Sheet`. Duplicated condition builder vs `try-it.tsx`. | **Wrong pattern / Partial** |
| **Try it** | Result table, run status & export of query page + `EChartBox` + `CopyBlock` | Reused `EChartBox`, `CopyBlock`, `ExportMenu`. **Rebuilt** result table (500-row slice) instead of reusing `data-query/results-grid.tsx`; omitted `FeatureOffNotice` and query run status UI. | **Partial / Rebuilt** |
| **Publish metrics** | Reuse `publish-version-dialog.tsx` (`New: –`) | **Duplicated** into 292-line `publish-metrics-dialog.tsx` + second stacked unpublished banner (`UnpublishedMetrics`) on `data-product-detail.tsx:419-453`. | **Duplicated** |
| **Tables & keys canvas** | Reuse `visual-schema-workspace.tsx` ("mode without result") | **Rebuilt standalone** (`tables-canvas.tsx` 235L + `tables-view.tsx` 690L) as a separate `<ReactFlow>` instance reusing only `@workspace/case-board/table`'s `TableCard`, `layeredLayout`, and `SchemaSuggestedEdge`. | **Rebuilt custom** |
| **Glossary Model view** | Reuse `meaning-map.tsx` (toolbar, scheme filter, rail, `layout` URL param) | **Rebuilt parallel view** (`model-view.tsx` 486L + `model-canvas.tsx` 336L + `model-list.tsx` 109L) duplicating `PanelCard`, toolbar, URL sync (raw `history.replaceState`!), custom `ObjectRail`, a 3rd standalone `<ReactFlow>`, and raw `<Table>` skipping `data-table-parts.tsx`. Loses `MeaningMap`'s multi-scheme filter, zoom controls, fullscreen, and legend. | **Rebuilt custom** |
| **Glossary term properties & editor** | Reuse `term-editor-dialog.tsx`, `data-table-parts.tsx` | `term-properties.tsx` skips `data-table-parts.tsx` and hand-rolls `AlertDialog` instead of `ConfirmDialog`; `term-editor-dialog.tsx:266-305` hand-rolls radio tiles instead of `ChoiceTiles`. | **Partial** |
| **Cross-feature coupling** | Clean feature boundaries | `glossary/model/model-words.tsx:8` imports `OptionPicker` from `data-products/metrics/column-picker.tsx` (which hardcodes `dataProducts.metrics.try.nothingToPick`), while `tables-view.tsx:46` imports `useModel` from `glossary/model/model-words.tsx`. | **Inverted dependency** |

### 1.2 Backend Reuse & Modularity

**What was reused well:**
- **`QueryRunService`** (`runMetrics`, `checkMetrics`, `runAndRead`, `readWhenDone`): reuses caps, Arrow streaming, masking, row filters, and audit trail cleanly.
- **`DataProductResolver` & `QueryCatalogService`**: reused for port access and mask resolution.
- **`standards/bitol.ts` & `standards/zip.ts`**: `portableYaml`, `explainSchemaError`, and `zipFiles` reused across ODPS/ODCS and Ossie.
- **`GlossaryImportExportService`, `ProductExportService`, `AssistantService`**: extended in place cleanly.

**Where backend reuse broke down or debt accumulated:**
1. **Giant files & G-01 violation:**
   - `data-products.service.ts` grew from 8,544 → **9,093 lines** (+549L), directly against `docs/architecture/gaps.md` G-01 (*"Split the three largest files when they are next changed"*).
   - New monoliths created: `product-semantics.service.ts` (**1,711L**), `product-semantics.ts` (**1,208L**), `product-ossie-import.ts` (**969L**), `product-semantics.dto.ts` (**955L**, 47 DTO classes), `apps/cli/src/query/semantic/model.py` (**716L**).
2. **3-way metric type & constant duplication:** Metric aggregations, formats, filter ops, and calculation shapes are hand-duplicated across `apps/api/src/data-products/product-semantics.ts`, `apps/web/lib/product-metrics.ts`, and `packages/schemas/src/assistant.ts`, compounded by untyped `Record<string, unknown>` DTO fields (`SemanticsDraftDto.semantics`).
3. **Hand-rolled SQL tokenization & parsing in TypeScript:** `ossie.ts:154` (`SQL_PARTS`, `mapNames`) and `product-ossie-import.ts:214-345` (`simpleCalculation` recursive-descent parser) duplicate SQL parsing in TypeScript while the CLI already ships `sqlglot`.
4. **Dual TS/Python masking logic:** `survives` + `isTextLike` + `openPort` (TS) mirror `_allowed` + `is_text` + `Access.of` (Python). While necessary to avoid spawning a DuckDB job per metric on list load, the type-classification rules (`PLAIN` regex vs `Column.family`) already drifted.
5. **Duplicated micro-helpers & assistant loop:** `isObject`, `sameSet`, `spoken`/`spelledOut`/`metricName`, and `checkMetrics` vs `checkWorkflow` in `assistant.service.ts:445-605`.
6. **Raw SQL bypassing `data-products`:** `apps/api/src/glossary/glossary-model.store.ts:95-123` queries `data_products` and `data_product_versions` tables directly instead of calling a service in `data-products`.

---

## 2. Entity, Glossary & Ontology: Conceptual & Technical Fit

This is the single most important domain-modeling question in the review: **Does putting Apache Ossie's ontology (`EntityType` / `ValueType` / `Relationship` / `Mapping`) inside Classifyre's Glossary & Data Products fit naturally, or is it too custom / forced?**

### 2.1 Conceptual Verdict: Right Strategic Home, Awkward Terminology & Two Technical Split-Brains

**Why putting Business Objects inside the Glossary (Decision O2) IS the right strategic direction:**
- A separate "Ontology Studio" would immediately duplicate **Customer**, **Order**, **Region**, approval workflows, review queues, schemes, aliases, stewards, and multilingual labels across two catalogs.
- Reusing `GlossaryTerm` approval (`DRAFT -> APPROVED -> DEPRECATED`), `GlossaryActivity`, schemes, and the existing review queue delivers 80% of governance for free with zero new sidebar entries.

**However, three real friction points make the current implementation feel half-integrated / overly custom:**

### 2.2 Friction #1 — Four-Way `GlossaryTerm` Taxonomy & "Entity" Collision
Classifyre already had:
- `GlossaryTerm.kind`: `CONCEPT` (business word/class) vs `ENTITY` (real-world instance like *ACME GmbH*, with `anchorUrn`, `attributes`, `INSTANCE_OF`),
- `GlossaryTerm.entityType`: `PERSON | ORGANIZATION | LOCATION | REFERENCE | TERM | OTHER`,
- `apps/api/src/entities/` (`Entity`, `EntityValue`, `EntityMention` for entity resolution).

This branch adds `GlossaryTerm.modelKind: OBJECT | VALUE | null` + `valueBase` + `modelExtras`.
- **Result:** A `GlossaryTerm` now has **four** distinct behavioral shapes (`ENTITY`, `CONCEPT+OBJECT`, `CONCEPT+VALUE`, `CONCEPT+null`) plus orthogonal `entityType`, enforced by scattered `if (term.kind !== 'CONCEPT')` / `if (term.modelKind)` runtime checks across `glossary.service.ts`, `glossary-relations.service.ts`, and `glossary-model.service.ts`.
- **Assessment:** Calling Ossie's `EntityType` a **"Business object"** in the UI is actually smart and avoids confusing users with resolved entities (*ACME GmbH*). The weakness is not the UI word — it is that **Entities (`INSTANCE_OF`) and Business Objects (`modelKind = OBJECT`) don't leverage each other yet** (e.g., an Entity *ACME GmbH* `INSTANCE_OF` Business Object *Customer* could validate/display its `attributes` against *Customer*'s `GlossaryProperty` definitions in the future, and `entityType` vs `modelKind` has no documented invariant).

### 2.3 Friction #2 — Split-Brain #1: `GlossaryRelation` vs `GlossaryProperty`
Classifyre now has **two parallel edge tables** on `GlossaryTerm`:
1. `GlossaryRelation` (`BROADER`, `RELATED`, `PART_OF`, `INSTANCE_OF`, `CUSTOM` with `label`, `status`, `origin`),
2. `GlossaryProperty` (`objectTermId -> valueTermId | baseType`, `reading`, `multiplicity`, `identifies`, `required`, `status`, `origin`).

**Why it feels custom/bolted-on in practice:**
- Inheritance (`extends`) still lives in `GlossaryRelation (type='BROADER')`, while attributes & object-to-object associations live in `GlossaryProperty` — requiring cross-table validation coupling (`broaderProblem` in `glossary-relations.service.ts:60`, `assertModelKind` in `glossary-model.write.ts:171-203`).
- An existing `CUSTOM` relation (*Order line `is ordered by` Customer*) requires a manual conversion flow (`relationId` in `glossary-model.service.ts:292-327`) that deletes the `GlossaryRelation` and creates a `GlossaryProperty`.
- **`SemanticMapService` (`apps/api/src/semantic/map/`) does NOT read `glossaryProperty` at all**, so the Taxonomy/Network map and semantic-map MCP tool are blind to business object relationships!
- `GlossaryProposalsService` had to bolt on a parallel `'PROPERTY'` proposal path (where the missing defense-in-depth `MCP_ACTOR` check occurred).

**Recommendation:** Keep `GlossaryProperty` as its own table (the PRD's argument in `03 §3` is technically sound: scalar properties like `name: text` don't have a target `GlossaryTerm`, and properties carry `identifies`/`multiplicity`/`required`/`baseType` that word-relations do not). **To close the split-brain:**
1. Feed approved `GlossaryProperty` object-to-object edges into `SemanticMapService` so the semantic graph sees them too.
2. Unify `ModelView` back into `MeaningMap` (sharing toolbar, scheme `MultiSelect`, zoom, fullscreen, and rail) instead of maintaining a disconnected 486-line parallel component.
3. Explicitly document the invariant between `GlossaryTerm.kind`, `GlossaryTerm.entityType`, and `GlossaryTerm.modelKind` (and prevent `modelKind` on `ENTITY` via a PostgreSQL `CHECK` constraint: `CHECK (model_kind IS NULL OR kind = 'CONCEPT')` — right now it is only enforced in TypeScript!).

### 2.4 Friction #3 — Split-Brain #2: `AssetColumnAnnotation` vs Unindexed JSONB `holds`
This is the **most custom / brittle** part of the data model:
- Classifyre already has relational `AssetColumnAnnotation` (`assetId`, `columnName`, `businessName`, `description`, `termId`) and `AssetTerm` binding physical columns to glossary terms.
- This branch stores `"this table holds Customer"` mappings (`holds: { termKey, properties: Record<propertyId, columnName> }`) **deep inside unindexed JSONB** (`data_products.semantics`, `semantics_draft`, `data_product_versions.semantics_snapshot`).

**Concrete technical failures caused by JSONB `holds`:**
1. **Broken referential integrity on `propertyId`:** `GlossaryModelService.remove()` (`glossary-model.service.ts:479-490`) checks `assertStaysIdentified()`, **never** checking whether any Data Product's `holds.properties` references that `GlossaryProperty.id`. Deleting a non-identifying property leaves silent dead UUIDs inside `data_products.semantics` JSONB!
2. **String-key fragility on `termKey`:** `holds.termKey` has no FK; `GlossaryModelService.objects()` (`glossary-model.service.ts:144`) has to index every object by all `previousKeys` just to survive term renames.
3. **Raw SQL full-table JSONB scan across component boundaries:** To enforce rule B6 (prevent deleting/downgrading an `OBJECT` term held by a product), `glossary-model.store.ts:95-123` executes unindexed `jsonb_path_exists()` across `data_products.semantics`, `semantics_draft`, and `data_product_versions.semantics_snapshot` — directly from the `glossary` module!
4. **Triple source of truth for column metadata:** A port column's label/description can now come from `AssetColumnAnnotation`, `semantics.tables[].columns[]`, OR `holds -> GlossaryProperty`. Setting `holds` does not sync back to `AssetColumnAnnotation` or `AssetTerm` (only read one-way as a suggestion heuristic in `suggestedHolds()`).

**Recommendation:**
- Keep versioned `semantics_snapshot` JSONB for historical versions (`data_product_versions`), **and** add a lightweight relational index table (e.g. `data_product_port_object_holds(data_product_id, port_id, scope: 'PUBLISHED'|'DRAFT', object_term_id FK, property_id FK, column_name)`) maintained inside the same transaction whenever `semantics` or `semantics_draft` is written:
  - Restores real PostgreSQL FK integrity (`ON DELETE RESTRICT` or fast indexed lookup) for both `object_term_id` and `property_id`!
  - Eliminates `jsonb_path_exists()` full-table scans and `previousKeys` workarounds!
  - Makes `GET /data-products/held-objects` and `productsHolding()` instant indexed queries exposed cleanly through a `data-products` read service (zero raw SQL in `glossary`)!
  - Optionally syncs confirmed `holds` property mappings to `AssetColumnAnnotation` on publish so column-level discovery and lineage benefit automatically.

---

## 3. Enterprise Architecture 11-Question Scorecard (`docs/architecture/README.md`)

| # | Question | Verdict | Rationale |
| --- | --- | --- | --- |
| 1 | **Isolation** | **Mostly Yes (Watch)** | Workspace-scoped Prisma + DuckDB worker per run; watch draft check bursts (42–232 jobs + 30 group evaluations). |
| 2 | **One way to read rows** | **Yes (Fix P0)** | All metric queries & checks run through `QueryRunService` → DuckDB worker (`gate.py`, masks, row filters, audit). Fix `arrivingMasks()` multi-upstream bug (P0). |
| 3 | **Least privilege** | **Mostly Yes (Fix P0)** | Reader masks enforced; hidden columns stripped from exports/API/SQL. Fix MCP `upsert_glossary_term` / `deprecate_glossary_term` on approved business objects (P0). |
| 4 | **Several replicas** | **No** | `ProductSemanticsService.check()` runs via unawaited in-process Promise on one HTTP API pod; concurrent checks race without `check.id` CAS. |
| 5 | **Failure (pod dies halfway)** | **Partial** | Pod restart mid-check leaves `check.status === 'running'` stuck for 15 min (`CHECK_LOST_MS`) with no recovery tick or worker retry. |
| 6 | **Both deployments (K8s & Docker)** | **Yes** | `pyyaml` and `sqlglot` in `lineage` group, baked into `CLI_BAKED_GROUPS` (`Dockerfile:165`) and inherited by `docker/Dockerfile`. |
| 7 | **Closed networks** | **Yes** | JSON Schemas, `$ref` offline map, vendored `_ossie` compiler, and Python wheels all work offline. |
| 8 | **Growth (1k sources, 1M assets, 100 workspaces)** | **No** | `OssieApiService.model(slug)` loads all workspace products; `refusedTo()` runs 30× full catalog/resolver passes; `productsHolding()` runs unindexed JSONB scans; `loadModel()` loads entire workspace ontology on every call. |
| 9 | **Operations (observability & rollback)** | **Partial** | Additive idempotent migrations roll back cleanly and metric queries log in `QueryRun`, but in-process checks have no queue metrics/dead-letter visibility. |
| 10 | **Fewer parts** | **Mixed** | Zero new infrastructure services (good), but introduces parallel `GlossaryProperty` + JSONB `holds` beside `GlossaryRelation` + `AssetColumnAnnotation`. |
| 11 | **Boundaries** | **No** | Adds 3 undocumented cross-component arrows, creates a new bidirectional `governance <-> meaning` cycle, and runs raw SQL over `data_products` inside `glossary-model.store.ts`. |

---

## 4. Required C4 Model, ADR & `gaps.md` Updates

### 4.1 LikeC4 Model (`docs/architecture/model/`)
`node scripts/check-architecture.mjs` currently passes **only because** it checks folder/queue/role inventories and cannot validate dependency arrows (`docs/architecture/README.md:27`). Update:
- **`components.c4`:**
  - Add `ai -> governance` (`AssistantService -> ProductSemanticsService` for metric proposal trial).
  - Add `governance -> meaning` (`DataProducts -> GlossaryModelService` for business object validation/export/holds).
  - **Do NOT add `meaning -> governance` permanently** — instead, fix the boundary breach (remove raw SQL from `glossary-model.store.ts`, move `standards/` out of `governance` into a neutral shared module/package, and pass `heldObjects` via DI/callback).
  - Update component descriptions for `governance` (metrics, Ossie exchange & beta REST API), `meaning` (business objects & properties), and `cliJob.engine` (vendored Ossie metric compiler + mask guard).
- **`context.c4` & `containers.c4`:** Mention external semantic-layer / BI tools reading the beta Ossie REST API (`/ossie/v1/models`).

### 4.2 Proposed ADRs (`docs/adr/` — status `proposed`, for human approval)
Per `docs/adr/README.md` (*"adds a second way to do something that has one"*, *"costly to undo"*):
1. **`ADR-0018` (proposed) — Vendoring Apache Ossie (`ost`) Compiler and Draft Schemas in CLI:** Records why `apache/ossie` is copied via `scripts/update-ossie.sh` (not PyPI, offline requirement, pre-1.0 `0.3.0.dev0` churn), the `OssieDataset.source` string coupling, and exit criteria to switch to a PyPI dependency.
2. **`ADR-0019` (proposed) — Modeling Business Objects Inside Glossary (`GlossaryModelKind` + `GlossaryProperty`) and Product Mappings:** Explicitly weighs extending `GlossaryTerm` + parallel `GlossaryProperty` + relational/JSONB `holds` against a separate ontology store or reusing `GlossaryRelation`/`AssetColumnAnnotation`.
3. **`ADR-0020` (proposed, only if not moved to `pg-boss`) — Draft Check Execution Model:** Better yet, move `ProductSemanticsService.check()` to `pg-boss` so it complies with **ADR-0002** and **ADR-0003** without needing an exception ADR!

### 4.3 `docs/architecture/gaps.md` Updates (Non-Security Items Only)
- **Update `G-01`:** Note `data-products.service.ts` reached 9,093 lines and `product-semantics.service.ts` (1,711L) / `product-semantics.ts` (1,208L) need splitting.
- **Add Gap (if not fixed before merge):** In-process draft check promises (`CHECK_LOST_MS = 15m`) & concurrent `check()` race condition.
- **Add Gap (if not fixed before merge):** Unindexed JSONB `holds` scans + missing FK on `propertyId` deletion + `OssieApiService.model(slug)` full-workspace scan + `refusedTo()` 30× catalog/resolver amplification.
- *(Per `AGENTS.md` & `SECURITY.md`, fix the P0 `arrivingMasks()` leak and MCP R7 bypass directly in code — never log unfixed security findings in public `gaps.md`.)*

# Deep Feature & Code Review — `feat/ossie-metrics` (Apache Ossie Semantic Layer & Business Objects)

> [!CAUTION]
> **Pre-merge review pack (do not merge before resolving P0 items).** Per [SECURITY.md](../../../../SECURITY.md) and [AGENTS.md](../../../../AGENTS.md), resolve the P0 masking and MCP governance findings on this branch before publishing or merging, and do not copy unfixed security findings into public `docs/architecture/gaps.md` or public issues.

| Field | Value |
| --- | --- |
| **Branch** | `feat/ossie-metrics` (`2d5caca67`) |
| **Base (`fixed-point`)** | `origin/develop` (`ffcf8eef096f51786d2bab3d5489e31400ee773d`) |
| **Scope** | 9 commits (Phases 1–9), 553 files changed (+85,003 / -2,444); 356 non-generated files (+67,927 / -2,377) |
| **PRD Reviewed** | [README](../README.md), [01 Metrics](../01-metrics-on-data-products.md), [02 Metric queries](../02-metric-queries.md), [03 Business objects](../03-business-objects.md), [04 Ossie exchange](../04-ossie-exchange.md), [05 Web](../05-web.md) |
| **Upstream Standard** | Apache Ossie (`apache/ossie`, incubating) `0.3.0.dev0` (commit `f04ba81`) + `0.1.1-rc1` |
| **Review Date** | 2026-12-27 |

## Review Documents

| File | Contents |
| --- | --- |
| **this file** | Executive verdict, P0/P1/P2 action plan, architecture & IA impact summary |
| [01 · Code Review: Standards & Spec](01-code-review-standards-and-spec.md) | Two-axis `/code-review` report (`## Standards` and `## Spec`, kept strictly separate) plus file-by-file detailed appendices |
| [02 · UI/UX Critique & Redesign Plan](02-ui-ux-and-redesign.md) | Deep critique & redesign for Drawers → Dedicated Stepper Pages, Metrics Table → Standard Table + Expandable Sub-Row, "Try it" UX research & redesign, and duplicate publish UI cleanup |
| [03 · Apache Ossie Alignment & Feature Soundness](03-apache-ossie-and-soundness.md) | OSI `0.3.0.dev0` & `0.1.1` conformance, compiler & dialect gaps, masking/security edge cases, concurrency & scale audit |
| [04 · Component Reuse, Architecture & Ontology Fit](04-reuse-architecture-and-ontology-fit.md) | Frontend & backend reuse scorecard, Entity/Glossary/Ontology split-brain analysis, 11-question Enterprise Architecture audit, C4/ADR/gaps recommendations |

---

## Executive Verdict

**Overall soundness: Strong architectural vision and impressive execution breadth, but NOT ready to merge as-is.**

### What is genuinely strong
1. **End-to-end governed execution works:** Metric queries compile through vendored Apache Ossie (`ost`) and pass unchanged through `gate.py`, column masks, row filters, and query audit logging (R1, R3, R4). All **66/66** upstream wide-table compliance cases pass with `KNOWN_DIFFERENCES = {}` and SHA-256 verification, and CI runs upstream `validation/validate.py` over exported artifacts.
2. **Offline / air-gapped & dual-deployment discipline:** Official JSON Schemas (2020-12), `$ref` offline mapping, vendored `_ossie` compiler, and Python dependencies (`pyyaml`, `sqlglot`) are bundled cleanly for both Kubernetes and the all-in-one Docker image.
3. **Storage decoupling (R10):** Storing Classifyre's own JSON/relational representation and treating Ossie as an edge serializer/parser insulates the database from `0.3.0.dev0` draft churn.
4. **Shared file import/export primitives:** Extracting `components/files/file-import-dialog.tsx` and `components/files/file-preview.tsx` is a genuinely reusable win shared across Glossary and Data Products.

### Where the branch falls short (why it needs a remediation pass)
1. **Correctness & governance blockers (P0):**
   - Multi-upstream port columns where one input is masked and another is clear bypass `arrivingMasks()` (`data-product-resolver.ts:138-140`), violating R2.
   - Legacy MCP tools (`upsert_glossary_term`, `deprecate_glossary_term`) can still mutate or deprecate `APPROVED` business objects (`semantic-mcp-tools.ts:434-470`, `glossary.service.ts:668`), violating R7/B5.
   - Pre-publish check `refusedTo()` runs with `keyChecked: null` (`product-semantics.service.ts:973`), always evaluating `keyHashSafe = false` and falsely alarming owners about hash-masked groups.
   - Model-level vendor `nonportable_extensions` are wiped on publish/check (`withCheck()`, `withoutBroken()`, `withProposal()`), foreign-dialect SQL is lost once the import dialog closes, and `mapping.leftOut` is discarded during export.
   - `TryIt` has a live UI bug where switching metrics externally leaves the previous metric's chart/numbers rendered beneath the new metric's chips (`try-it.tsx:448-466`).
2. **UI/UX inconsistency & IA regressions (P1):**
   - `MetricEditor` (817 lines) is the **only** create/edit form in all of Classifyre shoved into a `Sheet` drawer instead of dedicated pages with breadcrumbs and `VerticalStepperNav` / `GovernanceSteps` / `StickyActionToolbar`, forcing invasive `dockedOnly` AI-chat layout hacks.
   - `MetricSheet` forces a drawer for compact metadata ("can be grouped by", calculation, term, version) that belongs in an expandable table sub-row (matching `assets-table.tsx`) plus trailing row actions.
   - `MetricsTable` diverges from standard tables: no `SortHeadButton`, no `DataTableFooter`, un-debounced `SearchInput` calling `router.replace()` per keystroke, extra `border-2` frame, and a mobile card list that drops `name`, `table`, and `unit`.
   - `TryIt` is buried below the table with a 350ms `setTimeout` scroll hack, skips `ResultsGrid`, has a non-searchable filter `<Select>` with no disabled reasons, and loses its `Chart | Table` toggle on every run.
3. **Architecture, scale & ontology/glossary fit debt (P1–P2):**
   - `docs/architecture/model/components.c4` is stale; the branch introduces a new bidirectional `governance <-> meaning` cycle, including raw SQL over `data_products` JSONB from inside `glossary-model.store.ts:95-123`.
   - `ProductSemanticsService.check()` runs via unawaited in-process promises on API pods instead of `pg-boss` (breaks multi-replica crash recovery + concurrent `check()` overwrite race).
   - `OssieApiService.model(slug)` loads and resolves **all** products in the workspace just to `.find()` one slug; `refusedTo()` runs up to 30× full catalog/resolver scans.
   - Placing `EntityType` ("Business object") and `ValueType` inside `GlossaryTerm` is conceptually reasonable to avoid a second catalog, **but** the current implementation creates two split-brains (`GlossaryProperty` parallel to `GlossaryRelation`, and unindexed JSONB `holds` parallel to `AssetColumnAnnotation` with no FK on `propertyId` deletion).
   - Frontend and backend reuse fell notably short of `05-web.md §9` and `G-01` (`PublishMetricsDialog` duplicated `PublishVersionDialog`; `TablesCanvas` and `ModelView` rebuilt standalone ReactFlow canvases; `data-products.service.ts` grew to 9,093 lines; metric types duplicated 3×).

---

## Prioritized Remediation Roadmap

### P0 — Must Fix Before Merge (Correctness, Governance & Data Integrity)

| # | Area | Finding & Fix | Where |
| --- | --- | --- | --- |
| 1 | **Masking (R2)** | Fix `arrivingMasks()` to propagate a mask if **any** upstream column is masked (strictest mask wins), not only when *all* upstreams are masked. Revisit `AGGREGATED` transform handling. | [data-product-resolver.ts](../../../../apps/api/src/data-query/data-product-resolver.ts#L136-L142) |
| 2 | **MCP Governance (R7 / B5)** | Block `MCP_ACTOR` from mutating `APPROVED` business objects/value types in `upsert_glossary_term` and from deprecating them in `deprecate_glossary_term`; add defense-in-depth `MCP_ACTOR` guard on `kind === 'PROPERTY'` in `GlossaryProposalsService.decide()`. | [glossary.service.ts](../../../../apps/api/src/glossary/glossary.service.ts#L668), [glossary-proposals.service.ts](../../../../apps/api/src/semantic/suggestions/glossary-proposals.service.ts#L580-L584) |
| 3 | **Check Accuracy (R2)** | Pass checked semantics (`withCheck(...)`) instead of raw draft `semantics` (`keyChecked: null`) into `refusedTo()` so hash-safe keys aren't falsely flagged. | [product-semantics.service.ts](../../../../apps/api/src/data-products/product-semantics.service.ts#L973-L1018) |
| 4 | **Silent Data Loss (04 §4 / R9)** | Preserve top-level `semantics.extensions` in `withCheck()`, `withoutBroken()`, `withProposal()`, and `compareSemantics()`. Persist foreign-dialect formula text in draft metric (`importedExpression` or similar) so it survives closing the import dialog. Add `mapping.leftOut` into `out.leftOut` in `ProductExportService.ossieFiles()`. | [product-semantics.service.ts](../../../../apps/api/src/data-products/product-semantics.service.ts#L1554), [product-semantics.ts](../../../../apps/api/src/data-products/product-semantics.ts#L968), [product-ossie-import.ts](../../../../apps/api/src/data-products/product-ossie-import.ts#L816-L891), [product-export.service.ts](../../../../apps/api/src/data-products/product-export.service.ts#L186-L201) |
| 5 | **Try It Stale-Result Bug** | Reset `answer`/`error`/`run` (or auto-run when triggered via "Try it" action) when `question` changes externally; fix `canGroup` case-sensitive `.join()` and `namedPorts` case-sensitive `portName` matching; fix `PLAIN` regex drift vs Python `Column.family`. | [try-it.tsx](../../../../apps/web/components/data-products/metrics/try-it.tsx#L448-L466), [product-semantics.service.ts](../../../../apps/api/src/data-products/product-semantics.service.ts#L368), [product-semantics.ts](../../../../apps/api/src/data-products/product-semantics.ts#L754) |
| 6 | **Dialect Truthfulness** | Detect non-portable DuckDB SQL functions on export and emit them under `nonportable_dialects: [{ dialect: 'DUCKDB', ... }]` (or restrict/warn in check) rather than claiming `OSSIE_SQL_2026`. | [product-ossie.ts](../../../../apps/api/src/data-products/product-ossie.ts#L249) |

### P1 — High-Impact UX, Architecture & Scale Fixes

| # | Area | Finding & Fix | Details |
| --- | --- | --- | --- |
| 7 | **Dedicated Metric Pages** | Replace `MetricEditor` `Sheet` with `/data-products/[id]/metrics/new` and `/data-products/[id]/metrics/[metricId]/edit` using `DetailBackButton`, `PageTitle`, `GovernanceSteps` (`VerticalStepperNav` + `HorizontalStepperNav`), `StepCard`, `StickyActionToolbar`, and `breadcrumbs.ts` + `app-header.tsx`. Remove `dockedOnly` drawer hack. | [02-ui-ux-and-redesign.md](02-ui-ux-and-redesign.md#1-drawers-to-dedicated-pages-with-breadcrumbs--vertical-stepper) |
| 8 | **Standard Metrics Table (No Drawer)** | Remove `MetricSheet`. Upgrade `MetricsTable` to standard table: `SortHeadButton`, `DataTableFooter`, `DataTableUpdating`, debounced `SearchInput`, `ToggleGroup` for `Ready for me`, leading-chevron expandable detail row (like `assets-table.tsx`) for "Can be grouped by" / calculation / term / readiness next steps, and trailing Row Actions (`Try it`, `Edit`, `Remove`). | [02-ui-ux-and-redesign.md](02-ui-ux-and-redesign.md#2-metrics-table-vs-standard-classifyre-tables) |
| 9 | **Redesign "Try it" UX** | Elevate `TryIt` out of its buried bottom slot into a first-class Metrics sub-view / docked Explorer (`Catalog` \| `Explorer`, or collapsible workbench above the table) with smart defaults, instant auto-calculation when opened from a metric's `Try it` action, `ResultsGrid`, `OptionPicker` for filters with disabled reasons, persistent `Chart \| Table` state, URL-shareable explorer state, and masked-refusal next-step CTAs. | [02-ui-ux-and-redesign.md](02-ui-ux-and-redesign.md#3-try-it-ux-critique-research--redesign) |
| 10 | **Unify Publish UI & Banners** | Merge `PublishMetricsDialog` into `PublishVersionDialog` and unify the two stacked "Unpublished" banners on `DataProductDetail`. | [02-ui-ux-and-redesign.md](02-ui-ux-and-redesign.md#4-unifying-duplicated-publish-dialogs--primitives) |
| 11 | **Scale & Reliability** | Add single-slug `forExportBySlug()` + SQL-filtered pagination in `OssieApiService`; move `ProductSemanticsService.check()` to `pg-boss` (or add `check.id` CAS guard + log gap); batch `resolver.resolve(assetIds)` inside `accessTo()`. | [03-apache-ossie-and-soundness.md](03-apache-ossie-and-soundness.md#23-concurrency-failure-recovery--scale) |
| 12 | **Component Boundaries & C4 Model** | Remove raw SQL over `data_products` from `glossary-model.store.ts` (call a `data-products` read service); check `holds.properties` before deleting a `GlossaryProperty`; update `docs/architecture/model/components.c4`, `context.c4`, `containers.c4`; add proposed ADRs. | [04-reuse-architecture-and-ontology-fit.md](04-reuse-architecture-and-ontology-fit.md#4-enterprise-architecture-c4-model-adrs--gaps) |

### P2 — Maintainability, Reuse & Missing Spec Polish

| # | Area | Finding & Fix | Details |
| --- | --- | --- | --- |
| 13 | **Decompose Oversized Modules** | Split `product-semantics.service.ts` (1,711L), `product-semantics.ts` (1,208L), `product-ossie-import.ts` (969L), `try-it.tsx` (842L), and `metric-editor.tsx` (817L); consolidate 3-way duplicated metric types into `packages/schemas/src/metrics.ts` and type OpenAPI `SemanticsDraftDto.semantics` properly. | [01-code-review-standards-and-spec.md](01-code-review-standards-and-spec.md), [04-reuse-architecture-and-ontology-fit.md](04-reuse-architecture-and-ontology-fit.md#1-component-reuse-scorecard) |
| 14 | **Fix Glossary UI Reuse & IA Gaps** | Move `OptionPicker`, `PickedChip`, and `ConfirmDialog` to shared `components/`; use `useUrlParams` + `SearchInput` in `model-view.tsx`; migrate `model-list.tsx` and `term-properties.tsx` to `data-table-parts.tsx`; use `ChoiceTiles` in `term-editor-dialog.tsx`. | [02-ui-ux-and-redesign.md](02-ui-ux-and-redesign.md#4-unifying-duplicated-publish-dialogs--primitives) |
| 15 | **Complete Spec Polish** | Add post-publish `duplicateValues` key quality-rule prompt (`01 §3`), run `agent_ask.py` against a live LLM (`README §7`), decide on `certificationGate` metric-description check (`README §9`), and fix `Content-Type` case-sensitivity in `ossie-api.controller.ts:180` + `any` in `metrics-mcp-tools.ts:35`. | [01-code-review-standards-and-spec.md](01-code-review-standards-and-spec.md) |
| 16 | **Ontology / Glossary Convergence** | Surface `GlossaryProperty` edges in `SemanticMapService`, add GIN/relational indexing (or a normalized `data_product_object_holds` join table) to eliminate unindexed JSONB scans and restore FK integrity on `propertyId` and `termKey`, and clarify 2-way sync with `AssetColumnAnnotation`. | [04-reuse-architecture-and-ontology-fit.md](04-reuse-architecture-and-ontology-fit.md#2-entity-glossary--ontology-conceptual-and-technical-fit) |

---

## Architecture & IA Impact Summary (per `AGENTS.md` & `apps/web/ia/README.md`)

- **Architecture impact:** Significant and currently **under-documented**. The branch adds an offline vendored Ossie compiler in `cliJob.engine`, a beta read-only Ossie REST API in `governance`, business object properties in `meaning`, and three new cross-component dependencies (`ai -> governance`, `governance -> meaning`, and an improper `meaning -> governance` raw-SQL breach). It bends **ADR-0002/0003** (in-process unawaited check promises instead of `pg-boss`) and deepens **G-01** (`data-products.service.ts` at 9,093 lines). `docs/architecture/model/components.c4` must be updated, the `meaning -> governance` raw SQL removed, and 2–3 `proposed` ADRs drafted.
- **IA impact:** The branch updated `apps/web/ia/{objects,map,patterns,vocabulary,gaps}.md`, kept the sidebar unchanged, and respected vocabulary rule O7. However, its heavy reliance on `Sheet` drawers for `MetricEditor` and `MetricSheet`, non-standard `MetricsTable`, buried `TryIt`, and raw `window.history.replaceState` in `ModelView` bend `patterns.md` (§Forms with steps, §Tab/drawer/page, §Lists). Updating `05-web.md` and `ia/{map,patterns,objects}.md` alongside the dedicated stepper pages and expandable-row table redesign will bring the feature back in line with Classifyre's IA.

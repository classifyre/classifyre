# 03 · Apache Ossie (OSI) Standards Alignment & Feature Soundness

Part of [Feature & Code Review](README.md). Evaluates how faithfully the branch implements Apache Ossie (`0.3.0.dev0` and `0.1.1-rc1`), where translation losses or dialect leaks occur, and how sound the end-to-end feature is under masking, concurrency, failure, and scale.

---

## 1. Apache Ossie Standards Alignment

### 1.1 What Is Well-Aligned
| Area | Implementation | Assessment |
| --- | --- | --- |
| **Schema pinning & offline validation** | Official `ossie-core-0.3.0.dev0`, `ossie-ontology-0.3.0.dev0`, `ossie-mapping-0.3.0.dev0`, and `ossie-core-0.1.1` schemas copied verbatim into `apps/api/src/standards/` (`README.md` records commit `f04ba81`). Compiled with `Ajv2020`, offline `$ref` map (`ON_GITHUB`), and custom `iri` format (`ossie.ts:231-248`). | **Strong.** Works air-gapped; every export is validated before leaving (`serializeOssie`). |
| **Compiler compliance suite** | Upstream `ost` (`lowering.py`, `expander.py`, `models.py`, `_loading.py`) vendored via `scripts/update-ossie.sh` with `LICENSE`, `NOTICE`, and `UPSTREAM` SHA-256 tamper check. All **66/66** `compliance/wide_table/*.ost` cases pass (`KNOWN_DIFFERENCES = {}` in `test_ossie_compliance.py:27-55`). | **Strong.** High confidence in single-table, multi-table, and multi-fact fan-out aggregation correctness. |
| **CI validation with upstream validator** | `.github/workflows/ci.yml:198` runs `scripts/check-ossie-exports.sh` using upstream `validation/validate.py` over generated owner, reader, and odd-name exports. `test_ossie_keywords.py` pins `ossie-keywords.json` against `sqlglot`. | **Strong.** Catches semantic cross-reference bugs that JSON Schema alone misses. |
| **R10 — Ossie at the edge** | Internal state lives in `DataProduct.semantics` and `GlossaryTerm`/`GlossaryProperty`; Ossie files are generated/parsed at the boundary. | **Strong.** Protects persisted workspace data when `0.3.0.dev0` breaks before `1.0`. |
| **Hostile-input hardening** | `ossie-read.ts` enforces 5 MB size cap, depth/token/entry limits, rejects YAML anchors/aliases and custom tags, and never fetches external `$ref` or `iri` URLs. | **Strong.** |

### 1.2 Concrete Ossie Conformance Gaps & Translation Losses

#### 1. `OSSIE_SQL_2026` vs DuckDB SQL Dialect Leak (`product-ossie.ts:249`) — **P0**
- **Issue:** `buildOssieModel()` emits DuckDB-validated formula SQL verbatim into `metric.expression.sql`, which Ossie `0.3.0.dev0` (`$defs.Dialect`) defines as portable **`OSSIE_SQL_2026`**.
- **Impact:** Any formula using DuckDB-specific functions allowed by `gate.py` (e.g., `quantile_cont`, `approx_count_distinct`, `strftime`, `date_diff`, `regexp_matches`) is exported as portable `OSSIE_SQL_2026` instead of `nonportable_dialects: [{ dialect: 'DUCKDB', expression: ... }]`, breaking downstream converters (`ossie-dbt`, Snowflake, Databricks).
- **Fix:** Either (a) validate formula ASTs in `apps/cli/src/query/semantic/` against the portable `OSSIE_SQL_2026` function set and record `portable: boolean` in `check`, exporting non-portable formulas under `nonportable_dialects: [{ dialect: 'DUCKDB', ... }]` (with a clear badge in the UI), or (b) restrict formulas to portable `OSSIE_SQL_2026` functions during draft check.

#### 2. Consumer-Specific `source` SQL Injection & Double Joins (`compile.py:324-366`) — **P1 (Watch)**
- **Issue:** Because Ossie's Wide Table Query JSON lacks cross-dataset filters, `DATE_TRUNC` time grains, `ORDER BY`, and `LIMIT`, `compile.py` injects raw SQL subqueries into `OssieDataset.source` (`SELECT f0.* FROM port AS f0 LEFT JOIN ... WHERE ...`), relying on `models.py:463` accepting a consumer-specific string rather than `{ kind: 'table', identifier: [...] }`.
- **Impact:**
  1. **Fragile upstream coupling:** If a future `apache/ossie` commit tightens `ost` to require structured `source` objects or disallows SQL subqueries in `source`, `scripts/update-ossie.sh` will break `compile.py`.
  2. **Double joins on filtered dimensions:** When a query both filters AND groups by a column on a dimension table (e.g., `groupBy: [customers.region], filters: [customers.region = 'Berlin']`), `_source(order_lines)` joins `customers` for `WHERE`, and then `ost` joins `customers` a **second time** on top for `GROUP BY`. On large dimension tables or remote Postgres/Spark sources, this doubles join I/O.
  3. **Internal alias collision (`compile.py:225-239`):** `_inside()` generates `f"n{len(self.internal) + 1}_{sanitized}"` without checking if a real column with that name already exists in the table (e.g., a quoted column `"order-id"` maps to `n1_order_id`, colliding with a real column `n1_order_id`).
- **Fix:** Add collision checking to `_inside()` immediately; document the `source` string dependency in a proposed ADR for vendored `ost`; consider pushing dimension-table filters onto the dimension dataset's own subquery when safe (single-table dimension filter) to avoid redundant joins.

#### 3. Silent Loss of Imported Vendor Extensions & Foreign-Dialect Formulas (`04 §4`) — **P0**
- **Vendor extensions dropped:** `product-ossie-import.ts:376-379` preserves top-level `model.nonportable_extensions` on `ProductSemantics.extensions`, but:
  - `withCheck()` ([product-semantics.service.ts:1554-1582](../../../../apps/api/src/data-products/product-semantics.service.ts#L1554-L1582)),
  - `withoutBroken()` ([product-semantics.ts:968-1007](../../../../apps/api/src/data-products/product-semantics.ts#L968-L1007)), and
  - `withProposal()` ([metrics-proposal.ts:190](../../../../apps/api/src/data-products/metrics-proposal.ts#L190))
  all reconstruct `{ tables, links, metrics }` and drop top-level `extensions`. `compareSemantics()` also ignores `extensions`.
- **Foreign-dialect formulas lost:** `product-ossie-import.ts:816-891` writes `{ kind: 'formula', sql: '' }` into the draft and puts the original dialect SQL (`Snowflake: ...`) only in the transient import report `notes`. Once the user closes the import dialog and opens the metric to rewrite it, the original formula is gone (contradicting `README §10` Phase 8: *"its text beside it ... nothing is lost"*).
- **Fix:** Preserve `extensions` in all three rebuild functions and `compareSemantics()`; add an optional `foreignFormula?: { dialect: string; sql: string }` field on draft metrics, display it read-only above the SQL editor until rewritten, and clear it when a valid SQL formula is saved.

#### 4. `0.1.1` Interoperability Asymmetry (`ossie-read.ts:294-301, 448-452`) — **P2**
- Classifyre exports `0.1.1` specifically for dbt 1.12 / Snowflake (`toOssie011()`), storing Classifyre metadata inside `vendor_name: 'COMMON'` JSON strings.
- On import, `readOssieFile()` refuses **every** third-party `0.1.1` file (including dbt 1.12's native `osi_document.json`!) unless `isOurs()` sees Classifyre's own extension. This is documented in `README §10` Phase 8/9, so it is honest — **but** in practice, dbt 1.12 users who try importing their dbt-generated OSI file will hit a wall unless they install unreleased `ossie-dbt` from GitHub. Worth tracking as a high-value roadmap item once `0.3` stabilizes or if dbt users adopt `0.1.1` widely.

#### 5. Read-Only Ossie REST API Gaps (`ossie-api.controller.ts`, `ossie-api.service.ts`, `ossie-check.ts`) — **P1–P2**
- **Only `models` and `validate` are served:** Ontology and mapping endpoints are not exposed over REST (only via ZIP/file export). Acceptable for beta, should be stated explicitly in API docs.
- **`POST /ossie/v1/validate` (`ossie-check.ts`)** validates JSON Schema, duplicate names, and dataset/column existence, but does **not** check ambiguous join paths, join-to-key constraints, circular `AGG()` chains, or SQL syntax (emits a `not_checked` warning).
- **`validate()` version check (`ossie-api.service.ts:119`)** requires `typeof document.version === 'string'` (rejecting numeric YAML `0.1` that `readOssieFile()` accepts).
- **`Content-Type` matching (`ossie-api.controller.ts:180`)** is case-sensitive (`application/vnd.ossie+json` vs `Application/Vnd.Ossie+Json`).
- **Missing `mapping.leftOut` in export (`product-export.service.ts:186-201`):** `buildOssieMapping()` counts omitted objects/properties when identifying columns are hidden, but `ossieFiles()` discards `mapping.leftOut` instead of adding it to `out.leftOut` (violating R9).

#### 6. Lossy Round-Trip Inventory (Documented vs Undocumented)
| Dropped / Opaque on Import | File | Notes |
| --- | --- | --- |
| Dataset-level calculated fields | `product-ossie-import.ts` | Inlined into metric formulas on import; cannot round-trip as dataset fields. |
| `ai_context`, `unique_keys`, `hidden`, `group_labels`, `default_aggregation`, `default_time_granularity`, `dataset.description` | `product-ossie-import.ts:144-160` | Reported as `not_kept` / `texts_stay`. |
| N-ary / 0-ary ontology relationships (`roles.length !== 1`), `requires`, `derived_by`, cross-kind `extends` | `glossary-ossie-import.ts:224-237` | Stashed opaque in `modelExtras`/`extras` and re-exported from Glossary (good per B7). |
| Top-level ontology `document.requires` & `ontology_mappings` | `glossary-ossie-import.ts` | Dropped on import. |

---

## 2. Feature Soundness: Masking, Governance, Concurrency & Scale

### 2.1 Masking & Security Edge Cases

1. **Multi-Upstream `arrivingMasks()` Leak — P0 (`data-product-resolver.ts:136-142`):**
   - `if (masks.some((mask) => !mask)) return [];` only flags a port column as arriving masked if **every** upstream column is masked.
   - Any derived port column combining a masked input and a clear input (`COALESCE(masked_col, clear_col)`, `masked_col + clear_col`, `CASE WHEN ... THEN masked_col ELSE clear_col END`) is reported as **clear** to `guard.py` and `openPort()`, violating R2.
   - `transform === 'AGGREGATED'` is also unconditionally skipped (`line 137`): if a port pre-aggregates a masked column (e.g. `SUM(redacted_amount)` for the port owner's group), it is treated as unmasked.
2. **Pre-Publish `refusedTo()` Always Evaluates `keyHashSafe = false` — P0 (`product-semantics.service.ts:973-1018`):**
   - Raw draft `semantics` (where `keyChecked` is `null`) is passed into `refusedTo()` instead of `withCheck(...)`, causing false refusal warnings for hash-masked groups on hash-safe keys.
3. **Dual TS / Python Mask-Check Drift — P1:**
   - Although 280 matrix cells are locked by `apps/cli/tests/fixtures/metric_masks.json`, **type classification** and **key matching** are not covered by that fixture:
     - `isTextLike()` in TS (`product-semantics.ts:1129-1134`) uses prefix regex `PLAIN = /^(TINYINT|...|INT|...|DATE|...)([ _(].*)?$/i`, so `INT_ARRAY` or `DATE_FOO` evaluates `isTextLike = false` in TS while Python `Column.family` (`model.py:92-110`) returns `"other"` (`is_text = True`).
     - `canGroup` (`product-semantics.service.ts:368`) checks `table?.key.join() === column.name` (case-sensitive + comma-join) vs case-insensitive `sameSet()` in `readinessOf()` (`product-semantics.ts:1114`) and `guard.py:75`.
     - `_same_type()` in Python (`guard.py:224-228`) uses exact uppercase string equality for non-integers, rejecting hashed links between `VARCHAR(50)` and `VARCHAR(100)` or `VARCHAR` and `TEXT` even when `link.hash_safe` is true.
   - **Fix:** Add type-classification cases (`VARCHAR(50)`, `INT[]`, `INT_ARRAY`, `DECIMAL(10,2)`, `FLOAT8`, case-variant keys) to the shared fixture and align both implementations.
4. **Stale Snapshot `hashSafe` Assumption on Live Output Ports — P2 (Design Risk):**
   - `keyCounts()` and `linkCounts()` (`product-semantics-sql.ts:29-70`) verify key uniqueness and `hashSafe` (`TRIM(LOWER(k))` collision freedom) **once at draft check time** and store `keyChecked.hashSafe` / `link.hashSafe`.
   - Because output ports are live SQL views over changing customer tables, `port.revision` does **not** change when new rows arrive. If a new row introduces `"A1"` beside `"a1"` (or a duplicate key), hashed joins/distinct counts silently miscalculate without warning.
   - **Mitigation:** Implementing the missing post-publish `duplicateValues` quality rule (`01 §3`) — plus an optional `hashSafe` quality check or periodic re-verification — directly addresses this risk!

### 2.2 MCP Governance Gap (R7 / B5) — P0
- `upsert_glossary_term` (`semantic-mcp-tools.ts:434-460`) passes `origin: 'OPERATOR', author: MCP_ACTOR`, bypassing the `origin === 'AGENT'` guard (`glossary.service.ts:604`), while `glossary.service.ts:668` only locks `status`. An MCP agent can silently overwrite `definition`, `term`, `aliases`, `codes`, `key`, and `notes` on an `APPROVED` business object or value type.
- `deprecate_glossary_term` (`semantic-mcp-tools.ts:461-470`) has no `modelKind` guard, letting an MCP agent deprecate an `APPROVED` business object.
- `GlossaryProposalsService.decide()` (`glossary-proposals.service.ts:580-584`) relies solely on the MCP Zod enum excluding `'PROPERTY'` and lacks a defense-in-depth `actor.name === MCP_ACTOR` guard on `kind === 'PROPERTY'`.

### 2.3 Concurrency, Failure Recovery & Scale

| Risk | Location | What Happens at Scale / Under Failure | Concrete Fix |
| --- | --- | --- | --- |
| **In-process floating promise for draft checks** | `product-semantics.service.ts:750-780, 1685-1699` | `void this.runCheck(...)` runs inside the HTTP API pod with up to 30s retry loops (`patiently`). A rolling deploy or pod crash leaves `check.status === 'running'` stuck for 15 min (`CHECK_LOST_MS`) with zero retry or worker observability. | Enqueue a `pg-boss` job (`data-products-semantics-check`) on the worker role (per ADR-0002 & ADR-0003). |
| **Concurrent `check()` race condition** | `product-semantics.service.ts:816-855` | Two owners (or a double-click) starting `check()` on the same `draftVersion` run concurrently; `storeCheck()` only checks `semanticsDraftVersion`, not `check.id`, so an older slower check overwrites a newer one. | Include `check.id` in the optimistic CAS update (`WHERE semantics_draft -> 'check' ->> 'id' = $checkId`). |
| **Full-workspace scan on single-model Ossie API read** | `ossie-api.service.ts:55-63, 86-97` | `GET /ossie/v1/models/:slug` calls `allForExport()`, loading and resolving **every** Data Product in the workspace just to `.find()` one slug. | Add `forExportBySlug(slug)` querying one row by `slug`, and push `name_contains`/cursor pagination into SQL for `list()`. |
| **N+1 resolver storm in `accessTo()` & `refusedTo()`** | `product-semantics.service.ts:955-985` | `accessTo()` calls `resolver.resolve([assetId])` per port instead of batching; `refusedTo()` calls `accessTo()` sequentially for up to **30 groups** (= 30 full `catalog.catalog()` builds + 30×N resolves per draft check). | Batch `resolver.resolve(assetIds)` once per principal; cache per-table mask profiles across groups that share identical grant/mask sets. |
| **Draft check DuckDB job explosion** | `product-semantics.service.ts:900-1028` | A max-size product (12 tables, 20 links, 200 metrics) runs **42 DuckDB jobs** in the happy path, and up to **232+ jobs** when chunks fall back to 1-by-1 error isolation (`METRICS_PER_RUN = 20`, `QUERIES_AT_ONCE = 3`). | Combine `keyCounts` + `linkCounts` per table where possible, or batch independent `DESCRIBE`/count checks into a single worker check payload. |
| **Unindexed JSONB scans on `holds`** | `glossary-model.store.ts:95-123`, `product-semantics.service.ts:375-404` | `productsHolding()` runs `jsonb_path_exists()` across `data_products.semantics`, `semantics_draft`, and `data_product_versions.semantics_snapshot` with no GIN index; `heldObjects()` loads all products with non-empty semantics into Node.js. | Normalize into a small relational table (or add targeted GIN / denormalized join table — see [04](04-reuse-architecture-and-ontology-fit.md#23-split-brain-2-assetcolumnannotation-vs-jsonb-holds)). |

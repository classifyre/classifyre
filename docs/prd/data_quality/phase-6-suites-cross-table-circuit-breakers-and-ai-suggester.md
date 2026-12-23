# Phase 6 (DQ-6) · Logical Suites, Cross-Table Rules (FK & `tableDiff`), Read-Path Circuit Breakers & Sovereign AI Rule Suggester

*Part of [PRD DQ2 · Sovereign Data Quality Platform Evolution](./README.md). Builds on [Phases 1–5](./README.md).*

| | |
| --- | --- |
| **Status** | Planned, 2026-12-16 |
| **Size** | L |
| **Closes gaps** | G13 (cross-table `referentialIntegrity` & `tableDiff`), G14 (logical multi-asset suites, `DataContractRun` history, read-path trust badges & circuit breakers, sovereign AI rule suggester) |
| **Locked decisions** | D4 (active read-path trust warnings + opt-in per-port `blockOnCriticalQualityFailure` circuit breaker) |

> **Corrected 2026-12-23** ([phase 0](./phase-0-trustworthy-results-and-odcs-conformance.md), [gap analysis](./07-standards-gap-analysis.md)): the breaker and suites sit on Data Product output ports (`SharedDataset` and `DataRequest` no longer exist); a contract's `relationships` become the foreign-key rules.

---

## 1. Problem & Goals

With Phases 1–5 shipped, Classifyre already matches or beats OpenMetadata OSS on every single-table DQ dimension. Phase 6 delivers four high-leverage enterprise & sovereignty capabilities that turn Classifyre into an **active quality + governance plane**:

1. **Logical Suites & Data Contract Run History**: Group rules across multiple tables (e.g., a domain, pipeline stage, or a Data Product's inputs), run them on one schedule or release gate, and persist full `DataContractRun` verdicts (schema drift + SLA + quality score + linked incidents).
2. **Cross-Table Rules (`referentialIntegrity` & single-pass `tableDiff`)**: Leverage DuckDB's multi-source federation to check FK orphan rows and reconcile two tables **even across different sources** (e.g., Postgres vs Snowflake, Delta vs Salesforce) in a single pass — with strict dual-table clear-scope authorization (`TABLE_READ_REQUIRED` on both tables).
3. **Active Read-Path Trust & Circuit Breakers (Decision D4)**: Couple quality directly to Classifyre's governed read plane (Data Product output ports, PostgreSQL SQL Gateway, `DataConnection`, MCP `query_data`) via live trust warnings and an opt-in critical-failure circuit breaker.
4. **Sovereign Metadata-Only AI Rule Suggester**: Propose ready-to-test ODCS quality rules using Classifyre's existing `AiProviderConfig` (works with local/self-hosted LLMs) fed strictly with **schema, classifications, glossary terms, and finding counts — zero raw row data**.

---

## 2. Database & Prisma Schema Changes

### Migration: `apps/api/prisma/migrations/<ts>_quality_suites_contracts_and_breakers/migration.sql`
```sql
CREATE TABLE IF NOT EXISTS "quality_suites" (
  "id"                TEXT NOT NULL,
  "name"              TEXT NOT NULL,
  "description"       TEXT,
  "owner_ref"         TEXT,
  "data_product_id"   TEXT,
  "schedule"          TEXT,
  "last_scheduled_at" TIMESTAMPTZ,
  "enabled"           BOOLEAN NOT NULL DEFAULT true,
  "created_by"        TEXT,
  "created_at"        TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at"        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "quality_suites_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "quality_suites_data_product_id_fkey"
    FOREIGN KEY ("data_product_id") REFERENCES "data_products"("id") ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS "quality_suite_rules" (
  "suite_id" TEXT NOT NULL,
  "rule_id"  TEXT NOT NULL,
  "added_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "quality_suite_rules_pkey" PRIMARY KEY ("suite_id", "rule_id"),
  CONSTRAINT "quality_suite_rules_suite_id_fkey"
    FOREIGN KEY ("suite_id") REFERENCES "quality_suites"("id") ON DELETE CASCADE,
  CONSTRAINT "quality_suite_rules_rule_id_fkey"
    FOREIGN KEY ("rule_id") REFERENCES "quality_rules"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "data_contract_runs" (
  "id"                  TEXT NOT NULL,
  "asset_id"            TEXT NOT NULL,
  "trigger"             TEXT NOT NULL,
  "status"              "QualityResultStatus" NOT NULL,
  "schema_validation"   JSONB NOT NULL,
  "sla_validation"      JSONB NOT NULL,
  "quality_validation"  JSONB NOT NULL,
  "quality_score"       INTEGER,
  "incident_ids"        TEXT[] NOT NULL DEFAULT '{}',
  "duration_ms"         INTEGER,
  "evaluated_at"        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "data_contract_runs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "data_contract_runs_asset_id_fkey"
    FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "data_contract_runs_asset_eval_idx"
  ON "data_contract_runs" ("asset_id", "evaluated_at" DESC);

-- Cross-table rule target reference
ALTER TABLE "quality_rules"
  ADD COLUMN IF NOT EXISTS "target_asset_id" TEXT;
CREATE INDEX IF NOT EXISTS "quality_rules_target_asset_idx"
  ON "quality_rules" ("target_asset_id")
  WHERE "target_asset_id" IS NOT NULL;

-- Opt-in read-path circuit breaker on Data Product output ports (Decision D4)
ALTER TABLE "data_product_output_ports"
  ADD COLUMN IF NOT EXISTS "block_on_critical_quality_failure" BOOLEAN NOT NULL DEFAULT false;
```

---

## 3. Logical Suites & Data Contract Validation Runs

### 3.1 `QualitySuitesService` (`apps/api/src/governance/quality-suites.service.ts` [NEW])
- CRUD routes: `GET|POST /quality/suites`, `GET|PUT|DELETE /quality/suites/:id`, `POST /quality/suites/:id/rules` (bulk add/remove rule IDs), `POST /quality/suites/:id/run` (trigger suite execution).
- **Execution**: Groups member rules by `assetId` (explicitly deduplicated — avoiding OpenMetadata's unsorted `groupby` defect #1), enqueues parallel `governance-quality-eval` pg-boss jobs tagged with `suiteRunId`, and on completion computes suite summary (`passed`, `failed`, `aborted`, `score`) and emits `governance.quality_suite_completed`.
- **Data Product auto-suite**: a Data Product can optionally bind a `QualitySuite` covering its ports' own rules plus the rules of their `inputs[]`.

### 3.2 `DataContractRun` Validation (`apps/api/src/governance/quality-contracts.service.ts` [NEW])
- Route: `POST /:namespace/assets/:id/contract/validate` & `GET /:namespace/assets/:id/contract/runs`.
- Combines three pillars into one persisted `DataContractRun`:
  1. **`schemaValidation`**: verifies every annotated/contracted column still exists in `Asset.metadata.columns` and its `logicalType` has not drifted.
  2. **`slaValidation`**: checks `dataFreshness` and scan-freshness rules against SLA latency targets.
  3. **`qualityValidation`**: rolls up the latest `QualityResult` of all enabled rules (`passed`, `failed`, `aborted`, weighted `qualityScore`, and open `incidentIds[]` — fixing OpenMetadata's defect #14 where contracts never link incidents).
- Overall `status` is `ABORTED` if any critical measurement errored/timed out, `FAILED` if schema/SLA/quality failed, else `PASSED`.
- Emits `governance.contract_failed` when `status === 'FAILED'`.

---

## 4. Cross-Table Rules: `referentialIntegrity` & Single-Pass `tableDiff`

### 4.1 Dual-Table System Query Support (`apps/api/src/data-query/query-run.service.ts`, `apps/cli/src/query/runner.py`)
- Extend `QueryRunService.createSystem` to accept `assetIds: string[]` (1 or 2 assets; existing `assetId` kept as shorthand for `[assetId]`).
- Both tables are bound in the DuckDB session's allowlist (`gate.py`) under their `<source>.<schema>.<table>` SQL names, even when they belong to **two different sources** (e.g., Postgres + Snowflake, or Delta + HubSpot).
- **Strict Anti-Oracle Security**: In `GovernanceService`, authoring, editing, testing, or importing a cross-table rule enforces `TABLE_READ_REQUIRED` (queryable + clear scope + no row filter) on **BOTH** `assetId` and `targetAssetId`.

- **Contracts are the source**: DQ-0 reports an ODCS contract's `relationships` as skipped. From here on the import turns each into a `referentialIntegrity mustBe 0` rule (key `<column>-reference`), when the referenced table is known here and the importer may read both; otherwise it stays in `skipped` with that reason. The export writes the rules back as `relationships`.

### 4.2 New Cross-Table Library Metrics (`apps/api/src/governance/quality-rules.ts`, `quality-sql.ts`)

| Metric | Arguments | DuckDB Single-Pass SQL | Live `inspectionSql` |
| --- | --- | --- | --- |
| **`referentialIntegrity`** | `targetAssetId: string`, `foreignKeyColumns: string[]`, `targetKeyColumns: string[]` | `SELECT COUNT(*) AS q_0 FROM child c LEFT ANTI JOIN parent p ON c."fk" = p."pk" WHERE c."fk" IS NOT NULL` (also supports composite keys) | `SELECT c.* FROM child c LEFT ANTI JOIN parent p ON c."fk" = p."pk" WHERE c."fk" IS NOT NULL LIMIT 100` (runs under caller's live permissions on both tables!) |
| **`tableDiff`** | `targetAssetId: string`, `keyColumns: string[]`, `targetKeyColumns?: string[]`, `compareColumns?: string[]`, `where?: string`, `samplePercent?: number` | Single-pass DuckDB `FULL OUTER JOIN` on keys (with optional deterministic hash sample `ABS(HASH(keys)) % 100 < samplePercent` applied identically to both tables) returning `exclusive_a`, `exclusive_b`, `changed_rows`, and `total_diffs = exclusive_a + exclusive_b + changed_rows` | `SELECT COALESCE(a."k", b."k") AS diff_key, CASE WHEN b."k" IS NULL THEN 'ONLY_IN_SOURCE' WHEN a."k" IS NULL THEN 'ONLY_IN_TARGET' ELSE 'CHANGED' END AS diff_kind, a.*, b.* FROM ... WHERE diff_kind IS NOT NULL LIMIT 100` |

- **Why this beats OpenMetadata's `tableDiff`**:
  - Zero external `collate-data-diff` dependency; works across **all 15+ Classifyre query connectors** (including Neo4j, Meilisearch, Salesforce, Delta/Iceberg, DuckDB files).
  - Uses uniform `meets(operator, total_diffs, threshold)` (eliminates OM's `<` off-by-one defect #4).
  - Computes `exclusiveA`, `exclusiveB`, `changedRows`, and `totalDiffs` in **one single pass** (eliminates OM's double-pass defect #34399).
  - Live masked diff inspection works on demand with zero raw rows persisted.

---

## 5. Active Read-Path Governance Coupling (Decision D4)

### 5.1 Live Trust Badges & Warnings
- **Data Product DTO** (extends DQ-0's `healthSummary.causes`) (`apps/api/src/data-products/data-products.service.ts`):
  - Compute `qualityHealth` across the dataset's own rules + all upstream `inputs[]` (batched query):
    `{ status: 'HEALTHY' | 'WARNING' | 'CRITICAL', score, failingInputs: [{ assetId, name, failingRules, worstSeverity, openIncidents }] }`.
- **`DataConnection` & SQL Gateway**:
  - Surface upstream quality warning chips on the SQL Connections UI (`apps/web/components/sql-connections/`).
- **MCP `query_data` response**:
  - Include a lightweight non-blocking `qualityWarnings[]` array in metadata when any queried table currently has open `HIGH` or `CRITICAL` quality failures, so AI analysts never draw conclusions from broken tables unknowingly!

### 5.2 Opt-In Critical Quality Circuit Breaker
- When `outputPort.blockOnCriticalQualityFailure === true`:
  - Before executing a read on that output port (`QueryRunService.create` / SQL Gateway / MCP `query_data`):
    - Check if the caller is an `OWNER` or `STEWARD` of the dataset (owners/stewards bypass the breaker to debug, audited with `circuitBreakerBypass: true`).
    - For all other readers: check whether the dataset or any of its `inputs[]` has an active open `QualityIncident` with `severity === 'CRITICAL'` (single indexed query on `quality_incidents WHERE asset_id = ANY($inputs) AND status <> 'RESOLVED' AND severity = 'CRITICAL'`).
    - If found: refuse the query with HTTP `409 Conflict`, code `QUALITY_CIRCUIT_BREAKER`, returning `{ code: 'QUALITY_CIRCUIT_BREAKER', message, failingAssets: [...], incidentIds: [...] }` (and equivalent PostgreSQL error message over the SQL Gateway).
- Toggle is controllable only by the dataset's owning group / `asset.govern`, audited via `AuditTrailService`.

---

## 6. Sovereign Metadata-Only AI Rule Suggester

### 6.1 `QualitySuggesterService` (`apps/api/src/governance/quality-suggester.service.ts` [NEW])
- **Routes**:
  - `POST /:namespace/assets/:id/quality/suggest` (requires `asset.govern`).
  - MCP tool: `suggest_quality_rules` in `assets_governance` group.
- **Privacy Guarantee (Strict Zero-Row-Data Boundary)**:
  - Prompt payload contains **ONLY** metadata:
    - Table name, description, `row_count`, `lastScannedAt`
    - Column names, physical/logical types, `businessName`, `description`, `criticalDataElement`, `classification`, linked glossary term names
    - Open finding counts by `(detectorType, findingType, columnName)` — **never** `matchedContent` or raw cell values!
    - Existing rules (to avoid duplicates) and known FK/lineage edges (`Edge` table)
  - Uses Classifyre's configured `AiProviderConfig` (supports local Ollama/vLLM or enterprise LLM).
  - Always includes a **deterministic heuristic fallback** (works even with no AI provider configured!):
    - Primary key / `*_id` non-null + uniqueness suggestions
    - `email`, `iban`, `phone`, `country_code` regex/validity suggestions
    - `created_at` / `updated_at` → `dataFreshness` & `rowsInsertedInWindow` suggestions
    - Columns with `criticalDataElement = true` → `nullValues = 0` (`CRITICAL`)
    - Non-PII free-text columns (`notes`, `comment`, `description`) → `detector/openFindings` (`PII = 0`)
    - Known `FOREIGN_KEY` edges → `referentialIntegrity` suggestions
- **Output**: Validated array of candidate `RuleInput` objects + `rationale` string; **never auto-creates rules** (human-in-the-loop: UI renders each suggestion with a **"Dry-Run Test"** button and **"Accept & Save"** button).

---

## 7. Web UI Updates

- **`/<ws>/quality` — Suites tab**: Create/edit logical `QualitySuite`s, attach rules across assets, schedule runs, trigger **"Run suite"**, and view suite pass/fail history.
- **Asset Governance › Certification step**: Add **"Validate contract now"** button + `DataContractRun` history table (schema, SLA, quality score, linked incidents).
- **Rule Builder**:
  - Add **Cross-table checks** (`Referential integrity` & `Compare two tables (tableDiff)`) with target table picker and key-column mapping.
  - Add **"Suggest rules" (`Sparkles`)** drawer powered by `POST /assets/:id/quality/suggest`, showing each recommendation with one-click Dry-Run and Accept.
- **Data Product page**:
  - Display live **Upstream Quality Health** banner/pill.
  - Add opt-in **"Pause reads on critical quality failure (Circuit Breaker)"** toggle in Dataset governance settings.
- Add EN & DE i18n keys.

---

## 8. Verification & Acceptance Criteria

### Automated Tests
```bash
cd apps/api && bunx prisma generate && bun check-types
cd apps/api && bun test -- src/governance/ src/data-products/ src/data-query/ src/mcp-catalog.completeness.spec.ts
cd apps/cli && uv run pytest tests/test_query.py
bun --filter web typecheck && bun --filter web lint
bun build
```

### Required Test Cases
1. **Cross-table auth & execution**:
   - Creating a `referentialIntegrity` or `tableDiff` rule fails with `403 TABLE_READ_REQUIRED` if caller lacks clear unfiltered read access on *either* table.
   - `referentialIntegrity` accurately counts orphan FKs against DuckDB fixtures and produces valid live `inspectionSql`.
   - `tableDiff` accurately computes `exclusiveA`, `exclusiveB`, `changedRows`, and `totalDiffs` in one query and uses exact `meets()` threshold semantics (no off-by-one).
2. **Logical suites & contract runs**: Suite run deduplicates assets, runs jobs via pg-boss, rolls up counts, and emits `governance.quality_suite_completed`; `DataContractRun` detects a dropped/renamed column in `schemaValidation` and links active `incidentIds`.
3. **Read-path circuit breaker**:
   - With `blockOnCriticalQualityFailure = true` and an active `CRITICAL` incident on an input table, a normal `data-reader` receives `409 QUALITY_CIRCUIT_BREAKER` on Data Product reads while the dataset's `OWNER` can still query (audited with `circuitBreakerBypass`).
   - Resolving the incident immediately restores reads without re-deploying or mutating grants.
   - With the toggle `false` (default), reads succeed and MCP `query_data` includes `qualityWarnings`.
4. **AI Suggester privacy & validity**: Unit test asserts the prompt builder strips all `matchedContent`/cell samples, validates every returned candidate through `validateRule()`, and produces useful deterministic suggestions even when no LLM provider is configured.

# Phase 2 (DQ-2) · Expanded Rule Catalog, True Freshness, Rule Library & Zero-Storage Live Masked Inspection

*Part of [PRD DQ2 · Sovereign Data Quality Platform Evolution](./README.md). Builds on [Phase 1](./phase-1-durable-execution-and-provenance.md).*

| | |
| --- | --- |
| **Status** | Planned, 2026-12-16 |
| **Size** | L |
| **Closes gaps** | G3 (rule catalog & true data freshness), G4 (reusable templates & custom dimensions), G5 (governed failed-row inspection) |
| **Locked decisions** | D2 (zero-storage live masked inspection only) |

> **Corrected 2026-12-23** ([phase 0](./phase-0-trustworthy-results-and-odcs-conformance.md), [gap analysis](./07-standards-gap-analysis.md)): `dataFreshness` is built in DQ-0; new metrics export as `custom`, because ODCS allows only five library metrics; custom dimensions map to one of the seven ODCS dimensions.

---

## 1. Problem & Goals

1. **Narrow catalog & missing true data freshness**: Classifyre currently ships 5 library metrics (`nullValues`, `missingValues`, `invalidValues`, `duplicateValues`, `rowCount`) and 2 metadata metrics (`rowCount`, scan-time `freshness`). It lacks numeric/date range checks, string lengths, statistical aggregates, negative set/regex checks, schema-shape checks, cross-column checks, and **true table data freshness** (age of `MAX(timestamp_col)` or `rowsInsertedInWindow` — which OpenMetadata OSS also lacks).
2. **No reusable templates or custom dimensions**: Rules must be re-authored table by table, and `DIMENSIONS` is hard-coded to the 7 ODCS strings — blocking regulatory taxonomies (e.g. BCBS 239, DORA).
3. **No violating-row inspection**: Today an owner sees `"email: 37 invalid rows"` with no direct way to inspect which rows failed. Unlike OpenMetadata (which copies 50 raw PII rows into Postgres JSON, goes stale, and breaks on Test Library rules), Classifyre will execute a compiled `inspectionSql` **live on demand through `QueryRunService`** under the caller's live access grants, column masks, row filters, and audit trail.

---

## 2. Expanded Built-In Metrics Catalog

All new `library` metrics compile into the **exact same single-pass `SELECT`** in `apps/api/src/governance/quality-sql.ts`, using only functions already allowlisted in `apps/cli/src/query/gate.py` (`SAFE_FUNCTIONS`).

### 2.1 Library Row-Predicate Column Metrics (support `rows` & `percent` + auto `inspectionSql`)

| Metric | Level | Required / Optional Arguments | DuckDB Expression (inside `compileQuality`) | Violation Predicate (for `inspectionSql`) |
| --- | --- | --- | --- | --- |
| `nullValues` *(existing)* | Column | — | `SUM(CASE WHEN "col" IS NULL THEN 1 ELSE 0 END)` | `"col" IS NULL` |
| `missingValues` *(existing)* | Column | `missingValues?: (string\|number)[]` (default `['']`) | `SUM(CASE WHEN "col" IS NULL OR CAST("col" AS VARCHAR) IN (...) THEN 1 ELSE 0 END)` | `"col" IS NULL OR CAST("col" AS VARCHAR) IN (...)` |
| `invalidValues` *(existing)* | Column | `validValues?`, `pattern?` | `SUM(CASE WHEN "col" IS NOT NULL AND (...) THEN 1 ELSE 0 END)` | `"col" IS NOT NULL AND (...)` |
| `duplicateValues` *(existing)* | Col or Table | `properties?: string[]` (if table) | `COUNT("col") - COUNT(DISTINCT "col")` | `"col" IN (SELECT "col" FROM __scoped WHERE "col" IS NOT NULL GROUP BY "col" HAVING COUNT(*) > 1)` |
| **`valuesOutOfRange`** *(new)* | Column | `min?: number\|string`, `max?: number\|string` (at least one; numeric or ISO date/timestamp) | `SUM(CASE WHEN "col" IS NOT NULL AND (<out_of_range>) THEN 1 ELSE 0 END)` | `"col" IS NOT NULL AND ("col" < min OR "col" > max)` (omitting null side) |
| **`lengthOutOfRange`** *(new)* | Column | `minLength?: number`, `maxLength?: number` (at least one) | `SUM(CASE WHEN "col" IS NOT NULL AND (LENGTH(CAST("col" AS VARCHAR)) < min OR LENGTH(...) > max) THEN 1 ELSE 0 END)` | Same predicate |
| **`forbiddenValues`** *(new)* | Column | `forbiddenValues: (string\|number)[]` (1–200 items) | `SUM(CASE WHEN CAST("col" AS VARCHAR) IN (...) THEN 1 ELSE 0 END)` | `CAST("col" AS VARCHAR) IN (...)` |
| **`forbiddenPattern`** *(new)* | Column | `pattern: string` (regex) | `SUM(CASE WHEN "col" IS NOT NULL AND REGEXP_MATCHES(CAST("col" AS VARCHAR), '...') THEN 1 ELSE 0 END)` | `"col" IS NOT NULL AND REGEXP_MATCHES(CAST("col" AS VARCHAR), '...')` |
| **`columnComparison`** *(new)* | Table | `leftColumn: string`, `comparator: '<'\|'<='\|'='\|'!='\|'>'\|'>='`, `rightColumn: string` | `SUM(CASE WHEN "left" IS NOT NULL AND "right" IS NOT NULL AND NOT ("left" <op> "right") THEN 1 ELSE 0 END)` | `"left" IS NOT NULL AND "right" IS NOT NULL AND NOT ("left" <op> "right")` |

### 2.2 Library Aggregate & True Data Freshness Metrics

| Metric | Level | Arguments | Unit | DuckDB Expression |
| --- | --- | --- | --- | --- |
| `rowCount` *(existing)* | Table | — | `rows` | `COUNT(*)` |
| **`dataFreshness`** | Column (timestamp/date, or dates kept as text) | — | `hours` | **Built in DQ-0.** `(EPOCH(CURRENT_TIMESTAMP) - EPOCH(MAX("col"))) / 3600.0`. The `CAST(... AS TIMESTAMP)` formula first planned here was one hour off in a session set to Berlin time. No date in the column is an error, never a pass |
| **`rowsInsertedInWindow`** *(new)* | Column (timestamp/date) | `windowUnit: 'HOUR'\|'DAY'\|'MONTH'`, `windowInterval: number` (1–365) | `rows` | `SUM(CASE WHEN CAST("col" AS TIMESTAMP) >= CURRENT_TIMESTAMP - INTERVAL '<N> <UNIT>' THEN 1 ELSE 0 END)` |
| **`minValue`** *(new)* | Column (numeric/date) | — | `value` | `MIN("col")` |
| **`maxValue`** *(new)* | Column (numeric/date) | — | `value` | `MAX("col")` |
| **`meanValue`** *(new)* | Column (numeric) | — | `value` | `AVG("col")` |
| **`medianValue`** *(new)* | Column (numeric) | — | `value` | `MEDIAN("col")` |
| **`stdDevValue`** *(new)* | Column (numeric) | `sample?: boolean` | `value` | `STDDEV_POP("col")` (or `STDDEV_SAMP` if `sample: true`) |
| **`sumValue`** *(new)* | Column (numeric) | — | `value` | `SUM("col")` |
| **`distinctCount`** *(new)* | Column | — | `rows` | `COUNT(DISTINCT "col")` |

### 2.3 Metadata Schema-Shape Metrics (Zero Warehouse Cost — Evaluated Inline on `Asset.metadata.columns`)

| Metric | Level | Arguments | Unit | What It Measures |
| --- | --- | --- | --- | --- |
| `rowCount` *(existing)* | Table | — | `rows` | `metadata.row_count` |
| `freshness` *(existing)* | Table | — | `hours` | Hours since `asset.lastScannedAt` (UI label: *Scan freshness*) |
| **`columnCount`** *(new)* | Table | — | `columns` | `columnsOf(asset.metadata).length` |
| **`columnExists`** *(new)* | Table | `expectedColumn: string`, `caseSensitive?: boolean` | `exists` (0 or 1) | `1` if column exists in `metadata.columns`, else `0` (default operator `mustBe 1`) |
| **`columnSetMatch`** *(new)* | Table | `expectedColumns: string[]`, `ordered?: boolean`, `allowExtra?: boolean` | `mismatches` | Count of missing (and if `!allowExtra`, unexpected or out-of-order) columns (`mustBe 0`) |

---

## 3. Zero-Storage Live Governed Failed-Row Inspection (Decision D2)

### 3.1 How It Works
- Classifyre **never stores** violating rows in PostgreSQL.
- `compileInspectionSql(table, columns, rule, { limit = 100, dimensionFilter? })` in `apps/api/src/governance/quality-sql.ts`:
  - Returns a clean, DuckDB-valid, `gate.py`-compliant `SELECT * FROM __scoped WHERE <violation_predicate> [AND <dimension_filter>] LIMIT <limit>` for every row-predicate library rule (and for template/SQL rules that declare an optional `inspectionQuery` returning violating rows).
  - For aggregate metrics (`meanValue`, `rowCount`, etc.) or `detector`/`metadata` rules, returns `null` (UI hides the "Inspect rows" button and links to Findings for `detector` rules).
- On `QualityRule` save, cache the compiled `inspectionSql` (or compile dynamically on read so column/table renames stay fresh).

### 3.2 API Endpoint & Service (`apps/api/src/governance/quality-inspection.service.ts`)
- **Route**: `POST /:namespace/assets/:id/quality/rules/:ruleId/inspect`
- **Access**: Requires `asset.view` + **`data.query`** (enforced inside `QueryRunService.create()`). Does **not** bypass masking or row filtering!
- **Body**: `{ limit?: number /* 1..500, default 50 */, dimensionFilter?: Record<string, string | null> }`
- **Flow**:
  1. Load asset & rule; compile `inspectionSql` (apply `scopeFilter` CTE if rule has one, plus `dimensionFilter` if inspecting a specific dimensional group from Phase 5).
  2. Call `QueryRunService.create(callerActor, { sql: inspectionSql, channel: 'rest', purpose: 'quality_inspection' })` — **as the calling user**, NOT `system:quality`.
  3. `QueryRunService` enforces:
     - Table read grant (`data.query` or owner access).
     - **Live column masks** (`masks.py`: `personal`/`sensitive` masked, `secret` hidden unless caller holds `data.unmask`).
     - **Live row-level policies** (`row-filters.ts`: caller only sees failing rows inside their permitted row slice).
     - **Full audit trail** (`audit_events` logs `query-runs.read-table` + `quality.inspect-failed-rows` with caller actor & asset resource).
  4. Return `{ queryRunId, sql, masks, rowFilters }` so the Web UI polls/streams the `QueryRun` result with the exact same masked table renderer used on the `/query` page.

---

## 4. Workspace Rule Library (`QualityRuleTemplate`) & Custom Dimensions (`QualityDimension`)

### 4.1 Prisma Schema & Migration (`apps/api/prisma/migrations/<ts>_quality_templates_and_dimensions/migration.sql`)

```prisma
model QualityDimension {
  id                  String   @id @default(uuid())
  key                 String   @unique
  name                String
  description         String?  @db.Text
  color               String?  // semantic token key, e.g. 'amber', 'violet'
  regulatoryFramework String?  @map("regulatory_framework") // e.g. 'BCBS 239', 'DORA', 'GDPR'
  isSystem            Boolean  @default(false) @map("is_system")
  createdBy           String?  @map("created_by")
  createdAt           DateTime @default(now()) @map("created_at")
  updatedAt           DateTime @updatedAt @map("updated_at")

  @@map("quality_dimensions")
}

model QualityRuleTemplate {
  id                   String   @id @default(uuid())
  key                  String   @unique
  name                 String
  description          String?  @db.Text
  /// 'TABLE' | 'COLUMN'
  entityLevel          String   @map("entity_level")
  /// 'library' | 'sql'
  type                 String
  /// Library metric name, or 'query' for sql templates
  metric               String
  /// Parameterized SQL using {{table}}, {{column}}, and {{paramName}}
  sqlTemplate          String?  @map("sql_template") @db.Text
  /// Optional SELECT * template for live governed inspection
  inspectionTemplate   String?  @map("inspection_template") @db.Text
  /// [{ name, label, dataType, required, defaultValue?, options?, validationRule?: { parameterField, rule } }]
  parameterDefinitions Json     @default("[]") @map("parameter_definitions") @db.JsonB
  defaultDimension     String   @default("accuracy") @map("default_dimension")
  defaultSeverity      Severity @default(MEDIUM) @map("default_severity")
  defaultOperator      String   @default("mustBe") @map("default_operator")
  defaultThreshold     Json     @default("0") @map("default_threshold") @db.JsonB
  isSystem             Boolean  @default(false) @map("is_system")
  enabled              Boolean  @default(true)
  createdBy            String?  @map("created_by")
  createdAt            DateTime @default(now()) @map("created_at")
  updatedAt            DateTime @updatedAt @map("updated_at")

  rules                QualityRule[]

  @@index([enabled, entityLevel])
  @@map("quality_rule_templates")
}
```
- Add `templateId String? @map("template_id")` + `template QualityRuleTemplate? @relation(fields: [templateId], references: [id], onDelete: SetNull)` to `QualityRule`.
- Seed the 7 ODCS dimensions (`accuracy`, `completeness`, `conformity`, `consistency`, `coverage`, `timeliness`, `uniqueness`, `isSystem: true`) in the migration with `ON CONFLICT (key) DO NOTHING`.
- **Governance rules (adopted from OpenMetadata)**:
  - System dimensions cannot be deleted (`409`); custom dimensions can be edited/deleted if no rules reference them (or with `reassignTo` key).
  - System templates can only have `enabled` and `defaultDimension` edited; cannot be deleted.
  - Cross-parameter `validationRule` (`LESS_THAN_OR_EQUALS`, `GREATER_THAN_OR_EQUALS`, `NOT_EQUALS`) validates parameters like `min <= max` before saving or running.
  - Template SQL parameters are **strictly typed and safely escaped** via `literal()` / `ident()` (never raw unescaped string interpolation that could inject SQL!).

### 4.2 REST Endpoints (`apps/api/src/governance/governance.controller.ts`)
- `GET|POST /quality/dimensions`, `PUT|DELETE /quality/dimensions/:key` (writes require `asset.govern`).
- `GET|POST /quality/templates`, `GET|PUT|DELETE /quality/templates/:id` (writes require `asset.govern`; SQL template creation/update validated via `scalarQueryProblem` + template variable check).
- `POST /assets/:id/quality/rules/:ruleId/inspect` (live governed inspection).
- `POST /assets/:id/quality/rules/from-template` (instantiate a `QualityRuleTemplate` on an asset/column with bound parameters).

### 4.3 ODCS v3.2 Round-Trip (`apps/api/src/governance/odcs.ts`)
- ODCS 3.2 allows exactly five `library` metrics (`nullValues`, `missingValues`, `invalidValues`, `duplicateValues`, `rowCount`): a contract with any other name is invalid. Export every new metric as `type: custom`, `engine: classifyre`, as DQ-0 does for `dataFreshness` (which also writes `slaProperties[]` `latency` with its `element`).
- `dimension` is a closed list of seven in ODCS. A custom dimension therefore names the ODCS dimension it belongs to (`odcsDimension`, required), exports that one, and keeps its own key in the rule's `customProperties` (`classifyre.dimension`), which the import reads back.
- Import round-trips all new metrics cleanly with zero skipped entries.

---

## 5. Web UI Updates

- **`apps/web/components/governance/quality-rule-builder.tsx`**:
  - Organize *Check a column / table* templates into crisp categories: **Completeness** (`nullValues`, `missingValues`), **Validity** (`invalidValues`, `forbiddenValues`, `forbiddenPattern`, `lengthOutOfRange`), **Accuracy & Ranges** (`valuesOutOfRange`, `columnComparison`, `min`/`max`/`mean`/`median`/`stdDev`/`sum`), **Uniqueness** (`duplicateValues`, `distinctCount`), **Timeliness & Volume** (`dataFreshness`, `rowsInsertedInWindow`, `rowCount`), **Schema** (`columnCount`, `columnExists`, `columnSetMatch`), and **From Rule Library** (workspace templates).
  - Show a live *"Inspection SQL preview"* tab alongside the measurement SQL in the dry-run test side panel.
- **`apps/web/components/governance/quality-inspection-drawer.tsx` [NEW]**:
  - Triggered by **"Inspect failing rows"** on any failing row-predicate rule.
  - Runs `POST .../inspect`, shows active masks/row-filter banner (e.g., *"email is masked according to Personal Data policy — audit logged"*), renders up to 100 rows using the existing query results table, and offers **"Open in SQL IDE"** button.
- Add EN & DE i18n keys.

---

## 6. Verification & Acceptance Criteria

### Automated Tests
```bash
cd apps/api && bun test -- src/governance/quality-rules.spec.ts src/governance/quality-sql.spec.ts src/governance/quality-g4.spec.ts
cd apps/cli && uv run pytest tests/test_query.py
bun --filter web typecheck
```

### Required Test Cases
1. **Single-pass SQL compilation**: Verify all 16 new library metrics compile into one `SELECT` and produce exact counts/aggregates against DuckDB fixture tables (including `dataFreshness` & `rowsInsertedInWindow` with UTC timestamps and empty-table edge cases).
2. **Metadata schema checks**: `columnCount`, `columnExists`, and `columnSetMatch` (ordered & unordered) evaluate inline without spawning a CLI query job.
3. **Live masked inspection security**:
   - User with `data.query` (masked) inspecting a failing rule on a PII table receives masked cell values + `audit_events` record.
   - User without `data.query` receives `403`.
   - User with a `AssetRowPolicy` only sees failing rows inside their permitted row filter.
   - Zero failing row payloads are written to `quality_rules` or `quality_results`.
4. **Template parameter injection safety**: Strings with quotes/semicolons passed into `QualityRuleTemplate` parameters are safely escaped via `literal()` and blocked by `gate.py` if malformed.
5. **ODCS v3.2 round-trip**: Export → YAML → Import preserves all new metrics, custom dimensions, and template links with `skipped: []`.

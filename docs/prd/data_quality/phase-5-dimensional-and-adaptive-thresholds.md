# Phase 5 (DQ-5) · Dimensional (Group-By) Execution & 100% OSS Adaptive Anomaly Detection

*Part of [PRD DQ2 · Sovereign Data Quality Platform Evolution](./README.md). Builds on [Phase 1](./phase-1-durable-execution-and-provenance.md) and [Phase 2](./phase-2-rule-catalog-freshness-templates-and-live-inspection.md).*

| | |
| --- | --- |
| **Status** | Planned, 2026-12-16 |
| **Size** | L |
| **Closes gaps** | G10 (dimensional group-by validation), G11 (adaptive anomaly detection) |
| **Locked decisions** | D3 (100% OSS deterministic statistical baseline in TypeScript over PostgreSQL `quality_results` — rolling median + MAD / EWMA + weekday seasonality, 7–14 run warmup) |

> **Corrected 2026-12-23** ([phase 0](./phase-0-trustworthy-results-and-odcs-conformance.md), [gap analysis](./07-standards-gap-analysis.md)): warm-up gives `LEARNING`, not `PASSED`: a check that has not learnt yet has not passed.

---

## 1. Problem & Goals

1. **Global averages hide localized breakage**: A table-wide 0.5% null rate on `iban` passes a 1% threshold even if `country = 'AT'` suddenly hit 95% nulls after a broken regional connector deploy. Dimensional (group-by) validation catches segment-level failures ranked by business impact while bounding cardinality.
2. **Static thresholds cause alert fatigue or blind spots**: Volume (`rowCount`, `rowsInsertedInWindow`), distributions (`meanValue`, `sumValue`), and noisy defect rates shift across weekdays and growth curves. OpenMetadata gates adaptive thresholds behind paid Collate (requiring Prophet/cmdstanpy and ~5 weeks of profiling). Classifyre already stores every historical `QualityResult` in PostgreSQL — we can deliver fast, transparent, zero-ML-bloat adaptive bounds in 100% Apache-2.0 TypeScript.

---

## 2. Database & Prisma Schema Changes

### Migration: `apps/api/prisma/migrations/<ts>_quality_dimensional_and_adaptive/migration.sql`
```sql
ALTER TABLE "quality_rules"
  ADD COLUMN IF NOT EXISTS "dimension_columns" TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "top_dimensions" INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS "dimension_failure_policy" TEXT NOT NULL DEFAULT 'OVERALL_ONLY',
  ADD COLUMN IF NOT EXISTS "min_rows_per_dimension" INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS "threshold_mode" TEXT NOT NULL DEFAULT 'STATIC',
  ADD COLUMN IF NOT EXISTS "adaptive_config" JSONB;

ALTER TABLE "quality_results"
  ADD COLUMN IF NOT EXISTS "predicted_value" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "effective_min_bound" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "effective_max_bound" DOUBLE PRECISION;

CREATE TABLE IF NOT EXISTS "quality_dimension_results" (
  "id"                   TEXT NOT NULL,
  "result_id"            TEXT NOT NULL,
  "rule_id"              TEXT NOT NULL,
  "evaluated_at"         TIMESTAMPTZ NOT NULL DEFAULT now(),
  "dimension_column"     TEXT NOT NULL,
  "dimension_value"      TEXT NOT NULL,
  "dimension_key"        TEXT NOT NULL,
  "status"               "QualityResultStatus" NOT NULL,
  "measured_value"       DOUBLE PRECISION,
  "rows_checked"         BIGINT,
  "passed_rows"          BIGINT,
  "failed_rows"          BIGINT,
  "passed_pct"           DOUBLE PRECISION,
  "failed_pct"           DOUBLE PRECISION,
  "impact_score"         DOUBLE PRECISION NOT NULL DEFAULT 0,
  "excluded_from_rollup" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "quality_dimension_results_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "quality_dimension_results_result_id_fkey"
    FOREIGN KEY ("result_id") REFERENCES "quality_results"("id") ON DELETE CASCADE,
  CONSTRAINT "quality_dimension_results_rule_id_fkey"
    FOREIGN KEY ("rule_id") REFERENCES "quality_rules"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "quality_dim_results_result_idx"
  ON "quality_dimension_results" ("result_id");
CREATE INDEX IF NOT EXISTS "quality_dim_results_rule_key_eval_idx"
  ON "quality_dimension_results" ("rule_id", "dimension_key", "evaluated_at" DESC);
```

---

## 3. Dimensional (Group-By) Execution

### 3.1 Configuration & Validation (`apps/api/src/governance/quality-rules.ts`)
- Allowed on any column-level `library` rule (`nullValues`, `missingValues`, `invalidValues`, `duplicateValues`, `valuesOutOfRange`, `lengthOutOfRange`, `forbiddenValues`, `forbiddenPattern`, `minValue`, `maxValue`, `meanValue`, `medianValue`, `stdDevValue`, `sumValue`).
- `dimensionColumns`: 0–5 column names (each must exist in `Asset.metadata.columns` and must not equal `columnName`).
- `topDimensions`: integer `1..50` (default `5`).
- `dimensionFailurePolicy`: `'OVERALL_ONLY'` (default — overall rule verdict decides; dimensions are diagnostic) | `'ANY_DIMENSION'` (if any non-excluded dimension fails, the overall rule fails).
- `minRowsPerDimension`: integer `>= 0` (default `10`). Any group with `rowsChecked < minRowsPerDimension` is still reported with `excludedFromRollup: true` so small groups never trigger false-positive rollups under `ANY_DIMENSION`.

### 3.2 Single-Query DuckDB Dimensional SQL (`apps/api/src/governance/quality-sql.ts`)
Unlike OpenMetadata (which runs 2 separate round-trip queries per dimension column: top-N+1, then `WHERE dim NOT IN (...)`), Classifyre compiles **one single DuckDB CTE query per dimension column** that computes top-N ranked by `impact_score` AND aggregates everything else into `'Others'` in one scan:

```sql
WITH __scoped AS (
  SELECT * FROM shop_lake.shop.orders
  -- optional WHERE scopeFilter / USING SAMPLE
),
__grouped AS (
  SELECT
    COALESCE(CAST("country" AS VARCHAR), '__NULL__') AS dim_val,
    COUNT(*) AS rows_checked,
    SUM(CASE WHEN "iban" IS NULL THEN 1 ELSE 0 END) AS measured_val
  FROM __scoped
  GROUP BY 1
),
__totals AS (
  SELECT GREATEST(SUM(rows_checked), 1) AS total_rows FROM __grouped
),
__ranked AS (
  SELECT
    g.dim_val,
    g.rows_checked,
    g.measured_val,
    -- Impact score in [0, 1]: balances group volume share & group failure rate
    CASE WHEN g.rows_checked > 0
      THEN (CAST(g.measured_val AS DOUBLE) / t.total_rows)
           * (CAST(g.measured_val AS DOUBLE) / g.rows_checked)
      ELSE 0.0
    END AS impact_score,
    ROW_NUMBER() OVER (
      ORDER BY
        CASE WHEN g.rows_checked > 0
          THEN (CAST(g.measured_val AS DOUBLE) / t.total_rows)
               * (CAST(g.measured_val AS DOUBLE) / g.rows_checked)
          ELSE 0.0
        END DESC,
        g.rows_checked DESC,
        g.dim_val ASC
    ) AS rn
  FROM __grouped g CROSS JOIN __totals t
)
SELECT
  CASE WHEN rn <= 5 THEN dim_val ELSE 'Others' END AS dimension_value,
  SUM(rows_checked) AS rows_checked,
  SUM(measured_val) AS measured_value,
  MAX(impact_score) AS impact_score,
  CASE WHEN rn <= 5 THEN 0 ELSE 1 END AS is_others
FROM __ranked
GROUP BY 1, 5
ORDER BY is_others ASC, impact_score DESC;
```

- **Performance guard**: Recommend (and warn in UI) setting `scopeFilter` (partition/time window) when enabling `dimensionColumns` on tables with `row_count > 1,000,000`.
- **Live masked inspection per dimension**: Clicking **"Inspect rows"** on a failing dimension row (e.g. `country=AT`) calls Phase 2's `POST .../inspect` with `dimensionFilter: { country: 'AT' }` — immediately showing live masked violating rows for that exact segment!

---

## 4. 100% OSS Adaptive Anomaly Detection (`apps/api/src/governance/quality-anomaly.ts` [NEW])

*Pure TypeScript module, zero external ML dependencies, fully unit-tested.*

### 4.1 Configuration (`QualityRule.adaptiveConfig`)
```ts
export interface AdaptiveConfig {
  /** 'mad' (median + MAD, robust to spikes) or 'ewma' (tracks gradual trends). */
  method: 'mad' | 'ewma';
  /** Number of scaled deviations allowed before failing (default 3.0; range 1.5..6.0). */
  sensitivity: number;
  /** Number of recent non-aborted runs in the baseline window (default 30; range 7..180). */
  windowRuns: number;
  /** Minimum history required before adaptive bounds activate (default 7; range 5..30). */
  minRuns: number;
  /** Optional: compare Mondays against Mondays when >= 4 same-weekday points exist. */
  seasonalWeekday?: boolean;
  /** Direction: 'both' (default), 'upper' (only flag spikes), 'lower' (only flag drops). */
  direction?: 'both' | 'upper' | 'lower';
  /** Optional static fallback evaluated during warmup, instead of no verdict (LEARNING). */
  fallbackThreshold?: { operator: Operator; threshold: Threshold } | null;
}
```

### 4.2 Mathematical Specification

Given historical non-aborted `(evaluatedAt, measuredValue)` samples $X = [x_1, \dots, x_n]$ (newest last, excluding the current measurement $x_{\text{now}}$):

1. **Weekday seasonal selection**: If `seasonalWeekday === true`, let $X_{\text{dow}}$ be samples matching `currentEvaluatedAt.getUTCDay()`. If $|X_{\text{dow}}| \ge \max(4, \lfloor \text{minRuns} / 2 \rfloor)$, use $X_{\text{dow}}$; otherwise fall back to full $X$ and record `evaluationScope.seasonalityUsed = false`.
2. **Warmup guard (eliminates OpenMetadata's silent `±∞` defect)**:
   - If $|X| < \text{minRuns}$:
     - If `fallbackThreshold` is configured: evaluate `meets(fallback.operator, x_now, fallback.threshold)` and record `evaluationScope.baselineWarmup = true`, `baselineCollected = |X|`, `baselineRequired = minRuns`.
     - Otherwise: mark `status = 'LEARNING'` (no verdict: it does not count towards the score and is never shown as passed) with `predictedValue = median(X)` (if $|X| > 0$), `effectiveMinBound = null`, `effectiveMaxBound = null`, and `evaluationScope.baselineWarmup = true` (shown clearly in UI as *"Learning baseline (4/7 runs)"*).
3. **Method A — Rolling Median + MAD (`method: 'mad'`, default)**:
   - $m = \text{median}(X)$
   - $\text{MAD} = \text{median}(|x_i - m|)$
   - Scale estimator $\hat{\sigma} = 1.4826 \cdot \text{MAD}$
   - **Zero-MAD guard** (for constant series like `0, 0, 0, ..., 0` where a sudden `5` must fail, or low-variance discrete counts):
     - If $\hat{\sigma} === 0$: try $\text{IQR} / 1.349$; if still $0$, use standard deviation $s(X)$; if all historical values are strictly identical ($s(X) === 0$), then $\hat{\sigma} = 0$ so any deviation $x_{\text{now}} \ne m$ fails (or respect a small configurable `minAbsoluteFloor`, default `0`).
   - Effective bounds:
     - `predictedValue = m`
     - `effectiveMinBound = direction === 'upper' ? null : m - sensitivity * σ̂`
     - `effectiveMaxBound = direction === 'lower' ? null : m + sensitivity * σ̂`
4. **Method B — EWMA (`method: 'ewma'`, ideal for trending `rowCount` / `sumValue`)**:
   - Smoothing factor $\alpha = 2 / (\min(|X|, 14) + 1)$.
   - Iterate chronologically: $\mu_t = \alpha x_t + (1 - \alpha)\mu_{t-1}$, $v_t = (1 - \alpha)(v_{t-1} + \alpha (x_t - \mu_{t-1})^2)$.
   - `predictedValue = μ_n`, $\hat{\sigma} = \sqrt{v_n}$, bounds $= \mu_n \pm \text{sensitivity} \cdot \hat{\sigma}$.
5. **Verdict**:
   - Passes iff `(effectiveMinBound === null || x_now >= effectiveMinBound)` AND `(effectiveMaxBound === null || x_now <= effectiveMaxBound)`.
   - On failure, `failureText` explains the anomaly clearly: e.g. `"rowCount: 18,420 rows (expected 10,800–13,200; predicted 12,000, MAD 3.0σ) — Daily orders volume"`.
6. **Outlier poisoning protection**: When building the baseline window $X$, optionally exclude historical points whose `QualityIncident.rootCause` was confirmed as a real incident (`MISSING_DATA`, `PIPELINE_ERROR`, `OUT_OF_BOUNDS`) so a multi-day outage does not widen future thresholds!

### 4.3 API Endpoints
- `GET /:namespace/quality-rules/:ruleId/dimensions?resultId=&limit=20` — returns dimensional breakdown for the latest or a specific result, plus per-dimension time-series trend for a selected `dimensionKey`.
- `POST /:namespace/assets/:id/quality/test` — supports dry-running both dimensional rules (previewing top-N + Others) and adaptive rules (showing current computed bounds against existing rule history when editing).

---

## 5. Web UI Updates

- **`apps/web/components/governance/quality-rule-builder.tsx`**:
  - **Threshold mode toggle**: `Static threshold` vs `Adaptive (Anomaly Detection)` with method (`Median + MAD` / `EWMA`), sensitivity slider (`1.5σ` Strict – `4.0σ` Relaxed, default `3.0σ`), warmup runs (`7` default), direction (`Both / Spikes only / Drops only`), and `Weekday seasonality` checkbox.
  - **Dimensional breakdown toggle**: multi-select `dimensionColumns` (from table columns), `topDimensions` (default 5), `dimensionFailurePolicy` (`Overall only` / `Fail if any segment fails`), and `minRowsPerDimension`.
- **`apps/web/components/governance/quality-step.tsx` & [NEW] `quality-dimension-drawer.tsx`**:
  - For adaptive rules: render an **expected-band sparkline/area chart** showing actual `measuredValue` line overlaid on the shaded `[effectiveMinBound, effectiveMaxBound]` band and `predictedValue` center line (with explicit *"Learning baseline (k/N)"* pill during warmup).
  - For dimensional rules: render a `Dimensions (N)` chip opening the breakdown table (segment value, status badge, rows checked, failed count/%, impact bar, and one-click **"Inspect failing rows"** scoped to that segment).
- Add EN & DE i18n keys.

---

## 6. Verification & Acceptance Criteria

### Automated Tests
```bash
cd apps/api && bunx prisma generate && bun check-types
cd apps/api && bun test -- src/governance/quality-anomaly.spec.ts src/governance/quality-sql.spec.ts src/governance/quality-g4.spec.ts
bun --filter web typecheck && bun --filter web lint
```

### Required Test Cases
1. **MAD anomaly math**:
   - Stable series `[100, 102, 98, 101, 99, 100, 103]` → `101` passes; `150` fails with accurate `predictedValue`, `effectiveMinBound`, `effectiveMaxBound`.
   - Zero-MAD constant series `[0, 0, 0, 0, 0, 0, 0]` → `0` passes; `1` fails (no divide-by-zero or silent pass).
   - Outlier resistance: one prior spike in history does not inflate MAD bounds.
   - Warmup (`< minRuns`): never returns `±∞`; respects `fallbackThreshold` or records `baselineWarmup: true`.
   - Weekday seasonality: Monday traffic dip doesn't false-alarm when Mondays are compared against Mondays.
2. **Dimensional DuckDB execution**:
   - Table with 10 countries and `topDimensions = 3` produces exactly 3 named groups + 1 `'Others'` row in a single query, ranked by `impactScore`.
   - Group with 4 rows when `minRowsPerDimension = 10` is recorded with `excludedFromRollup: true` and does NOT fail the rule under `ANY_DIMENSION`.
   - Group with 50 rows and 50% failures DOES fail the rule under `ANY_DIMENSION` even when overall failure rate is below threshold.
3. **Scoped live inspection**: Inspecting a failing dimensional group passes `dimensionFilter` to `POST .../inspect` and enforces live masks/row filters.

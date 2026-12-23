# Phase 1 (DQ-1) · Durable Execution, Result Provenance, Scope Slicing & Retention

*Part of [PRD DQ2 · Sovereign Data Quality Platform Evolution](./README.md). Must land before Phases 2–6.*

| | |
| --- | --- |
| **Status** | Planned, 2026-12-16 |
| **Size** | M |
| **Closes gaps** | G1 (in-memory fire-and-forget eval), G2 (ambiguous result status, missing provenance & retention), G12 (large-table scoping) |
| **Depends on** | GOV G-3/G-4 (`QualityService`, `QualityWorker`, `quality-sql.ts`, `MaintenanceService`, `DomainEventsService`) |

> **Corrected 2026-12-23** ([phase 0](./phase-0-trustworthy-results-and-odcs-conformance.md), [gap analysis](./07-standards-gap-analysis.md)): `LEARNING` added to the status enum; the score never counts `ABORTED` or `LEARNING` as passed; the scope CTE keeps DQ-0's `COALESCE`.

---

## 1. Problem & Goals

Today's quality execution engine has four foundational gaps that will break under production load or block later phases:

1. **Fragile background execution**: `QualityService.evaluate()` (`apps/api/src/governance/quality.service.ts:655-666`) dispatches whole-table queries via an unawaited in-memory `void (async () => ...)()` loop. An API pod restart silently drops every queued table until the next scan or cron tick. Meanwhile, `QualityWorker.tick()` (`quality.worker.ts:55-60`) stamps `lastScheduledAt` *before* evaluation starts.
2. **Ambiguous result state & thin provenance**: `QualityResult` only has `(measuredValue, passed, error)`. An errored/aborted query stores `passed: false` alongside `error`. DQ-0 already counts such rules as `unmeasured` everywhere a score is shown; what is missing is a status stored on the result. Results lack `rowsChecked`, `passedRows`/`failedRows`, `durationMs`, `appliedThreshold` (so editing a rule retroactively obscures history), and `evaluationScope`.
3. **No large-table slicing**: Every `library` rule scans 100% of the table. Large fact tables need a clean partition/time-window `scopeFilter` (and opt-in `samplePercent`) that applies identically to numerator and denominator and is honestly recorded on the result.
4. **Unbounded table growth & partial events**: `quality_results` and `quality_evaluations` have no retention purge job in `MaintenanceService`, and `DomainEvent` only emits `governance.quality_failing` (not recovery or aborted runs).

### Goals
- Move table rule execution onto a durable, per-namespace **pg-boss** queue (`governance-quality-eval`) with asset-level deduplication and restart resilience.
- Introduce a single monotonic `QualityService.recordResults()` write hub (used by inline rules, worker runs, and later external ingestion).
- Upgrade `QualityResult` to an explicit status `PASSED | FAILED | ABORTED | LEARNING` (`LEARNING` is written from DQ-5 on, but belongs in the enum now: PostgreSQL enums are awkward to extend) with immutable provenance snapshots (`rowsChecked`, `passedRows`, `failedRows`, `passedPct`, `failedPct`, `durationMs`, `appliedThreshold`, `evaluationScope`, `errorDetails`).
- Support CTE-based `scopeFilter` and `samplePercent` on `QualityRule`.
- Emit `governance.quality_recovered` and `governance.quality_aborted` domain events.
- Add configurable retention pruning (default **400 days**) to `MaintenanceService`.

---

## 2. Database & Prisma Schema Changes

> [!IMPORTANT]
> Follow the PostgreSQL enum rule: the enum creation MUST be in its own migration file before any migration that references it.

### Migration 1: `apps/api/prisma/migrations/<ts1>_quality_result_status_enum/migration.sql`
```sql
DO $$ BEGIN
  CREATE TYPE "QualityResultStatus" AS ENUM ('PASSED', 'FAILED', 'ABORTED', 'LEARNING');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
```

### Migration 2: `apps/api/prisma/migrations/<ts2>_quality_provenance_and_scoping/migration.sql`
```sql
ALTER TABLE "quality_rules"
  ADD COLUMN IF NOT EXISTS "auto_close_incident" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "scope_filter" TEXT,
  ADD COLUMN IF NOT EXISTS "sample_percent" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "inspection_sql" TEXT;

ALTER TABLE "quality_results"
  ADD COLUMN IF NOT EXISTS "status" "QualityResultStatus" NOT NULL DEFAULT 'PASSED',
  ADD COLUMN IF NOT EXISTS "rows_checked" BIGINT,
  ADD COLUMN IF NOT EXISTS "passed_rows" BIGINT,
  ADD COLUMN IF NOT EXISTS "failed_rows" BIGINT,
  ADD COLUMN IF NOT EXISTS "passed_pct" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "failed_pct" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "duration_ms" INTEGER,
  ADD COLUMN IF NOT EXISTS "applied_threshold" JSONB,
  ADD COLUMN IF NOT EXISTS "evaluation_scope" JSONB,
  ADD COLUMN IF NOT EXISTS "error_details" JSONB,
  ADD COLUMN IF NOT EXISTS "incident_id" TEXT;

-- Backfill existing rows deterministically
UPDATE "quality_results"
SET "status" = CASE
  WHEN "error" IS NOT NULL THEN 'ABORTED'::"QualityResultStatus"
  WHEN "passed" = true THEN 'PASSED'::"QualityResultStatus"
  ELSE 'FAILED'::"QualityResultStatus"
END;

CREATE INDEX IF NOT EXISTS "quality_results_status_evaluated_at_idx"
  ON "quality_results" ("status", "evaluated_at" DESC);
CREATE INDEX IF NOT EXISTS "quality_results_evaluated_at_idx"
  ON "quality_results" ("evaluated_at");
```

### Prisma Model Updates (`apps/api/prisma/schema.prisma`)
- Add `enum QualityResultStatus { PASSED FAILED ABORTED LEARNING }`.
- Add the new fields to `QualityRule` and `QualityResult` (keep `passed Boolean` synced as `status === 'PASSED'` for backwards compatibility with existing queries during rollout).

---

## 3. Backend Design

### 3.1 Durable pg-boss Queue (`apps/api/src/governance/quality.worker.ts`)
- Add queue constant `QUALITY_EVAL_QUEUE = 'governance-quality-eval'`.
- Register worker per namespace in `QualityWorker.registerForNamespace()`:
  - `localConcurrency: 2` (matches `MAX_ACTIVE_SYSTEM = 2` per workspace so workers naturally enforce concurrency without the 5-second sleep-polling loop in `startWhenFree`).
  - Retry policy: `retryLimit: 2`, `retryDelay: 30`, `retryBackoff: true`, `expireInSeconds: 600`.
- Job payload:
  ```ts
  export interface QualityEvalJobData {
    assetId: string;
    trigger: 'scan' | 'manual' | 'schedule' | 'suite';
    ruleIds?: string[];
    runnerId?: string | null;
    actorRef?: string | null;
    evaluationId: string;
  }
  ```
- **Deduplication**: Enqueue with `singletonKey: `quality-eval:${assetId}:${trigger}`` and `singletonSeconds: 30` (accounting for pg-boss completed singleton retention per Engineering Rule #8).
- **Schedule safety**: In `QualityWorker.tick()`, enqueue jobs for due assets first, and update `QualityRule.lastScheduledAt` only for rules whose job was enqueued (or inside a single transaction with `QualityEvaluation` creation).
- Remove the unawaited `void (async () => ...)()` block from `QualityService.evaluate()`.

### 3.2 Single Monotonic Result-Write Hub (`apps/api/src/governance/quality.service.ts`)
Extract `recordResults(input: RecordRuleResultsInput)` as the **only** method that persists `QualityResult` rows and updates downstream state:

```ts
export interface RuleMeasurementInput {
  ruleId: string;
  evaluatedAt: Date;
  status: 'PASSED' | 'FAILED' | 'ABORTED' | 'LEARNING';
  measuredValue: number | null;
  rowsChecked?: bigint | null;
  passedRows?: bigint | null;
  failedRows?: bigint | null;
  passedPct?: number | null;
  failedPct?: number | null;
  durationMs?: number | null;
  appliedThreshold: { operator: string; threshold: Threshold; unit: string };
  evaluationScope: EvaluationScope;
  error?: string | null;
  errorDetails?: { code: string; message: string } | null;
}
```

**Rules enforced inside `recordResults()`**:
1. **Timestamp monotonicity**: Query the newest existing `QualityResult.evaluatedAt` for `ruleId`. Persist the new `QualityResult` row always (so historical backfills work), but **only** update findings/incidents and emit domain events if `input.evaluatedAt >= latestExistingEvaluatedAt` (eliminates OpenMetadata's 2.0.4 late-result race bug).
2. **Error redaction**: Always pass `error` and `errorDetails.message` through `redactQueryError()`.
3. **Transition detection**: Compare the previous non-aborted status with the new status:
   - `PASSED/none → FAILED`: raise/reopen `QUALITY` finding (and in Phase 3 open `QualityIncident`), emit `governance.quality_failing` + notify owner/stewards.
   - `FAILED → PASSED`: if `rule.autoCloseIncident` is `true`, resolve finding ("Quality rule passes again"); emit `governance.quality_recovered` + notify owner/stewards.
   - `any → ABORTED`: do **not** resolve an open failure finding; emit `governance.quality_aborted` (rate-limited: once per consecutive abort streak, not on every tick).
   - `ABORTED` and `LEARNING` are never a pass: neither counts towards `qualityScore`; `ABORTED` counts as `unmeasured` (DQ-0), `LEARNING` is shown on its own.
   - A certified Data Product stays certified through `ABORTED` (`measuredStatus`, DQ-0): only what was measured suspends it.

### 3.3 CTE-Based Scope & Sampling Compilation (`apps/api/src/governance/quality-sql.ts`)
Update `compileQuality()` to support `scopeFilter` and `samplePercent`:

1. **Validation of `scopeFilter`** (`apps/api/src/governance/quality-rules.ts`):
   - Validate via `scalarQueryProblem()` (no `;`, no `--` / `/*`, no `$$`, no `E'...'`, balanced parens; max 1,000 chars).
   - Also validated at execution time by `apps/cli/src/query/gate.py` (SQLGlot AST allowlist — no unauthorized tables or functions).
   - `samplePercent`: number strictly in `(0, 100]` or `null`.
2. **Grouping rules by scope**:
   - Rules on the same asset sharing the same `(scopeFilter, samplePercent)` still compile into **one single `SELECT`**!
   - If an asset has rules with different scopes (e.g. a whole-table `rowCount` and a 7-day `scopeFilter` column check), partition rules by scope key and run one `SELECT` per distinct scope (never silently mixing sampled and unsampled metrics!).
3. **CTE shape** (ensures numerator AND denominator read the identical slice — fixing OpenMetadata's `partitionExpression` defect):
   ```sql
   WITH __scoped AS (
     SELECT * FROM shop_lake.shop.orders
     WHERE (event_date >= CURRENT_DATE - INTERVAL '7 days')
     USING SAMPLE 10 PERCENT (bernoulli) -- omitted if samplePercent is null
   )
   SELECT COUNT(*) AS q__rows,
          COALESCE(SUM(CASE WHEN "email" IS NULL THEN 1 ELSE 0 END), 0) AS q_0
   FROM __scoped
   ```
   *(Verify DuckDB `USING SAMPLE` support in `apps/cli/src/query/gate.py`; if `exp.TableSample` needs explicit allowlisting in `gate.py`, allow only percentage Bernoulli sampling and refuse arbitrary table functions.)*
4. **`evaluationScope` JSON recorded on every result**:
   ```json
   {
     "mode": "partitioned",
     "scopeFilter": "event_date >= CURRENT_DATE - INTERVAL '7 days'",
     "samplePercent": null,
     "extrapolated": false
   }
   ```
   - `mode`: `'full'` | `'partitioned'` | `'sampled'` | `'partitioned_sampled'` | `'metadata'` | `'detector'` | `'external'`.
   - Always include `extrapolated: false` so consumers know counts reflect the evaluated slice.

### 3.4 Domain Events & Webhooks (`apps/api/src/events/domain-event-catalog.ts`)
Register two new governance events in `domain-event-catalog.ts` and `packages/schemas/src/schemas/domain_events.json`:
- `governance.quality_recovered` (`category: 'governance'`, subject: asset, data: `{ assetId, assetName, ruleId, ruleKey, ruleName, severity, measuredValue, previousFailedAt }`).
- `governance.quality_aborted` (`category: 'governance'`, subject: asset, data: `{ assetId, assetName, ruleId, ruleKey, ruleName, errorCode, errorMessage }`).
- Wire `GovernanceNotifier` (`apps/api/src/governance/governance-notifier.ts`) to send `GOVERNANCE_QUALITY_RECOVERED` and `GOVERNANCE_QUALITY_ABORTED` to effective owners/stewards.

### 3.5 Retention Purge (`apps/api/src/maintenance/`)
- Add `quality_results` and `quality_evaluations` maintenance dataset to `apps/api/src/maintenance/maintenance.datasets.ts` and `maintenance.service.ts`.
- Default retention: **400 days** (configurable via instance settings `qualityResultsRetentionDays`, min 7, max 3650).
- Purge deletes in bounded batches (`DELETE ... WHERE id IN (SELECT id FROM quality_results WHERE evaluated_at < $cutoff LIMIT 10000)`), keeping at least the **1 most recent result per enabled rule** so an asset's score never blanks out if a rule hasn't run recently.
- Clean up orphaned `QualityEvaluation` rows whose results were all pruned.

---

## 4. API & DTO Changes

- `QualityRuleDto` (`apps/api/src/governance/governance.dto.ts`): add `autoCloseIncident`, `scopeFilter`, `samplePercent`.
- `RuleResultDto`: add `status: 'PASSED' | 'FAILED' | 'ABORTED' | 'LEARNING'`, `rowsChecked`, `passedRows`, `failedRows`, `passedPct`, `failedPct`, `durationMs`, `appliedThreshold`, `evaluationScope`, `errorDetails`.
- `SaveQualityRuleDto`: accept optional `autoCloseIncident`, `scopeFilter`, `samplePercent`.
- Regenerate `openapi.json` and `@workspace/api-client`, updating `packages/api-client/src/client.ts`.

---

## 5. Web UI Updates

- **`apps/web/components/governance/quality-step.tsx`**:
  - Render explicit 3-state badges (`Passed` / `Failed` / `Aborted`) using `status-tone.ts`.
  - Show `rowsChecked` + `passedRows`/`failedRows` + `durationMs` + a subtle `Scoped` / `Sampled (X%)` pill when `evaluationScope.mode !== 'full'`.
  - History bars render tooltip with `appliedThreshold` from that run (not today's edited threshold).
- **`apps/web/components/governance/quality-rule-builder.tsx`**:
  - Add an expandable **Advanced scope & behavior** section:
    - `scopeFilter` (SQL `WHERE` predicate input, with clear helper text + live dry-run support)
    - `samplePercent` (optional percentage, with warning banner on `rowCount`/`sum` rules that sampled results are not extrapolated)
    - `autoCloseIncident` toggle (default ON)
- Add EN & DE i18n keys to `apps/web/i18n/en.json` and `apps/web/i18n/de.json`.

---

## 6. Verification & Acceptance Criteria

### Automated Tests
```bash
cd apps/api && bunx prisma generate && bun check-types
cd apps/api && bun test -- src/governance/ src/events/ src/maintenance/
cd apps/cli && uv run pytest tests/test_query.py
bun --filter web typecheck && bun --filter web lint
```

### Required Test Cases
1. **Queue durability**: `evaluate()` enqueues `governance-quality-eval` jobs and returns immediately without running an in-process background IIFE; duplicate triggers coalesce cleanly.
2. **Monotonicity**: Posting a result with `evaluatedAt` older than the latest stored result persists the row but does NOT resolve or reopen findings/events.
3. **Scope CTE compilation**: `compileQuality()` groups rules by `(scopeFilter, samplePercent)`, wraps the table in `WITH __scoped AS (...)`, and keeps numerator + denominator on the exact same slice; unsafe `scopeFilter` returns `400`.
4. **3-state status & events**: `PASSED → FAILED` emits `governance.quality_failing`; `FAILED → PASSED` emits `governance.quality_recovered`; query failure records `ABORTED` + redacted `errorDetails` + emits `governance.quality_aborted` once without closing an open finding.
5. **Retention purge**: `MaintenanceService` deletes results older than 400 days in batches while preserving the latest result of every enabled rule.

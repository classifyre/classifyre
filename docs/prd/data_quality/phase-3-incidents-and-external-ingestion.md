# Phase 3 (DQ-3) · Quality Incident Manager (MTTA/MTTR) & External Result Push API (dbt / GX / Soda)

*Part of [PRD DQ2 · Sovereign Data Quality Platform Evolution](./README.md). Builds on [Phase 1](./phase-1-durable-execution-and-provenance.md).*

| | |
| --- | --- |
| **Status** | Planned, 2026-12-16 |
| **Size** | L |
| **Closes gaps** | G6 (incident lifecycle, root-cause reasons, MTTA/MTTR, grouped triage), G7 (external result ingestion for dbt, Great Expectations, Soda, CI) |
| **Locked decisions** | D1 (dedicated `QualityIncident` linked 1:1 to `QUALITY` `Finding`), D5 (single `recordResults()` hub) |

> **Corrected 2026-12-23** ([phase 0](./phase-0-trustworthy-results-and-odcs-conformance.md), [gap analysis](./07-standards-gap-analysis.md)): incidents get a due date, a measured impact and proof of resolution; opened-to-acknowledged is MTTA, not MTTD.

---

## 1. Problem & Goals

1. **Thin incident workflow**: Today a failing rule creates a `Finding` (`OPEN`) and immediately resolves it on the next passing run (`quality.service.ts:642-647`). Teams cannot acknowledge an alert (`ACK`), assign an owner (`ASSIGNED`), record a structured root cause (`MISSING_DATA`, `UPSTREAM_BREAKAGE`, `SCHEMA_DRIFT`, etc.), measure **mean time to acknowledge and to resolve (MTTA/MTTR)**, group noisy failures by table/source/owner, or keep a transient flap open for post-mortem (`autoCloseIncident: false`).
2. **Closed to external engines**: Organizations running **dbt tests**, **Great Expectations 1.x**, **Soda Core**, or CI SQL checks have no way to land their test results into Classifyre's governance catalog, ODCS scores, Incident Manager, webhooks, lineage RCA, or Watchdog agents.

### Goals
- Introduce `QualityIncident` with a clean `NEW → ACK → ASSIGNED → RESOLVED` state machine, 1:1 linked to the rule's `QUALITY` `Finding`, with final-resolution semantics, MTTA/MTTR tracking, grouped views, and one-click escalation to a Classifyre `Case`.
- Add the `external` rule type and a batch `POST /quality/results` ingestion API (plus dedicated dbt `run_results.json` and Great Expectations 1.x adapters) routed through `QualityService.recordResults()` so external engines get the full Incident Manager, webhooks, lineage, and agent loop for free.
- Build the workspace **Data Quality Hub** (`/<ws>/quality`) for grouped incident triage, MTTA/MTTR dashboards, and Rule Library management.

---

## 2. Database & Prisma Schema Changes

### Migration 1 (Enums only): `apps/api/prisma/migrations/<ts1>_quality_incident_enums/migration.sql`
```sql
DO $$ BEGIN
  CREATE TYPE "QualityIncidentStatus" AS ENUM ('NEW', 'ACK', 'ASSIGNED', 'RESOLVED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "QualityRootCause" AS ENUM (
    'FALSE_POSITIVE',
    'MISSING_DATA',
    'DUPLICATES',
    'OUT_OF_BOUNDS',
    'UPSTREAM_BREAKAGE',
    'SCHEMA_DRIFT',
    'PIPELINE_ERROR',
    'OTHER'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
```

### Migration 2 (Tables & Partial Unique Index): `apps/api/prisma/migrations/<ts2>_quality_incidents_and_external/migration.sql`
```sql
CREATE TABLE IF NOT EXISTS "quality_incidents" (
  "id"                    TEXT NOT NULL,
  "rule_id"               TEXT NOT NULL,
  "asset_id"              TEXT NOT NULL,
  "finding_id"            TEXT,
  "case_id"               TEXT,
  "status"                "QualityIncidentStatus" NOT NULL DEFAULT 'NEW',
  "severity"              "Severity" NOT NULL,
  "assignee_ref"          TEXT,
  "failure_summary"       TEXT NOT NULL,
  "root_cause"            "QualityRootCause",
  "resolution_comment"    TEXT,
  "due_at"                TIMESTAMPTZ,
  "impact"                JSONB,
  "resolved_by_result_id" TEXT,
  "resolved_by"           TEXT,
  "auto_resolved"         BOOLEAN NOT NULL DEFAULT false,
  "opened_at"             TIMESTAMPTZ NOT NULL DEFAULT now(),
  "acknowledged_at"       TIMESTAMPTZ,
  "resolved_at"           TIMESTAMPTZ,
  "time_to_response_ms"   INTEGER,
  "time_to_resolution_ms" INTEGER,
  "failure_count"         INTEGER NOT NULL DEFAULT 1,
  "last_failed_at"        TIMESTAMPTZ NOT NULL DEFAULT now(),
  "history"               JSONB NOT NULL DEFAULT '[]'::jsonb,
  "created_at"            TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at"            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "quality_incidents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "quality_incidents_rule_id_fkey"
    FOREIGN KEY ("rule_id") REFERENCES "quality_rules"("id") ON DELETE CASCADE,
  CONSTRAINT "quality_incidents_asset_id_fkey"
    FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE
);

-- Guarantee at most ONE open incident per rule at the database layer
CREATE UNIQUE INDEX IF NOT EXISTS "quality_incidents_one_open_per_rule"
  ON "quality_incidents" ("rule_id")
  WHERE "status" <> 'RESOLVED';

CREATE INDEX IF NOT EXISTS "quality_incidents_asset_status_idx"
  ON "quality_incidents" ("asset_id", "status");
CREATE INDEX IF NOT EXISTS "quality_incidents_assignee_status_idx"
  ON "quality_incidents" ("assignee_ref", "status");
CREATE INDEX IF NOT EXISTS "quality_incidents_status_opened_idx"
  ON "quality_incidents" ("status", "opened_at" DESC);
CREATE INDEX IF NOT EXISTS "quality_incidents_finding_idx"
  ON "quality_incidents" ("finding_id");

-- Add FK from quality_results.incident_id (column added in Phase 1)
DO $$ BEGIN
  ALTER TABLE "quality_results"
    ADD CONSTRAINT "quality_results_incident_id_fkey"
    FOREIGN KEY ("incident_id") REFERENCES "quality_incidents"("id") ON DELETE SET NULL;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Idempotency key for external result pushes (one result per rule per timestamp)
CREATE UNIQUE INDEX IF NOT EXISTS "quality_results_rule_evaluated_at_uniq"
  ON "quality_results" ("rule_id", "evaluated_at");
```

---

## 3. Quality Incident Manager Design (`apps/api/src/governance/quality-incidents.service.ts`)

### 3.1 Lifecycle & Invariants (Decision D1)

```mermaid
stateDiagram-v2
  [*] --> NEW: Failing result (monotonic)\ngetOrCreateIncident()
  NEW --> ACK: Human acknowledges\n(stamps timeToResponseMs)
  NEW --> ASSIGNED: Assign principal\n(auto-assign if configured,\nstamps timeToResponseMs)
  ACK --> ASSIGNED: Assign / reassign
  ASSIGNED --> ASSIGNED: Reassign / change severity
  NEW --> RESOLVED: Manual resolve (rootCause + comment)\nOR passing result if autoCloseIncident=true
  ACK --> RESOLVED: Manual resolve\nOR passing result if autoCloseIncident=true
  ASSIGNED --> RESOLVED: Manual resolve\nOR passing result if autoCloseIncident=true
  RESOLVED --> [*]: Final — next failure opens a NEW incident id
```

1. **One open incident per failing rule**: On a monotonic `FAILED` result inside `QualityService.recordResults()`:
   - Upsert the `QUALITY` `Finding` (existing R9 behavior).
   - Call `QualityIncidentsService.getOrCreateForFailure(rule, asset, result, findingId)`:
     - If an open incident (`status <> 'RESOLVED'`) exists for `rule.id`: update `failureCount += 1`, `lastFailedAt = result.evaluatedAt`, `failureSummary = content`, and stamp `result.incidentId = open.id`. Do **not** spam `incident_opened` again.
     - Else: insert a new `QualityIncident` (`status: 'NEW'`, or `'ASSIGNED'` if workspace setting `autoAssignQualityIncidentsToOwner` is enabled and the asset has an effective `OWNER`), stamp `result.incidentId`, emit `governance.quality_incident_opened`.
2. **Opt-in auto-close on recovery**: On a monotonic `PASSED` result:
   - If `rule.autoCloseIncident === true` and an open incident exists: transition it to `RESOLVED` (`autoResolved: true`, `resolvedBy: 'system:quality'`, `resolutionComment: 'Rule passed again'`, `timeToResolutionMs = now - openedAt`) and resolve the linked `Finding`.
   - If `rule.autoCloseIncident === false`: leave the incident `OPEN` (add a `history` note `"Rule passed at <ts>; awaiting manual resolution"`), so owners still investigate transient breakages.
3. **Final resolution**: `transition()` rejects any transition out of `RESOLVED` with `409 INCIDENT_ALREADY_RESOLVED` ("Resolved incidents cannot be reopened; a new failure opens a new incident").
4. **MTTA / MTTR metrics**:
   - `timeToResponseMs`: computed once on the first transition out of `NEW` (`acknowledgedAt - openedAt`).
     This is time to **acknowledge** (MTTA). Time to **detect** (MTTD) is from when the data went wrong to `openedAt`, and is only known when a result carries that moment (a partition or load time); show it only then.
   - `timeToResolutionMs`: computed on transition to `RESOLVED` (`resolvedAt - openedAt`).
5. **1:1 Finding sync**:
   - Resolving a `QualityIncident` with `rootCause: 'FALSE_POSITIVE'` marks the linked `Finding` as `FALSE_POSITIVE` (respecting existing Finding review semantics so subsequent runs honor the human verdict).
   - Resolving with any other root cause marks the linked `Finding` as `RESOLVED`.
6. **One-click escalation to `Case`**:
   - `POST /quality/incidents/:id/escalate-case` creates a Classifyre `Case` (or attaches to an existing `caseId`), attaches the linked `Finding` and `Asset` as `CaseEvidence`, sets `QualityIncident.caseId`, and writes a `CaseActivity` entry.

7. **What an auditor asks for** (the ECB's risk-data guide expects an issue register with severity, root cause, impact, owner, deadline and evidence):
   - `dueAt`: from the severity by default (workspace setting), changeable by whoever may triage; overdue incidents are a filter and an event.
   - `impact`: measured when the incident opens and when it closes, not typed in: Data Products and output ports that read the table, distinct readers in the last 30 days, critical data elements among the rule's columns.
   - `resolvedByResultId`: the passing result that proves the fix. A manual resolution without one is allowed, and shown as "not verified by a check".

### 3.2 Grouped Incidents & MTTA/MTTR Aggregation
- `GET /quality/incidents` — filterable by `status` (`open | NEW | ACK | ASSIGNED | RESOLVED`), `severity`, `assigneeRef` (`me | unassigned | user:... | group:...`), `assetId`, `sourceId`, `dimension`, `templateId`, `platform`, `days`.
- `GET /quality/incidents/groups?groupBy=asset|source|template|owner&days=7` — pure PostgreSQL aggregation over `quality_incidents WHERE status <> 'RESOLVED'` (no Elasticsearch needed, O(open incidents)):
  - Returns per group: `groupKey`, `label`, `openCount`, `worstSeverity`, `mostActionableStatus` (`ASSIGNED > ACK > NEW`), `statusCounts`, `assignees[]`, `firstSeenAt`, `lastFailedAt`, and 7-day open-incident trend (`trend: number[]`, `trendDirection: 'RISING' | 'FALLING' | 'STEADY'`).
- `GET /quality/incidents/metrics?days=30&sourceId=&ownerRef=`:
  - Returns `{ opened, resolved, openNow, mttaAvgMs, mttaP50Ms, mttaP95Ms, mttrAvgMs, mttrP50Ms, mttrP95Ms, resolutionRatePct, byRootCause[] }`.
- `PATCH /quality/incidents/:id` — transition status, assign, edit severity, resolve (`rootCause` + `resolutionComment` required when resolving manually).
- `POST /quality/incidents/bulk` — bulk Ack, Assign, Severity change, or Resolve (max 100 ids per request).

### 3.3 Permissions & Domain Events
- **Permissions**: Any caller who can govern the asset (`asset.govern` or effective `OWNER`/`STEWARD` of the asset or its source) OR holds `finding.triage` can Ack/Assign/Resolve quality incidents. Writes audited as `governance.quality.incident.<action>`.
- **Domain Events** (`apps/api/src/events/domain-event-catalog.ts`):
  - `governance.quality_incident_opened`
  - `governance.quality_incident_updated` (Ack / Assign / Severity)
  - `governance.quality_incident_resolved` (includes `rootCause`, `autoResolved`, `timeToResolutionMs`)

---

## 4. External Result Ingestion API (`apps/api/src/governance/quality-ingest.service.ts`)

### 4.1 `external` Rule Type (`apps/api/src/governance/quality-rules.ts`)
- Add `external: { assertion: 'result' }` to `METRICS`.
- `arguments` shape: `{ platform: 'dbt' | 'great_expectations' | 'soda' | 'custom', externalId?: string, externalUrl?: string, metadata?: Record<string, unknown> }`.
- Never scheduled or executed by Classifyre's `QualityWorker` or `compileQuality()`.
- Counts toward the asset's ODCS weighted `qualityScore`, checklist, lineage health, and Incident Manager identically to native rules.

### 4.2 Unified Batch Push Endpoint
- **Route**: `POST /:namespace/quality/results`
- **Access**: Requires `asset.govern` (or a workspace bot/service token with `asset.govern`).
- **Payload** (max 500 items per request, strictly validated in service):
  ```ts
  interface IngestQualityResultItem {
    /** Identify the asset by UUID, URN, or SQL name (`source.schema.table`). */
    assetId?: string;
    assetUrn?: string;
    tableName?: string;
    ruleKey: string;
    ruleName?: string;
    description?: string;
    columnName?: string | null;
    platform: 'dbt' | 'great_expectations' | 'soda' | 'custom';
    dimension?: string;        // defaults to 'accuracy'
    severity?: QualitySeverity; // defaults to 'MEDIUM'
    autoCreateRule?: boolean;  // default true
    timestamp: string;         // ISO-8601 UTC (required; rejects naive/unparseable dates)
    status: 'PASSED' | 'FAILED' | 'ABORTED';
    measuredValue?: number | null;
    rowsChecked?: number | null;
    passedRows?: number | null;
    failedRows?: number | null;
    durationMs?: number | null;
    message?: string | null;
    error?: string | null;
    externalId?: string;
    externalUrl?: string;
  }
  ```
- **Per-Item Isolation (Avoiding OM Defect #2)**:
  - Each item runs in its own try/catch so a single unknown asset or invalid timestamp NEVER drops the remaining 499 items.
  - Duplicate `(ruleId, evaluatedAt)` returns `{ ruleKey, outcome: 'duplicate' }` (HTTP 200 idempotent, never fails the batch).
  - Every accepted item funnels through **`QualityService.recordResults()`** (D5) so incidents, findings, domain events, webhooks, and Watchdog agents fire automatically!
- **Response**: `{ accepted: number, duplicates: number, failed: number, items: [{ index, ruleKey, assetId?, resultId?, incidentId?, outcome: 'accepted' | 'duplicate' | 'error', error? }] }`.

### 4.3 Native Adapters for dbt & Great Expectations 1.x
- **`POST /:namespace/quality/ingest/dbt`**:
  - Accepts `{ manifest, runResults, sources? /* freshness */, sourceId? }`.
  - Resolves dbt nodes to Classifyre `Asset`s via URN / `(database, schema, table)` match.
  - Maps dbt test statuses: `pass` → `PASSED`, `fail` / `warn` (configurable `warnAsFailure?: boolean`) → `FAILED`, `error` → `ABORTED`.
  - Maps dbt `sources.json` freshness results into `external` rules with `dimension: 'timeliness'`.
- **`POST /:namespace/quality/ingest/gx`**:
  - Accepts Great Expectations 1.x `ExpectationSuiteValidationResult` JSON + `{ assetId | assetUrn | tableName }`.
  - Maps each expectation result (`expectation_config.type`, `kwargs.column`, `result.element_count`, `result.unexpected_count`, `success`, UTC `meta.run_id.run_time`) into `IngestQualityResultItem`s (preserving exact row counts & UTC timestamps — avoiding OM's naive `datetime.now()` and missing-row-count defects!).

---

## 5. Web UI Updates

- **New workspace page `/<ws>/quality`** (sidebar entry under *Governance* / *Intelligence*, plus deep-links from Dashboard & Asset Quality tab):
  - **Tab 1 · Summary**: Coverage KPIs, overall quality score, score by dimension, daily Pass/Fail/Abort trend, and **MTTA / MTTR response & resolution time chart**.
  - **Tab 2 · Incidents**: Grouped view (`By Asset | By Source | By Template | By Owner`) + flat filterable list with inline actions (**Acknowledge**, **Assign** via `PrincipalPicker`, **Resolve** modal with required `rootCause` + comment, **Inspect failing rows**, **Escalate to Case**).
  - **Tab 3 · Rules**: Workspace-wide rule explorer (filter by source, dimension, platform `classifyre | dbt | great_expectations | soda`, status).
  - **Tab 4 · Rule Library & Dimensions**: CRUD for `QualityRuleTemplate` and `QualityDimension` from Phase 2.
- **Asset Quality Step (`quality-step.tsx`)**:
  - Show inline Incident badge (`NEW` / `ACK` / `ASSIGNED to <ActorChip>`) on failing rules with quick Ack/Assign/Resolve popover.
  - Show platform chip (`dbt`, `GX`, `Soda`) on `external` rules (read-only execution config, full incident & history view).
- Add EN & DE i18n keys (`apps/web/i18n/en.json`, `de.json`) and register `/quality` in `apps/web/next.config.mjs` if top-level routing requires it.

---

## 6. Verification & Acceptance Criteria

### Automated Tests
```bash
cd apps/api && bunx prisma generate && bun check-types
cd apps/api && bun test -- src/governance/quality-incidents.spec.ts src/governance/quality-ingest.spec.ts
bun --filter web typecheck && bun --filter web lint
```

### Required Test Cases
1. **Incident uniqueness & lifecycle**: Two consecutive failures on the same rule reuse 1 `QualityIncident` (`failureCount: 2`); resolving it is final (`409` on reopen); a subsequent failure opens a new `QualityIncident` row with a new `id`; `timeToResponseMs` and `timeToResolutionMs` are exact.
2. **Opt-in auto-close**: Rule with `autoCloseIncident: false` stays `OPEN` when the rule passes again, appending a history note; rule with `autoCloseIncident: true` auto-resolves both incident and linked `Finding`.
3. **False positive sync**: Resolving incident with `rootCause: 'FALSE_POSITIVE'` transitions linked `Finding` to `FALSE_POSITIVE`.
4. **External batch push isolation & idempotency**: A 3-item batch with 1 valid failure, 1 duplicate timestamp, and 1 unknown asset returns `{ accepted: 1, duplicates: 1, failed: 1 }`, opens 1 `QualityIncident`, and emits `governance.quality_failing` + `governance.quality_incident_opened`.
5. **dbt & GX adapters**: Sample `manifest.json` + `run_results.json` and GX 1.x validation JSON accurately map statuses, columns, row counts, and UTC timestamps into `QualityResult`s.
6. **Grouped incidents**: `GET /quality/incidents/groups` excludes `RESOLVED` incidents and ranks `mostActionableStatus` as `ASSIGNED > ACK > NEW`.

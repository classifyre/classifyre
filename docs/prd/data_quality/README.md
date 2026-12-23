# PRD DQ2 · Sovereign Data Quality Platform Evolution

| | |
| --- | --- |
| **Status** | Approved for implementation, 2026-12-16; phase 0 built and phases corrected, 2026-12-23 |
| **Size** | XL (phase 0 and 6 phases, each shippable as 1–2 incremental PRs) |
| **Depends on** | [GOV · Governed data assets](../GOV-governed-data-assets.md) (G-1 to G-5 built), [DQ · Data query](../DQ-data-query.md) (`QueryRunService`, `gate.py`, column masks, row filters, Data Products), [QC · Query connectors](../QC-query-connectors.md), [G3 · Domain events & webhooks](../G3-outbound-webhooks-notifications-export.md), [00 · Integration architecture](../00-integration-architecture.md) |
| **Research basis** | [Standards and gap analysis](./07-standards-gap-analysis.md), [OpenMetadata Data Quality report](./06-data-quality.md) and deep-dive files [01](./OpenMetadata%20data%20quality%20deep%20dive/01-data-model-and-test-catalog.md)–[04](./OpenMetadata%20data%20quality%20deep%20dive/04-positioning-oss-vs-collate-alternatives.md) |
| **License** | 100% Apache-2.0 across server, execution engine, anomaly detection, lineage overlay, and AI tooling |

---

## 1. Executive Summary & Strategic Context

Classifyre already ships a strong ODCS v3.2–aligned governance and data quality foundation (GOV G-1–G-5): single-pass whole-table SQL compilation (`apps/api/src/governance/quality-sql.ts`), anti-oracle clear-scope checks (`apps/api/src/governance/governance.service.ts`), dry-run testing (`POST assets/:id/quality/test`), pg-boss scheduling (`apps/api/src/governance/quality.worker.ts`), a `QUALITY` finding bridge, domain events (`governance.quality_failing`) wired to Slack/Teams/Discord/Telegram/custom webhooks, and an event-driven `Data Quality Watchdog` agent (`apps/api/src/agents/agent-templates.ts`).

This program synthesizes the architectural best practices from OpenMetadata 2.x's closed-loop data quality platform (**test → result → incident → alert → lineage → contract**) while deliberately avoiding OpenMetadata's documented defects and licensing split — and leveraging Classifyre's native advantages (single-pass DuckDB + Arrow pushdown across SQL, lakehouses, NoSQL/graph/search/SaaS, live masking/row-filtering on the read plane, and PostgreSQL + pg-boss simplicity).

---

> **2026-12-23:** Shared Datasets became Data Products with output ports, and data requests are gone. Where these decisions say `SharedDataset`, read Data Product or output port. The decisions themselves stand.

## 2. Locked Architectural Decisions

These decisions were approved on 2026-12-16. Do not reopen them during implementation; raise edge-case concerns with the product owner instead.

| # | Decision | Rationale & Consequence |
| --- | --- | --- |
| **D1** | **Dedicated `QualityIncident` table linked 1:1 with the rule's `QUALITY` `Finding`** | Preserves existing Findings search, watches, daily stats, and triage unchanged while adding a real incident lifecycle (`NEW → ACK → ASSIGNED → RESOLVED`), final resolution (a subsequent failure opens a new incident), root-cause taxonomy, opt-in `autoCloseIncident`, MTTA/MTTR metrics, grouped triage, and one-click escalation to a `Case`. |
| **D2** | **Zero-storage live masked failed-row inspection only** | Never copy raw violating rows into PostgreSQL JSON or search indexes. Compile a gate-compliant `inspectionSql` and run it on demand via `QueryRunService.create()` under the **calling user's** grants, live column masks (`masks.py`), row filters (`row-filters.ts`), and full `audit_events` logging. Zero PII leakage, zero staleness. |
| **D3** | **100% OSS deterministic statistical adaptive thresholds in TypeScript over PostgreSQL `quality_results`** | Rolling median + MAD (outlier-resistant) and EWMA (trend-aware) with optional weekday seasonality over the last N runs (7–14 run warmup, explicit warmup state — never silent `±∞`). Zero Python ML bloat (no Prophet/cmdstanpy), 100% Apache-2.0. |
| **D4** | **Active read-path governance coupling (Data Products & SQL Connections)** | Surface live upstream quality trust badges/warnings on Data Product output ports, `DataConnection` and MCP `query_data`, plus an opt-in per-port `blockOnCriticalQualityFailure` circuit breaker (`409 QUALITY_CIRCUIT_BREAKER`). |
| **D5** | **Single result-write hub (`QualityService.recordResults()`)** | Native table rules, scan-time `detector`/`metadata` rules, and externally pushed results (dbt, Great Expectations, Soda, CI) all funnel through one server-side write path enforcing timestamp monotonicity, incident orchestration, domain events, and contract roll-up. |

---

## 3. OpenMetadata vs. Classifyre: What We Adopt, Avoid, and Beat

### 3.1 Capability Matrix

| Capability | OpenMetadata OSS | Collate (Paid) | Classifyre Today | Classifyre Target (DQ-1 → DQ-6) |
| --- | --- | --- | --- | --- |
| **License** | Server Apache-2.0; Runner **CCL 1.0** | Commercial | **100% Apache-2.0** | **100% Apache-2.0** |
| **Execution model** | Sequential, 1+ query per test | Same | **Single-pass SQL** (`compileQuality`) | Single-pass + **durable pg-boss worker queue** + CTE scope/partition filter |
| **Source breadth** | SQLAlchemy + pandas; **no NoSQL** | Same | **DuckDB + Arrow pushdown**: SQL warehouses, lakehouses, **Neo4j, Meilisearch, Salesforce, HubSpot, Attio, Dynamics 365, Custom** + unstructured docs (`detector`) | Same + cross-table (`referentialIntegrity`, `tableDiff`) across heterogeneous sources |
| **Rule catalog** | 25 definitions (16 col, 9 table) | + Freshness | 9 metrics (true `dataFreshness` since DQ-0) + raw SQL | **24+ metrics** + true `dataFreshness` + `rowsInsertedInWindow` + schema checks + cross-column + FK + `tableDiff` |
| **Reusable templates** | SQL Test Library (no failed rows) | Same | None | **Workspace Rule Library** + custom `QualityDimension` entities (with live inspection) |
| **Failed-row inspection** | Copies 50 raw rows to DB JSON (stale #35081, owners unmasked) | Same | None | **Zero-storage live masked inspection** via `QueryRunService` |
| **External engine push** | `POST /testCaseResults/{fqn}` (dbt, GX) | Same | None | `external` rule type + batch `POST /quality/results` + dbt & GX 1.x ingest adapters |
| **Incidents & MTTA/MTTR** | `New → Ack → Assigned → Resolved`, grouped | Same | `Finding` (always auto-closes, no Ack/Assign/MTTA/MTTR) | **`QualityIncident`** lifecycle + `Finding` bridge + MTTA/MTTR + grouped view + `Case` escalation |
| **Dimensional (group-by)** | 15 col tests, top-N + Others | Same | None | Single-query DuckDB dimensional execution (top-N + Others + `impactScore`) |
| **Lineage overlay & RCA** | API/MCP only; **UI overlay disabled** | UI enabled | Lineage exists; no DQ overlay/RCA | **Full OSS UI overlay** + upstream-failure banner + `qualityRootCause` API/MCP |
| **Adaptive anomaly detection** | **Not in OSS** (silent ±∞ defect) | Prophet (~5w history) | Static only | **100% OSS Median+MAD / EWMA + weekday seasonality** (7–14 run warmup) |
| **Read-path coupling** | Passive catalog only | Passive catalog only | Data Product health and certification follow quality; reads do not | **Live trust badges & opt-in circuit breaker** on Data Products & SQL Gateway |
| **AI Quality Agent** | Not in OSS | AskCollate / Quality Agent | `Data Quality Watchdog` agent exists | Upgraded Watchdog w/ RCA + **metadata-only sovereign AI Rule Suggester** |

### 3.2 OpenMetadata Defects Explicitly Avoided by Design

| OM Defect ([06-data-quality.md §4.2](./06-data-quality.md)) | Classifyre Architectural Guard |
| --- | --- |
| Stale/leaky raw PII in `entity_extension` JSON (#35081, #37594) | Zero-storage live masked `inspectionSql` executed through caller's `QueryRunService` (D2). |
| Unsorted `itertools.groupby` reconnecting repeatedly; strictly sequential loop | Single-pass `compileQuality()` per asset + durable pg-boss `governance-quality-eval` queue with asset dedup (DQ-1). |
| Unisolated result-write loop (1 4xx drops rest of table's results) | Per-item error isolation in `POST /quality/results` batch endpoint (DQ-3). |
| `useDynamicAssertion=true` silently defaults to `±∞` and passes | Explicit `baselineWarmup` state (or `fallbackThreshold`) when `< minRuns`; never `±∞` (DQ-5). |
| `sqlparse` blocklist & `SIGALRM` timeout bypassed on custom/dimensional SQL | All SQL routed through `apps/cli/src/query/gate.py` (SQLGlot AST allowlist) + worker-level hard timeout. |
| `partitionExpression` replaces user's `WHERE` in denominator only | `scopeFilter` wraps the table in a CTE (`WITH __scoped AS (...)`) so numerator & denominator always read the identical slice (DQ-1). |
| `tableDiff` off-by-one (`total_diffs < threshold`) & double diff pass (#34399) | Uniform `meets(operator, value, threshold)` comparator and single-pass DuckDB diff (DQ-6). |
| Lineage DQ cap at 100 tests (#34286) & UI overlay hidden | Batched PostgreSQL aggregation with no 100-test cap; UI overlay always enabled in OSS (DQ-4). |
| Contract validation never links to incidents | `DataContractRun` stores `incidentIds[]` and emits `governance.contract_failed` (DQ-6). |

---

## 4. Verified Current Gaps in Classifyre (Ground-Truth Audit)

| ID | Gap | Evidence in Codebase | Resolved In |
| --- | --- | --- | --- |
| **G1** | Fire-and-forget in-memory evaluation loop drops pending tables on API restart; `lastScheduledAt` stamped before run | `apps/api/src/governance/quality.service.ts:737`, `quality.worker.ts:58` | **Phase 1** |
| **G2** | `QualityResult` lacks explicit `status` (`PASSED/FAILED/ABORTED`), row counts, `durationMs`, `appliedThreshold`, `evaluationScope`, and retention purge | `apps/api/prisma/schema.prisma:965`, `maintenance.service.ts` | **Phase 1** |
| **G3** | Few metrics: 6 library + 2 metadata (true data freshness is done) | `apps/api/src/governance/quality-rules.ts:33` | **Phase 0** (freshness), **Phase 2** |
| **G4** | No reusable Rule Library templates or custom workspace dimensions (`DIMENSIONS` hard-coded) | `apps/api/src/governance/quality-rules.ts:9` | **Phase 2** |
| **G5** | No way for authorized users to inspect violating rows of a failing rule | `GOV §5.4` ("rows never returned") | **Phase 2** |
| **G6** | No incident lifecycle (`Ack/Assign/Resolve`), root-cause reasons, opt-in `autoCloseIncident`, MTTA/MTTR, or grouped triage | `apps/api/src/governance/quality.service.ts:642-647, 915-1053` | **Phase 3** |
| **G7** | No external result push API or dbt / GX / Soda ingestion | `apps/api/src/governance/quality-rules.ts:32-45` | **Phase 3** |
| **G8** | No DQ lineage overlay, upstream-failure banner, or server/MCP root-cause analysis | `apps/api/src/graph.service.ts:793`, `apps/web/components/lineage-view.tsx` | **Phase 4** |
| **G9** | Only 1 read-only MCP tool (`get_asset_quality`) | `apps/api/src/mcp-server.factory.ts:3743` | **Phase 4** |
| **G10** | No dimensional (group-by) rule execution or impact scoring | `apps/api/src/governance/quality-sql.ts` | **Phase 5** |
| **G11** | Static thresholds only; no adaptive anomaly detection | `apps/api/src/governance/quality-rules.ts:390-415` | **Phase 5** |
| **G12** | No partition/time-window/sampling scoping on large tables | `apps/api/src/governance/quality-sql.ts:195-219` | **Phase 1 & 2** |
| **G13** | No cross-table rules (`referentialIntegrity`, `tableDiff`) — `createSystem` binds 1 `assetId` only | `apps/api/src/data-query/query-run.service.ts:1051-1060` | **Phase 6** |
| **G15** | Wrong or silent results: rounded percentages, unmeasured rules left out of scores, errors on empty tables, schedules that never run | [phase 0 §1](./phase-0-trustworthy-results-and-odcs-conformance.md#1-problem) | **Phase 0, done** |
| **G16** | Checks in an ODCS contract dropped on import without a word; scan age exported as `latency` | `apps/api/src/governance/odcs.ts` | **Phase 0, done** |
| **G14** | No logical multi-asset `QualitySuite`, `DataContractRun` history, read-path trust/circuit breaker, or AI rule suggester | `apps/api/src/data-products/`, `apps/api/src/governance/odcs.ts` | **Phase 6** |

---

## 5. Target Architecture & Build Order

```mermaid
flowchart LR
  subgraph Authors["Authoring & Push"]
    UI["Web UI: Builder, Library, Suites, Incidents"]
    EXT["External Push: dbt, GX, Soda, CI"]
    MCP["MCP & AI Suggester"]
    ODCS["ODCS v3.2 Import/Export"]
  end

  subgraph Control["Classifyre API (NestJS + PostgreSQL 16 + pg-boss)"]
    RULE[("QualityRule · Template · Dimension · Suite")]
    Q["pg-boss: governance-quality-tick & governance-quality-eval"]
    COMP["compileQuality() + Scope CTE + Inspection SQL"]
    HUB["QualityService.recordResults() (Monotonic Hub)"]
    ANOM["quality-anomaly.ts (Median/MAD · EWMA · Seasonality)"]
    RES[("QualityResult · QualityDimensionResult (400d TTL)")]
    INC[("QualityIncident (New→Ack→Assigned→Resolved)")]
    FIND[("Finding (QUALITY) + optional Case")]
    EVT["DomainEventsService → Webhooks & Agents"]
    RCA["GraphService.lineage() + QualityRcaService"]
  end

  subgraph Plane["Unified DuckDB Query & Read Plane"]
    CLI["CLI DuckDB Worker (gate.py AST Allowlist + Pushdown)"]
    SRC[("SQL · Lakehouse · Neo4j · Meilisearch · SaaS · Custom")]
    READ["Governed Read Plane: Live Masked Inspection · Data Products · SQL Gateway"]
  end

  Authors --> RULE
  RULE --> Q --> COMP --> CLI --> SRC
  CLI -- "Single-pass CSV / Arrow" --> HUB
  EXT -- "POST /quality/results" --> HUB
  HUB --> ANOM
  HUB --> RES
  HUB --> INC --> FIND
  HUB --> EVT
  RES --> RCA
  RES -- "Trust badges / opt-in 409 breaker" --> READ
  UI -- "Inspect failing rows (live masked)" --> READ
```

### Phase Index & Build Dependencies

```mermaid
flowchart LR
  P0["Phase 0 · DQ-0 (built)<br/>Trustworthy results,<br/>complete ODCS 3.2"]
  P1["Phase 1 · DQ-1<br/>Durable pg-boss, Provenance,<br/>Scope CTE, Retention, Events"]
  P2["Phase 2 · DQ-2<br/>24+ Metrics, True Freshness,<br/>Templates, Dimensions, Live Inspection"]
  P3["Phase 3 · DQ-3<br/>QualityIncident (MTTA/MTTR),<br/>Grouped Triage, External Push (dbt/GX)"]
  P4["Phase 4 · DQ-4<br/>Lineage DQ Overlay, RCA,<br/>Full MCP Toolset, Watchdog Upgrade"]
  P5["Phase 5 · DQ-5<br/>Dimensional Group-By &<br/>OSS Adaptive Anomaly Detection"]
  P6["Phase 6 · DQ-6<br/>Logical Suites, Cross-Table FK/Diff,<br/>Read-Path Circuit Breakers, AI Suggester"]

  P0 --> P1
  P1 --> P2
  P1 --> P3
  P2 --> P4
  P3 --> P4
  P2 --> P5
  P3 --> P6
  P4 --> P6
  P5 --> P6
```

| Phase | Document | Size | Scope Summary |
| --- | --- | --- | --- |
| **Phase 0 (DQ-0)** | [phase-0-trustworthy-results-and-odcs-conformance.md](./phase-0-trustworthy-results-and-odcs-conformance.md) | M | **Built 2026-12-23.** Exact percentages, *not measured* shown everywhere, `dataFreshness`, every check of an ODCS 3.2 contract applied or named |
| **Phase 1 (DQ-1)** | [phase-1-durable-execution-and-provenance.md](./phase-1-durable-execution-and-provenance.md) | M | pg-boss `governance-quality-eval`, `QualityResultStatus` (`PASSED/FAILED/ABORTED/LEARNING`), row counts/duration/`appliedThreshold`/`evaluationScope`, CTE `scopeFilter`/`samplePercent`, `recovered`/`aborted` events, 400-day retention purge |
| **Phase 2 (DQ-2)** | [phase-2-rule-catalog-freshness-templates-and-live-inspection.md](./phase-2-rule-catalog-freshness-templates-and-live-inspection.md) | L | 16+ new library/metadata metrics incl. true `dataFreshness` & `rowsInsertedInWindow`, zero-storage live masked inspection (`POST .../inspect`), `QualityRuleTemplate` library, custom `QualityDimension` entities, ODCS v3.2 updates |
| **Phase 3 (DQ-3)** | [phase-3-incidents-and-external-ingestion.md](./phase-3-incidents-and-external-ingestion.md) | L | `QualityIncident` lifecycle (`NEW→ACK→ASSIGNED→RESOLVED`), 1:1 `Finding` bridge, root-cause taxonomy, opt-in `autoCloseIncident`, MTTA/MTTR, grouped triage, `Case` escalation, `POST /quality/results` + dbt/GX ingest adapters, `/<ws>/quality` UI |
| **Phase 4 (DQ-4)** | [phase-4-lineage-rca-and-mcp.md](./phase-4-lineage-rca-and-mcp.md) | M | `GraphNodeDto.quality` hydration, `QualityRcaService` (root vs inherited + downstream Data Products & SQL connections), 7 new MCP tools, Watchdog agent upgrade, `LineageView` DQ overlay + asset header upstream-failure banner |
| **Phase 5 (DQ-5)** | [phase-5-dimensional-and-adaptive-thresholds.md](./phase-5-dimensional-and-adaptive-thresholds.md) | L | Single-query DuckDB dimensional execution (top-N + Others + `impactScore` + `ANY_DIMENSION` + `minRowsPerDimension`) and deterministic TypeScript adaptive thresholds (`mad` / `ewma` + weekday seasonality) |
| **Phase 6 (DQ-6)** | [phase-6-suites-cross-table-circuit-breakers-and-ai-suggester.md](./phase-6-suites-cross-table-circuit-breakers-and-ai-suggester.md) | L | `QualitySuite` logical groupings, `DataContractRun` history, dual-table `QueryRunService.createSystem` (`referentialIntegrity` & single-pass `tableDiff`), Data Product trust badges & opt-in `409` circuit breaker, metadata-only AI Rule Suggester |

**Order after phase 0:** DQ-1, then DQ-3 beside DQ-2: incidents and dbt/Great Expectations results are the largest visible gap to OpenMetadata's open-source version.

---

## 6. Touchpoints Matrix

| Phase | Prisma (Tenant Schema) | API (`apps/api/src/`) | CLI (`apps/cli/src/`) | Web (`apps/web/`) | MCP Group | Domain Events |
| --- | --- | --- | --- | --- | --- | --- |
| **DQ-1** | `QualityResultStatus` enum; cols on `QualityRule`, `QualityResult` | `governance/quality.{service,worker,sql}.ts`, `maintenance/`, `events/` | — | `quality-step.tsx`, `quality-rule-builder.tsx` | — | `governance.quality_recovered`, `governance.quality_aborted` |
| **DQ-2** | `QualityDimension`, `QualityRuleTemplate`; `QualityRule.templateId` | `quality-rules.ts`, `quality-sql.ts`, `quality-inspection.service.ts`, `quality-templates.service.ts`, `odcs.ts` | verify `gate.py` safe fns | Rule builder v2, Live Inspection drawer, Rule Library & Dimensions tabs | — | `governance.quality_inspected` (audit only) |
| **DQ-3** | `QualityIncidentStatus`, `QualityRootCause` enums; `QualityIncident` | `quality-incidents.service.ts`, `quality-ingest.service.ts`, `governance.controller.ts` | — | `/<ws>/quality` hub (Summary, Grouped Incidents, Rules, Templates) | — | `governance.quality_incident_opened`, `governance.quality_incident_updated`, `governance.quality_incident_resolved` |
| **DQ-4** | — | `graph.service.ts`, `quality-rca.service.ts`, `mcp-server.factory.ts`, `agents/agent-templates.ts` | — | `lineage-view.tsx`, asset header upstream banner | `assets_governance` (+7 tools) | — |
| **DQ-5** | `QualityDimensionResult`; cols on `QualityRule`, `QualityResult` | `quality-anomaly.ts`, `quality-sql.ts`, `quality.service.ts` | — | Adaptive band chart, Dimensional breakdown drawer | `assets_governance` (update schemas) | — |
| **DQ-6** | `QualitySuite`, `QualitySuiteRule`, `DataContractRun`; `DataProductOutputPort.blockOnCriticalQualityFailure` | `quality-suites.service.ts`, `quality-suggester.service.ts`, `query-run.service.ts`, `data-products.service.ts` | `query/runner.py` (dual-table binding) | Suites UI, Cross-table rule wizard, AI Suggest panel, Data Product health/breaker controls | `assets_governance` (`suggest_quality_rules`), `data_products` | `governance.quality_suite_completed`, `governance.contract_failed` |

---

## 7. Mandatory Engineering Rules (All Phases)

Developers implementing any phase MUST follow [00-integration-architecture.md §8](../00-integration-architecture.md#8-engineering-rules-for-this-codebase) and `CLAUDE.md`:

1. **Migrations**: Every new table/column lives in the tenant schema (`apps/api/prisma/migrations/<timestamp>_<name>/migration.sql`), hand-written and idempotent. **Enum additions MUST live in their own separate migration file** (PostgreSQL cannot use newly added enum values in the same transaction). Never edit an already-applied migration.
2. **Validation (Fail Closed)**: `apps/api/src/main.ts` has no global `ValidationPipe`. Validate and normalize every request body explicitly in service/pure-rule helpers; reject unknown keys and invalid enum values with `400 Bad Request`. Use `z.strictObject(...)` for all MCP tool schemas.
3. **Security & Anti-Oracle Guard**:
   - Any rule that reads table cell values (`library`, `sql`, `referentialIntegrity`, `tableDiff`, dimensional rules) MUST enforce `TABLE_READ_REQUIRED` (caller can query the table, reads in clear, and has no row filter) on every referenced table.
   - All engine errors stored on `QualityResult.error` or `errorDetails` MUST pass through `redactQueryError()`.
   - Failed-row inspection MUST run via `QueryRunService.create()` as the calling user (never `system:quality`), preserving live column masks, row filters, and `audit_events`.
4. **OpenAPI & Client Sync**: After changing controllers/DTOs, regenerate `openapi.json` and `@workspace/api-client`, and explicitly export every new DTO type in `packages/api-client/src/client.ts`.
5. **MCP Completeness**: Register every new MCP tool in its capability group in `mcp-tools-catalog.service.ts` and verify `mcp-catalog.completeness.spec.ts` passes.
6. **pg-boss Queues**: Register namespace queues in the worker registry; account for completed jobs holding singleton keys; never keep durable queue state only in Node process memory.
7. **UI & Design Tokens**: All strings in both `apps/web/i18n/en.json` and `apps/web/i18n/de.json`; all links namespace-aware (`useNsPath()`); use brutalist semantic tokens (`--accent`, `--accent-ink`, `--destructive`, `status-tone.ts`) — no hardcoded hex blues or shadow glow stacks.
8. **Demo Mode & Audit**: All mutating routes are blocked in demo mode by default and write `AuditTrailService` entries with field-level `changes` (never raw cell values).
9. **Typed Columns for Hot Filters**: Use indexed typed SQL columns (`status`, `assignee_ref`, `opened_at`, `evaluated_at`) rather than JSONB predicates for any list/group/dashboard query.

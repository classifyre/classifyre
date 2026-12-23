# Phase 4 (DQ-4) · DQ-Aware Lineage Overlay, Root-Cause Analysis & Full MCP Toolset

*Part of [PRD DQ2 · Sovereign Data Quality Platform Evolution](./README.md). Builds on [Phases 1–3](./phase-3-incidents-and-external-ingestion.md).*

| | |
| --- | --- |
| **Status** | Planned, 2026-12-16 |
| **Size** | M |
| **Closes gaps** | G8 (DQ lineage overlay & RCA), G9 (thin read-only MCP surface) |
| **Competitive edge** | OpenMetadata disables its DQ lineage overlay and upstream-failure banner in OSS (`getAlertEnableStatus() = false`); Classifyre ships it 100% Apache-2.0 and deepens it with Data Product & BI connection blast radius. |

> **Corrected 2026-12-23** ([phase 0](./phase-0-trustworthy-results-and-odcs-conformance.md), [gap analysis](./07-standards-gap-analysis.md)): `SharedDataset` became Data Products and output ports; results are also exported as the OpenLineage `dataQualityAssertions` facet.

---

## 1. Problem & Goals

1. **Blind lineage graphs**: `GraphService.lineage()` (`apps/api/src/graph.service.ts:793`) and `LineageView` (`apps/web/components/lineage-view.tsx`) render rich cross-source `FLOW` graphs, but carry zero data-quality state. When a downstream table or Data Product breaks, stewards manually click table-by-table to figure out whether the bug started locally or upstream.
2. **No automated RCA endpoint or MCP tool**: Even Classifyre's built-in `Data Quality Watchdog` agent (`apps/api/src/agents/agent-templates.ts:247-267`) has to make multiple ad-hoc calls (`get_asset_lineage` + `get_asset_quality` + `list_data_product_uses`) and stitch root-cause logic in the prompt.
3. **Read-only MCP surface**: MCP currently exposes only `get_asset_quality` (`apps/api/src/mcp-server.factory.ts:3743`). AI agents and developers cannot list failures, run RCA, dry-run or author rules, trigger checks, or triage incidents through MCP.

### Goals
- Hydrate `GraphNodeDto` with batched quality health summaries (`score`, `failing`, `worstSeverity`, `openIncidents`).
- Build `QualityRcaService.analyze()` (REST + MCP `quality_root_cause_analysis`) separating **root failures** from **inherited upstream failures**, plus quantifying **downstream blast radius** (tables, Data Products, and active `DataConnection`s / readers).
- Ship 7 new MCP tools in the `assets_governance` capability group and upgrade the `Data Quality Watchdog` agent template.
- Enable the **Quality Health overlay** directly in `LineageView` and add an **"Upstream quality failure" banner** on the Asset page header.

---

## 2. Backend Design

### 2.1 Lineage Quality Hydration (`apps/api/src/graph.service.ts`, `apps/api/src/dto/graph.dto.ts`)
- Extend `GraphNodeDto` with an optional typed field:
  ```ts
  quality?: {
    rules: number;
    failing: number;
    aborted: number;
    score: number | null;
    worstSeverity: Severity | null;
    openIncidents: number;
  };
  ```
- In `GraphService.lineage()` (and workspace map/explore graph hydration where asset nodes are returned):
  - Collect all resolved asset IDs in the returned graph (no arbitrary 100-test cap like OpenMetadata's #34286).
  - Run **one** batched PostgreSQL query via `QualityService.healthSummaries(assetIds)` (uses `DISTINCT ON (rule_id)` ordered by `evaluated_at DESC` + grouped count of open `quality_incidents`).
  - Attach `node.quality` to every asset node that has ≥ 1 enabled rule.

### 2.1b Results as OpenLineage facets
- Nothing here emits or reads OpenLineage today. Quality results are the smallest useful start: a run event per evaluation, with the `dataQualityAssertions` dataset facet (1-1-0): `assertion` (the metric), `success`, `column`, `severity`, `name`, `description`, `expected`, `actual`, and `content`/`contentType` for a `sql` rule's query.
- `success` is required and boolean, so an `ABORTED` or `LEARNING` result is **left out** and counted in the run's custom facet, never sent as `true` or `false`.
- The same facet is accepted on DQ-3's `POST /quality/results`, which covers every tool that emits OpenLineage without an adapter of its own.

### 2.2 Root-Cause Analysis Engine (`apps/api/src/governance/quality-rca.service.ts` [NEW])
- **Route**: `GET /:namespace/assets/:id/quality/root-cause?upstreamDepth=4&downstreamDepth=4` (requires `asset.view`).
- **Algorithm**:
  1. Walk `FLOW` edges upstream (inward) up to `upstreamDepth` (clamped 1..6) and downstream (outward) up to `downstreamDepth` (clamped 1..6) using `GraphService`.
  2. Batch-fetch quality health, failing rules, and open `QualityIncident`s for the target asset and all upstream/downstream nodes.
  3. **Determine `verdict`**:
     - `ROOT_FAILURE`: target has ≥ 1 failing rule AND zero upstream nodes have failing rules.
     - `INHERITED_FROM_UPSTREAM`: target has ≥ 1 failing rule AND ≥ 1 upstream node has failing rules.
     - `UPSTREAM_AT_RISK`: target has 0 failing rules (or no rules) AND ≥ 1 upstream node has failing rules.
     - `HEALTHY`: target and all traversed upstream nodes have 0 failing rules.
  4. **Identify `rootCauseAssets[]`**: Every failing upstream node (or target itself when `ROOT_FAILURE`) whose own direct upstream parents in the walked subgraph have 0 failing rules. Include shortest hop distance, failing rule summaries, open incidents, and last source scan status (`Source.lastRunStatus`, `lastRunAt`) so a failed ETL scan shows up immediately!
  5. **Quantify `downstreamImpact`**:
     - `downstreamAssets[]`: downstream tables with hop distance, owner ref, and current quality status.
     - `dataProducts[]`: the Data Products whose output ports read the target asset or any downstream asset (`data_product_output_ports.inputs`), with port, owner, lifecycle and certification state.
     - `activeReaders30d` & `affectedConnections[]`: count distinct readers and `DataConnection` IDs from `audit_events` over the last 30 days touching the target or impacted output ports.
  6. **Permission check**: Filter returned node names/metadata through standard workspace `asset.view`; never leak unpermitted cell values.

### 2.3 Full MCP Toolset (`apps/api/src/mcp-server.factory.ts`, `apps/api/src/mcp-tools-catalog.service.ts`)
Add 7 tools to the `assets_governance` group (all using `z.strictObject(...)`, capability checks, and `AuditTrailService` where mutating):

| Tool | Capability | Purpose & Key Params |
| --- | --- | --- |
| `list_quality_failures` | `asset.view` | Workspace-wide failing rules & open incidents (`sourceId?`, `severity?`, `dimension?`, `ownerRef?`, `platform?`, `limit?`) |
| `quality_root_cause_analysis` | `asset.view` | Calls `QualityRcaService.analyze(assetId, upstreamDepth, downstreamDepth)` — returns verdict, root-cause assets, and Data Product / BI blast radius |
| `create_quality_rule` | `asset.govern` (+ `clear-scope` for table rules) | Create a rule (or instantiate a template) on an asset/column; fails closed with `TABLE_READ_REQUIRED` if caller lacks clear unfiltered read rights for table rules |
| `test_quality_rule` | `asset.govern` (+ `clear-scope` for table rules) | Dry-run a candidate rule without saving; returns `measuredValue`, `passed`, `rowsChecked`, `sql`, `tookMs`, `failure` |
| `run_asset_quality` | `asset.govern` | Trigger immediate evaluation of an asset's enabled rules |
| `list_quality_incidents` | `asset.view` | List or group (`groupBy`) quality incidents with status, assignee, severity, MTTA/MTTR |
| `update_quality_incident` | `asset.govern` or `finding.triage` | Transition incident (`ACK`, `ASSIGNED`, `RESOLVED`), set `assigneeRef`, `severity`, `rootCause`, `resolutionComment` |

### 2.4 Upgrade `Data Quality Watchdog` Agent (`apps/api/src/agents/agent-templates.ts`)
- Add `list_quality_failures`, `quality_root_cause_analysis`, and `list_quality_incidents` to `AGENT_ACTION_GROUPS['assets_governance'].readTools`, and `update_quality_incident` to `writeTools`.
- Update the `data-quality-watchdog` template instructions so Step 1 calls `quality_root_cause_analysis` directly:
  - Immediately separates *"root failure starts on this table"* vs *"inherited from upstream table X (failed scan Y)"*.
  - Lists exact affected Data Products and 30-day BI reader count in the `flag_for_human_review` brief.

---

## 3. Web UI Updates

### 3.1 `LineageView` Quality Overlay (`apps/web/components/lineage-view.tsx`)
- Add a **"Quality"** toggle button in the lineage toolbar (enabled by default whenever any node in the loaded graph has `node.quality`).
- Map `node.quality` to `GraphExplorer`'s existing `NodeDecoration`:
  - `failing > 0` → destructive red ring (`var(--destructive)`) + compact badge showing failing count (`! 2`).
  - `aborted > 0` and `failing === 0` → amber ring (`var(--cb-amber)`).
  - `failing === 0 && rules > 0` → accent-ink green ring (`var(--accent-ink)`).
- Clicking a failing node in the lineage inspector shows its failing rules, open incident status, and a **"Run Root-Cause Analysis"** button that highlights upstream root-cause edges and downstream blast-radius nodes (dimming unrelated nodes with existing `.cb-dim` opacity).

### 3.2 Asset Page Upstream-Failure Banner (`apps/web/components/governance/asset-governance-view.tsx` & asset header)
- When viewing a table asset whose upstream depth-1..3 lineage has failing quality rules (`UPSTREAM_AT_RISK` or `INHERITED_FROM_UPSTREAM`):
  - Render a compact, high-contrast warning strip under the asset header: *"Upstream quality failure on `<source>.<table>` (N failing rules) — results in this table may be affected · View lineage RCA"*.
  - Clicking opens the Lineage tab with the Quality overlay active and the root-cause path focused.
- Add EN & DE i18n keys.

---

## 4. Verification & Acceptance Criteria

### Automated Tests
```bash
cd apps/api && bun test -- src/graph/lineage.spec.ts src/governance/quality-rca.spec.ts src/mcp-server.factory.spec.ts src/mcp-catalog.completeness.spec.ts src/agents/agent-templates.spec.ts
bun --filter web typecheck && bun --filter web lint
```

### Required Test Cases
1. **Batched hydration**: `GraphService.lineage()` attaches accurate `node.quality` for a 5-node lineage chain in 1 batched quality query (no N+1, works with >100 rules).
2. **RCA classification**:
   - Table A (failing) → Table B (failing) → Data Product C: RCA on B returns `INHERITED_FROM_UPSTREAM` with `rootCauseAssets: [A]` and `downstreamImpact.dataProducts: [C]`; RCA on A returns `ROOT_FAILURE`.
   - Table A (failing) → Table B (healthy): RCA on B returns `UPSTREAM_AT_RISK` with `rootCauseAssets: [A]`.
3. **MCP completeness & auth**: `mcp-catalog.completeness.spec.ts` passes; `create_quality_rule` rejects non-clear-scope callers with `TABLE_READ_REQUIRED`; all 7 tools reject unknown fields via `z.strictObject`.
4. **UI verification**: `LineageView` renders red/amber/green rings when Quality overlay is on and shows the upstream-failure banner on downstream assets.

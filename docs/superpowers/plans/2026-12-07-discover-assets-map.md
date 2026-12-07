# Discover Assets Map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Assets opens on an Explore map driven by the asset table's filters, which draws every matching asset as dots or clusters that open in place (canvas 2D), with lineage summed between clusters and a new indexed schema filter.

**Architecture:** One asset `where` builder shared by `search/assets` and a new `POST explore/overview`. The overview returns the visible graph: clusters (source → schema → name bucket) and assets, with lineage summed between visible nodes. The web draws it with a deterministic layout on a 2D canvas; picking assets switches to today's React Flow focus canvas.

**Tech Stack:** NestJS + Prisma 7 + PostgreSQL (API), Next.js 16 / React 19 (web), Jest (unit), canvas 2D.

**Spec:** `docs/superpowers/specs/2026-12-07-discover-assets-map-design.md`

## Global Constraints

- `assets.schema_name` = `NULLIF(COALESCE(metadata->>'schema', metadata->>'namespace'), '')`, stored generated; index `(source_id, schema_name)`.
- No limit: every match is a dot or inside a cluster that opens in place. `CLUSTER_SPLIT = 2000`, `VISIBLE_TARGET = 400` (tune in Task 8).
- Map and table use the same filter builder: they must never disagree.
- Column lineage only in focus mode.
- Sidebar label: en "Discover Assets", de "Assets entdecken". Default tab `explore`.
- Migrations: hand-written, idempotent SQL in `apps/api/prisma/migrations/<ts>_<name>/migration.sql`.
- After DTO changes: `bun run --cwd apps/api openapi:generate && bun run --cwd packages/api-client codegen`.

## Review Focus

- Assets with no schema (files, Confluence pages): grouped as schema `null`, shown as the source's own group, selectable in the schema filter as "(none)" — not dropped.
- A filter matching 0 assets: map shows an empty state, no request loop.
- Hybrid search typed in the table: the map shows the ranked top 2,000 and says so (`ranked: true`).
- Lineage to assets outside the filtered set: not drawn (the set is the filter); the asset still counts as connected.
- A schema of exactly `CLUSTER_SPLIT` vs `+1` matches: dots vs name buckets (service spec).

---

### Task 1: Schema column, schema filter, schema options

**Files:**
- Create: `apps/api/prisma/migrations/20261207120000_asset_schema_name/migration.sql`
- Modify: `apps/api/prisma/schema.prisma` (model Asset), `apps/api/src/dto/search-assets-request.dto.ts`, `apps/api/src/utils/asset-search-keys.ts`, `apps/api/src/asset.service.ts`, `apps/api/src/controllers/assets.controller.ts`
- Test: `apps/api/src/utils/asset-search-keys.spec.ts`, `apps/api/src/asset.service.spec.ts` (or the existing search spec)

**Interfaces:**
- Produces: `SearchAssetsFiltersDto.schema?: string[]` (value `""` means "no schema"); `AssetService.assetSchemas(sourceId?: string): Promise<AssetSchemaOptionDto[]>`; `AssetSchemaOptionDto { sourceId: string; schema: string | null; count: number }`; route `GET search/assets/schemas?sourceId=`; Prisma field `Asset.schemaName String? @map("schema_name")` (read-only).

- [ ] Write failing tests: `assertKnownAssetSearchKeys({assets:{schema:['a']}})` does not throw; `searchAssets` with `schema: ['sales', '']` passes `where.OR = [{schemaName: {in: ['sales']}}, {schemaName: null}]` to `prisma.asset.findMany`.
- [ ] Run: `cd apps/api && bun test -- asset-search-keys asset.service` → FAIL.
- [ ] Migration: `ALTER TABLE "assets" ADD COLUMN IF NOT EXISTS "schema_name" text GENERATED ALWAYS AS (NULLIF(COALESCE("metadata"->>'schema', "metadata"->>'namespace'), '')) STORED;` + `CREATE INDEX IF NOT EXISTS "assets_source_id_schema_name_idx" ON "assets" ("source_id", "schema_name");` Comment why (schema filter + overview group-by). Add Prisma field with a "generated, never write" comment; `bunx prisma generate`.
- [ ] Implement filter + `assetSchemas` (`groupBy({by:['sourceId','schemaName'], where:{sourceType:{not:SHARED_DATASET}, sourceId?}, _count:{_all:true}})`, sorted by source then schema) + controller route (before `assets/:x` style routes, `@ReadsOnly() @ReadOnlyEndpoint()` like siblings).
- [ ] Tests PASS; `bun check-types`.
- [ ] Regenerate OpenAPI + api-client. Commit `feat(api): schema filter on asset search`.

### Task 2: Share the asset `where` builder

**Files:** Modify `apps/api/src/asset.service.ts`.

**Interfaces:**
- Produces: `AssetService.buildAssetSearchWhere(params: SearchAssetsRequestDto): Promise<{ where: Prisma.AssetWhereInput; findingWhere?: Prisma.FindingWhereInput }>` — everything `searchAssets` builds before ranking/paging (asset filters, terms, kind, dataset, governance, finding filters → `where.findings.some`). `searchAssets` calls it.

- [ ] Extract; no behaviour change.
- [ ] Run `cd apps/api && bun test -- asset` → all previously passing tests PASS.
- [ ] Commit `refactor(api): one asset search where-builder`.

### Task 3: `POST explore/overview` (visible graph of clusters)

**Files:**
- Create: `apps/api/src/explore/explore-overview.ts` (keys, default-expansion choice, edge summing), `apps/api/src/explore/explore-overview.service.ts`, `apps/api/src/explore/explore-overview.spec.ts`
- Modify: `apps/api/src/explore/explore.dto.ts`, `explore.controller.ts`, `explore.module.ts`

**Interfaces:**
- Consumes: `buildAssetSearchWhere` (Task 2), `Asset.schemaName` (Task 1).
- Produces:
  - Request `ExploreOverviewRequestDto { assets?; findings?; options?; semantic?; expand?: string[]; connectedOnly?: boolean }`.
  - `ExploreOverviewNodeDto { key: string; kind: 'source'|'schema'|'bucket'|'asset'; label: string; sourceId: string; schema: string|null; bucket: string|null; assetId: string|null; assetType: string|null; total: number; connected: number; findings: number }`
  - `ExploreOverviewEdgeDto { from: string; to: string; count: number }` (node keys)
  - `ExploreOverviewResponseDto { total: number; ranked: boolean; expanded: string[]; nodes; edges }`
  - Keys: `s:<sourceId>`, `g:<sourceId>/<schema ?? ''>`, `b:<sourceId>/<schema ?? ''>/<letter>`, `a:<assetId>`; `CLUSTER_SPLIT = 2000`, `VISIBLE_TARGET = 400`.
  - Pure: `chooseDefaultExpansion(counts: {sourceId, schema, total}[]): string[]` — all sources+schemas (dots) when total ≤ VISIBLE_TARGET·5 and no schema > CLUSTER_SPLIT; sources→schemas when schema count ≤ VISIBLE_TARGET; else `[]`.
- SQL: one statement computes each matching asset's visible key with a `CASE` over the expand sets (passed as text[]), then (a) node counts grouped by key, `connected` via `EXISTS` active FLOW edge, `findings` via `EXISTS` open finding; (b) edges joined to both ends' keys, grouped by key pair, `from <> to`. Matching set: fast SQL path for no filter / `sourceId` / `schema` / `kind` / `status` / plain name search / `connectedOnly`; otherwise `findMany({where, select:{id}})` → `$ids::text[]`. Ranked (hybrid) path: top 2,000 ranked ids.
- [ ] Failing specs: key helpers round-trip; `chooseDefaultExpansion` for 3 sizes (300 assets → everything opened; 20 sources/200 schemas/40k assets → sources opened; 2,000 schemas → none); service with mocked `$queryRaw` maps rows to nodes/edges and drops self edges.
- [ ] Implement; PASS; `bun check-types`; controller `@ReadsOnly() @ReadOnlyEndpoint() @Post('overview')`; regenerate OpenAPI + client.
- [ ] Live check on dev stack: `curl` the endpoint on `smoke-lin`. Commit `feat(api): explore overview as clusters that open in place`.

### Task 4: Table — schema filter and request out

**Files:** Modify `apps/web/components/assets-table.tsx`, `apps/web/components/asset-filter-bar.tsx` (if the source select lives there), `apps/web/i18n/en.json`, `apps/web/i18n/de.json`.

**Interfaces:**
- Consumes: `api.searchAssetsSchemas` (generated name for `GET search/assets/schemas`), `schema` filter.
- Produces: `AssetsTable` props
  - `onRequestChange?: (request: SearchAssetsRequestInputDto) => void` — called (after the 300 ms search debounce) with `buildRequest(..., skip:0, limit:0)` whenever filters/search mode change, not on paging.
  - `narrowTo?: { sourceId: string; schema?: string | null; at: number }` — when `at` changes, sets the source filter and (if `schema !== undefined`) the schema filter to `[schema ?? ""]`.
  - URL key `schema` (repeated); add `"schema"` to `TABLE_PARAMS` in the assets page.
- [ ] Schema multi-select control `"schema"` in `AssetsTableControl`, enabled in presets `all`, `governed`, `explore`; options from the endpoint (scoped to the chosen source; refetch on source change; "(none)" for `null`); clears picked schemas not in the new source.
- [ ] `cd apps/web && bun typecheck && bun run test:i18n` PASS. Commit `feat(web): schema filter on the asset list`.

### Task 5: Overview layout (pure)

**Files:** Create `apps/web/lib/discover-layout.ts`, `apps/web/lib/discover-layout.spec.ts`.

**Interfaces:**
- Consumes: `ExploreOverviewResponseDto`.
- Produces: `layoutOverview(data, expanded: ReadonlySet<string>): OverviewLayout`; `OverviewLayout { width; height; regions: {key,label,x,y,w,h,depth}[]; circles: {key,x,y,r,node}[]; lines: {from,to,count}[] }` (`from`/`to` node keys; positions looked up from circles).
- Algorithm: tree = opened source regions ⊃ opened schema regions ⊃ children; leaves are cluster circles (`r ∝ sqrt(total)`, min 6) or asset dots (r 4). Inside a region: assets grouped by lineage component (union-find over edges whose ends are both dots in the region), components largest first, each a compact grid block, unconnected after; then shelf-pack the blocks; regions shelf-packed recursively toward a 16:10 aspect.
- [ ] Failing jest tests: no two circles overlap (500 random); every node once; chain members contiguous; unconnected after connected; 20,000 dots < 200 ms.
- [ ] Implement; PASS. Commit `feat(web): overview map layout`.

### Task 6: Overview map + focus switch

**Files:** Create `apps/web/components/discover/overview-map.tsx`, `apps/web/components/discover/use-overview.ts`; modify `apps/web/components/assets/explore-assets-view.tsx`, i18n.

**Interfaces:**
- `useOverview(request, expand: string[] | null, connectedOnly): { data; loading; error }` (debounced 250 ms, aborts superseded; `expand === null` → server default, then adopts `data.expanded`).
- `<OverviewMap data expanded onOpen(key) onCollapse(key) onShowInList(sourceId, schema|null) onExplore(assetIds) />`.
- Canvas 2D, DPR scaling, pan/zoom, grid hit-test, rAF redraw on change. Clusters: circle with connected-share ring and findings dot, label + count. Double-click cluster → open; zooming so a cluster's screen radius > 140 px opens it (once, debounced). Card for selection: cluster (Open, Collapse parent, Show in list), asset (Open asset page, Explore → focus). Hover lights a node's lines. Header: total, "ranked" note, "Only with lineage" switch, Collapse all, zoom to fit. Expanded set kept in the URL (`open=`).
- `ExploreAssetsView`: no `seeds` → overview; `seeds` → `ExploreWorkspace embedded` + "Back to overview". Table `onRequestChange` feeds the map.
- [ ] `bun typecheck`, `bun lint`. Commit `feat(web): overview map on the Explore tab`.

### Task 7: Entrance, rename, dead code

**Files:** Modify `apps/web/app/[locale]/[namespaceSlug]/(dashboard)/assets/page.tsx` (default `explore`), `apps/web/components/app-sidebar.tsx`/i18n (`nav.assets` → "Discover Assets"/"Assets entdecken"), `apps/web/components/explore/explore-workspace.tsx` (remove `defaultSeeds`, `startedFromDefault`, embedded default-seed branch), `apps/web/components/assets/explore-assets-view.tsx` (remove `START_FROM`, starters fetch, `pinned`, `useCriticalAssets`), `apps/web/components/assets-table.tsx` (remove `pinned`/`PinnedReason` if no other caller), unused i18n keys (`assets.explore.start.*`, `assets.explore.reason.*`, `assets.explore.startFrom`, `assets.explore.mapTitle` if unused). Check other links that rely on the Raw default (`grep -rn "/assets\"" apps/web`) and add `?tab=raw` where they mean the list.
- [ ] `grep` each removed symbol → no references; `bun typecheck && bun lint && bun run test:i18n && bun test:unit` PASS.
- [ ] Commit `feat(web): Discover Assets opens on the map`.

### Task 8: Scale test on the dev stack

**Files:** Create `development/lakehouse-lab/seed/scale_pg.py` (or `.sql` generator), `development/lakehouse-lab/sources/scale-pg.json`, README section.

- [ ] Generator: database `scale` in the shop-pg container: schemas `raw_01..raw_10` with 800 tables each (no views → no lineage); `mart_a`, `mart_b` with chains: 600 base tables, 1,200 views over them (1–3 sources each, view-on-view to depth 4, column aliases and expressions → column lineage); `ops` with 400 tables and FKs only (reference, not lineage). Total ≈ 11–12k assets. Plus a second source (`scale_files` S3 prefix or a second DB) with ~1k assets, no schema.
- [ ] Workspace `scale-lab` in the existing tenant; sources added via `workspace.py`-style script; scan with detectors off / metadata-only if supported (check source config schema), else sample size minimal.
- [ ] Measure: `EXPLAIN ANALYZE` of the schema filter, `GET search/assets/schemas`, `POST explore/overview` with no filter (groups mode), with `source` (groups or assets), with `source+schema` (assets mode, ~800), with a name search; target p95 < 1 s. Browser: time to first draw and no long task > 200 ms on the main thread (Performance panel / `PerformanceObserver('longtask')`) at 3,000 dots.
- [ ] Fix whatever misses the targets; tune `CLUSTER_SPLIT`/`VISIBLE_TARGET`. Record numbers in the README section. Commit.

### Task 9: Docs and release note

**Files:** Modify `apps/docs/app/how-it-works/explore/page.mdx`, `apps/docs/app/how-it-works/in-the-app/page.mdx`, any docs page naming the Assets tabs' default; create `changelog.d/<fragment>.md` (release-notes skill).
- [ ] Describe Discover Assets, the overview (clusters opening in place, lineage summed between them, only-with-lineage), the schema filter, focus mode and column lineage there. `cd apps/docs && bun run build` PASS. Commit.

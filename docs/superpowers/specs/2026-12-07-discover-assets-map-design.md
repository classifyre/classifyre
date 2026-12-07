# Discover Assets: the map as the way into assets

Status: approved in conversation, 2026-12-07.

## Intent

Going to **Assets** should open on the Explore map: a picture of the
workspace's assets and how they connect, not a list. The sidebar entry is
renamed **Discover Assets**. People must be able to search and observe *every*
asset (nothing silently capped), while a workspace with tens of thousands of
assets must neither load slowly nor block the UI. Connections (lineage, column
lineage) stay central, but an asset with no connection must still be
discoverable on the map.

## Goals

- `/assets` opens on the Explore tab; the sidebar says "Discover Assets".
- One filter/search surface: the existing `AssetsTable` toolbar (search, source,
  **new schema filter**, governance, …) under the map. The map draws exactly the
  table's current match set and redraws when the filters change.
- Overview map with no limit: every match is in the map, as a dot or inside a
  cluster that opens in place (source → schema → name bucket → assets), with
  lineage summed between clusters; and always listed, paged, in the table.
- Unconnected assets are drawn (packed within their group), never dropped.
- Lineage drawn between dots, summed between clusters.
- Focus mode keeps today's neighbourhood canvas with column lineage for picked
  assets.
- Schema filter performant at 50k+ assets (indexed, no JSONB scan).
- Verified on the skaffold dev stack against a generated large lakehouse-lab
  dataset with and without lineage / column lineage; docs updated.

## Non-goals

- No change to the Raw / Governed / Shared tabs beyond the default tab.
- No change to the focus canvas (React Flow) itself, its drawers or column
  lineage rendering.
- No new graph analytics (communities, centrality) on the overview.

## Anti-goals

- A map that fetches or lays out every asset of a 50k workspace in the browser.
- A map whose content disagrees with the table under it.
- A hard cap that makes assets unreachable.
- Column lineage drawn on the overview (unreadable at scale, expensive).

## Constraints

- React Flow (the focus canvas) is DOM per node: fine for ~hundreds, not
  thousands. The overview uses canvas 2D.
- Asset schema lives in `assets.metadata` JSONB (`schema`, or `namespace` for
  catalogs) — no column today.
- Migrations are hand-written idempotent SQL, applied per workspace schema.
- Hybrid (semantic) search has no "set", only a ranking.

## Approaches considered

1. **Drill-down aggregates with a cap per group** (first proposal): sources →
   schemas → ≤150 tables. Rejected by the user: capping hides assets.
2. **Seeds + an unconnected lane** (today's model plus): cheap, but no overview.
3. **Chosen: the table drives the map; clusters open in place on canvas 2D.**
   The filtered set is drawn as a visible graph of clusters and dots; opening a
   cluster (double-click or zoom) replaces it with its children, lineage is
   summed between whatever is visible. No limit and no forced narrowing (a
   later revision by the user replaced a per-view budget).

## Design

### Navigation
- Sidebar `nav.assets` label → "Discover Assets" (en; de "Assets entdecken").
- Assets page default tab `raw` → `explore`. Explicit `?tab=` links keep working.

### Schema filter (API + table)
- New stored generated column `assets.schema_name =
  NULLIF(COALESCE(metadata->>'schema', metadata->>'namespace'), '')`, with
  index `(source_id, schema_name)`. Declared in Prisma as a read-only
  `schemaName String? @map("schema_name")` (Postgres rejects writes to it).
- `SearchAssetsFiltersDto.schema?: string[]` (in-list) on `POST search/assets`;
  `assertKnownAssetSearchKeys` learns it.
- `GET search/assets/schemas?sourceId=` → `[{ sourceId, schema, count }]` for
  the filter's options (index-only group by). Beside the other list reads
  (`search/assets/overview`, `…/export`, `…/charts`); under `assets/` it
  would sit next to `assets/:id`.
- `AssetsTable`: a schema multi-select in the toolbar (`?schema=` in the URL),
  options scoped to the chosen source when one is chosen.

### Overview API — clusters you open in place (no limit)
`POST explore/overview` with the same sections as `search/assets` (`assets`,
`findings`, `options`, `semantic`) plus `expand: string[]` (cluster keys the
person opened) and `connectedOnly?: boolean`. It returns the *visible graph*:

- nodes: clusters and assets. Every matching asset is inside exactly one
  visible node: its source cluster `s:<sourceId>` until that is opened, then its
  schema cluster `g:<sourceId>/<schema>` until that is opened, then — if the
  schema holds more than `CLUSTER_SPLIT` (2,000) matches — a name bucket
  `b:<sourceId>/<schema>/<first letter>`, then the asset itself `a:<id>`.
  Nothing is dropped: an unopened cluster carries its counts (`total`,
  `connected` = assets with lineage, `findings` = assets with open findings).
- edges: lineage (active `FLOW`, asset→asset) summed between visible nodes
  (`count`); a pair of dots is one line, a cluster↔cluster line carries the sum.
  Edges inside one node are counted into that node's `connected`, not drawn.
- `total` of the filter, and `ranked: true` when a hybrid query ranks (then the
  top 2,000 ranked assets are the set).
- Smart defaults: with no `expand` sent, the server opens levels for the person
  while the visible node count stays ≤ 400: everything as dots for a small
  workspace, sources opened to schemas for a medium one, sources only for a huge
  one. The response names what it opened (`expanded`) so the client keeps it.
- `connectedOnly`: only assets with lineage — the quickest way to see "what
  flows where" in a big estate; the unconnected stay counted on their clusters
  (totals and the default expansion are unchanged), and only an asset drawn as
  itself is left out without lineage. An opened group with no lineage at all
  has nothing left to draw.

The filter is the same `where` as `searchAssets` (one builder). The default
entrance (no filter, or source/schema/kind/status/name only) is written in SQL
directly; other filters resolve matching ids first and join them.

### Overview canvas (web)
- `components/discover/overview-map.tsx`: canvas 2D, pan/zoom, deterministic
  nested packing (no physics): opened sources as plates; a closed group in a
  flow is a card sized by its total with a findings tag, and one with no flow a
  cell of a squarified mosaic; lineage between groups as ribbons, left to right
  in layers; an asset in a flow is a chip with its name, the others small
  squares in mosaic cells by the words their names share (dark: lineage
  elsewhere, grey: none, red: findings). The connected share is in the header
  ("N assets · M with lineage"). Revised on 2026-12-07 at the person's request,
  replacing circles and a connected-share ring, which read poorly at scale.
- Double-click a cluster (or zoom into it past a threshold) opens it in place;
  a cluster's card offers Open, Collapse, "Show in list" (sets the table's
  source/schema filter). Dots: click → card (Open asset, Explore); double-click
  → focus mode. Lines weighted by count; hovering a node lights its lines.
- "Only with lineage" toggle in the map header → `connectedOnly`.

### Focus mode
- Rows' compass / "Add to map" / picked rows / double-click → today's
  `ExploreWorkspace embedded` with `seeds`. A "Back to overview" control clears
  `seeds`. No `seeds` → overview.

### Cleanup (dead code after the change)
- `ExploreAssetsView`: the Start-from select, `START_FROM`, `pinned` reasons,
  `useCriticalAssets` use, starters fetch and `defaultSeeds`.
- `ExploreWorkspace`: `defaultSeeds`, `startedFromDefault`, the embedded
  defaults branch in `useViewState`.
- `AssetsTable`: `pinned` prop if no other caller; i18n keys only they used.
- Remove anything else made unreachable (checked with grep / typecheck).

### Scale test (dev stack)
- Lakehouse lab: a generated Postgres database (shop-pg container) with
  several schemas: thousands of tables, hundreds of views (chains of views over
  views → lineage + column lineage), and schemas with no views (no lineage).
- Scan metadata-first; measure `explore/overview`, `search/assets/schemas`,
  `search/assets` with schema filter, and the browser (time to first draw,
  long tasks) at ~10k+ assets.

### Docs
- `apps/docs/app/how-it-works/explore/page.mdx` and `in-the-app`: Discover
  Assets, the overview map, groups, schema filter, focus mode.
- Changelog fragment (`changelog.d/`).

## Left to the builder
- `CLUSTER_SPLIT`, the 400 visible-node target, colours, label and zoom-open
  thresholds, packing details (tuned on the scale dataset).
- Whether the layout worker is needed (measure first).

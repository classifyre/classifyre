import { Injectable } from '@nestjs/common';
import { AssetStatus, AssetType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { AssetService, assetSchemaWhere } from '../asset.service';
import { SemanticSearchMode } from '../dto/search-findings-request.dto';
import { assertKnownAssetSearchKeys } from '../utils/asset-search-keys';
import { governanceAssetSql } from '../governance/governance-filter';
import {
  assertKnownTermKeys,
  ensureTermSnapshot,
  resolveTermKeys,
} from '../semantic/term-snapshot';
import {
  schemeTermSql,
  parseSchemes,
  TERM_LINKS_SQL,
} from '../semantic/asset-meaning-filter';
import { productAssetSql } from '../data-products/product-assets';
import { clsPerson } from '../governance/cls-person';
import {
  CARDS,
  RANKED_TOP,
  SHOW_ALL,
  chooseGroups,
  groupNode,
  overviewKey,
  parseOverviewKey,
  resolveLevel,
  shownEdges,
  sumCounts,
  type LevelGroup,
  type OverviewEdge,
  type OverviewLevel,
  type OverviewNode,
  type OverviewResponse,
} from './explore-overview';
import type { ExploreOverviewRequestDto } from './explore.dto';
import { sourcesShownFor } from '../workflows/engine-results';

/** Asset filters the overview writes in SQL itself; any other one lists ids first. */
const SQL_ASSET_FILTERS = new Set([
  'search',
  'sourceId',
  'schema',
  'term',
  'includeNarrower',
  'scheme',
  'product',
  'runnerId',
  'status',
  'sourceTypes',
  'kind',
  'ids',
  'governance',
  'ownerRef',
  'stewardRef',
  'responsibleRef',
  'quality',
]);

/** Finding filters that narrow the set; `includeResolved` alone does not. */
const NARROWING_FINDING_FILTERS = [
  'detectorType',
  'customDetectorKey',
  'findingType',
  'category',
  'severity',
  'status',
  'detectionIdentity',
  'firstDetectedAfter',
  'lastDetectedBefore',
  'runnerId',
];

/** What lineage is here: the `lineage` kind of `TRACE_KIND_SQL`, between assets. */
const LINEAGE_SQL = Prisma.sql`e.relation_class = 'FLOW'::"EdgeClass"
  AND e.from_type = 'asset' AND e.to_type = 'asset'
  AND e.relation_type NOT IN ('likely_duplicate', 'identical_content', 'related')
  AND e.from_id <> e.to_id`;

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Every lineage link once: the start of each statement here. */
const LIN_CTE = Prisma.sql`lin AS MATERIALIZED (
  SELECT e.from_id, e.to_id FROM edges e WHERE ${LINEAGE_SQL}
)`;

/** How many hubs a big level's cards are gathered around. */
const HUBS = 6;

interface GroupRow {
  source_id: string;
  source_name: string;
  source_type: string;
  schema_name: string | null;
  total: number;
  connected: number;
  findings: number;
}

interface AssetRow {
  id: string;
  name: string;
  asset_type: string | null;
  source_id: string;
  source_name: string;
  schema_name: string | null;
  up: number;
  down: number;
  findings: number;
}

/**
 * Discover Assets: every asset the asset list's filter matches, one level at a
 * time (see `explore-overview.ts`). Two statements: the first counts the
 * matches per source and schema, which decides the level and is all that a
 * level of groups needs; the second reads the lineage between what is shown,
 * and for a level of assets which of them get a card. No asset row reaches
 * Node unless it is drawn.
 */
@Injectable()
export class ExploreOverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assets: AssetService,
  ) {}

  async overview(input: ExploreOverviewRequestDto): Promise<OverviewResponse> {
    const { at, pick, ...search } = input;
    assertKnownAssetSearchKeys(search);
    const { match, ranked } = await this.matchSql(search);
    const groups = await this.countGroups(match);
    const level = resolveLevel(at, groups, await this.nameOf(at, groups));
    const inside = groups.filter(
      (g) =>
        (level.sourceId === null || g.sourceId === level.sourceId) &&
        (level.schema === undefined || g.schema === level.schema),
    );
    const counts = sumCounts(inside);
    const answer = {
      total: sumCounts(groups).total,
      ranked,
      at: level.at,
      shows: level.shows,
      trail: level.trail,
      level: counts,
    };

    if (level.shows === 'asset') {
      const drawn = counts.total
        ? await this.assetLevel(match, level, counts.total, pick ?? [])
        : { nodes: [], edges: [] };
      const shown = shownEdges(
        [...drawn.nodes, ...this.outsideNodes(groups, level)],
        drawn.edges,
      );
      return {
        ...answer,
        ...shown,
        rest: [],
        more: counts.total - drawn.nodes.length,
      };
    }

    const { cards, rest } = chooseGroups(
      this.group(level.shows, inside).map((list) =>
        groupNode(level.shows as 'source' | 'schema', list, false),
      ),
    );
    const shown = shownEdges(
      [...cards, ...this.outsideNodes(groups, level)],
      await this.groupEdges(match, level),
    );
    return { ...answer, ...shown, rest, more: rest.length };
  }

  /** The matches per source and schema: how many, with lineage, with open findings. */
  private async countGroups(match: Prisma.Sql): Promise<LevelGroup[]> {
    const rows = await this.prisma.$queryRaw<GroupRow[]>(Prisma.sql`
      -- Lineage read twice rather than once into a CTE: scanning a CTE keeps
      -- PostgreSQL from counting in parallel, four times slower at 200k assets.
      WITH linked AS (
        SELECT e.from_id AS id FROM edges e WHERE ${LINEAGE_SQL}
        UNION SELECT e.to_id FROM edges e WHERE ${LINEAGE_SQL}
      ),
      flagged AS (
        SELECT DISTINCT f.asset_id AS id FROM findings f WHERE f.status = 'OPEN'
      )
      SELECT a.source_id, min(s.name) AS source_name,
        min(s.type::text) AS source_type, a.schema_name,
        count(*)::int AS total,
        count(linked.id)::int AS connected,
        count(flagged.id)::int AS findings
      FROM assets a
      JOIN sources s ON s.id = a.source_id
      LEFT JOIN linked ON linked.id = a.id
      LEFT JOIN flagged ON flagged.id = a.id
      WHERE ${match}
      GROUP BY a.source_id, a.schema_name
    `);
    return rows.map((r) => ({
      sourceId: r.source_id,
      sourceName: r.source_name,
      sourceType: r.source_type,
      schema: r.schema_name,
      total: Number(r.total),
      connected: Number(r.connected),
      findings: Number(r.findings),
    }));
  }

  /** The name of the source asked for, when the filter matches nothing in it. */
  private async nameOf(
    at: string | undefined,
    groups: LevelGroup[],
  ): Promise<Map<string, string>> {
    const id = at ? parseOverviewKey(at)?.sourceId : null;
    if (!id || groups.some((g) => g.sourceId === id)) return new Map();
    const source = await this.prisma.source.findUnique({
      where: { id },
      select: { name: true },
    });
    return new Map(source ? [[id, source.name]] : []);
  }

  private group(kind: 'source' | 'schema', groups: LevelGroup[]) {
    const byKey = new Map<string, LevelGroup[]>();
    for (const g of groups) {
      const key =
        kind === 'source'
          ? overviewKey.source(g.sourceId)
          : overviewKey.schema(g.sourceId, g.schema);
      byKey.set(key, [...(byKey.get(key) ?? []), g]);
    }
    return [...byKey.values()];
  }

  /** Every place a link of the level may lead to; those no link reaches go later. */
  private outsideNodes(
    groups: LevelGroup[],
    level: OverviewLevel,
  ): OverviewNode[] {
    if (level.sourceId === null) return [];
    const elsewhere = groups.filter((g) => g.sourceId !== level.sourceId);
    const siblings =
      level.schema === undefined
        ? []
        : groups.filter(
            (g) => g.sourceId === level.sourceId && g.schema !== level.schema,
          );
    return [
      ...this.group('schema', siblings).map((g) =>
        groupNode('schema', g, true),
      ),
      ...this.group('source', elsewhere).map((g) =>
        groupNode('source', g, true),
      ),
    ];
  }

  /** The place asset `a` is in, seen from the level: a schema beside it, or a source. */
  private placeSql(level: OverviewLevel): Prisma.Sql {
    const schema = Prisma.sql`'g:' || a.source_id || '/' || COALESCE(a.schema_name, '')`;
    const source = Prisma.sql`'s:' || a.source_id`;
    return level.sourceId !== null &&
      (level.shows === 'schema' || level.schema !== undefined)
      ? Prisma.sql`CASE WHEN a.source_id = ${level.sourceId} THEN ${schema} ELSE ${source} END`
      : source;
  }

  /** Lineage between the groups, summed. */
  private async groupEdges(
    match: Prisma.Sql,
    level: OverviewLevel,
  ): Promise<OverviewEdge[]> {
    const rows = await this.prisma.$queryRaw<OverviewEdge[]>(Prisma.sql`
      WITH ${LIN_CTE},
      ends AS MATERIALIZED (
        SELECT a.id, ${this.placeSql(level)} AS k
        FROM assets a
        WHERE a.id IN (SELECT from_id FROM lin UNION SELECT to_id FROM lin)
          AND ${match}
      )
      SELECT f.k AS "from", t.k AS "to", count(*)::int AS count
      FROM lin
      JOIN ends f ON f.id = lin.from_id
      JOIN ends t ON t.id = lin.to_id
      WHERE f.k <> t.k
      GROUP BY f.k, t.k
    `);
    return rows.map((r) => ({ ...r, count: Number(r.count) }));
  }

  /**
   * The assets of a level that get a card, and their links. All of them while
   * they fit; otherwise the picked ones (or the best connected) with what is
   * next to them, so lineage stays in one piece, then the next best connected.
   */
  private async assetLevel(
    match: Prisma.Sql,
    level: OverviewLevel,
    total: number,
    pick: string[],
  ): Promise<{ nodes: OverviewNode[]; edges: OverviewEdge[] }> {
    const cards = total <= SHOW_ALL ? total : CARDS;
    const hubs = pick.length || HUBS;
    const scope: Prisma.Sql[] = [match];
    if (level.sourceId !== null) {
      scope.push(Prisma.sql`a.source_id = ${level.sourceId}`);
    }
    if (level.schema !== undefined) {
      scope.push(
        level.schema === null
          ? Prisma.sql`a.schema_name IS NULL`
          : Prisma.sql`a.schema_name = ${level.schema}`,
      );
    }
    const [row] = await this.prisma.$queryRaw<
      Array<{ nodes: AssetRow[]; edges: OverviewEdge[] }>
    >(Prisma.sql`
      WITH ${LIN_CTE},
      here AS MATERIALIZED (
        SELECT a.id, a.name FROM assets a WHERE ${Prisma.join(scope, ' AND ')}
      ),
      deg AS MATERIALIZED (
        SELECT id, sum(up)::int AS up, sum(down)::int AS down
        FROM (
          SELECT to_id AS id, 1 AS up, 0 AS down FROM lin
          UNION ALL SELECT from_id, 0, 1 FROM lin
        ) d
        GROUP BY id
      ),
      hub AS MATERIALIZED (
        SELECT h.id, h.id = ANY(${pick}::text[]) AS picked
        FROM here h LEFT JOIN deg ON deg.id = h.id
        WHERE deg.id IS NOT NULL OR h.id = ANY(${pick}::text[])
        ORDER BY picked DESC, deg.up + deg.down DESC NULLS LAST, h.name, h.id
        LIMIT ${hubs}
      ),
      near AS MATERIALIZED (
        SELECT lin.to_id AS id FROM lin JOIN hub ON hub.id = lin.from_id
        UNION SELECT lin.from_id FROM lin JOIN hub ON hub.id = lin.to_id
      ),
      chosen AS MATERIALIZED (
        SELECT h.id, COALESCE(deg.up, 0) AS up, COALESCE(deg.down, 0) AS down
        FROM here h
        LEFT JOIN deg ON deg.id = h.id
        LEFT JOIN hub ON hub.id = h.id
        LEFT JOIN near ON near.id = h.id
        ORDER BY COALESCE(hub.picked, false) DESC, hub.id IS NOT NULL DESC,
          near.id IS NOT NULL DESC, deg.up + deg.down DESC NULLS LAST,
          h.name, h.id
        LIMIT ${cards}
      ),
      touching AS MATERIALIZED (
        SELECT from_id, to_id FROM lin
        WHERE from_id IN (SELECT id FROM chosen)
          OR to_id IN (SELECT id FROM chosen)
      ),
      ends AS MATERIALIZED (
        SELECT a.id, CASE
          WHEN a.id IN (SELECT id FROM chosen) THEN 'a:' || a.id
          -- On this level without a card: counted on the card it is linked to.
          WHEN a.id IN (SELECT id FROM here) THEN NULL
          ELSE ${this.placeSql(level)}
        END AS k
        FROM assets a
        WHERE a.id IN (
          SELECT from_id FROM touching UNION SELECT to_id FROM touching
        ) AND ${match}
      )
      SELECT
        (SELECT COALESCE(json_agg(n), '[]'::json) FROM (
          SELECT a.id, a.name, a.asset_type, a.source_id,
            s.name AS source_name, a.schema_name, c.up, c.down,
            (SELECT count(*)::int FROM findings f
              WHERE f.asset_id = a.id AND f.status = 'OPEN') AS findings
          FROM chosen c
          JOIN assets a ON a.id = c.id
          JOIN sources s ON s.id = a.source_id
          ORDER BY a.name, a.id
        ) n) AS nodes,
        (SELECT COALESCE(json_agg(x), '[]'::json) FROM (
          SELECT f.k AS "from", t.k AS "to", count(*)::int AS count
          FROM touching
          JOIN ends f ON f.id = touching.from_id
          JOIN ends t ON t.id = touching.to_id
          WHERE f.k <> t.k
          GROUP BY f.k, t.k
        ) x) AS edges
    `);
    return {
      nodes: (row?.nodes ?? []).map((r) => ({
        key: overviewKey.asset(r.id),
        kind: 'asset',
        label: r.name,
        sourceId: r.source_id,
        sourceName: r.source_name,
        schema: r.schema_name,
        assetId: r.id,
        assetType: r.asset_type,
        total: 1,
        connected: r.up + r.down > 0 ? 1 : 0,
        findings: r.findings,
        upstream: r.up,
        downstream: r.down,
        outside: false,
      })),
      edges: row?.edges ?? [],
    };
  }

  /**
   * The asset list's filter as a condition on `assets a`. Written here for the
   * filters the list's toolbar sends; any other resolves the matching ids with
   * the list's own builder. A ranked search is its best matches.
   */
  async matchSql(
    search: Omit<ExploreOverviewRequestDto, 'at' | 'pick'>,
  ): Promise<{ match: Prisma.Sql; ranked: boolean }> {
    const assetFilters = (search.assets ?? {}) as Record<string, unknown>;
    const findingFilters = (search.findings ?? {}) as Record<string, unknown>;
    const options = (search.options ?? {}) as Record<string, unknown>;

    const semantic = search.semantic;
    if (semantic?.query?.trim() && semantic.mode !== SemanticSearchMode.OFF) {
      return { match: await this.rankedMatch(search), ranked: true };
    }

    const narrowsByFindings =
      NARROWING_FINDING_FILTERS.some((key) => {
        const value = findingFilters[key];
        return Array.isArray(value)
          ? value.length > 0
          : value != null && value !== '';
      }) ||
      (options.excludeFindings !== true &&
        options.includeAssetsWithoutFindings === false);
    const plain =
      !narrowsByFindings &&
      Object.keys(assetFilters).every(
        (key) => assetFilters[key] == null || SQL_ASSET_FILTERS.has(key),
      );
    if (!plain) {
      const { where } = await this.assets.buildAssetSearchWhere(search);
      const rows = await this.prisma.asset.findMany({
        where,
        select: { id: true },
      });
      return {
        match: Prisma.sql`a.id = ANY(${rows.map((r) => r.id)}::text[])`,
        ranked: false,
      };
    }

    const conditions: Prisma.Sql[] = [Prisma.sql`TRUE`];
    const text = (value: unknown) =>
      typeof value === 'string' && value.trim() ? value.trim() : null;
    const list = (value: unknown) =>
      Array.isArray(value)
        ? value.filter((v): v is string => typeof v === 'string' && v !== '')
        : [];

    const searchText = text(assetFilters.search);
    if (searchText) {
      conditions.push(
        Prisma.sql`a.name ILIKE ${`%${escapeLike(searchText)}%`}`,
      );
    }
    const sourceId = text(assetFilters.sourceId);
    if (sourceId) {
      const shown = await sourcesShownFor(this.prisma, [sourceId]);
      conditions.push(Prisma.sql`a.source_id = ANY(${shown}::text[])`);
    }
    const runnerId = text(assetFilters.runnerId);
    if (runnerId) conditions.push(Prisma.sql`a.runner_id = ${runnerId}`);

    const schemas = assetSchemaWhere(assetFilters);
    if (schemas) {
      const asked = (assetFilters.schema as unknown[]).filter(
        (v): v is string => typeof v === 'string',
      );
      const named = asked.filter((v) => v !== '');
      const parts: Prisma.Sql[] = [];
      if (named.length)
        parts.push(Prisma.sql`a.schema_name = ANY(${named}::text[])`);
      if (named.length < asked.length)
        parts.push(Prisma.sql`a.schema_name IS NULL`);
      conditions.push(Prisma.sql`(${Prisma.join(parts, ' OR ')})`);
    }

    const statuses = list(assetFilters.status).filter((s) =>
      (Object.values(AssetStatus) as string[]).includes(s),
    );
    if (statuses.length) {
      conditions.push(Prisma.sql`a.status::text = ANY(${statuses}::text[])`);
    }
    const sourceTypes = list(assetFilters.sourceTypes)
      .map((s) => s.toUpperCase())
      .filter((s) => (Object.values(AssetType) as string[]).includes(s));
    if (sourceTypes.length) {
      conditions.push(
        Prisma.sql`a.source_type::text = ANY(${sourceTypes}::text[])`,
      );
    }
    const ids = list(assetFilters.ids);
    if (ids.length) conditions.push(Prisma.sql`a.id = ANY(${ids}::text[])`);
    if (assetFilters.kind === 'raw') {
      conditions.push(
        Prisma.sql`a.source_type::text <> ${AssetType.DATA_PRODUCT}`,
      );
    } else if (assetFilters.kind === 'data_product') {
      conditions.push(
        Prisma.sql`a.source_type::text = ${AssetType.DATA_PRODUCT}`,
      );
    }
    const terms = list(assetFilters.term);
    if (terms.length) {
      const { termIds, unknown } = resolveTermKeys(
        await ensureTermSnapshot(this.prisma),
        terms,
        assetFilters.includeNarrower === true,
      );
      assertKnownTermKeys(unknown);
      conditions.push(Prisma.sql`a.id IN (
        SELECT l.asset_id FROM ${TERM_LINKS_SQL} l
        WHERE l.ref_id = ANY(${termIds}::text[]))`);
    }
    const schemes = parseSchemes(assetFilters.scheme);
    if (schemes) {
      conditions.push(Prisma.sql`a.id IN (
        SELECT l.asset_id FROM ${TERM_LINKS_SQL} l
        JOIN glossary_terms t ON t.id = l.ref_id
        WHERE ${schemeTermSql(schemes)})`);
    }
    const products = list(assetFilters.product);
    if (products.length) conditions.push(productAssetSql(products));
    const governance = await governanceAssetSql(
      this.prisma,
      assetFilters,
      clsPerson(),
    );
    if (governance) conditions.push(governance);

    return { match: Prisma.join(conditions, ' AND '), ranked: false };
  }

  /** A hybrid search's best matches, as the list ranks them. */
  private async rankedMatch(
    search: Omit<ExploreOverviewRequestDto, 'at' | 'pick'>,
  ): Promise<Prisma.Sql> {
    const ids: string[] = [];
    for (let skip = 0; skip < RANKED_TOP; skip += 200) {
      const page = await this.assets.searchAssets({
        ...search,
        page: { skip, limit: 200 },
        options: { ...search.options, excludeFindings: true },
      });
      ids.push(...page.items.map((item) => item.asset.id));
      if (page.items.length < 200 || ids.length >= page.total) break;
    }
    return Prisma.sql`a.id = ANY(${ids}::text[])`;
  }
}

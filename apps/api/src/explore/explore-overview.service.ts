import { Injectable } from '@nestjs/common';
import { AssetStatus, AssetType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { AssetService, assetSchemaWhere } from '../asset.service';
import { SemanticSearchMode } from '../dto/search-findings-request.dto';
import { assertKnownAssetSearchKeys } from '../utils/asset-search-keys';
import { governanceAssetSql } from '../governance/governance-filter';
import { datasetAssetSql } from '../utils/shared-dataset-filter';
import { clsPerson } from '../governance/cls-person';
import {
  BUCKET_SQL,
  CLUSTER_SPLIT,
  RANKED_TOP,
  chooseDefaultExpansion,
  parseOverviewKey,
  toOverviewResponse,
  type OverviewEdgeRow,
  type OverviewNodeRow,
  type OverviewResponse,
} from './explore-overview';
import type { ExploreOverviewRequestDto } from './explore.dto';

/** Asset filters the overview writes in SQL itself; any other one lists ids first. */
const SQL_ASSET_FILTERS = new Set([
  'search',
  'sourceId',
  'schema',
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
  'datasetState',
  'promoted',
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

/**
 * Discover Assets: every asset the asset list's filter matches, as a map of
 * nodes opened in place (see `explore-overview.ts`). Two statements: one
 * counts the matches per source and schema (to choose what to open and where
 * a schema splits into name buckets), one gives each match its visible node
 * and sums the lineage between nodes. Neither ships an asset row to Node
 * unless it is drawn as itself.
 */
@Injectable()
export class ExploreOverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assets: AssetService,
  ) {}

  async overview(input: ExploreOverviewRequestDto): Promise<OverviewResponse> {
    const { expand, connectedOnly, ...search } = input;
    assertKnownAssetSearchKeys(search);
    const { match, ranked } = await this.matchSql(search);
    // Only with lineage: an asset drawn as itself needs lineage to be drawn;
    // groups keep every asset counted, so totals and what opens stay put.
    const drawn = connectedOnly
      ? Prisma.sql`WHERE q.k NOT LIKE 'a:%'
          OR EXISTS (SELECT 1 FROM edges e WHERE ${LINEAGE_SQL} AND e.from_id = q.id)
          OR EXISTS (SELECT 1 FROM edges e WHERE ${LINEAGE_SQL} AND e.to_id = q.id)`
      : Prisma.empty;

    const groups = await this.prisma.$queryRaw<
      Array<{ source_id: string; schema_name: string | null; total: number }>
    >(Prisma.sql`
      SELECT a.source_id, a.schema_name, count(*)::int AS total
      FROM assets a
      WHERE ${match}
      GROUP BY a.source_id, a.schema_name
    `);
    const total = groups.reduce((sum, g) => sum + Number(g.total), 0);
    const expanded =
      expand ??
      chooseDefaultExpansion(
        groups.map((g) => ({
          sourceId: g.source_id,
          schema: g.schema_name,
          total: Number(g.total),
        })),
      );

    const openSources: string[] = [];
    const openSchemas: string[] = [];
    const openBuckets: string[] = [];
    for (const key of expanded) {
      const parsed = parseOverviewKey(key);
      if (!parsed) continue;
      if (parsed.kind === 'source') openSources.push(key.slice(2));
      else if (parsed.kind === 'schema') openSchemas.push(key.slice(2));
      else if (parsed.kind === 'bucket') openBuckets.push(key.slice(2));
    }
    const split = groups
      .filter((g) => Number(g.total) > CLUSTER_SPLIT)
      .map((g) => `${g.source_id}/${g.schema_name ?? ''}`);

    const schemaPath = Prisma.sql`(a.source_id || '/' || COALESCE(a.schema_name, ''))`;
    const bucket = Prisma.raw(BUCKET_SQL);
    const [row] = await this.prisma.$queryRaw<
      Array<{ nodes: OverviewNodeRow[]; edges: OverviewEdgeRow[] }>
    >(Prisma.sql`
      WITH m AS MATERIALIZED (SELECT * FROM (
        SELECT a.id, a.name, a.asset_type, a.source_id, a.schema_name,
          s.name AS source_name,
          CASE
            WHEN NOT (a.source_id = ANY(${openSources}::text[]))
              THEN 's:' || a.source_id
            WHEN NOT (${schemaPath} = ANY(${openSchemas}::text[]))
              THEN 'g:' || ${schemaPath}
            WHEN ${schemaPath} = ANY(${split}::text[])
              AND NOT ((${schemaPath} || '/' || ${bucket}) = ANY(${openBuckets}::text[]))
              THEN 'b:' || ${schemaPath} || '/' || ${bucket}
            ELSE 'a:' || a.id
          END AS k
        FROM assets a
        JOIN sources s ON s.id = a.source_id
        WHERE ${match}
      ) q ${drawn}),
      lin AS MATERIALIZED (
        SELECT e.from_id, e.to_id FROM edges e WHERE ${LINEAGE_SQL}
      ),
      linked AS (
        SELECT from_id AS id FROM lin UNION SELECT to_id FROM lin
      )
      SELECT
        (SELECT COALESCE(json_agg(n), '[]'::json) FROM (
          SELECT m.k,
            min(m.name) AS name,
            min(m.asset_type) AS asset_type,
            min(m.source_id) AS source_id,
            min(m.schema_name) AS schema_name,
            min(m.source_name) AS source_name,
            count(*)::int AS total,
            count(l.id)::int AS connected,
            count(*) FILTER (WHERE EXISTS (
              SELECT 1 FROM findings f
              WHERE f.asset_id = m.id AND f.status = 'OPEN'
            ))::int AS findings
          FROM m LEFT JOIN linked l ON l.id = m.id
          GROUP BY m.k
        ) n) AS nodes,
        (SELECT COALESCE(json_agg(x), '[]'::json) FROM (
          SELECT f.k AS from_key, t.k AS to_key, count(*)::int AS count
          FROM lin
          JOIN m f ON f.id = lin.from_id
          JOIN m t ON t.id = lin.to_id
          WHERE f.k <> t.k
          GROUP BY f.k, t.k
        ) x) AS edges
    `);

    return toOverviewResponse({
      total,
      ranked,
      expanded,
      nodeRows: row?.nodes ?? [],
      edgeRows: row?.edges ?? [],
    });
  }

  /**
   * The asset list's filter as a condition on `assets a`. Written here for the
   * filters the list's toolbar sends; any other resolves the matching ids with
   * the list's own builder. A ranked search is its best matches.
   */
  private async matchSql(
    search: Omit<ExploreOverviewRequestDto, 'expand' | 'connectedOnly'>,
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
    if (sourceId) conditions.push(Prisma.sql`a.source_id = ${sourceId}`);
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
        Prisma.sql`a.source_type::text <> ${AssetType.SHARED_DATASET}`,
      );
    } else if (assetFilters.kind === 'shared') {
      conditions.push(
        Prisma.sql`a.source_type::text = ${AssetType.SHARED_DATASET}`,
      );
    }
    const dataset = datasetAssetSql(assetFilters);
    if (dataset) conditions.push(dataset);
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
    search: Omit<ExploreOverviewRequestDto, 'expand' | 'connectedOnly'>,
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

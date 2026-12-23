import { Injectable } from '@nestjs/common';
import { GlossaryEntityType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { assertKnownAssetSearchKeys } from '../utils/asset-search-keys';
import {
  schemeTermSql,
  parseSchemes,
  NO_SCHEME,
  termLinksSql,
  type SchemeFilter,
} from '../semantic/asset-meaning-filter';
import { PRODUCT_ASSETS_SQL } from '../data-products/product-assets';
import { parseOverviewKey } from './explore-overview';
import { ExploreOverviewService } from './explore-overview.service';
import type {
  ExploreOverlayRequestDto,
  ExploreOverlayResponseDto,
  ExploreOverlayTermDto,
} from './explore.dto';

/** As many colours as a reader tells apart, and a legend shows whole. */
export const LEGEND = 12;
/** A bit each, and a double holds 53: the entity types and "no scheme" take seven. */
const MAX_SCHEMES = 45;

/**
 * Pairs duplicate review holds to be the same: identical or repeated text,
 * what the scorer calls likely the same, and what a person confirmed. Pairs
 * that only share values are not, and one ruled apart never is.
 */
const SAME_SQL = Prisma.sql`(v.verdict IS NULL OR v.verdict::text NOT IN ('REJECTED', 'SPLIT'))
  AND (
    s.family::text IN ('IDENTICAL_CONTENT', 'NEAR_DUPLICATE_TEXT')
    OR v.verdict::text = 'CONFIRMED'
    OR EXISTS (
      SELECT 1 FROM edges e
      WHERE e.relation_type = 'likely_duplicate'
        AND e.from_type = 'asset' AND e.to_type = 'asset'
        AND ((e.from_id = s.a_id AND e.to_id = s.b_id)
          OR (e.from_id = s.b_id AND e.to_id = s.a_id))
    )
  )`;

type LegendEntry = Omit<ExploreOverlayTermDto, 'assets'>;

/** Assets of one card that carry the same set of legend entries: a bit each. */
interface CarriedRow {
  card: string | null;
  bits: number;
  count: number;
}

interface Legend {
  entries: LegendEntry[];
  /** A term's place in `entries`, from 1; null for one not in it. */
  slot: Prisma.Sql;
  /** How many there are in all; null when `entries` is every one. */
  total: number | null;
}

/** Per legend entry and card, from the bits; the most used first. */
export function toOverlay(
  by: 'glossary' | 'products',
  legendOf: 'scheme' | 'term' | 'product',
  entries: LegendEntry[],
  rows: CarriedRow[],
  total: number | null,
): ExploreOverlayResponseDto {
  let assets = 0;
  const sums = entries.map(() => 0);
  const marks = new Map<string, { card: string; at: number; count: number }>();
  for (const row of rows) {
    assets += row.count;
    const bits = BigInt(row.bits);
    entries.forEach((_, at) => {
      if (!((bits >> BigInt(at)) & 1n)) return;
      sums[at] += row.count;
      if (row.card === null) return;
      const key = `${at}|${row.card}`;
      const mark = marks.get(key) ?? { card: row.card, at, count: 0 };
      mark.count += row.count;
      marks.set(key, mark);
    });
  }
  const order = entries
    .map((entry, at) => ({ ...entry, at, assets: sums[at] }))
    .filter((entry) => entry.assets > 0)
    // Terms and products come ranked, those filtered by first.
    .sort((a, b) =>
      legendOf === 'scheme' ? b.assets - a.assets : a.at - b.at,
    );
  const shown = order.slice(0, LEGEND);
  const nodes = new Map(shown.map((entry) => [entry.at, entry.node]));
  return {
    by,
    legendOf,
    assets,
    legend: shown.map(({ at: _at, ...entry }) => entry),
    more: (total ?? order.length) - shown.length,
    marks: [...marks.values()].flatMap(({ card, at, count }) =>
      nodes.has(at) ? [{ card, term: nodes.get(at)!, count }] : [],
    ),
    duplicates: [],
    pairs: [],
  };
}

/**
 * What is laid over a level of Discover Assets when asked: the glossary (which
 * schemes or terms each card carries), the Data Products its tables are part
 * of, or duplicates (how many of its assets
 * are the same as another). Read apart from the level itself, so the map
 * never waits for it, and only for the cards drawn.
 */
@Injectable()
export class ExploreOverlayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly overviews: ExploreOverviewService,
  ) {}

  async overlay(
    input: ExploreOverlayRequestDto,
  ): Promise<ExploreOverlayResponseDto> {
    const { at, cards, by, ...search } = input;
    assertKnownAssetSearchKeys(search);
    const { match } = await this.overviews.matchSql(search);
    const level = this.level(at, cards ?? []);
    if (by === 'duplicates') return this.duplicates(match, level, cards ?? []);
    if (by === 'products') {
      return this.products(
        match,
        level,
        cards ?? [],
        search.assets?.product ?? [],
      );
    }

    const schemes = parseSchemes(search.assets?.scheme);
    const picked = search.assets?.term ?? [];
    const links = await termLinksSql(this.prisma);
    // Schemes first; their terms once one is picked, or while they are few.
    const byScheme =
      !schemes &&
      !picked.length &&
      (await this.usesManyTerms(match, level.inside, links));
    const { entries, slot, total } = byScheme
      ? await this.schemeLegend()
      : await this.termLegend(match, level.inside, links, schemes, picked);
    const rows = await this.carried(
      match,
      level,
      cards ?? [],
      links,
      Prisma.sql`
        SELECT t.id, COALESCE(1::bigint << (${slot} - 1), 0) AS bit
        FROM glossary_terms t
        WHERE t.status <> 'DEPRECATED'
          ${schemes ? Prisma.sql`AND ${schemeTermSql(schemes)}` : Prisma.empty}`,
    );
    return toOverlay(
      'glossary',
      byScheme ? 'scheme' : 'term',
      entries,
      rows,
      total,
    );
  }

  /** The Data Products the level's tables are part of, the largest first. */
  private async products(
    match: Prisma.Sql,
    level: { inside: Prisma.Sql; card: Prisma.Sql },
    cards: string[],
    picked: string[],
  ): Promise<ExploreOverlayResponseDto> {
    const rows = await this.prisma.$queryRaw<
      Array<{ node: string; key: string; label: string; total: number }>
    >(Prisma.sql`
      SELECT d.id AS node, d.slug AS key, d.name AS label,
        count(*) OVER ()::int AS total
      FROM ${PRODUCT_ASSETS_SQL} l
      JOIN assets a ON a.id = l.asset_id
      JOIN data_products d ON d.id = l.ref_id
      WHERE ${match} AND ${level.inside}
      GROUP BY d.id, d.slug, d.name
      ORDER BY d.slug = ANY(${picked}::text[]) DESC, count(*) DESC, d.name, d.id
      LIMIT ${LEGEND}
    `);
    const entries = rows.map(({ node, key, label }) => ({
      node,
      key,
      label,
      kind: 'PRODUCT' as const,
      entityType: null,
      scheme: null,
      color: null,
    }));
    const carried = await this.carried(
      match,
      level,
      cards,
      PRODUCT_ASSETS_SQL,
      Prisma.sql`
        SELECT d.id, COALESCE(1::bigint << (array_position(
          ${entries.map((e) => e.node)}::text[], d.id) - 1), 0) AS bit
        FROM data_products d`,
    );
    return toOverlay(
      'products',
      'product',
      entries,
      carried,
      Number(rows[0]?.total ?? 0),
    );
  }

  /** Where an asset is, seen from the level: on it or not, and on which card. */
  private level(
    at: string | undefined,
    cards: string[],
  ): { inside: Prisma.Sql; card: Prisma.Sql } {
    const asked = at ? parseOverviewKey(at) : null;
    const level = asked?.sourceId ? asked : null;
    const source = Prisma.sql`'s:' || a.source_id`;
    const inside = !level
      ? Prisma.sql`TRUE`
      : level.kind === 'source'
        ? Prisma.sql`a.source_id = ${level.sourceId}`
        : Prisma.sql`(a.source_id = ${level.sourceId} AND a.schema_name IS NOT DISTINCT FROM ${level.schema}::text)`;
    const place = level
      ? Prisma.sql`CASE WHEN a.source_id = ${level.sourceId}
          THEN 'g:' || a.source_id || '/' || COALESCE(a.schema_name, '') ELSE ${source} END`
      : source;
    return {
      inside,
      card: cards.some((key) => key.startsWith('a:'))
        ? Prisma.sql`CASE WHEN ${inside} THEN 'a:' || a.id ELSE ${place} END`
        : place,
    };
  }

  private async usesManyTerms(
    match: Prisma.Sql,
    inside: Prisma.Sql,
    links: Prisma.Sql,
  ): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<unknown[]>(Prisma.sql`
      SELECT DISTINCT l.ref_id
      FROM assets a JOIN ${links} l ON l.asset_id = a.id
      JOIN glossary_terms t ON t.id = l.ref_id
      WHERE ${match} AND ${inside} AND t.status <> 'DEPRECATED'
      LIMIT ${LEGEND + 1}
    `);
    return rows.length > LEGEND;
  }

  /** Every scheme, every type of entity, and the concepts in no scheme. */
  private async schemeLegend(): Promise<Legend> {
    const schemes = await this.prisma.glossaryScheme.findMany({
      select: { id: true, key: true, name: true, color: true },
      orderBy: { createdAt: 'asc' },
      take: MAX_SCHEMES,
    });
    const entries: LegendEntry[] = [
      ...schemes.map((s) => ({
        node: s.id,
        key: s.key,
        label: s.name,
        kind: 'CONCEPT' as const,
        entityType: null,
        scheme: null,
        color: s.color,
      })),
      ...Object.values(GlossaryEntityType).map((type) => ({
        node: `entity:${type}`,
        key: `entity:${type}`,
        label: '',
        kind: 'ENTITY' as const,
        entityType: type,
        scheme: null,
        color: null,
      })),
      {
        node: NO_SCHEME,
        key: NO_SCHEME,
        label: '',
        kind: 'CONCEPT' as const,
        entityType: null,
        scheme: null,
        color: null,
      },
    ];
    return {
      entries,
      total: null,
      slot: Prisma.sql`array_position(${entries.map((e) => e.node)}::text[],
        CASE WHEN t.kind = 'ENTITY' THEN 'entity:' || t.entity_type::text
          ELSE COALESCE(t.scheme_id, ${NO_SCHEME}) END)`,
    };
  }

  /** The terms the level uses most, those filtered by first. */
  private async termLegend(
    match: Prisma.Sql,
    inside: Prisma.Sql,
    links: Prisma.Sql,
    schemes: SchemeFilter | null,
    picked: string[],
  ): Promise<Legend> {
    const rows = await this.prisma.$queryRaw<
      Array<LegendEntry & { total: number }>
    >(Prisma.sql`
      WITH used AS (
        SELECT l.ref_id, count(*) AS links
        FROM assets a JOIN ${links} l ON l.asset_id = a.id
        JOIN glossary_terms t ON t.id = l.ref_id
        WHERE ${match} AND ${inside} AND t.status <> 'DEPRECATED'
          ${schemes ? Prisma.sql`AND ${schemeTermSql(schemes)}` : Prisma.empty}
        GROUP BY l.ref_id
      )
      SELECT t.id AS node, t.key, t.term AS label, t.kind::text AS kind,
        CASE WHEN t.kind = 'ENTITY' THEN t.entity_type::text END AS "entityType",
        g.name AS scheme, g.color, count(*) OVER ()::int AS total
      FROM used JOIN glossary_terms t ON t.id = used.ref_id
      LEFT JOIN glossary_schemes g ON g.id = t.scheme_id
      ORDER BY t.key = ANY(${picked}::text[]) DESC, used.links DESC, t.term, t.id
      LIMIT ${LEGEND}
    `);
    const entries = rows.map(({ total: _total, ...entry }) => entry);
    return {
      entries,
      total: Number(rows[0]?.total ?? 0),
      slot: Prisma.sql`array_position(${entries.map((e) => e.node)}::text[], t.id)`,
    };
  }

  /**
   * What the assets of the level carry, as one number per asset with a bit for
   * each legend entry, counted per card. `links` are `(asset_id, ref_id)` rows,
   * `entry` the `(id, bit)` of what they refer to. Counting distinct assets per entry
   * instead takes four times as long over 700,000 links.
   */
  private carried(
    match: Prisma.Sql,
    { inside, card }: { inside: Prisma.Sql; card: Prisma.Sql },
    cards: string[],
    links: Prisma.Sql,
    entry: Prisma.Sql,
  ): Promise<CarriedRow[]> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET LOCAL work_mem = '64MB'`;
        return tx.$queryRaw<CarriedRow[]>(Prisma.sql`
          WITH entry AS MATERIALIZED (${entry}),
          per_asset AS (
            SELECT a.id, bit_or(entry.bit) AS bits
            FROM assets a JOIN ${links} l ON l.asset_id = a.id
            JOIN entry ON entry.id = l.ref_id
            WHERE ${match} AND ${inside}
            GROUP BY a.id
          ),
          placed AS (
            SELECT ${card} AS card, p.bits FROM per_asset p JOIN assets a ON a.id = p.id
          )
          SELECT CASE WHEN card = ANY(${cards}::text[]) THEN card END AS card,
            bits::float8 AS bits, count(*)::int AS count
          FROM placed GROUP BY 1, 2
        `);
      },
      { timeout: 60_000, maxWait: 5_000 },
    );
  }

  private async duplicates(
    match: Prisma.Sql,
    { inside, card }: { inside: Prisma.Sql; card: Prisma.Sql },
    cards: string[],
  ): Promise<ExploreOverlayResponseDto> {
    const [row] = await this.prisma.$queryRaw<
      Array<{
        assets: number;
        duplicates: Array<{ card: string; count: number }>;
        pairs: Array<{ from: string; to: string; count: number }>;
      }>
    >(Prisma.sql`
      WITH same AS MATERIALIZED (
        SELECT s.a_id, s.b_id
        FROM correlation_pair_signatures s
        LEFT JOIN correlation_pair_verdicts v ON v.a_id = s.a_id AND v.b_id = s.b_id
        WHERE ${SAME_SQL}
      ),
      placed AS MATERIALIZED (
        SELECT a.id, ${inside} AS inside, ${card} AS card
        FROM assets a
        WHERE a.id IN (SELECT a_id FROM same UNION SELECT b_id FROM same)
          AND ${match}
      ),
      twin AS MATERIALIZED (
        SELECT id, inside,
          CASE WHEN card = ANY(${cards}::text[]) THEN card END AS card
        FROM placed
      )
      SELECT
        (SELECT count(*)::int FROM twin WHERE inside) AS assets,
        (SELECT COALESCE(json_agg(d), '[]'::json) FROM (
          SELECT card, count(*)::int AS count FROM twin
          WHERE card IS NOT NULL GROUP BY card
        ) d) AS duplicates,
        (SELECT COALESCE(json_agg(p), '[]'::json) FROM (
          SELECT LEAST(x.card, y.card) AS "from", GREATEST(x.card, y.card) AS "to",
            count(*)::int AS count
          FROM same
          JOIN twin x ON x.id = same.a_id
          JOIN twin y ON y.id = same.b_id
          WHERE x.card IS NOT NULL AND y.card IS NOT NULL
          GROUP BY 1, 2
        ) p) AS pairs
    `);
    return {
      by: 'duplicates',
      legendOf: null,
      assets: Number(row?.assets ?? 0),
      legend: [],
      more: 0,
      marks: [],
      duplicates: row?.duplicates ?? [],
      pairs: row?.pairs ?? [],
    };
  }
}

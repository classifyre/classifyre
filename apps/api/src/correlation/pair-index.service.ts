import { Injectable, Logger } from '@nestjs/common';
import { type EdgeClass, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import {
  DERIVATION_CLASSES,
  DERIVATION_EXCLUDED_TYPES,
} from '../graph/edge-class';
import { UnionFind } from '../utils/union-find';
import {
  BOILERPLATE_PAIR_CAP,
  BOILERPLATE_RANK_CAP,
  BOILERPLATE_STATEMENT_TIMEOUT_MS,
  NEAR_DUPLICATE_MIN,
  LINEAGE_HAIRBALL_MIN_ASSETS,
  LINEAGE_HAIRBALL_SHARE,
  LINEAGE_ROOT_CAP,
  LINEAGE_ROOT_DEPTH,
} from './correlation.constants';

/**
 * Near-duplicate text groups too broad to be evidence, decided over the WHOLE
 * corpus.
 *
 * Unscoped by construction, and extracted precisely so it stays that way. It
 * sits two lines above a `members` CTE that IS scoped on an incremental run,
 * and adding the same scope here would be the natural-looking edit — it is also
 * exactly the bug that was just fixed one level down in the scoring fan-out,
 * where an incremental scan judged a register-wide value by the handful of
 * assets it had touched.
 *
 * A group spanning the register is a template sentence, not a lead. The label
 * half of duplicate detection already refuses hub values on the same
 * reasoning; this is the missing half, and both use the same threshold.
 *
 * Measured on firmenbuch-test-2: 24 groups spanned 2,000+ assets and carried
 * 341,057 of 591,106 group memberships — 57.7% of all membership from 0.1% of
 * groups. The groups worth looking at are the 13,182 with two to five
 * members.
 */
export function broadGroupsCte(commonValueMax: number): Prisma.Sql {
  return Prisma.sql`
    SELECT a.duplicate_group_hash AS gh
    FROM finding_evidence_analyses a
    JOIN findings f ON f.id = a.finding_id
    WHERE a.duplicate_group_hash IS NOT NULL
    GROUP BY a.duplicate_group_hash
    HAVING COUNT(DISTINCT f.asset_id) > ${commonValueMax}
  `;
}

const ASSET_REL = 'asset';
const STREAM_PAGE = 5000;

/**
 * Ceiling for one rebuild phase.
 *
 * Well above the 30s default because a phase here is a full corpus pass, and
 * the failure this guards against is worse than a slow one: a phase that
 * truncates and then fails leaves the table empty, and every reader shows a
 * workspace without duplicates while the edges it summarises are still there.
 * Wrapping truncate+insert together means an overrun rolls back to the previous
 * index — stale, but true.
 */
const REBUILD_TX_TIMEOUT_MS = 10 * 60 * 1000;

/** The engine's own asset-to-asset relation types. */
const SCORED_PAIR_RELATION_TYPES = [
  'related',
  'likely_duplicate',
  'identical_content',
];

export interface PairIndexOptions {
  labelWeights: Record<string, number>;
  defaultWeight: number;
  /** A value or passage held by more assets than this is no evidence. */
  commonValueMax: number;
  /** Whether repeated passages (near-duplicate text) count as a match. */
  matchRepeatedText: boolean;
  touchedAssetIds?: string[];
}

export interface PairIndexStats {
  pairs: number;
  lineageCovered: number;
  hairballDemoted: boolean;
  durationMs: number;
}

/**
 * Builds the read model behind duplicates: one row per matched asset pair,
 * read by Explore, the Assets map and the "why do these match" breakdown.
 *
 * Everything here is derived from what the correlation engine already wrote
 * (asset-to-asset edges and their `sharedByLabel` metadata), the repeated
 * passages the embeddings found, and the lineage graph. Nothing is re-scored.
 *
 * Every phase is an `INSERT ... SELECT` or a paged stream. This file's
 * neighbours have a long history of heap exhaustion; nothing may materialise a
 * corpus-sized array in Node.
 */
@Injectable()
export class PairIndexService {
  private readonly logger = new Logger(PairIndexService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Rebuild the pair index.
   *
   * Pass `touchedAssetIds` for an incremental run: the pair phases then only
   * rewrite pairs involving those assets instead of re-deriving the whole
   * corpus. Omit it (or pass an empty array) for a full rebuild — required
   * after settings changes, which alter what every pair means, and as a
   * periodic healer for rows orphaned by asset deletions. The label and
   * lineage phases always run whole-corpus: they are linear scans that were
   * never the scaling problem.
   */
  async refresh(opts: PairIndexOptions): Promise<PairIndexStats> {
    const started = Date.now();
    const computedAt = new Date();
    const touched =
      opts.touchedAssetIds && opts.touchedAssetIds.length > 0
        ? [...new Set(opts.touchedAssetIds)]
        : undefined;
    this.logger.log(
      touched
        ? `Pair index incremental refresh for ${touched.length} touched asset(s).`
        : 'Pair index full rebuild.',
    );

    await this.refreshLabelProfiles(opts);
    const lineage = await this.refreshLineageProfiles();
    const pairs = await this.refreshPairSignatures(computedAt, opts, touched);

    const durationMs = Date.now() - started;
    this.logger.log(
      `Pair index rebuilt: ${pairs} pairs, ` +
        `${lineage.covered} lineage-covered assets in ${durationMs}ms`,
    );
    return {
      pairs,
      lineageCovered: lineage.covered,
      hairballDemoted: lineage.hairball,
      durationMs,
    };
  }

  // ── 1. Per-asset label profiles ────────────────────────────────────────────

  /**
   * Fanout-filtered value counts and weights per asset per label.
   *
   * Same CTE shape as CorrelationService.loadAssetTotals, one grouping level
   * deeper. It has to be materialised because `owners <= commonValueMax` is a
   * corpus-scoped question: whether a value is distinctive depends on how many
   * OTHER assets hold it, which cannot be answered for a single pair without
   * scanning the whole table. Without it the waterfall could only show what
   * matched, never what failed to.
   */
  private async refreshLabelProfiles(opts: PairIndexOptions): Promise<void> {
    const weightsJson = JSON.stringify(opts.labelWeights);
    await this.prisma.$executeRaw(Prisma.sql`
      WITH hash_counts AS (
        SELECT value_hash, COUNT(*) AS owners
        FROM asset_correlation_values
        GROUP BY value_hash
      ),
      profiles AS (
        SELECT v.asset_id,
               v.label,
               COUNT(*) FILTER (WHERE hc.owners <= ${opts.commonValueMax})::int AS nf_count,
               COALESCE(SUM(COALESCE((${weightsJson}::jsonb ->> v.label)::numeric, ${opts.defaultWeight}))
                 FILTER (WHERE hc.owners <= ${opts.commonValueMax}), 0) AS nf_weight
        FROM asset_correlation_values v
        JOIN hash_counts hc ON hc.value_hash = v.value_hash
        GROUP BY v.asset_id, v.label
      )
      INSERT INTO asset_label_profiles (asset_id, label, nf_count, nf_weight)
      SELECT asset_id, label, nf_count, nf_weight FROM profiles
      ON CONFLICT (asset_id, label)
      DO UPDATE SET nf_count = EXCLUDED.nf_count, nf_weight = EXCLUDED.nf_weight
    `);

    // Drop rows for (asset, label) pairs that no longer produce any value —
    // an ON CONFLICT upsert cannot notice a disappearance.
    await this.prisma.$executeRaw(Prisma.sql`
      DELETE FROM asset_label_profiles p
      WHERE NOT EXISTS (
        SELECT 1 FROM asset_correlation_values v
        WHERE v.asset_id = p.asset_id AND v.label = p.label
      )
    `);
  }

  // ── 2. Per-asset lineage profiles ─────────────────────────────────────────

  /**
   * Connected components over the derivation graph.
   *
   * Pairwise reachability would mean a bounded breadth-first search from every
   * distinct asset in the index — tens of thousands of seeds over a graph that
   * can be dense. Components are one O(E) pass and turn the per-pair test into
   * a map lookup.
   *
   * The trade is real and is handled rather than hidden: "same component" is a
   * weaker claim than "there is a path", so a single dominant component is
   * demoted to UNKNOWN by the caller rather than reported as evidence.
   */
  private async refreshLineageProfiles(): Promise<{
    covered: number;
    hairball: boolean;
  }> {
    const uf = new UnionFind([]);
    const degree = new Map<string, number>();

    let cursor: string | undefined;
    for (;;) {
      const rows = await this.prisma.edge.findMany({
        where: {
          fromType: ASSET_REL,
          toType: ASSET_REL,
          relationClass: { in: DERIVATION_CLASSES as EdgeClass[] },
          relationType: { notIn: [...DERIVATION_EXCLUDED_TYPES] },
        },
        select: { id: true, fromId: true, toId: true },
        orderBy: { id: 'asc' },
        take: STREAM_PAGE,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      if (rows.length === 0) break;
      for (const e of rows) {
        uf.union(e.fromId, e.toId);
        degree.set(e.fromId, (degree.get(e.fromId) ?? 0) + 1);
        degree.set(e.toId, (degree.get(e.toId) ?? 0) + 1);
      }
      if (rows.length < STREAM_PAGE) break;
      cursor = rows.at(-1)!.id;
    }

    const covered = degree.size;
    if (covered === 0) {
      // Nothing to write, so the table is emptied on its own.
      await this.prisma.$executeRaw(
        Prisma.sql`TRUNCATE TABLE asset_lineage_profiles`,
      );
      return { covered: 0, hairball: false };
    }

    const sizes = new Map<string, number>();
    for (const id of degree.keys()) {
      const root = uf.find(id);
      sizes.set(root, (sizes.get(root) ?? 0) + 1);
    }
    const largest = Math.max(...sizes.values());
    // The floor matters as much as the share: on a small estate a component of
    // two IS most of the graph, and demoting it would throw away the only
    // lineage evidence there is.
    const hairball =
      covered >= LINEAGE_HAIRBALL_MIN_ASSETS &&
      largest > covered * LINEAGE_HAIRBALL_SHARE;
    if (hairball) {
      this.logger.warn(
        `Lineage component covers ${largest}/${covered} assets ` +
          `(> ${LINEAGE_HAIRBALL_SHARE * 100}%): membership in it is not evidence, ` +
          `so those pairs report UNKNOWN rather than a derivation path.`,
      );
    }

    const roots = await this.upstreamRoots();
    const computedAt = new Date();

    // An edge endpoint is not proof that the asset still exists. `edges` is
    // polymorphic (an endpoint can be an unresolved external URN), so it
    // carries no foreign key and nothing removes an edge when the asset it
    // names is deleted. `asset_lineage_profiles.asset_id` DOES have one, so a
    // single stale edge made this whole rebuild fail with
    // `P2003 asset_lineage_profiles_asset_id_fkey` — permanently, for the
    // entire namespace, behind "An unexpected database error occurred".
    //
    // Filtering here rather than only fixing the delete path is deliberate:
    // this heals estates already carrying stale edges, whatever produced them.
    const ids = Array.from(degree.keys());
    const live = new Set(
      (
        await this.prisma.asset.findMany({
          where: { id: { in: ids } },
          select: { id: true },
        })
      ).map((a) => a.id),
    );
    if (live.size < ids.length) {
      this.logger.warn(
        `${ids.length - live.size} lineage edge endpoint(s) name assets that no ` +
          'longer exist; skipping them. Edges outlive the assets they point at.',
      );
    }
    const rows = ids
      .filter((assetId) => live.has(assetId))
      .map((assetId) => {
        const root = uf.find(assetId);
        return {
          assetId,
          degree: degree.get(assetId) ?? 0,
          // A component that swallows the corpus explains nothing, so it is
          // recorded as no component at all rather than as a shared origin.
          componentId: hairball && sizes.get(root) === largest ? null : root,
          componentSize: sizes.get(root) ?? 1,
          upstreamRoots: roots.get(assetId) ?? [],
          computedAt,
        };
      });

    // Truncate and repopulate together. Split apart, a failure between them
    // leaves every asset looking like it has no lineage at all, which the 2x2
    // reads as UNKNOWN — it would silently stop escalating the unexplained
    // duplicates this whole feature exists to surface.
    await this.prisma.$transaction(
      [
        this.prisma.$executeRaw(
          Prisma.sql`TRUNCATE TABLE asset_lineage_profiles`,
        ),
        ...chunk(rows, 1000).map((slice) =>
          this.prisma.assetLineageProfile.createMany({
            data: slice,
            skipDuplicates: true,
          }),
        ),
      ],
      { timeout: REBUILD_TX_TIMEOUT_MS },
    );

    return { covered, hairball };
  }

  /**
   * Up to LINEAGE_ROOT_CAP FLOW ancestors within LINEAGE_ROOT_DEPTH hops.
   *
   * FLOW only, and only upstream: an ancestor is what explains two assets
   * resembling each other, whereas containment or identity would fold in
   * relationships that say nothing about where the data came from.
   */
  private async upstreamRoots(): Promise<Map<string, string[]>> {
    const rows = await this.prisma.$queryRaw<
      Array<{ asset_id: string; roots: string[] }>
    >(Prisma.sql`
      WITH RECURSIVE up AS (
        SELECT e.to_id AS asset_id, e.from_id AS root, 1 AS depth
        FROM edges e
        WHERE e.from_type = ${ASSET_REL}
          AND e.to_type = ${ASSET_REL}
          AND e.relation_class = 'FLOW'
        UNION
        SELECT up.asset_id, e.from_id, up.depth + 1
        FROM up
        JOIN edges e ON e.to_id = up.root
          AND e.from_type = ${ASSET_REL}
          AND e.to_type = ${ASSET_REL}
          AND e.relation_class = 'FLOW'
        WHERE up.depth < ${LINEAGE_ROOT_DEPTH}
      )
      SELECT asset_id, (ARRAY_AGG(DISTINCT root))[1:${LINEAGE_ROOT_CAP}] AS roots
      FROM up
      GROUP BY asset_id
    `);
    return new Map(rows.map((r) => [r.asset_id, r.roots ?? []]));
  }

  // ── 3. Pair signatures + the similarity/lineage 2x2 ───────────────────────

  /**
   * One row per scored pair, carrying how it matched and what lineage
   * says about it.
   *
   * The 2x2 is the reason lineage is worth joining in at all. Fingerprints come
   * from finding values; lineage comes from connectors, query logs and manifests.
   * Because the two signals do not share a source, combining them adds
   * information — unlike stacking two lexical measures, which mostly agree.
   *
   *   similar + path      → a derived copy. Expected redundancy; a mart that
   *                         resembles its source is doing its job. Reporting it
   *                         is the main reason metadata-only duplicate detection
   *                         gets ignored, so it is deprioritised.
   *   similar + no path   → convergent duplication. Two teams built the same
   *                         thing independently and nothing connects them. This
   *                         is the expensive, invisible case worth escalating.
   *   unknown             → we have no lineage for one of these assets. Not
   *                         evidence of anything, and never presented as such.
   */
  private async refreshPairSignatures(
    computedAt: Date,
    opts: PairIndexOptions,
    touchedAssetIds?: string[],
  ): Promise<number> {
    // Membership in a component that was demoted (component_id nulled) is not
    // evidence — see refreshLineageProfiles.
    const hairballGuard = Prisma.sql`
      (la.component_id IS NULL OR lb.component_id IS NULL)
    `;
    // A declared FLOW ancestor, or a shared one. Derived from explicit root
    // sets rather than component membership, so it holds regardless of how the
    // rest of the graph is shaped.
    const rootEvidence = Prisma.sql`(
      n.a_id = ANY(lb.upstream_roots)
      OR n.b_id = ANY(la.upstream_roots)
      OR la.upstream_roots && lb.upstream_roots
    )`;

    // Incremental runs rewrite only pairs involving touched assets; the rest
    // of the table is still current because nothing about those assets or
    // their edges changed. A full rebuild truncates, as before.
    const clearPairs = touchedAssetIds
      ? Prisma.sql`DELETE FROM correlation_pair_signatures
                   WHERE a_id = ANY(${touchedAssetIds})
                      OR b_id = ANY(${touchedAssetIds})`
      : Prisma.sql`TRUNCATE TABLE correlation_pair_signatures`;
    const edgeScope = touchedAssetIds
      ? Prisma.sql`AND (e.from_id = ANY(${touchedAssetIds})
                        OR e.to_id = ANY(${touchedAssetIds}))`
      : Prisma.empty;

    await this.prisma.$transaction(
      [
        this.prisma.$executeRaw(clearPairs),
        this.prisma.$executeRaw(Prisma.sql`
      -- Normalised so a_id < b_id ALWAYS.
      --
      -- The scorer writes an edge in whatever order its self-join produced, so
      -- from_id/to_id are not sorted. Storing them raw meant a reader that
      -- canonicalises the pair (which every reader must, since a pair has no
      -- inherent direction) could not find the row — the pair 404'd from its
      -- own list.
      --
      -- One row per pair, chosen on purpose. A byte-identical pair usually has
      -- a value-overlap edge as well, and with ON CONFLICT DO NOTHING over an
      -- unordered set whichever came first won: the same two copies were
      -- "identical" after one recompute and "shared values" after the next. Identical bytes are the stronger claim, so they win.
      WITH normalised AS (
        SELECT DISTINCT ON (LEAST(e.from_id, e.to_id), GREATEST(e.from_id, e.to_id))
          LEAST(e.from_id, e.to_id)    AS a_id,
          GREATEST(e.from_id, e.to_id) AS b_id,
          e.metadata,
          e.relation_type,
          e.confidence
        FROM edges e
        WHERE e.from_type = ${ASSET_REL}
          AND e.to_type = ${ASSET_REL}
          AND e.relation_type IN (${Prisma.join(SCORED_PAIR_RELATION_TYPES)})
          ${edgeScope}
        ORDER BY LEAST(e.from_id, e.to_id), GREATEST(e.from_id, e.to_id),
                 (e.relation_type = 'identical_content') DESC,
                 e.confidence DESC
      )
      INSERT INTO correlation_pair_signatures (
        a_id, b_id, family, weighted, shared_count, labels,
        source_a_id, source_b_id,
        lineage_state, lineage_relation, computed_at
      )
      SELECT
        n.a_id,
        n.b_id,
        CASE
          WHEN n.relation_type = 'identical_content' THEN 'IDENTICAL_CONTENT'
          WHEN COALESCE((n.metadata ->> 'phoneticOnly')::boolean, false) THEN 'PHONETIC'
          ELSE 'SHARED_LABELS'
        END::"CorrelationMatchFamily",
        -- Recomputed from the 4dp numerator/denominator rather than read from
        -- the "weighted" key, which the scorer rounds to two decimals for
        -- display. At 2dp a score of 0.714286 is stored as 0.71, and the pair
        -- screen would print bars that add to 0.714 under a headline of 0.71.
        --
        -- Clamped to [0,1], not 0.999: numeric(4,3) holds up to 9.999, and
        -- shaving a perfect match would reintroduce the same mismatch.
        --
        -- The "weighted" key is no longer written: confidence already holds
        -- the same 2dp value in a typed column, so it serves as the fallback
        -- for an edge with no usable denominator.
        LEAST(1, GREATEST(0, COALESCE(
          CASE
            WHEN COALESCE((n.metadata ->> 'denom')::numeric, 0) > 0
            THEN 2 * (n.metadata ->> 'weightedShared')::numeric
                   / (n.metadata ->> 'denom')::numeric
          END,
          (n.metadata ->> 'weighted')::numeric,
          n.confidence))),
        -- Summed from sharedByLabel rather than read from a "sharedCount" key
        -- that repeated the same number on four million rows. Both passes
        -- build sharedByLabel as the per-label breakdown of exactly this
        -- count; checked against 200,000 live edges, the two agreed on every
        -- row before the key was dropped.
        COALESCE((
          SELECT SUM(v::int)::int
          FROM jsonb_each_text(n.metadata -> 'sharedByLabel') AS e(k, v)
        ), 0),
        COALESCE(ARRAY(
          SELECT k FROM jsonb_object_keys(n.metadata -> 'sharedByLabel') k ORDER BY k
        ), ARRAY[]::text[]),
        aa.source_id,
        ab.source_id,
        CASE
          WHEN la.asset_id IS NULL OR lb.asset_id IS NULL THEN 'UNKNOWN'
          WHEN ${rootEvidence} THEN 'PATH'
          WHEN ${hairballGuard} THEN 'UNKNOWN'
          WHEN la.component_id = lb.component_id THEN 'PATH'
          ELSE 'NO_PATH'
        END::"CorrelationLineageState",
        CASE
          WHEN la.asset_id IS NULL OR lb.asset_id IS NULL THEN 'UNKNOWN'
          WHEN n.a_id = ANY(lb.upstream_roots)
            OR n.b_id = ANY(la.upstream_roots) THEN 'ANCESTOR_DESCENDANT'
          WHEN la.upstream_roots && lb.upstream_roots THEN 'SIBLING'
          WHEN ${hairballGuard} THEN 'UNKNOWN'
          WHEN la.component_id = lb.component_id THEN 'CONNECTED_OTHER'
          ELSE 'DISCONNECTED'
        END::"CorrelationLineageRelation",
        ${computedAt}
      FROM normalised n
      JOIN assets aa ON aa.id = n.a_id
      JOIN assets ab ON ab.id = n.b_id
      LEFT JOIN asset_lineage_profiles la ON la.asset_id = n.a_id
      LEFT JOIN asset_lineage_profiles lb ON lb.asset_id = n.b_id
      ON CONFLICT (a_id, b_id) DO NOTHING
    `),
      ],
      { timeout: REBUILD_TX_TIMEOUT_MS },
    );

    // A full rebuild truncated the table above, so with repeated text switched
    // off its pairs are gone; a settings change always runs a full rebuild.
    if (opts.matchRepeatedText) {
      await this.foldInBoilerplate(
        computedAt,
        opts.commonValueMax,
        touchedAssetIds,
      );
    }

    const [{ count }] = await this.prisma.$queryRaw<Array<{ count: bigint }>>(
      Prisma.sql`SELECT COUNT(*)::bigint AS count FROM correlation_pair_signatures`,
    );
    return Number(count);
  }

  /**
   * Near-duplicate text groups, projected onto asset pairs.
   *
   * A different engine entirely: these come from cosine similarity over finding
   * content embeddings, not from shared values. They belong in the same index
   * because they answer the same question.
   *
   * Projection is lossy in both directions and quadratic, so it is capped.
   */
  private async foldInBoilerplate(
    computedAt: Date,
    commonValueMax: number,
    touchedAssetIds?: string[],
  ): Promise<void> {
    const hasEmbeddings = await this.prisma.$queryRaw<Array<{ ok: boolean }>>(
      Prisma.sql`
        SELECT EXISTS (
          SELECT 1 FROM finding_evidence_analyses
          WHERE duplicate_group_hash IS NOT NULL LIMIT 1
        ) AS ok
      `,
    );
    if (!hasEmbeddings[0]?.ok) return;

    // Groups are the unit of work: a touched asset re-projects its whole
    // group (membership and ranking can shift around it), untouched groups
    // are already current and are left alone.
    const touchedGroups =
      touchedAssetIds && touchedAssetIds.length > 0
        ? Prisma.sql`(SELECT DISTINCT a.duplicate_group_hash
                      FROM finding_evidence_analyses a
                      JOIN findings f ON f.id = a.finding_id
                      WHERE a.duplicate_group_hash IS NOT NULL
                        AND f.asset_id = ANY(${touchedAssetIds}))`
        : null;
    const groupScope = touchedGroups
      ? Prisma.sql`AND a.duplicate_group_hash IN ${touchedGroups}`
      : Prisma.empty;

    const [stats] = await this.prisma.$queryRaw<
      Array<{ groups: bigint; biggest: bigint }>
    >(Prisma.sql`
      SELECT COUNT(*)::bigint AS groups,
             COALESCE(MAX(c), 0)::bigint AS biggest
      FROM (SELECT COUNT(DISTINCT f.asset_id) AS c
            FROM finding_evidence_analyses a
            JOIN findings f ON f.id = a.finding_id
            WHERE a.duplicate_group_hash IS NOT NULL
            ${touchedAssetIds ? Prisma.sql`AND a.duplicate_group_hash IN ${touchedGroups!}` : Prisma.empty}
            GROUP BY a.duplicate_group_hash) g
    `);
    const groups = Number(stats.groups);
    const biggest = Number(stats.biggest);
    this.logger.log(
      `Boilerplate projection: ${groups} group(s), biggest ${biggest} member(s), ` +
        `scope=${touchedAssetIds ? `incremental (${touchedAssetIds.length} touched asset(s))` : 'full corpus'}.`,
    );
    if (biggest > BOILERPLATE_RANK_CAP) {
      this.logger.warn(
        `Boilerplate group of ${biggest} members exceeds the rank pre-cap ` +
          `(${BOILERPLATE_RANK_CAP}): only the top-ranked assets enter the ` +
          `self-join, so this group contributes at most ${BOILERPLATE_PAIR_CAP} ` +
          `pairs. Output is unchanged by the pre-cap; the alternative was a ` +
          `${biggest}x${biggest} sort spill.`,
      );
    }

    const phaseStarted = Date.now();
    // Transactional so the statement timeout below is session-scoped to this
    // phase (SET LOCAL) and the whole projection stays atomic like before.
    // Incremental runs first clear the boilerplate rows of touched groups by
    // member asset,
    // then re-project those groups wholesale, so a touched group always ends
    // up exactly as a full rebuild would leave it.
    const statements = [
      // Server-side backstop: without it this statement runs until it
      // finishes or the disk does. temp_file_limit is the infrastructure
      // twin of this guard; this one travels with the query.
      this.prisma.$executeRaw(
        Prisma.sql`SELECT set_config('statement_timeout', ${String(BOILERPLATE_STATEMENT_TIMEOUT_MS)}, true)`,
      ),
      ...(touchedGroups
        ? [
            this.prisma.$executeRaw(Prisma.sql`
              WITH doomed_members AS (
                SELECT DISTINCT f.asset_id
                FROM finding_evidence_analyses a
                JOIN findings f ON f.id = a.finding_id
                WHERE a.duplicate_group_hash IN ${touchedGroups}
              )
              DELETE FROM correlation_pair_signatures s
              USING doomed_members m
              WHERE s.family = 'NEAR_DUPLICATE_TEXT'
                AND (s.a_id = m.asset_id OR s.b_id = m.asset_id)`),
          ]
        : []),
      this.prisma.$executeRaw(Prisma.sql`
      WITH member_sims AS (
        SELECT a.duplicate_group_hash AS gh,
               f.asset_id,
               MAX(a.importance_score) AS importance,
               MAX((a.signals ->> 'duplicateSimilarity')::numeric) AS sim
        FROM finding_evidence_analyses a
        JOIN findings f ON f.id = a.finding_id
        WHERE a.duplicate_group_hash IS NOT NULL
        ${groupScope}
        GROUP BY a.duplicate_group_hash, f.asset_id
      ),
      -- A member can join its group through another member (the grouping is
      -- transitive) without a similarity of its own. Scoring it 0 put every
      -- pair it was in below the related threshold; it is at least as close as the group's weakest measured
      -- member, and never below the cut-off that grouped it.
      members AS (
        SELECT gh, asset_id, importance,
               COALESCE(
                 sim,
                 MIN(sim) OVER (PARTITION BY gh),
                 ${NEAR_DUPLICATE_MIN}::numeric
               ) AS sim
        FROM member_sims
      ),
      broad_groups AS (${broadGroupsCte(commonValueMax)}),
      ranked AS (
        SELECT gh, asset_id, sim,
               ROW_NUMBER() OVER (PARTITION BY gh ORDER BY importance DESC) AS rn
        FROM members
        WHERE NOT EXISTS (SELECT 1 FROM broad_groups b WHERE b.gh = members.gh)
      ),
      -- Bound the quadratic self-join BEFORE it runs: only the top-ranked
      -- assets per group enter the projection. The output cap keeps 200 pairs
      -- ordered by (x.rn, y.rn), so no kept pair can involve an asset ranked
      -- past 201 — pre-capping at BOILERPLATE_RANK_CAP changes no output row
      -- while capping pairs per group at 1000^2/2 whatever the group size.
      ranked_capped AS (
        SELECT gh, asset_id, sim, rn
        FROM ranked
        WHERE rn <= ${BOILERPLATE_RANK_CAP}
      ),
      pairs AS (
        SELECT x.gh,
               LEAST(x.asset_id, y.asset_id) AS a_id,
               GREATEST(x.asset_id, y.asset_id) AS b_id,
               LEAST(x.sim, y.sim) AS sim,
               ROW_NUMBER() OVER (PARTITION BY x.gh ORDER BY x.rn, y.rn) AS pair_rn
        FROM ranked_capped x
        JOIN ranked_capped y ON y.gh = x.gh AND y.asset_id > x.asset_id
      )
      INSERT INTO correlation_pair_signatures (
        a_id, b_id, family, weighted, shared_count, labels,
        source_a_id, source_b_id,
        lineage_state, lineage_relation, computed_at
      )
      SELECT
        p.a_id, p.b_id,
        'NEAR_DUPLICATE_TEXT'::"CorrelationMatchFamily",
        LEAST(1, GREATEST(0, p.sim)),
        0,
        ARRAY[]::text[],
        aa.source_id,
        ab.source_id,
        CASE
          WHEN la.asset_id IS NULL OR lb.asset_id IS NULL THEN 'UNKNOWN'
          WHEN la.component_id IS NULL OR lb.component_id IS NULL THEN 'UNKNOWN'
          WHEN la.component_id = lb.component_id THEN 'PATH'
          ELSE 'NO_PATH'
        END::"CorrelationLineageState",
        'UNKNOWN'::"CorrelationLineageRelation",
        ${computedAt}
      FROM pairs p
      JOIN assets aa ON aa.id = p.a_id
      JOIN assets ab ON ab.id = p.b_id
      LEFT JOIN asset_lineage_profiles la ON la.asset_id = p.a_id
      LEFT JOIN asset_lineage_profiles lb ON lb.asset_id = p.b_id
      WHERE p.pair_rn <= ${BOILERPLATE_PAIR_CAP}
      -- A pair already explained by shared values keeps that explanation; the
      -- value overlap is the more actionable of the two.
      ON CONFLICT (a_id, b_id) DO NOTHING
      `),
    ];
    const results = await this.prisma.$transaction(statements, {
      // Same phase ceiling as refreshPairSignatures: a phase that overruns
      // rolls the whole projection back to the previous index.
      timeout: REBUILD_TX_TIMEOUT_MS,
    });
    const inserted = Number(results[results.length - 1] ?? 0);
    this.logger.log(
      `Boilerplate projection wrote ${inserted} pair(s) in ${Date.now() - phaseStarted}ms.`,
    );
  }
}

/** Split an array into fixed-size batches (bounds one statement's parameters). */
function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size)
    out.push(items.slice(i, i + size));
  return out;
}

import { Prisma } from '@prisma/client';
import { PairIndexService } from '../src/correlation/pair-index.service';
import { createTestApp, TestApp } from './create-test-app';

// 2026-09-10: one 43k-member boilerplate group projected ~920M pairs. The
// pairs CTE self-joins the whole group and the window sort materialises every
// row before BOILERPLATE_PAIR_CAP trims the output, so the spill hit 142GB of
// pgsql_tmp and took the node down with DiskPressure. The projection must stay
// bounded no matter the group size while keeping identical output for groups
// that were never a problem.
describe('Correlation boilerplate pair projection (e2e)', () => {
  let ctx: TestApp;

  // Wide enough to be a template sentence: refused whole, because more assets
  // hold it than the "too common" limit allows.
  const GIANT_MEMBERS = 20000;
  // As wide as that limit lets through: pre-capped to 1,000 ranked assets, so
  // at most 500k projected pairs, of which 200 are kept.
  const WIDE_MEMBERS = 2000;
  const SMALL_MEMBERS = 5;
  const GIANT_GH = '9'.repeat(64);
  const WIDE_GH = 'b'.repeat(64);
  const SMALL_GH = 'a'.repeat(64);
  const OPTIONS = {
    labelWeights: {},
    defaultWeight: 0,
    commonValueMax: 2000,
    matchRepeatedText: true,
  };
  // 2GB separates the two regimes by an order of magnitude: the fixed query
  // spills tens of MB, the old one tens of GB.
  const MAX_TEMP_BYTES = 2 * 1024 * 1024 * 1024;

  beforeAll(async () => {
    ctx = await createTestApp();
  }, 180000);

  afterAll(async () => {
    await ctx.close();
  });

  it('finishes fast on an oversized group, caps output, keeps small groups whole', async () => {
    if (ctx.isRemote || !ctx.prisma) return;
    const prisma = ctx.prisma;
    const total = GIANT_MEMBERS + WIDE_MEMBERS + SMALL_MEMBERS;

    // Self-cleaning: the schema survives across reruns, and leftover seed rows
    // would change the group sizes the assertions below depend on.
    await prisma.$executeRaw(
      Prisma.sql`TRUNCATE TABLE sources, embedding_spaces CASCADE`,
    );

    const [source] = await prisma.$queryRaw<{ id: string }[]>(
      Prisma.sql`INSERT INTO sources (id, name, type, config, updated_at)
                 VALUES (gen_random_uuid(), 'bp-pairs-test', 'JIRA', '{}', now())
                 RETURNING id`,
    );
    const [space] = await prisma.$queryRaw<{ id: string }[]>(
      Prisma.sql`INSERT INTO embedding_spaces (id, provider, model, revision, dim, pooling, normalized)
                 VALUES (gen_random_uuid(), 'test', 'test', 't', 384, 'mean', true)
                 RETURNING id`,
    );
    await prisma.$executeRaw(Prisma.sql`
      INSERT INTO assets (id, hash, checksum, name, external_url, asset_type, source_type, source_id, updated_at)
      SELECT gen_random_uuid(), 'h' || g, 'c' || g, 'asset-' || g, 'http://example/' || g,
             'file', 'JIRA', ${source.id}, now()
      FROM generate_series(1, ${total}) g`);
    await prisma.$executeRaw(Prisma.sql`
      INSERT INTO findings (id, detection_identity, asset_id, source_id, detector_type,
                            finding_type, category, severity, confidence,
                            matched_content, detected_at, updated_at)
      SELECT gen_random_uuid(), 'bp-' || g, a.id, ${source.id}, 'SECRETS',
             'BOILERPLATE', 'test', 'LOW', 0.5,
             'x', now(), now()
      FROM (SELECT id, row_number() OVER () AS rn FROM assets
            WHERE source_id = ${source.id}) a
      JOIN generate_series(1, ${total}) g ON g = a.rn`);
    // Distinct importance per row so the per-group ranking is deterministic.
    await prisma.$executeRaw(Prisma.sql`
      INSERT INTO finding_evidence_analyses (finding_id, space_id, importance_score,
                                             duplicate_group_hash, updated_at)
      SELECT f.id, ${space.id},
             CASE WHEN g <= ${SMALL_MEMBERS}
                  THEN 100000 - g ELSE ${total} - g END,
             CASE WHEN g <= ${SMALL_MEMBERS} THEN ${SMALL_GH}
                  WHEN g <= ${SMALL_MEMBERS + WIDE_MEMBERS} THEN ${WIDE_GH}
                  ELSE ${GIANT_GH} END,
             now()
      FROM (SELECT id, row_number() OVER () AS rn FROM findings
            WHERE source_id = ${source.id}) f
      JOIN generate_series(1, ${total}) g ON g = f.rn`);

    const tempBefore = await tempBytes(prisma);
    await ctx.get(PairIndexService).refresh(OPTIONS);
    const tempAfter = await tempBytes(prisma);
    expect(tempAfter - tempBefore).toBeLessThan(MAX_TEMP_BYTES);

    const pairs = await pairsByGroup(prisma);
    expect(pairs.get(GIANT_GH)).toBeUndefined();
    expect(pairs.get(WIDE_GH)).toBe(200);
    // Small group: every pair survives.
    expect(pairs.get(SMALL_GH)).toBe((SMALL_MEMBERS * (SMALL_MEMBERS - 1)) / 2);
  }, 180000);

  it('incremental refresh rewrites only touched groups and leaves the rest alone', async () => {
    if (ctx.isRemote || !ctx.prisma) return;
    const prisma = ctx.prisma;

    const smallAssets = await prisma.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT DISTINCT f.asset_id AS id
                 FROM finding_evidence_analyses a
                 JOIN findings f ON f.id = a.finding_id
                 WHERE a.duplicate_group_hash = ${SMALL_GH}`,
    );
    expect(smallAssets).toHaveLength(SMALL_MEMBERS);

    // Simulate drift: drop the small group's pairs and remember the wide
    // group's watermark. An incremental refresh must restore exactly the
    // touched group and not rewrite anything else.
    const ids = smallAssets.map((a) => a.id);
    await prisma.correlationPairSignature.deleteMany({
      where: { aId: { in: ids } },
    });
    const watermark = () =>
      prisma.correlationPairSignature.aggregate({
        where: { aId: { notIn: ids } },
        _max: { computedAt: true },
      });
    const before = await watermark();

    await ctx
      .get(PairIndexService)
      .refresh({ ...OPTIONS, touchedAssetIds: ids });

    const pairs = await pairsByGroup(prisma);
    expect(pairs.get(SMALL_GH)).toBe((SMALL_MEMBERS * (SMALL_MEMBERS - 1)) / 2);
    expect(pairs.get(WIDE_GH)).toBe(200);
    expect(await watermark()).toEqual(before);
  }, 180000);

  it('drops repeated-text pairs once they no longer count', async () => {
    if (ctx.isRemote || !ctx.prisma) return;
    await ctx
      .get(PairIndexService)
      .refresh({ ...OPTIONS, matchRepeatedText: false });
    expect((await pairsByGroup(ctx.prisma)).size).toBe(0);
  }, 180000);
});

/** Repeated-text pairs by the group their first asset belongs to. */
async function pairsByGroup(
  prisma: NonNullable<TestApp['prisma']>,
): Promise<Map<string, number>> {
  const rows = await prisma.$queryRaw<{ gh: string; count: bigint }[]>(
    Prisma.sql`SELECT a.duplicate_group_hash AS gh, COUNT(*)::bigint AS count
               FROM correlation_pair_signatures s
               JOIN findings f ON f.asset_id = s.a_id
               JOIN finding_evidence_analyses a ON a.finding_id = f.id
               WHERE s.family = 'NEAR_DUPLICATE_TEXT'
               GROUP BY 1`,
  );
  return new Map(rows.map((r) => [r.gh, Number(r.count)]));
}

async function tempBytes(
  prisma: NonNullable<TestApp['prisma']>,
): Promise<number> {
  const [row] = await prisma.$queryRaw<{ temp_bytes: bigint }[]>(
    Prisma.sql`SELECT temp_bytes FROM pg_stat_database
               WHERE datname = current_database()`,
  );
  return Number(row.temp_bytes);
}

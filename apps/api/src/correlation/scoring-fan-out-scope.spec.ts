import { Prisma } from '@prisma/client';
import { hubValuesCte } from './correlation.service';
import { broadGroupsCte } from './pair-index.service';
import {
  BOILERPLATE_PAIR_CAP,
  BOILERPLATE_RANK_CAP,
  COMMON_VALUE_MAX,
} from './correlation.constants';

/**
 * The fan-out cap must mean the same thing on an incremental scan as on a full
 * recompute.
 *
 * Both the staging aggregate and `loadAssetTotals` used to count how many
 * assets held a value *within their own working set*. On a full recompute that
 * set is the corpus, so the cap worked. On an incremental scan it is a handful
 * of touched assets, so a value held by 84,034 assets corpus-wide showed fifty
 * owners, sailed under the cap, and produced pairs joined on "is an active
 * company".
 *
 * Measured on firmenbuch-test-2 before the fix: 22 hub values spanning 333,622
 * rows were admissible incrementally and excluded by a full recompute. The
 * accumulated difference was 4.05M scored pairs against 574,419 — 86%
 * non-evidence and roughly 6 GB of storage.
 *
 * These tests pin the property that prevents that: the hub decision is taken
 * over the whole table, never over a scope.
 */
describe('scoring fan-out scope', () => {
  const sqlOf = (fragment: Prisma.Sql) => fragment.strings.join('?');

  it('decides hubs over the whole table, with no asset scope', () => {
    const sql = sqlOf(hubValuesCte(COMMON_VALUE_MAX));

    expect(sql).toContain('FROM asset_correlation_values');
    expect(sql).toContain('GROUP BY value_hash');
    // The bug in one assertion: any narrowing here makes the cap mean
    // something different on an incremental scan than on a full recompute.
    expect(sql).not.toMatch(/asset_id/i);
    expect(sql).not.toMatch(/\bWHERE\b/i);
  });

  it('compares owner count against the scoring cap', () => {
    const fragment = hubValuesCte(COMMON_VALUE_MAX);

    expect(sqlOf(fragment)).toMatch(/HAVING\s+COUNT\(\*\)\s*>/i);
    // Parameterised, not inlined — and it is the scoring cap, not the much
    // smaller graph-display fan-out.
    expect(fragment.values).toContain(COMMON_VALUE_MAX);
  });

  it('takes the limit a workspace set, on both halves of the score', () => {
    expect(hubValuesCte(50).values).toContain(50);
    expect(broadGroupsCte(50).values).toContain(50);
  });

  it('keeps the cap high enough to be about hubs, not ordinary sharing', () => {
    // A value held by a few thousand assets is a category, not an identifier.
    // Far below this and real identifiers start being discarded.
    expect(COMMON_VALUE_MAX).toBeGreaterThanOrEqual(500);
  });

  /**
   * The score has two halves and they must agree about what is too
   * common to be evidence.
   *
   * The label half refuses hub values above COMMON_VALUE_MAX. The text half capped
   * pairs per group and pre-ranked entrants, but never asked whether a group
   * was too broad to mean anything — so a sentence appearing in every filing
   * in the register still produced pairs.
   *
   * Measured on firmenbuch-test-2: 24 groups spanned 2,000+ assets and carried
   * 341,057 of 591,106 memberships. Excluding them leaves 250,049 — the groups
   * of two to five assets that are actually worth looking at.
   */
  describe('boilerplate breadth', () => {
    it('decides breadth over the whole corpus, with no group scope', () => {
      // The regression that matters. `broad_groups` sits two lines above a
      // `members` CTE that IS scoped on an incremental run, so adding the same
      // scope here is the natural-looking edit — and it is exactly the bug
      // fixed one level down in the scoring fan-out.
      const sql = sqlOf(broadGroupsCte(COMMON_VALUE_MAX));

      expect(sql).toContain('FROM finding_evidence_analyses');
      expect(sql).toContain('GROUP BY a.duplicate_group_hash');
      expect(sql).toMatch(/HAVING\s+COUNT\(DISTINCT f\.asset_id\)\s*>/i);
      // No scope of any kind: no group filter, no touched-asset list.
      expect(sql).not.toMatch(/groupScope/i);
      expect(sql).not.toMatch(/= ANY/i);
      expect(sql).not.toMatch(/\bIN\s*\(/i);
      // The only WHERE is the NOT NULL guard, never a narrowing one.
      expect(sql.match(/\bWHERE\b/gi) ?? []).toHaveLength(1);
      expect(sql).toContain('duplicate_group_hash IS NOT NULL');
    });

    it('compares breadth against the breadth cap, parameterised', () => {
      expect(broadGroupsCte(COMMON_VALUE_MAX).values).toContain(
        COMMON_VALUE_MAX,
      );
    });

    it('stays above the per-group caps it sits behind', () => {
      // Breadth excludes whole groups; rank and pair caps bound what survives
      // inside one. A breadth cap below them would make those unreachable.
      expect(COMMON_VALUE_MAX).toBeGreaterThanOrEqual(BOILERPLATE_RANK_CAP);
      expect(BOILERPLATE_RANK_CAP).toBeGreaterThan(BOILERPLATE_PAIR_CAP);
    });

    it('is loose enough to keep real duplicate clusters', () => {
      // A genuine duplicated document set is tens or hundreds of assets, not
      // thousands. Far below this and real duplicates start being discarded.
      expect(COMMON_VALUE_MAX).toBeGreaterThanOrEqual(500);
    });
  });
});

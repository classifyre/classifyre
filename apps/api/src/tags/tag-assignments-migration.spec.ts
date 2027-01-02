import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { PgLitePool } from '../../test/support/pglite-pool';

/**
 * The migration itself on a real PostgreSQL: its trigger decides which value
 * counts (docs/prd/tags/01-model-and-guard.md, "Who wins"), and it copies the
 * tags that were findings. Only the tables it touches are made here.
 */
const MIGRATION = readFileSync(
  path.resolve(
    __dirname,
    '../../prisma/migrations/20270102100000_tag_assignments/migration.sql',
  ),
  'utf8',
);

const TABLES = `
  CREATE TABLE sources (id text PRIMARY KEY);
  CREATE TABLE assets (id text PRIMARY KEY, source_id text NOT NULL REFERENCES sources(id) ON DELETE CASCADE);
  CREATE TABLE data_products (id text PRIMARY KEY);
  CREATE TABLE custom_detectors (id text PRIMARY KEY, pipeline_schema jsonb NOT NULL);
  CREATE TABLE findings (
    id text PRIMARY KEY, custom_detector_id text, asset_id text, source_id text,
    asserted_by_source_id text, asserted_by_runner_id text, runner_id text,
    finding_type text, status text, matched_content text, metadata jsonb,
    detected_at timestamp, first_detected_at timestamp, last_detected_at timestamp,
    updated_at timestamp DEFAULT '2026-12-24'
  );
  INSERT INTO sources VALUES ('own'), ('other'), ('third');
  INSERT INTO assets VALUES ('orders', 'own'), ('invoices', 'own'), ('budget', 'other');
  INSERT INTO data_products VALUES ('revenue');
  INSERT INTO custom_detectors VALUES
    ('department', '{"type":"TAG"}'), ('hold', '{"type":"TAG"}'), ('regex', '{"type":"REGEX"}');
`;

describe('tag_assignments', () => {
  let db: PgLitePool;

  beforeAll(async () => {
    db = new PgLitePool();
    await db.exec(TABLES);
    await db.exec(MIGRATION);
  }, 60_000);
  afterAll(() => db.end());
  beforeEach(() => db.exec('DELETE FROM tag_assignments'));

  /** One row; `at` is a day in January, the older one counts among equals. */
  const say = (
    origin: 'PERSON' | 'SCAN' | 'RULE',
    value: string | null,
    {
      by = null,
      at = 1,
      tag = 'department',
      asset = 'orders',
    }: { by?: string | null; at?: number; tag?: string; asset?: string } = {},
  ) =>
    db.query(
      `INSERT INTO tag_assignments (tag_id, target_type, asset_id, origin, asserted_by_source_id, state, value, created_at)
       VALUES ($1, 'ASSET', $2, $3, $4, $5, $6::jsonb, $7::timestamp)`,
      [
        tag,
        asset,
        origin,
        by,
        value === null ? 'REJECTED' : 'SET',
        value === null ? null : JSON.stringify(value),
        `2027-01-${String(at).padStart(2, '0')}`,
      ],
    );
  const counts = async (tag = 'department', asset = 'orders') =>
    (
      await db.query<{ origin: string; by: string | null; value: unknown }>(
        `SELECT origin, asserted_by_source_id AS by, value FROM tag_assignments
          WHERE tag_id = $1 AND asset_id = $2 AND effective`,
        [tag, asset],
      )
    ).rows;

  const AUTHORS = [
    ['PERSON', null],
    ['SCAN', 'own'],
    ['SCAN', 'other'],
    ['RULE', null],
  ] as const;

  for (const [rank, [origin, by]] of AUTHORS.entries())
    for (const [lower, lowerBy] of AUTHORS.slice(rank + 1)) {
      const name = (o: string, b: string | null) => (b ? `${o} by ${b}` : o);
      it(`${name(origin, by)} wins over ${name(lower, lowerBy)}, whoever was first`, async () => {
        await say(origin, 'higher', { by, at: 9 });
        await say(lower, 'lower', { by: lowerBy, at: 1 });
        expect(await counts()).toEqual([{ origin, by, value: 'higher' }]);
        await db.exec('DELETE FROM tag_assignments');
        await say(lower, 'lower', { by: lowerBy, at: 1 });
        await say(origin, 'higher', { by, at: 9 });
        expect(await counts()).toEqual([{ origin, by, value: 'higher' }]);
      });
    }

  it('takes the first of two other sources, and does not flip when both say it again', async () => {
    await say('SCAN', 'first', { by: 'other', at: 2 });
    await say('SCAN', 'second', { by: 'third', at: 3 });
    await db.exec(
      `UPDATE tag_assignments SET updated_at = now() WHERE asserted_by_source_id = 'third'`,
    );
    expect(await counts()).toMatchObject([{ value: 'first' }]);
  });

  it('lets a removal by a person count, and hides no value behind it', async () => {
    await say('SCAN', 'sales', { by: 'own' });
    await say('PERSON', null);
    expect(await counts()).toEqual([
      { origin: 'PERSON', by: null, value: null },
    ]);
    await db.exec(`DELETE FROM tag_assignments WHERE origin = 'PERSON'`);
    expect(await counts()).toMatchObject([{ origin: 'SCAN', value: 'sales' }]);
  });

  it('lets the next in line count when a source is deleted', async () => {
    await db.exec(`INSERT INTO sources VALUES ('leaving')`);
    await say('SCAN', 'from leaving', { by: 'leaving', at: 1 });
    await say('SCAN', 'from third', { by: 'third', at: 2 });
    expect(await counts()).toMatchObject([{ value: 'from leaving' }]);
    await db.exec(`DELETE FROM sources WHERE id = 'leaving'`);
    expect(await counts()).toMatchObject([{ value: 'from third' }]);
  });

  it('settles many tags and places in one statement', async () => {
    await db.exec(`
      INSERT INTO tag_assignments (tag_id, target_type, asset_id, origin, asserted_by_source_id, value)
      SELECT t, 'ASSET', a, o.origin, o.by, to_jsonb(o.origin)
        FROM unnest(ARRAY['department','hold']) t, unnest(ARRAY['orders','invoices','budget']) a,
             (VALUES ('PERSON', NULL), ('SCAN', 'own'), ('SCAN', 'other'), ('RULE', NULL)) o(origin, by)`);
    const { rows } = await db.query(
      `SELECT count(*)::int AS n, bool_and(origin = 'PERSON') AS people FROM tag_assignments WHERE effective`,
    );
    expect(rows).toEqual([{ n: 6, people: true }]);
    await db.exec(`DELETE FROM tag_assignments WHERE origin = 'PERSON'`);
    const after = await db.query(
      `SELECT asset_id, asserted_by_source_id AS by FROM tag_assignments WHERE effective AND tag_id = 'hold' ORDER BY asset_id`,
    );
    expect(after.rows).toEqual([
      { asset_id: 'budget', by: 'other' },
      { asset_id: 'invoices', by: 'own' },
      { asset_id: 'orders', by: 'own' },
    ]);
  });

  it('keeps one row per author, also where there is no source', async () => {
    await say('PERSON', 'a');
    await expect(say('PERSON', 'b')).rejects.toThrow(/author_key/);
    await say('SCAN', 'a', { by: 'own' });
    await expect(say('SCAN', 'b', { by: 'own' })).rejects.toThrow(/author_key/);
  });

  it('refuses a row that does not say where it is, or who said it', async () => {
    const insert = (columns: string, values: string) =>
      db.query(
        `INSERT INTO tag_assignments (tag_id, value, ${columns}) VALUES ('hold', 'true', ${values})`,
      );
    for (const [columns, values] of [
      ['origin, target_type', `'PERSON', 'ASSET'`],
      ['origin, target_type, asset_id', `'PERSON', 'COLUMN', 'orders'`],
      [
        'origin, target_type, asset_id, column_name',
        `'PERSON', 'ASSET', 'orders', 'id'`,
      ],
      ['origin, target_type, asset_id', `'PERSON', 'TABLE', 'orders'`],
      ['origin, target_type, asset_id', `'SCAN', 'ASSET', 'orders'`],
      [
        'origin, target_type, asset_id, asserted_by_source_id',
        `'PERSON', 'ASSET', 'orders', 'own'`,
      ],
      [
        'origin, target_type, link_from_id, link_to_id',
        `'PERSON', 'LINK', 'orders', 'budget'`,
      ],
    ])
      await expect(insert(columns, values)).rejects.toThrow();
  });

  it('names a place the same way for everyone', async () => {
    await db.exec(`
      INSERT INTO tag_assignments (tag_id, value, origin, target_type, asset_id, column_name, data_product_id, link_from_id, link_to_id, link_relation) VALUES
        ('hold', 'true', 'PERSON', 'COLUMN', 'orders', 'e:mail', NULL, NULL, NULL, NULL),
        ('hold', 'true', 'PERSON', 'DATA_PRODUCT', NULL, NULL, 'revenue', NULL, NULL, NULL),
        ('hold', 'true', 'PERSON', 'LINK', NULL, NULL, NULL, 'orders', 'budget', 'FEEDS')`);
    const { rows } = await db.query(
      `SELECT target_key FROM tag_assignments ORDER BY target_key`,
    );
    expect(rows.map((row) => row.target_key)).toEqual([
      'column:orders:e:mail',
      'data_product:revenue',
      'link:orders:budget:FEEDS',
    ]);
  });

  describe('tags that were findings', () => {
    const COPY = MIGRATION.slice(
      MIGRATION.indexOf('-- ── Tags from before this table'),
    );
    const finding = (
      id: string,
      status: string,
      value: string,
      more: Record<string, string> = {},
    ) => {
      const row = {
        id,
        status,
        matched_content: value,
        custom_detector_id: 'department',
        asset_id: 'orders',
        source_id: 'own',
        finding_type: 'tag:Department',
        detected_at: '2026-12-01',
        ...more,
      };
      return db.query(
        `INSERT INTO findings (${Object.keys(row).join(', ')})
         VALUES (${Object.keys(row)
           .map((_, i) => `$${i + 1}`)
           .join(', ')})`,
        Object.values(row),
      );
    };
    const rows = async () =>
      (
        await db.query(
          `SELECT tag_id AS tag, asset_id AS asset, origin, asserted_by_source_id AS by, state, value, value_keys AS keys, effective
             FROM tag_assignments ORDER BY tag_id, asset_id, origin, asserted_by_source_id`,
        )
      ).rows;

    afterEach(() => db.exec('DELETE FROM findings'));

    it('copies the open ones, by the source that said it', async () => {
      await finding('1', 'OPEN', ' Finance ');
      await finding('2', 'OPEN', 'Sales', { asserted_by_source_id: 'other' });
      await db.exec(COPY);
      expect(await rows()).toMatchObject([
        {
          by: 'other',
          value: 'Sales',
          keys: ['sales'],
          effective: false,
        },
        { by: 'own', value: 'Finance', keys: ['finance'], effective: true },
      ]);
    });

    it('takes the newest of several, and leaves resolved ones behind', async () => {
      await finding('1', 'RESOLVED', 'HR', { last_detected_at: '2026-12-30' });
      await finding('2', 'OPEN', 'Sales', { last_detected_at: '2026-12-10' });
      await finding('3', 'OPEN', 'Finance', { last_detected_at: '2026-12-20' });
      await finding('4', 'RESOLVED', 'HR', { asset_id: 'invoices' });
      await db.exec(COPY);
      expect(await rows()).toMatchObject([
        { asset: 'orders', value: 'Finance' },
      ]);
    });

    it('treats what a person ruled out as removed by a person', async () => {
      await finding('1', 'FALSE_POSITIVE', 'Sales');
      await finding('2', 'IGNORED', 'HR', { asset_id: 'invoices' });
      // Ruled out one value; the notebook says another one since.
      await finding('3', 'IGNORED', 'HR', { asset_id: 'budget' });
      await finding('4', 'OPEN', 'Finance', { asset_id: 'budget' });
      await db.exec(COPY);
      const effective = (await rows()).filter((row) => row.effective);
      expect(effective).toMatchObject([
        { asset: 'budget', origin: 'SCAN', value: 'Finance' },
        { asset: 'invoices', origin: 'PERSON', state: 'REJECTED', value: null },
        { asset: 'orders', origin: 'PERSON', state: 'REJECTED', value: null },
      ]);
    });

    it('copies nothing else, and nothing twice', async () => {
      await finding('1', 'OPEN', 'Finance');
      await finding('2', 'OPEN', 'x', { custom_detector_id: 'regex' });
      await finding('3', 'OPEN', '  ', { asset_id: 'invoices' });
      await finding('4', 'FALSE_POSITIVE', 'y', { asset_id: 'budget' });
      await db.exec(COPY);
      const once = await rows();
      expect(once).toHaveLength(3);
      await db.exec(COPY);
      expect(await rows()).toEqual(once);
    });

    it('keeps long text, which cannot be picked in a filter', async () => {
      await finding('1', 'OPEN', 'x'.repeat(5000));
      await db.exec(COPY);
      expect(await rows()).toMatchObject([
        { value: 'x'.repeat(5000), keys: [] },
      ]);
    });
  });
});

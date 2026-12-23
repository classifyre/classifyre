import { Prisma } from '@prisma/client';
import { parseSchemes } from '../semantic/asset-meaning-filter';
import {
  ExploreOverlayService,
  LEGEND,
  toOverlay,
} from './explore-overlay.service';

const entry = (node: string, extra = {}) => ({
  node,
  key: node,
  label: node,
  kind: 'CONCEPT' as const,
  entityType: null,
  scheme: null,
  color: '#123456',
  ...extra,
});

/** `answers`: what each statement in turn returns. */
function setup(...answers: unknown[][]) {
  const queries: Prisma.Sql[] = [];
  const prisma = {
    $queryRaw: jest.fn((sql: Prisma.Sql) => {
      // Whether any Data Product has a term: none here.
      if (sql.sql.startsWith('SELECT EXISTS')) {
        return Promise.resolve([{ any: false }]);
      }
      queries.push(sql);
      return Promise.resolve(answers[queries.length - 1] ?? []);
    }),
    $executeRaw: jest.fn(),
    $transaction: jest.fn((run: (tx: unknown) => unknown) => run(prisma)),
    glossaryScheme: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'g1', key: 'growth', name: 'Growth', color: '#16a34a' },
        { id: 'g2', key: 'size', name: 'Size', color: '#0891b2' },
      ]),
    },
  };
  const overviews = {
    matchSql: jest
      .fn()
      .mockResolvedValue({ match: Prisma.sql`TRUE`, ranked: false }),
  };
  return {
    queries,
    service: new ExploreOverlayService(prisma as never, overviews as never),
  };
}

describe('toOverlay', () => {
  it('counts each asset once per entry, on its card and on the level', () => {
    const answer = toOverlay(
      'glossary',
      'scheme',
      [entry('a'), entry('b'), entry('unused')],
      [
        { card: 's:1', bits: 3, count: 4 },
        { card: 's:1', bits: 2, count: 1 },
        // On the level without a card, and one that carries nothing listed.
        { card: null, bits: 2, count: 10 },
        { card: 's:2', bits: 0, count: 5 },
      ],
      null,
    );
    expect(answer.assets).toBe(20);
    expect(answer.legend.map((e) => [e.node, e.assets])).toEqual([
      ['b', 15],
      ['a', 4],
    ]);
    expect(answer.marks).toEqual([
      { card: 's:1', term: 'a', count: 4 },
      { card: 's:1', term: 'b', count: 5 },
    ]);
    expect(answer.more).toBe(0);
  });
});

describe('ExploreOverlayService', () => {
  const many = Array.from({ length: LEGEND + 1 }, (_, i) => ({ term_id: i }));

  it('lists the schemes while the level uses more terms than a legend holds', async () => {
    const { service } = setup(many, [{ card: 's:1', bits: 1, count: 7 }]);
    const answer = await service.overlay({ by: 'glossary', cards: ['s:1'] });
    expect(answer).toMatchObject({
      legendOf: 'scheme',
      legend: [{ key: 'growth', color: '#16a34a', assets: 7 }],
      marks: [{ card: 's:1', term: 'g1', count: 7 }],
    });
  });

  it('lists the terms themselves while they are few, or once a scheme is picked', async () => {
    const terms = [entry('t1', { total: 30 })];
    const carried = [{ card: 's:1', bits: 1, count: 2 }];
    const few = setup([{ term_id: 't1' }], terms, carried);
    expect(
      await few.service.overlay({ by: 'glossary', cards: ['s:1'] }),
    ).toMatchObject({ legendOf: 'term', more: 29 });

    const picked = setup(terms, carried);
    expect(
      await picked.service.overlay({
        by: 'glossary',
        cards: ['s:1'],
        assets: { scheme: ['growth', 'entity:PERSON'] },
      } as never),
    ).toMatchObject({ legendOf: 'term', legend: [{ node: 't1', assets: 2 }] });
    expect(picked.queries[0].values).toEqual(
      expect.arrayContaining([['growth'], ['PERSON']]),
    );
  });

  it('lists the Data Products the tables are part of', async () => {
    const { service, queries } = setup(
      [{ node: 'p1', key: 'daily-revenue', label: 'Daily revenue', total: 1 }],
      [{ card: 's:1', bits: 1, count: 3 }],
    );
    expect(
      await service.overlay({
        by: 'products',
        cards: ['s:1'],
        assets: { product: ['daily-revenue'] },
      } as never),
    ).toMatchObject({
      by: 'products',
      legendOf: 'product',
      more: 0,
      legend: [{ key: 'daily-revenue', kind: 'PRODUCT', assets: 3 }],
      marks: [{ card: 's:1', term: 'p1', count: 3 }],
    });
    expect(queries[0].sql).toContain("lifecycle_status <> 'retired'");
  });

  it('counts duplicates per card, not pairs that only share values', async () => {
    const { service, queries } = setup([
      {
        assets: 2,
        duplicates: [{ card: 's:1', count: 2 }],
        pairs: [{ from: 's:1', to: 's:2', count: 1 }],
      },
    ]);
    const answer = await service.overlay({ by: 'duplicates', cards: ['s:1'] });
    expect(answer).toMatchObject({ legendOf: null, assets: 2, legend: [] });
    expect(answer.pairs).toEqual([{ from: 's:1', to: 's:2', count: 1 }]);
    expect(queries[0].sql).toContain("e.relation_type = 'likely_duplicate'");
  });

  it('rejects a filter it does not know rather than widening the answer', async () => {
    const { service } = setup();
    await expect(
      service.overlay({
        by: 'glossary',
        cards: [],
        assets: { schemes: ['growth'] },
      } as never),
    ).rejects.toThrow('scheme');
  });
});

describe('parseSchemes', () => {
  it('reads schemes, entity types and none', () => {
    expect(parseSchemes(undefined)).toBeNull();
    expect(parseSchemes([])).toBeNull();
    expect(parseSchemes(['growth', 'entity:person', '-'])).toEqual({
      schemes: ['growth'],
      entityTypes: ['PERSON'],
      none: true,
    });
    expect(() => parseSchemes(['entity:ROBOT'])).toThrow('PERSON');
  });
});

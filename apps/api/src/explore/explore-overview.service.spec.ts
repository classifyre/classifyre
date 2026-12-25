import { Prisma } from '@prisma/client';
import { ExploreOverviewService } from './explore-overview.service';

type Sql = Prisma.Sql;

const group = (
  source_id: string,
  schema_name: string | null,
  total: number,
) => ({
  source_id,
  source_name: `Source ${source_id}`,
  source_type: 'POSTGRESQL',
  schema_name,
  total,
  connected: 1,
  findings: 2,
});

const asset = (id: string, source_id = 's1') => ({
  id,
  name: `shop.${id}`,
  asset_type: 'table',
  source_id,
  source_name: `Source ${source_id}`,
  schema_name: 'a',
  up: 1,
  down: 2,
  findings: 3,
});

/** `second`: what the statement after the counts answers. */
function setup(
  groups: Array<ReturnType<typeof group>>,
  second: unknown[] = [],
) {
  const queries: Sql[] = [];
  const prisma = {
    // No workflow runs on these sources: each shows only itself.
    workflowRun: { findMany: () => Promise.resolve([]) },
    $queryRaw: jest.fn((sql: Sql) => {
      queries.push(sql);
      return Promise.resolve(queries.length === 1 ? groups : second);
    }),
    asset: {
      findMany: jest.fn().mockResolvedValue([{ id: 'a1' }, { id: 'a2' }]),
    },
    source: { findUnique: jest.fn().mockResolvedValue({ name: 'Archive' }) },
  };
  const assets = {
    buildAssetSearchWhere: jest.fn().mockResolvedValue({ where: { id: 'x' } }),
    searchAssets: jest.fn(),
  };
  const service = new ExploreOverviewService(prisma as never, assets as never);
  return { service, prisma, assets, queries };
}

describe('ExploreOverviewService', () => {
  it('sums the sources, and the lineage between them', async () => {
    const { service } = setup(
      [group('s1', 'a', 100), group('s1', 'b', 50), group('s2', 'c', 30)],
      [{ from: 's:s1', to: 's:s2', count: 7 }],
    );

    const result = await service.overview({});

    expect(result).toMatchObject({
      total: 180,
      at: null,
      shows: 'source',
      more: 0,
      level: { total: 180, connected: 3, findings: 6 },
      edges: [{ from: 's:s1', to: 's:s2', count: 7 }],
    });
    expect(result.nodes).toEqual([
      expect.objectContaining({ key: 's:s1', label: 'Source s1', total: 150 }),
      expect.objectContaining({ key: 's:s2', label: 'Source s2', total: 30 }),
    ]);
  });

  it('shows the schemas of a source, with the sources they are linked to at the edge', async () => {
    const { service } = setup(
      [
        group('s1', 'a', 100),
        group('s1', 'b', 50),
        group('s2', 'c', 30),
        group('s3', 'd', 30),
      ],
      [
        { from: 's:s2', to: 'g:s1/a', count: 4 },
        { from: 's:s2', to: 's:s3', count: 9 },
      ],
    );

    const result = await service.overview({ at: 's:s1' });

    expect(result.shows).toBe('schema');
    expect(result.level.total).toBe(150);
    expect(result.total).toBe(210);
    expect(result.nodes.map((n) => [n.key, n.outside])).toEqual([
      ['g:s1/a', false],
      ['g:s1/b', false],
      ['s:s2', true],
    ]);
    expect(result.edges).toHaveLength(1);
  });

  it('gives the assets of a schema cards, and counts those without one', async () => {
    const { service, queries } = setup(
      [group('s1', 'a', 600), group('s1', 'b', 50), group('s2', 'c', 30)],
      [
        {
          nodes: [asset('x'), asset('y')],
          edges: [
            { from: 'a:x', to: 'a:y', count: 1 },
            { from: 'a:y', to: 'g:s1/b', count: 5 },
          ],
        },
      ],
    );

    const result = await service.overview({ at: 'g:s1/a', pick: ['x'] });

    expect(result.more).toBe(598);
    expect(result.nodes.map((n) => n.key)).toEqual(['a:x', 'a:y', 'g:s1/b']);
    expect(result.nodes[0]).toMatchObject({
      assetId: 'x',
      upstream: 1,
      downstream: 2,
      findings: 3,
    });
    // The pick leads, and the level is this schema of this source.
    expect(queries[1].values).toEqual(
      expect.arrayContaining([['x'], 's1', 'a', 40]),
    );
  });

  it('answers a place the filter matches nothing in, without a second read', async () => {
    const { service, prisma } = setup([group('s1', 'a', 100)]);

    const result = await service.overview({ at: 's:gone' });

    expect(result).toMatchObject({
      total: 100,
      level: { total: 0 },
      nodes: [],
      more: 0,
      trail: [{ label: 'Archive' }],
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('reads a plain filter in SQL, without listing the matching ids', async () => {
    const { service, prisma, assets, queries } = setup([group('s1', 'a', 3)]);

    await service.overview({ assets: { sourceId: 's1', search: '50%_off' } });

    expect(prisma.asset.findMany).not.toHaveBeenCalled();
    expect(assets.buildAssetSearchWhere).not.toHaveBeenCalled();
    expect(queries[0].values).toEqual(
      expect.arrayContaining([['s1'], '%50\\%\\_off%']),
    );
  });

  it('narrows to a glossary scheme in SQL', async () => {
    const { service, prisma, queries } = setup([group('s1', null, 2)]);

    await service.overview({ assets: { scheme: ['growth'] } });

    expect(prisma.asset.findMany).not.toHaveBeenCalled();
    expect(queries[0].sql).toContain('asset_terms');
    expect(queries[0].values).toEqual(expect.arrayContaining([['growth']]));
  });

  it('falls back to the list of matching ids for filters only the list builder knows', async () => {
    const { service, prisma, assets, queries } = setup([group('s1', null, 2)]);

    await service.overview({
      assets: { metadata: { legal_form: { eq: 'GES' } } },
    });

    expect(assets.buildAssetSearchWhere).toHaveBeenCalled();
    expect(prisma.asset.findMany).toHaveBeenCalledWith({
      where: { id: 'x' },
      select: { id: true },
    });
    expect(queries[0].values).toEqual(expect.arrayContaining([['a1', 'a2']]));
  });

  it('takes a ranked search as its best matches', async () => {
    const { service, assets } = setup([group('s1', null, 2)]);
    assets.searchAssets.mockResolvedValueOnce({
      items: [{ asset: { id: 'a1' } }, { asset: { id: 'a2' } }],
      total: 2,
    });

    const result = await service.overview({
      semantic: { query: 'customers', mode: 'hybrid' } as never,
    });

    expect(result.ranked).toBe(true);
  });
});

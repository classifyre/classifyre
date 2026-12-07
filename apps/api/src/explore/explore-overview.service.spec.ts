import { Prisma } from '@prisma/client';
import { ExploreOverviewService } from './explore-overview.service';

type Sql = Prisma.Sql;

function setup(
  groups: Array<{
    source_id: string;
    schema_name: string | null;
    total: number;
  }>,
) {
  const queries: Sql[] = [];
  const prisma = {
    $queryRaw: jest.fn((sql: Sql) => {
      queries.push(sql);
      if (queries.length === 1) return Promise.resolve(groups);
      return Promise.resolve([
        {
          nodes: [
            {
              k: 's:s1',
              name: null,
              asset_type: null,
              source_name: 'Warehouse',
              total: 3,
              connected: 1,
              findings: 0,
            },
          ],
          edges: [],
        },
      ]);
    }),
    asset: {
      findMany: jest.fn().mockResolvedValue([{ id: 'a1' }, { id: 'a2' }]),
    },
  };
  const assets = {
    buildAssetSearchWhere: jest.fn().mockResolvedValue({ where: { id: 'x' } }),
    searchAssets: jest.fn(),
  };
  const service = new ExploreOverviewService(prisma as never, assets as never);
  return { service, prisma, assets, queries };
}

describe('ExploreOverviewService', () => {
  it('keeps assets without lineage counted on their groups when only lineage is drawn', async () => {
    const { service, queries } = setup([
      { source_id: 's1', schema_name: 'a', total: 3 },
    ]);

    const result = await service.overview({ connectedOnly: true });

    // Groups are counted whole: the total and what opens do not change.
    expect(queries[0].sql).not.toMatch(/FROM edges/);
    expect(result.total).toBe(3);
    // Only an asset drawn as itself needs lineage to be drawn.
    expect(queries[1].sql).toMatch(/k NOT LIKE 'a:%'\s+OR EXISTS/);
  });

  it('draws every matching asset when lineage is not asked for', async () => {
    const { service, queries } = setup([
      { source_id: 's1', schema_name: 'a', total: 3 },
    ]);

    await service.overview({});

    expect(queries[1].sql).not.toMatch(/k NOT LIKE 'a:%'/);
  });

  it('reads a plain filter in SQL, without listing the matching ids', async () => {
    const { service, prisma, assets, queries } = setup([
      { source_id: 's1', schema_name: 'a', total: 3 },
    ]);

    const result = await service.overview({
      assets: { sourceId: 's1', search: '50%_off' },
    });

    expect(prisma.asset.findMany).not.toHaveBeenCalled();
    expect(assets.buildAssetSearchWhere).not.toHaveBeenCalled();
    expect(queries[0].values).toEqual(
      expect.arrayContaining(['s1', '%50\\%\\_off%']),
    );
    expect(result.total).toBe(3);
    expect(result.nodes[0]).toEqual(
      expect.objectContaining({ key: 's:s1', label: 'Warehouse', total: 3 }),
    );
  });

  it('opens what fits when nothing was opened, and says so', async () => {
    const { service, queries } = setup([
      { source_id: 's1', schema_name: 'a', total: 3 },
    ]);

    const result = await service.overview({});

    expect(result.expanded).toEqual(['s:s1', 'g:s1/a']);
    expect(queries[1].values).toEqual(
      expect.arrayContaining([['s1'], ['s1/a']]),
    );
  });

  it('keeps what the person opened', async () => {
    const { service } = setup([
      { source_id: 's1', schema_name: 'a', total: 3 },
    ]);

    const result = await service.overview({ expand: ['s:s1'] });

    expect(result.expanded).toEqual(['s:s1']);
  });

  it('falls back to the list of matching ids for filters only the list builder knows', async () => {
    const { service, prisma, assets, queries } = setup([
      { source_id: 's1', schema_name: null, total: 2 },
    ]);

    await service.overview({ assets: { term: ['customer'] } });

    expect(assets.buildAssetSearchWhere).toHaveBeenCalled();
    expect(prisma.asset.findMany).toHaveBeenCalledWith({
      where: { id: 'x' },
      select: { id: true },
    });
    expect(queries[0].values).toEqual(expect.arrayContaining([['a1', 'a2']]));
  });

  it('takes a ranked search as its best matches', async () => {
    const { service, assets } = setup([
      { source_id: 's1', schema_name: null, total: 2 },
    ]);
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

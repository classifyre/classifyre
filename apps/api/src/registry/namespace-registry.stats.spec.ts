import {
  classifyStatsSource,
  NamespaceRegistryService,
  type NamespaceStatsSourceRow,
} from './namespace-registry.service';

function buildService(sourceRows: NamespaceStatsSourceRow[]) {
  const query = jest.fn((sql: string) => {
    if (sql.includes('FROM namespaces')) {
      return Promise.resolve({
        rows: [
          {
            id: 'ns-1',
            name: 'Acme',
            slug: 'acme',
            schema_name: 'ns_1',
            description: null,
            has_thumbnail: false,
            paused: false,
            paused_at: null,
            paused_reason: null,
            settings: {},
            external_links: [],
            created_at: new Date(0),
            updated_at: new Date(0),
            last_opened_at: null,
          },
        ],
        rowCount: 1,
      });
    }
    if (sql.includes('namespace_category_members')) {
      return Promise.resolve({ rows: [], rowCount: 0 });
    }
    return Promise.resolve({ rows: sourceRows, rowCount: sourceRows.length });
  });

  const service = new NamespaceRegistryService();
  // The service owns a real pg Pool built in a field initialiser; swap it for
  // the stub rather than opening a connection in a unit test.
  (service as unknown as { pool: unknown }).pool = { query, end: jest.fn() };
  // Workspace schemas live in tenant databases; the stub answers for them too.
  (service as unknown as { poolFor: unknown }).poolFor = () => ({ query });
  return service;
}

describe('classifyStatsSource', () => {
  const originalUrl = process.env.DATABASE_URL;
  beforeAll(() => {
    process.env.DATABASE_URL ??= 'postgresql://u:p@localhost:5432/test';
  });
  afterAll(() => {
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
  });

  it.each([
    // A scan waiting for a free slot reads as pending, never as running.
    [{ runnerStatus: 'RUNNING', latestRunnerStatus: 'PENDING' }, 'pending'],
    [{ runnerStatus: 'RUNNING', latestRunnerStatus: 'RUNNING' }, 'running'],
    // Claimed without a run row yet (repair has not caught up).
    [{ runnerStatus: 'RUNNING', latestRunnerStatus: null }, 'running'],
    // Never scanned: nothing is queued or running.
    [{ runnerStatus: 'PENDING', latestRunnerStatus: null }, null],
    [{ runnerStatus: 'ERROR', latestRunnerStatus: 'ERROR' }, 'failing'],
    [{ runnerStatus: 'ERROR', latestRunnerStatus: null }, 'failing'],
    [{ runnerStatus: 'COMPLETED', latestRunnerStatus: 'COMPLETED' }, null],
    [{ runnerStatus: 'WARNING', latestRunnerStatus: 'WARNING' }, null],
    [{ runnerStatus: 'STOPPED', latestRunnerStatus: 'STOPPED' }, null],
  ] as Array<
    [NamespaceStatsSourceRow, 'failing' | 'running' | 'pending' | null]
  >)('classifies %j as %s', (row, expected) => {
    expect(classifyStatsSource(row)).toBe(expected);
  });
});

describe('NamespaceRegistryService stats', () => {
  const originalUrl = process.env.DATABASE_URL;
  beforeAll(() => {
    process.env.DATABASE_URL ??= 'postgresql://u:p@localhost:5432/test';
  });
  afterAll(() => {
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
  });

  it('counts a queued scan as pending rather than running', async () => {
    const service = buildService([
      // One actively scanning, one waiting for a free slot.
      { runnerStatus: 'RUNNING', latestRunnerStatus: 'RUNNING' },
      { runnerStatus: 'RUNNING', latestRunnerStatus: 'PENDING' },
      { runnerStatus: 'PENDING', latestRunnerStatus: null },
      { runnerStatus: 'ERROR', latestRunnerStatus: 'ERROR' },
      { runnerStatus: 'COMPLETED', latestRunnerStatus: 'COMPLETED' },
    ]);

    const [stats] = await service.stats();

    expect(stats).toEqual({
      id: 'ns-1',
      totalSources: 5,
      failingSources: 1,
      runningSources: 1,
      // The queued scan only: the never-scanned source waits for nothing.
      pendingSources: 1,
    });
  });

  it('degrades to zeroes when the tenant schema is missing', async () => {
    const service = new NamespaceRegistryService();
    (service as unknown as { pool: unknown }).pool = {
      query: jest.fn((sql: string) => {
        if (sql.includes('FROM namespaces')) {
          return Promise.resolve({ rows: [], rowCount: 0 });
        }
        return Promise.reject(new Error('missing schema'));
      }),
      end: jest.fn(),
    };

    await expect(service.stats()).resolves.toEqual([]);
  });

  it('deletes the files of a purged workspace before its data, and keeps both when that fails', async () => {
    const files = { deleteAll: jest.fn() };
    const poolQuery = jest.fn((sql: string) => {
      if (sql.includes('SELECT slug, schema_name, tenant_id')) {
        return Promise.resolve({
          rows: [
            {
              slug: 'acme',
              schema_name: 'ns_acme',
              tenant_id: 'tenant-1',
            },
          ],
          rowCount: 1,
        });
      }
      if (sql.includes('DELETE FROM namespaces')) {
        return Promise.resolve({ rows: [], rowCount: 1 });
      }
      if (sql.includes('FROM iam_tenants')) {
        return Promise.resolve({ rows: [], rowCount: 0 });
      }
      return Promise.resolve({ rows: [], rowCount: 0 });
    });
    const workspaceQuery = jest.fn((sql: string) =>
      Promise.resolve({
        rows: sql.includes('"storage_places"')
          ? [{ id: 'p1' }]
          : sql.includes('"sources"')
            ? [{ id: 's1' }]
            : [],
        rowCount: 0,
      }),
    );
    const dropped = () =>
      workspaceQuery.mock.calls.filter(([sql]) => sql.includes('DROP SCHEMA'));

    const service = new NamespaceRegistryService(files as never);
    (service as unknown as { pool: unknown }).pool = {
      query: poolQuery,
      end: jest.fn(),
    };
    (service as unknown as { poolFor: unknown }).poolFor = () => ({
      query: workspaceQuery,
    });

    files.deleteAll.mockRejectedValueOnce(new Error('storage is down'));
    await expect(service.purgeDeleted('ns-1')).rejects.toThrow('storage');
    expect(dropped()).toHaveLength(0);

    files.deleteAll.mockResolvedValue(undefined);
    await expect(service.purgeDeleted('ns-1')).resolves.toBe(true);
    expect(files.deleteAll).toHaveBeenLastCalledWith({
      id: 'ns-1',
      schemaName: 'ns_acme',
      sourceIds: ['s1'],
      places: [{ id: 'p1' }],
    });
    expect(dropped()).toHaveLength(2);
  });

  it('runs exclusive work one after the other, on one connection', async () => {
    const service = new NamespaceRegistryService();
    const client = {
      query: jest.fn().mockResolvedValue({ rows: [] }),
      release: jest.fn(),
    };
    let open = 0;
    let most = 0;
    (service as unknown as { pool: unknown }).pool = {
      connect: () => {
        most = Math.max(most, ++open);
        return Promise.resolve(client);
      },
    };
    client.release.mockImplementation(() => void open--);
    const work = (fails: boolean) => async () => {
      await new Promise((resolve) => setImmediate(resolve));
      if (fails) throw new Error('no');
      return 'done';
    };
    const results = await Promise.allSettled(
      [false, true, false].map((fails) =>
        service.exclusively('slots', work(fails)),
      ),
    );
    // One that fails does not hold up the next.
    expect(results.map(({ status }) => status)).toEqual([
      'fulfilled',
      'rejected',
      'fulfilled',
    ]);
    expect(most).toBe(1);
    expect(open).toBe(0);
  });
});

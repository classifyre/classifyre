import { deflateSync } from 'node:zlib';
import { QueryRunStatus } from '@prisma/client';
import { hashCallbackToken } from '../utils/callback-token';
import { LOCKED_REASON } from './query-catalog.service';
import { QueryRunService, readMetaHeader } from './query-run.service';

const port = (name: string, more: Record<string, unknown> = {}) => ({
  assetId: `asset-${name}`,
  sourceId: 'products',
  name,
  schema: 'shop',
  table: name,
  sqlName: `products.shop.${name}`,
  columns: [],
  queryable: true,
  canQuery: true,
  location: { kind: 'dataset' },
  ...more,
});

function setup(
  options: {
    tables?: ReturnType<typeof port>[];
    active?: number;
    mayExport?: boolean;
    stored?: Record<string, unknown>;
  } = {},
) {
  const created: Record<string, any>[] = [];
  const settled: Record<string, any>[] = [];
  const requests: any[] = [];
  const prisma = {
    queryRun: {
      count: () => Promise.resolve(options.active ?? 0),
      create: ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `run-${created.length + 1}`, ...data };
        created.push(row);
        return Promise.resolve(row);
      },
      update: () => Promise.resolve({}),
      updateMany: ({ data }: { data: Record<string, unknown> }) => {
        settled.push(data);
        return Promise.resolve({ count: 1 });
      },
      findUnique: () => Promise.resolve(options.stored ?? null),
      deleteMany: () => Promise.resolve({ count: 0 }),
    },
    asset: { findMany: () => Promise.resolve([]) },
    source: {
      findMany: () => Promise.resolve([{ id: 's1', type: 'S3', config: {} }]),
    },
  };
  const service = new QueryRunService(
    prisma as never,
    {
      settings: () =>
        Promise.resolve({ maxRows: 10, timeoutSeconds: 30, exportMaxRows: 99 }),
      catalog: () =>
        Promise.resolve({
          sources: [
            {
              id: 'products',
              type: 'DATA_PRODUCT',
              sqlName: 'products',
              tables: options.tables ?? [port('orders')],
            },
          ],
        }),
      tables: () => Promise.resolve({ tables: [], sources: [] }),
    } as never,
    {
      queryCallbackBaseUrl: () => 'http://api/ns',
      runQueryExecution: ({ request }: { request: unknown }) => {
        requests.push(request);
        return Promise.resolve({ output: '', exitCode: 0 });
      },
    } as never,
    { decryptMaskedConfig: (c: unknown) => c } as never,
    {
      current: () => ({ id: 'user:ana', ref: 'user:ana', kind: 'person' }),
      workspaceId: () => 'ns',
    } as never,
    { record: () => Promise.resolve() } as never,
    {
      check: () => Promise.resolve({ allow: options.mayExport ?? true }),
    } as never,
    {
      resolve: (ids: string[]) =>
        Promise.resolve({
          ports: ids.map((assetId) => ({
            assetId,
            sql: 'SELECT * FROM files.lab.orders',
            columns: ['amount'],
            premasked: [],
            described: [
              {
                name: 'amount',
                type: 'INTEGER',
                traced: true,
                transform: 'IDENTITY',
                upstreams: [{ assetId: 'in', column: 'amount' }],
              },
            ],
            inputs: [
              {
                source: { id: 's1', sqlName: 'files', type: 'S3' },
                table: {
                  ...port('in'),
                  assetId: 'in',
                  sourceId: 's1',
                  location: { kind: 'file' },
                  masks: [{ column: 'amount', action: 'mask', mask: 'null' }],
                },
              },
            ],
          })),
        }),
    } as never,
  );
  return { service, created, settled, requests };
}

const input = {
  dataProductId: 'dp-1',
  version: '1.2.0',
  question: { metrics: ['orders.revenue'] },
  metricQuery: { metrics: ['orders.revenue'], model: {} },
  tables: ['products.shop.orders'],
};

describe('a question about metrics', () => {
  it('is a run that keeps the question, for the worker to write the SQL of', async () => {
    const h = setup();
    const { view, done } = await h.service.runMetrics(input);
    await done;
    expect(view.metricQuery).toEqual({
      dataProductId: 'dp-1',
      version: '1.2.0',
      question: input.question,
      columns: [],
      notes: [],
    });
    expect(view.sql).toBe('-- {"metrics":["orders.revenue"]}');
    expect(h.requests[0]).toMatchObject({
      metricQuery: input.metricQuery,
      maxRows: 10,
      tables: [
        {
          table: 'orders',
          arrivesMasked: [{ column: 'amount', action: 'mask', mask: 'null' }],
        },
      ],
    });
  });

  it.each([
    ['a table that is not theirs', [], 'metric_no_access'],
    [
      'a table they only see',
      [port('orders', { canQuery: false, reason: LOCKED_REASON })],
      'metric_no_access',
    ],
    [
      'a table nobody reads now',
      [port('orders', { canQuery: false, reason: 'It is blocked.' })],
      'metric_unavailable',
    ],
  ])('refuses %s, and logs it', async (_, tables, code) => {
    const h = setup({ tables });
    const { view } = await h.service.runMetrics(input);
    expect(view.status).toBe(QueryRunStatus.ERROR);
    expect(view.error?.code).toBe(code);
    expect(h.created).toHaveLength(1);
    expect(h.requests).toEqual([]);
  });

  it('logs what was refused before, without a job', async () => {
    const h = setup();
    const { view } = await h.service.runMetrics(input, {
      code: 'metric_not_found',
      message: 'There is no metric or column called x.',
      details: { name: 'x' },
    });
    expect(view.error).toMatchObject({ details: { name: 'x' } });
    expect(view.metricQuery?.question).toEqual(input.question);
    expect(h.requests).toEqual([]);
  });

  it('counts towards the queries of a person, and exports only with that right', async () => {
    await expect(
      setup({ active: 10_000 }).service.runMetrics(input),
    ).rejects.toMatchObject({ response: { code: 'TOO_MANY_QUERIES' } });
    await expect(
      setup({ mayExport: false }).service.runMetrics({
        ...input,
        format: 'csv',
      }),
    ).rejects.toMatchObject({ response: { code: 'EXPORT_NOT_ALLOWED' } });
  });
});

describe('the answer of the worker', () => {
  const token = 'a'.repeat(43);
  const stored = {
    callbackTokenHash: hashCallbackToken(token),
    status: QueryRunStatus.RUNNING,
    error: null,
    sourceIds: [],
    actorRef: null,
    metricQuery: { dataProductId: 'dp-1', question: input.question },
  };
  const metric = {
    sql: 'SELECT sum(amount) FROM products.shop.orders',
    columns: [{ name: 'revenue', kind: 'metric', of: 'orders.revenue' }],
    notes: [{ code: 'row_filtered' }],
  };

  it('puts the SQL that ran in place of the question', async () => {
    const h = setup({ stored });
    const meta = `z:${deflateSync(JSON.stringify({ rowCount: 1, metric })).toString('base64')}`;
    await h.service.receiveResult('run-1', token, Buffer.from('arrow'), meta);
    expect(h.settled[0]).toMatchObject({
      sql: metric.sql,
      metricQuery: {
        question: input.question,
        columns: metric.columns,
        notes: metric.notes,
      },
    });
  });

  it('keeps what a refusal is about', async () => {
    const h = setup({ stored });
    await h.service.receiveResult(
      'run-1',
      token,
      {
        status: 'error',
        error: {
          code: 'metric_masked',
          message: 'Revenue needs amounts you can only see masked.',
          details: { metric: 'orders.revenue' },
        },
      },
      undefined,
    );
    expect(h.settled[0].error).toMatchObject({
      code: 'metric_masked',
      details: { metric: 'orders.revenue' },
    });
  });

  it('reads details plain or compressed, up to a limit', () => {
    const plain = Buffer.from('{"rowCount":2}').toString('base64');
    expect(readMetaHeader(plain)).toEqual({ rowCount: 2 });
    const bomb = deflateSync(Buffer.alloc(8 * 1024 * 1024)).toString('base64');
    expect(() => readMetaHeader(`z:${bomb}`)).toThrow();
  });
});

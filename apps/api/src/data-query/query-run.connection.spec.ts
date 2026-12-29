import { QueryRunStatus } from '@prisma/client';
import {
  DEFAULT_MAX_ACTIVE_PER_PERSON,
  DEFAULT_MAX_ACTIVE_PER_PERSON_JOBS,
  DEFAULT_MAX_ACTIVE_PER_WORKSPACE,
  maxActivePerWorkspace,
  maxActivePerPerson,
  QueryRunService,
  runOrigin,
} from './query-run.service';

const table = (sqlName: string, assetId: string) => ({
  assetId,
  sourceId: 's1',
  name: assetId,
  schema: 'public',
  table: assetId,
  sqlName,
  columns: [],
  queryable: true,
  canQuery: true,
  location: { kind: 'table' },
});

function setup(
  options: {
    active?: number;
    workspaceActive?: number;
    result?: Buffer | null;
    started?: boolean;
    /** The person's active runs once this one is inserted (a race). */
    activeAfterInsert?: number;
    /** Active runs holding (or claiming) a Job. */
    jobs?: number;
    /** What a conditional result write matches (0: a cancel won). */
    settles?: number;
  } = {},
) {
  const created: Record<string, unknown>[] = [];
  const updates: Record<string, unknown>[] = [];
  const order: string[] = [];
  const settled: Array<{ where: any; data: any }> = [];
  const runs: any[] = [];
  const prisma = {
    queryRun: {
      // The person's runs carry personRef/actorRef; the workspace count does not.
      count: ({ where }: { where: Record<string, unknown> }) =>
        Promise.resolve(
          'jobName' in where
            ? (options.jobs ?? 0)
            : 'personRef' in where || 'actorRef' in where
              ? created.length && options.activeAfterInsert !== undefined
                ? options.activeAfterInsert
                : (options.active ?? 0)
              : (options.workspaceActive ?? 0),
        ),
      create: ({ data }: { data: Record<string, unknown> }) => {
        created.push(data);
        return Promise.resolve({ id: 'run-1', ...data });
      },
      update: ({ data }: { data: Record<string, unknown> }) => {
        updates.push(data);
        return Promise.resolve({});
      },
      updateMany: ({ where, data }: { where: any; data: any }) => {
        if (where?.createdAt) {
          settled.push({ where, data });
          return Promise.resolve({ count: 0 });
        }
        if (where?.OR || 'jobName' in data) {
          updates.push({ where, data });
          return Promise.resolve({
            count: where?.OR ? (options.settles ?? 1) : 1,
          });
        }
        order.push(`status:${String(data.status)}`);
        if (
          data.status === QueryRunStatus.RUNNING &&
          options.started === false
        ) {
          return Promise.resolve({ count: 0 });
        }
        return Promise.resolve({ count: 1 });
      },
      findUnique: () =>
        Promise.resolve({
          status: QueryRunStatus.SUCCESS,
          error: null,
          result:
            options.result === undefined
              ? Buffer.from('arrow')
              : options.result,
          truncated: false,
          select: undefined,
        }),
      deleteMany: () => Promise.resolve({ count: 0 }),
    },
    source: {
      findMany: () =>
        Promise.resolve([{ id: 's1', type: 'POSTGRESQL', config: {} }]),
    },
  };
  const catalog = {
    settings: () =>
      Promise.resolve({ maxRows: 10, timeoutSeconds: 30, exportMaxRows: 100 }),
    catalog: () =>
      Promise.resolve({
        canQueryAll: false,
        limits: {},
        sources: [
          {
            id: 's1',
            name: 'Shop',
            type: 'POSTGRESQL',
            sqlName: 'shop',
            queryable: true,
            tables: [table('shop.public.orders', 'a1')],
          },
        ],
      }),
  };
  const cliRunner = {
    queryCallbackBaseUrl: () => 'http://api/ns',
    runQueryExecution: (params: unknown) => {
      runs.push(params);
      order.push('run');
      return Promise.resolve({ output: '', exitCode: 0 });
    },
    cancelQueryExecution: () => {
      order.push('cancel-job');
      return Promise.resolve();
    },
  };
  const actor = {
    id: 'user:ana',
    ref: 'user:ana@sql:conn-1',
    via: 'sql-connection',
    kind: 'person',
    displayName: null,
  };
  const service = new QueryRunService(
    prisma as never,
    catalog as never,
    cliRunner as never,
    { decryptMaskedConfig: (c: unknown) => c } as never,
    { current: () => actor, workspaceId: () => 'ns' } as never,
    { record: () => Promise.resolve() } as never,
    { check: () => Promise.resolve({ allow: true }) } as never,
    { resolve: () => Promise.resolve({ datasets: [] }) } as never,
  );
  return { service, created, updates, order, settled, runs, prisma };
}

const input = (tables: string[]) => ({
  sql: 'SELECT 1',
  tables,
  database: 'lab',
  searchPath: [],
  maxRows: 10,
});

describe('runOrigin', () => {
  it('counts the person and names the channel', () => {
    expect(
      runOrigin({
        id: 'user:a',
        ref: 'user:a@sql:c1',
        via: 'sql-connection',
        kind: 'person',
        displayName: null,
      }),
    ).toEqual({
      actorRef: 'user:a@sql:c1',
      personRef: 'user:a',
      channel: 'sql',
      connectionId: 'c1',
    });
    expect(
      runOrigin({
        id: 'user:a',
        ref: 'user:a@mcp:t',
        via: 'mcp-token',
        kind: 'person',
        displayName: null,
      }),
    ).toMatchObject({
      personRef: 'user:a',
      channel: 'mcp',
      connectionId: null,
    });
    expect(
      runOrigin({
        id: 'user:a',
        ref: 'user:a',
        via: 'oidc',
        kind: 'person',
        displayName: null,
      }),
    ).toMatchObject({ personRef: 'user:a', channel: 'rest' });
  });
});

describe('QueryRunService for SQL connections', () => {
  it('refuses at the person’s cap', async () => {
    const { service, created } = setup({
      active: DEFAULT_MAX_ACTIVE_PER_PERSON,
    });
    const result = await service.createForConnection(
      input(['shop.public.orders']),
    );
    expect(result).toMatchObject({
      refused: { code: 'too_many_queries', sqlState: '53000' },
    });
    expect(created).toHaveLength(0);
  });

  it('refuses when the workspace has its share of the worker pool', async () => {
    const { service, created } = setup({
      workspaceActive: DEFAULT_MAX_ACTIVE_PER_WORKSPACE,
    });
    const result = await service.createForConnection(
      input(['shop.public.orders']),
    );
    expect(result).toMatchObject({
      refused: { code: 'too_many_queries' },
    });
    expect(created).toHaveLength(0);
  });

  it('does not start a run cancelled while it waited', async () => {
    const { service, order } = setup({ started: false });
    const result = await service.createForConnection(
      input(['shop.public.orders']),
    );
    if ('runId' in result) await result.done;
    expect(order).toContain(`status:${QueryRunStatus.RUNNING}`);
    expect(order).not.toContain('run');
  });

  it('refuses tables the catalog does not give this connection', async () => {
    const { service } = setup();
    const result = await service.createForConnection(
      input(['shop.public.secret']),
    );
    expect(result).toMatchObject({
      refused: { code: 'table_not_available', sqlState: '42501' },
    });
  });

  it('records the run as the connection’s and settles done when the job ends', async () => {
    const { service, created } = setup();
    const result = await service.createForConnection(
      input(['shop.public.orders']),
    );
    expect('runId' in result).toBe(true);
    if (!('runId' in result)) return;
    await expect(result.done).resolves.toBeUndefined();
    expect(created[0]).toMatchObject({
      personRef: 'user:ana',
      channel: 'sql',
      connectionId: 'conn-1',
      assetIds: ['a1'],
    });
  });

  it('hands out a result once and drops it', async () => {
    const { service, updates } = setup();
    const taken = await service.takeConnectionResult('run-1');
    expect(taken.arrow?.toString()).toBe('arrow');
    expect(updates).toContainEqual({ result: null });
  });

  it('marks a cancel before stopping the job', async () => {
    const { service, order } = setup();
    await service.cancelConnectionRun('run-1');
    expect(order).toEqual([`status:${QueryRunStatus.CANCELLED}`, 'cancel-job']);
  });
});

describe('lost runs', () => {
  it('settles runs nothing will settle before counting the cap', async () => {
    const { service, settled } = setup();
    const before = Date.now();
    await service.createForConnection(input(['shop.public.orders']));
    expect(settled).toHaveLength(1);
    const { where, data } = settled[0];
    expect(where.status.in).toEqual([
      QueryRunStatus.PENDING,
      QueryRunStatus.RUNNING,
    ]);
    // Older than any query can live: 900 s timeout plus a Job's start.
    const age = before - (where.createdAt.lt as Date).getTime();
    expect(age).toBeGreaterThanOrEqual(30 * 60 * 1000 - 1000);
    expect(data).toMatchObject({
      status: QueryRunStatus.ERROR,
      error: { code: 'lost' },
    });
    // Kept: a result that arrives after all is still recorded and audited.
    expect(data).not.toHaveProperty('callbackTokenHash');
  });
});

describe('maxActivePerPerson', () => {
  const worker = { QUERY_WORKER_URL: 'http://w:8090' };
  it('defaults high with a worker and takes a positive number from the environment', () => {
    expect(maxActivePerPerson(worker)).toBe(DEFAULT_MAX_ACTIVE_PER_PERSON);
    expect(
      maxActivePerPerson({ ...worker, QUERY_MAX_ACTIVE_PER_PERSON: '50' }),
    ).toBe(50);
    expect(
      maxActivePerPerson({ ...worker, QUERY_MAX_ACTIVE_PER_PERSON: '0' }),
    ).toBe(DEFAULT_MAX_ACTIVE_PER_PERSON);
    expect(
      maxActivePerPerson({ ...worker, QUERY_MAX_ACTIVE_PER_PERSON: 'x' }),
    ).toBe(DEFAULT_MAX_ACTIVE_PER_PERSON);
  });

  it('keeps the Job-sized default without a worker', () => {
    expect(maxActivePerPerson({})).toBe(DEFAULT_MAX_ACTIVE_PER_PERSON_JOBS);
  });

  it('caps a workspace too', () => {
    expect(maxActivePerWorkspace({})).toBe(DEFAULT_MAX_ACTIVE_PER_WORKSPACE);
    expect(
      maxActivePerWorkspace({ QUERY_MAX_ACTIVE_PER_WORKSPACE: '30' }),
    ).toBe(30);
  });
});

describe('admission under concurrency (review of 383fd5c4, P6, P7)', () => {
  const cap = maxActivePerPerson();

  it('withdraws a run another one pushed over the cap after both were checked', async () => {
    const { service, updates } = setup({
      active: cap - 1,
      activeAfterInsert: cap + 1,
    });
    const result = await service.createForConnection(
      input(['shop.public.orders']),
    );
    expect(result).toMatchObject({ refused: { code: 'too_many_queries' } });
    expect(updates).toContainEqual(
      expect.objectContaining({
        status: QueryRunStatus.ERROR,
        error: expect.objectContaining({ code: 'too_many_queries' }),
      }),
    );
  });

  it('claims a Job before counting, so a burst cannot pass the cap together', async () => {
    const { service, runs, updates } = setup({ jobs: 11 });
    const result = await service.createForConnection(
      input(['shop.public.orders']),
    );
    if ('runId' in result) await result.done;
    const mayStartJob = (
      runs[0] as { mayStartJob: () => Promise<string | null> }
    ).mayStartJob;
    await expect(mayStartJob()).resolves.toMatch(/slot is taken/);
    const writes = updates.filter((u: any) => u.data && 'jobName' in u.data);
    expect(writes.map((u: any) => u.data.jobName)).toEqual(['claimed', null]);
  });

  it('records nothing when a cancel lands before the result is written', async () => {
    const { createHash } = await import('crypto');
    const audits: unknown[] = [];
    const { service, prisma } = setup({ settles: 0 });
    (service as any).audit = { record: (e: unknown) => audits.push(e) };
    prisma.queryRun.findUnique = () =>
      Promise.resolve({
        callbackTokenHash: createHash('sha256')
          .update('tok', 'utf8')
          .digest('hex'),
        status: QueryRunStatus.RUNNING,
        error: null,
        actorRef: 'user:ana',
        channel: 'sql',
      } as never);
    const meta = Buffer.from(
      JSON.stringify({ tables: ['shop.public.orders'] }),
    ).toString('base64');
    (service as any).assetIdsFor = () => Promise.resolve(['a1']);
    await service.receiveResult('run-1', 'tok', Buffer.from('arrow'), meta);
    expect(audits).toEqual([]);
  });
});

describe('data.read domain event (webhooks)', () => {
  async function receive(purpose: string | null) {
    const { createHash } = await import('crypto');
    const events: any[] = [];
    const { service, prisma } = setup({});
    (service as any).events = { record: (e: unknown) => events.push(e) };
    (service as any).auditDatasetInputs = () => Promise.resolve();
    (service as any).assetIdsFor = () => Promise.resolve(['a1']);
    (service as any).tablesFor = () =>
      Promise.resolve(
        new Map([['a1', { sqlName: 'shop.public.orders', sourceId: 's1' }]]),
      );
    prisma.queryRun.findUnique = () =>
      Promise.resolve({
        callbackTokenHash: createHash('sha256')
          .update('tok', 'utf8')
          .digest('hex'),
        status: QueryRunStatus.RUNNING,
        error: null,
        actorRef: 'user:ana',
        channel: 'sql',
        purpose,
        resultFormat: null,
        connectionId: 'c1',
      } as never);
    const meta = Buffer.from(
      JSON.stringify({ tables: ['shop.public.orders'], rowCount: 3 }),
    ).toString('base64');
    await service.receiveResult('run-1', 'tok', Buffer.from('arrow'), meta);
    return events;
  }

  it('records one data.read per read, naming the tables and not the rows', async () => {
    expect(await receive(null)).toEqual([
      expect.objectContaining({
        type: 'data.read',
        subject: { id: 'run-1' },
        data: {
          tables: [{ id: 'a1', sqlName: 'shop.public.orders' }],
          rowCount: 3,
          truncated: false,
          export: null,
          connectionId: 'c1',
        },
      }),
    ]);
  });

  it('records nothing for a system measurement', async () => {
    expect(await receive('quality')).toEqual([]);
  });
});

describe('rows of a workflow read, delivered as a file', () => {
  const KEY = 'ns/wf/run/reads/q.parquet';

  async function waiting(resultKey: string | null) {
    const { createHash } = await import('crypto');
    const audits: unknown[] = [];
    const verify = jest.fn().mockResolvedValue({ bytes: 24 });
    const uploadTarget = jest.fn().mockResolvedValue({ url: 'https://s3/put' });
    const all = setup({});
    const service = all.service as any;
    service.audit = { record: (e: unknown) => audits.push(e) };
    service.auditDatasetInputs = () => Promise.resolve();
    service.assetIdsFor = () => Promise.resolve(['a1']);
    service.tablesFor = () =>
      Promise.resolve(
        new Map([['a1', { sqlName: 'shop.public.orders', sourceId: 's1' }]]),
      );
    service.results = { verify, uploadTarget };
    const failed = jest.spyOn(service, 'fail').mockResolvedValue(undefined);
    all.prisma.queryRun.findUnique = () =>
      Promise.resolve({
        callbackTokenHash: createHash('sha256')
          .update('tok', 'utf8')
          .digest('hex'),
        status: QueryRunStatus.RUNNING,
        error: null,
        actorRef: 'user:ana',
        channel: 'workflow',
        resultFormat: 'parquet',
        resultKey,
      } as never);
    return { ...all, service, audits, verify, uploadTarget, failed };
  }
  const file = {
    status: 'success',
    format: 'file',
    bytes: 24,
    rowCount: 3,
    tables: ['shop.public.orders'],
  };

  it('gives a link for the one file of this run, by its token only', async () => {
    const { service, uploadTarget } = await waiting(KEY);
    await expect(service.uploadTarget('run-1', 'tok', 24)).resolves.toEqual({
      url: 'https://s3/put',
    });
    expect(uploadTarget).toHaveBeenCalledWith(KEY, 24, expect.any(Number));
    await expect(service.uploadTarget('run-1', 'other', 24)).rejects.toThrow(
      'Unknown query run',
    );
    await expect(
      service.uploadTarget('run-1', 'tok', 6_000_000_000),
    ).rejects.toThrow('at most');
  });

  it('gives none to a query of the SQL page', async () => {
    const { service } = await waiting(null);
    await expect(service.uploadTarget('run-1', 'tok', 24)).rejects.toThrow(
      'Unknown query run',
    );
  });

  it('settles and audits it like posted rows, and keeps no rows itself', async () => {
    const { service, audits, verify, updates, failed } = await waiting(KEY);
    await service.receiveResult('run-1', 'tok', file, undefined);
    expect(verify).toHaveBeenCalledWith(KEY, 24);
    expect(failed).not.toHaveBeenCalled();
    expect(audits).toHaveLength(1);
    expect(JSON.stringify(updates)).toContain('"rowCount":3');
    expect(JSON.stringify(updates)).not.toContain('resultBytes');
  });

  it('fails without an audit when the file is not there', async () => {
    const { service, audits, verify, failed } = await waiting(KEY);
    verify.mockRejectedValue(new Error('gone'));
    await service.receiveResult('run-1', 'tok', file, undefined);
    expect(failed).toHaveBeenCalledWith(
      'run-1',
      'no_result',
      expect.any(String),
    );
    expect(audits).toHaveLength(0);
  });

  it('takes no file for a query that was not asked for one', async () => {
    const { service, audits, failed } = await waiting(null);
    await service.receiveResult('run-1', 'tok', file, undefined);
    expect(failed).toHaveBeenCalled();
    expect(audits).toHaveLength(0);
  });
});

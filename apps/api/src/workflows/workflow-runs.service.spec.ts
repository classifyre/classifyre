import { Readable } from 'stream';
import { WorkflowPublisher } from './workflow-publisher.service';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHash } from 'crypto';
import { errorOf, WorkflowRunsService } from './workflow-runs.service';
import { WorkflowRefused } from './workflow-identity.service';
import { StorageProblem } from '../storage/storage-errors';
import { UploadRefused } from './workflow-result.store';

const TOKEN = 'the-token';
const STAGED = {
  bytes: 24,
  rowCount: 2,
  columns: [{ name: 'id', type: 'BIGINT' }],
};

const workflow = {
  id: 'wf',
  name: 'Revenue',
  ownerSub: 'ann',
  sourceId: 'src',
  revision: 3,
  cells: [{ id: 'c1', type: 'code', source: '1' }],
  inputs: [{ name: 'orders', assetId: 'a-orders' }],
  outputs: [{ name: 'totals' }],
  packages: [],
  variables: {},
  secrets: {},
  publishedRunId: 'old',
  createdAt: new Date('2026-12-01T00:00:00Z'),
};

function run(over: Record<string, unknown> = {}) {
  return {
    id: 'run',
    workflowId: 'wf',
    kind: 'RUN',
    status: 'RUNNING',
    runAs: 'user:ann',
    triggeredBy: 'user:ann',
    tokenHash: createHash('sha256').update(TOKEN).digest('hex'),
    snapshot: workflow,
    reads: [],
    outputs: [],
    runnerId: null,
    jobName: null,
    jobNamespace: null,
    createdAt: new Date('2026-12-23T10:00:00Z'),
    workflow,
    ...over,
  };
}

function setup(row: ReturnType<typeof run>) {
  const updates: Record<string, unknown>[] = [];
  const statuses = (where: { status?: unknown }): string[] =>
    typeof where.status === 'string'
      ? [where.status]
      : ((where.status as { in?: string[] })?.in ?? [String(row.status)]);
  const workflowRun = {
    findUnique: jest.fn().mockImplementation(() => Promise.resolve(row)),
    findFirst: jest.fn().mockResolvedValue(null),
    findMany: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(0),
    create: jest.fn().mockImplementation(({ data }) => {
      Object.assign(row, data, { status: 'PENDING' });
      return Promise.resolve(row);
    }),
    update: jest.fn().mockImplementation(({ data }) => {
      Object.assign(row, data);
      return Promise.resolve(row);
    }),
    updateMany: jest.fn().mockImplementation(({ where, data }) => {
      if (!statuses(where).includes(String(row.status))) {
        return Promise.resolve({ count: 0 });
      }
      Object.assign(row, data);
      updates.push(data);
      return Promise.resolve({ count: 1 });
    }),
    deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
  };
  const prisma = {
    workflowRun,
    workflow: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    dataProduct: { findMany: jest.fn().mockResolvedValue([]) },
    queryRun: { findUnique: jest.fn() },
    runner: { findUnique: jest.fn() },
    notification: { findFirst: jest.fn().mockResolvedValue(null) },
    asset: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { id: 'a-totals', metadata: { object_key: 'totals' } },
        ]),
    },
    assetGovernance: { createMany: jest.fn().mockResolvedValue({}) },
    edge: { deleteMany: jest.fn(), createMany: jest.fn() },
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockResolvedValue([{ before: [] }]),
    $transaction: jest
      .fn()
      .mockImplementation((work: unknown) =>
        typeof work === 'function' ? work(prisma) : Promise.all(work as []),
      ),
  };
  const who = {
    asOwner: jest
      .fn()
      .mockImplementation((_w: unknown, work: () => unknown) =>
        Promise.resolve(work()),
      ),
  };
  const cliRunner = {
    startRun: jest.fn().mockResolvedValue({ id: 'scan' }),
    runWorkflowExecution: jest.fn(),
    isWorkflowExecutionActive: jest.fn().mockResolvedValue(false),
    cancelWorkflowExecution: jest.fn().mockResolvedValue(undefined),
    queryCallbackBaseUrl: () => 'http://api/ns',
    stopRunner: jest.fn().mockResolvedValue(undefined),
  };
  const queries = {
    createForWorkflow: jest.fn(),
    dropWorkflowResults: jest.fn().mockResolvedValue(undefined),
    cancelConnectionRun: jest.fn().mockResolvedValue(undefined),
  };
  const catalog = {
    invalidate: jest.fn(),
    classificationsOf: jest
      .fn()
      .mockResolvedValue(
        new Map([['a-totals', new Map([['id', 'INTERNAL']])]]),
      ),
  };
  const store = {
    canKeep: jest.fn().mockReturnValue(true),
    takesFiles: jest.fn().mockResolvedValue(true),
    show: jest.fn().mockResolvedValue(undefined),
    receive: jest.fn().mockResolvedValue(undefined),
    accept: jest.fn().mockResolvedValue(undefined),
    outputTarget: jest.fn().mockResolvedValue({ url: 'https://s3/put' }),
    link: jest.fn().mockResolvedValue('https://s3/get'),
    deletePrefix: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  const notifications = { notify: jest.fn().mockResolvedValue(undefined) };
  const pause = { isPaused: jest.fn().mockResolvedValue(false) };
  const engines = { connection: jest.fn() };
  const storage = {
    openForWorkflow: jest.fn().mockResolvedValue(undefined),
    sendsFiles: jest.fn().mockResolvedValue(true),
  };
  const registry = {
    exclusively: jest.fn((_name: string, work: () => unknown) => work()),
    countRowsAcrossNamespaces: jest.fn().mockResolvedValue(0),
  };
  const service = new WorkflowRunsService(
    prisma as never,
    { get: () => 'ns' } as never,
    who as never,
    cliRunner as never,
    queries as never,
    catalog as never,
    store as never,
    new WorkflowPublisher(
      prisma as never,
      { get: () => 'ns' } as never,
      catalog as never,
      store as never,
    ),
    { decryptString: (value: string) => value } as never,
    notifications as never,
    pause as never,
    engines as never,
    registry as never,
    storage as never,
  );
  return {
    service,
    engines,
    storage,
    registry,
    pause,
    row,
    prisma,
    who,
    cliRunner,
    queries,
    store,
    notifications,
    updates,
  };
}

describe('where a run goes', () => {
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const definition = {
    cells: [{ id: 'main', type: 'code' as const, source: 'print(1)' }],
    inputs: [],
    outputs: [{ name: 'totals' }],
    packages: [],
    variables: {},
  };
  const workflow = (engineSourceId: string | null) =>
    ({
      id: 'w',
      ownerSub: 'ann',
      revision: 1,
      ...definition,
      engineSourceId,
    }) as never;

  it('hands the sign-in of its Spark source to the job, asked for as the owner', async () => {
    const { service, engines, who, cliRunner, row } = setup(run());
    const spark = { address: 'spark:443', version: '4.3.0', token: 't' };
    let asOwner = false;
    who.asOwner.mockImplementation(async (_w: unknown, work: () => unknown) => {
      asOwner = true;
      const answer = await work();
      asOwner = false;
      return answer;
    });
    engines.connection.mockImplementation(() => {
      expect(asOwner).toBe(true);
      return Promise.resolve(spark);
    });
    cliRunner.runWorkflowExecution.mockResolvedValue({
      output: '',
      exitCode: 1,
    });
    await service.start(workflow('spark-1'), {
      kind: 'RUN',
      triggeredBy: null,
    });
    await flush();
    expect(engines.connection).toHaveBeenCalledWith(
      'spark-1',
      expect.objectContaining({ id: expect.any(String) }),
    );
    expect(
      cliRunner.runWorkflowExecution.mock.calls[0][0].request.workflow.spark,
    ).toEqual(spark);
    // What is kept of a run names the place, never its sign-in.
    expect(JSON.stringify(row.snapshot)).toContain('spark-1');
    expect(JSON.stringify(row.snapshot)).not.toContain('spark:443');
  });

  it('starts no job when the owner may not use the source', async () => {
    const { service, engines, cliRunner, row } = setup(run());
    engines.connection.mockRejectedValue(
      new WorkflowRefused('The owner has no query access.'),
    );
    await service.start(workflow('spark-1'), {
      kind: 'RUN',
      triggeredBy: null,
    });
    await flush();
    expect(cliRunner.runWorkflowExecution).not.toHaveBeenCalled();
    expect(row).toMatchObject({ status: 'ERROR', error: { code: 'refused' } });
  });

  describe('in storage somebody chose', () => {
    const place = 'place-1';
    const outputs = [{ name: 'totals' }];
    const started = async (
      kind: 'RUN' | 'CELL' | 'TEST',
      draft: Record<string, unknown>,
      { files = true, closed = false } = {},
    ) => {
      const world = setup(run());
      world.storage.sendsFiles.mockResolvedValue(files);
      if (closed) {
        world.storage.openForWorkflow.mockRejectedValue(
          new StorageProblem('The owner may no longer write there.'),
        );
      }
      world.cliRunner.runWorkflowExecution.mockResolvedValue({
        output: '',
        exitCode: 1,
      });
      const saved = { ...definition, engineSourceId: null };
      await world.service.start(
        {
          id: 'w',
          ownerSub: 'ann',
          revision: 1,
          ...saved,
          ...(kind === 'RUN' ? draft : {}),
        } as never,
        {
          kind,
          triggeredBy: null,
          targetCellId: 'main',
          ...(kind === 'RUN' ? {} : { draft: { ...saved, ...draft } as never }),
        },
      );
      await flush();
      return world;
    };

    it.each([
      ['a run with outputs, in a database', 'RUN', { outputs }, false, true],
      ['a run without outputs, sent its reads as files', 'RUN', {}, true, true],
      ['a cell of a draft, sent its reads as files', 'CELL', {}, true, true],
      ['a run without outputs, next to a database', 'RUN', {}, false, false],
      ['a cell, next to a database', 'CELL', { outputs }, false, false],
      ['a test, which leaves nothing', 'TEST', { outputs }, true, false],
    ] as const)(
      'asks whether its owner may write there: %s',
      async (_name, kind, over, files, asked) => {
        const { storage } = await started(
          kind,
          { outputs: [], ...over, storagePlaceId: place },
          { files },
        );
        expect(storage.openForWorkflow).toHaveBeenCalledTimes(asked ? 1 : 0);
      },
    );

    it('starts no cell whose rows would go where its owner may not write', async () => {
      const { cliRunner, row } = await started(
        'CELL',
        { outputs: [], storagePlaceId: place },
        { closed: true },
      );
      expect(cliRunner.runWorkflowExecution).not.toHaveBeenCalled();
      expect(row).toMatchObject({
        status: 'ERROR',
        error: { code: 'refused' },
      });
    });
  });

  it('asks for no sign-in when it runs here', async () => {
    const { service, engines, cliRunner } = setup(run());
    cliRunner.runWorkflowExecution.mockResolvedValue({
      output: '',
      exitCode: 1,
    });
    await service.start(workflow(null), { kind: 'RUN', triggeredBy: null });
    await flush();
    expect(engines.connection).not.toHaveBeenCalled();
    expect(
      cliRunner.runWorkflowExecution.mock.calls[0][0].request.workflow,
    ).not.toHaveProperty('spark');
  });
});

describe('the token of a run', () => {
  it('opens its own run while that goes on', async () => {
    const { service } = setup(run());
    await expect(service.authenticate('run', TOKEN)).resolves.toMatchObject({
      id: 'run',
    });
  });

  it.each([
    ['another token', run(), 'other'],
    ['no token', run(), undefined],
    ['a run being checked', run({ status: 'CHECKING' }), TOKEN],
    ['a finished run', run({ status: 'SUCCESS', tokenHash: null }), TOKEN],
  ])('is refused for %s', async (_name, row, token) => {
    const { service } = setup(row);
    await expect(service.authenticate('run', token)).rejects.toThrow(/ended/);
  });
});

describe('reads', () => {
  it('refuses a table that is no input, without asking the catalog', async () => {
    const { service, queries, row } = setup(run());
    await expect(
      service.read(row as never, { input: 'salaries' }),
    ).rejects.toThrow(/not an input/);
    expect(queries.createForWorkflow).not.toHaveBeenCalled();
  });

  it('reads as the owner, and records the rules in force', async () => {
    const { service, queries, who, prisma, row } = setup(run());
    const rules = [{ assetId: 'a-orders', columns: [], masks: [], rows: '' }];
    queries.createForWorkflow.mockResolvedValue({ runId: 'q', rules });
    await expect(
      service.read(row as never, { input: 'orders' }),
    ).resolves.toEqual({ id: 'q' });
    expect(who.asOwner).toHaveBeenCalledWith(workflow, expect.any(Function));
    expect(JSON.stringify(prisma.$executeRaw.mock.calls[0])).toContain(
      'a-orders',
    );
  });

  it('says why when the owner lost their access', async () => {
    const { service, who, row } = setup(run());
    who.asOwner.mockRejectedValue(new WorkflowRefused('no longer has access'));
    await expect(
      service.read(row as never, { input: 'orders' }),
    ).rejects.toThrow(/no longer has access/);
  });

  it('answers a busy workspace with a conflict, which the job retries', async () => {
    const { service, queries, row } = setup(run());
    queries.createForWorkflow.mockResolvedValue({
      refused: { code: 'busy', message: 'Too many queries.' },
    });
    await expect(
      service.read(row as never, { input: 'orders' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('fails a read that was cut, except in a test run', async () => {
    const reads = [{ queryRunId: 'q', rules: [] }];
    const cut = { status: 'SUCCESS', truncated: true, rowCount: 1000000 };
    const real = setup(run({ reads }));
    real.prisma.queryRun.findUnique.mockResolvedValue(cut);
    await expect(
      real.service.readState(real.row as never, 'q'),
    ).resolves.toMatchObject({
      status: 'ERROR',
      message: expect.stringContaining('Filter or aggregate'),
    });
    // More rows are allowed elsewhere, more bytes only with files.
    real.prisma.queryRun.findUnique.mockResolvedValue({
      ...cut,
      truncatedReason: 'bytes',
    });
    await expect(
      real.service.readState(real.row as never, 'q'),
    ).resolves.toMatchObject({
      status: 'ERROR',
      message: expect.stringMatching(/256 MB.*S3 source/),
    });
    const test = setup(run({ reads, kind: 'TEST' }));
    test.prisma.queryRun.findUnique.mockResolvedValue(cut);
    await expect(
      test.service.readState(test.row as never, 'q'),
    ).resolves.toEqual({ status: 'SUCCESS' });
  });

  it('delivers the rows as a file, except to a test run', async () => {
    const real = setup(run());
    real.queries.createForWorkflow.mockResolvedValue({ runId: 'q', rules: [] });
    await real.service.read(real.row as never, { input: 'orders' });
    expect(real.queries.createForWorkflow).toHaveBeenCalledWith(
      expect.objectContaining({ deliverTo: 'ns/wf/run/reads' }),
    );
    const test = setup(run({ kind: 'TEST' }));
    test.queries.createForWorkflow.mockResolvedValue({ runId: 'q', rules: [] });
    await test.service.read(test.row as never, { input: 'orders' });
    expect(test.queries.createForWorkflow.mock.calls[0][0]).not.toHaveProperty(
      'deliverTo',
    );
  });

  it('reads through the API where results go into a database', async () => {
    const { service, store, queries, row } = setup(run());
    store.takesFiles.mockResolvedValue(false);
    queries.createForWorkflow.mockResolvedValue({ runId: 'q', rules: [] });
    await service.read(row as never, { input: 'orders' });
    expect(queries.createForWorkflow.mock.calls[0][0]).not.toHaveProperty(
      'deliverTo',
    );
  });

  it('answers with a link to the file, and tells busy from failed', async () => {
    const reads = [{ queryRunId: 'q', rules: [] }];
    const { service, prisma, row } = setup(run({ reads }));
    prisma.queryRun.findUnique.mockResolvedValue({
      status: 'SUCCESS',
      truncated: false,
      resultKey: 'ns/wf/run/reads/q.parquet',
    });
    await expect(service.readState(row as never, 'q')).resolves.toEqual({
      status: 'SUCCESS',
      file: 'https://s3/get',
    });
    prisma.queryRun.findUnique.mockResolvedValue({
      status: 'ERROR',
      error: { code: 'busy', message: 'All jobs are taken.' },
    });
    await expect(service.readState(row as never, 'q')).resolves.toMatchObject({
      status: 'BUSY',
    });
  });

  it('hands out no read of another run', async () => {
    const { service, row } = setup(run());
    await expect(service.readResult(row as never, 'q')).rejects.toThrow(
      /no such read/,
    );
  });
});

describe('staging', () => {
  it('takes a declared output of a real run away from where code can write', async () => {
    const { service, store, row } = setup(run());
    await expect(
      service.outputTarget(row as never, 'totals', {
        bytes: 24,
        columns: STAGED.columns,
      }),
    ).resolves.toEqual({ url: 'https://s3/put' });
    const [uploadKey] = store.outputTarget.mock.calls[0];
    await service.stage(row as never, 'totals', STAGED);
    await service.stage(row as never, 'totals', STAGED);
    const [first, second] = store.accept.mock.calls;
    expect(first).toEqual([
      uploadKey,
      expect.stringMatching(/^ns\/wf\/run\/totals-[0-9a-f-]{36}\.parquet$/),
      24,
    ]);
    // A late file never replaces one that was checked.
    expect(second[1]).not.toBe(first[1]);
  });

  it('passes the rows of a table on, and tells the author what is wrong', async () => {
    const { service, store, row } = setup(run());
    await service.receiveRows(row as never, 'totals', Readable.from(['1\n']));
    expect(store.receive).toHaveBeenCalledWith(
      'ns/wf/run/incoming/totals.parquet',
      expect.any(Readable),
    );
    store.receive.mockRejectedValue(new UploadRefused('No such type.'));
    await expect(
      service.receiveRows(row as never, 'totals', Readable.from(['1\n'])),
    ).rejects.toThrow(new BadRequestException('totals: No such type.'));
    await expect(
      service.receiveRows(row as never, 'other', Readable.from([])),
    ).rejects.toThrow();
  });

  it('counts for nothing once the run has ended', async () => {
    const { service, prisma, row, store } = setup(run());
    prisma.$queryRaw.mockResolvedValue([]);
    await expect(service.stage(row as never, 'totals', STAGED)).rejects.toThrow(
      'has ended',
    );
    // Nor does its file stay.
    expect(store.delete).toHaveBeenCalledWith(store.accept.mock.calls[0][1]);
  });

  it('deletes the file a second one replaces', async () => {
    const { service, prisma, store, row } = setup(run());
    prisma.$queryRaw.mockResolvedValue([
      {
        before: [
          { name: 'totals', key: 'first' },
          { name: 'x', key: 'x' },
        ],
      },
    ]);
    await service.stage(row as never, 'totals', STAGED);
    expect(store.delete.mock.calls).toEqual([['first']]);
  });

  it('answers the same call again when its first answer got lost', async () => {
    const outputs = [{ name: 'totals', key: 'k', bytes: 24 }];
    const { service, store, row } = setup(run({ outputs }));
    store.accept.mockRejectedValue(new UploadRefused('never arrived'));
    await expect(
      service.stage(row as never, 'totals', STAGED),
    ).resolves.toBeUndefined();
  });

  it('says what is wrong with an uploaded file', async () => {
    const { service, store, row } = setup(run());
    store.accept.mockRejectedValue(new UploadRefused('Not a Parquet file.'));
    await expect(service.stage(row as never, 'totals', STAGED)).rejects.toThrow(
      'totals: Not a Parquet file.',
    );
  });

  it.each([
    ['an undeclared output', run(), 'other', 24],
    ['an output of a test run', run({ kind: 'TEST' }), 'totals', 24],
    ['a file larger than a table may be', run(), 'totals', 6_000_000_000],
    ['a file of no size', run(), 'totals', undefined],
  ])('refuses %s', async (_name, row, name, bytes) => {
    const { service, store } = setup(row);
    await expect(
      service.stage(row as never, name, { ...STAGED, bytes }),
    ).rejects.toThrow();
    await expect(
      service.outputTarget(row as never, name, { bytes }),
    ).rejects.toThrow();
    expect(store.accept).not.toHaveBeenCalled();
    expect(store.outputTarget).not.toHaveBeenCalled();
  });
});

describe('the end of a run', () => {
  const staged = [
    {
      name: 'totals',
      key: 'k',
      bytes: 9,
      rowCount: 2,
      columns: [{ name: 'id', type: '' }],
    },
  ];

  it('is checked before anybody reads it', async () => {
    const { service, row, cliRunner, prisma } = setup(run({ outputs: staged }));
    prisma.runner.findUnique.mockResolvedValue({ status: 'RUNNING' });
    jest.spyOn(service, 'advanceCheck').mockResolvedValue(false);
    await service.finish('run', { status: 'success' });
    expect(row.status).toBe('CHECKING');
    expect(row.tokenHash).toBeNull();
    expect(prisma.workflow.updateMany).not.toHaveBeenCalled();
    expect(cliRunner.startRun).not.toHaveBeenCalled();
  });

  it('fails when an output was never written, and drops the files', async () => {
    const { service, row, store } = setup(run());
    await service.finish('run', { status: 'success' });
    expect(row).toMatchObject({
      status: 'ERROR',
      error: { code: 'missing_output' },
    });
    expect(store.deletePrefix.mock.calls).toEqual([
      ['ns/wf/run/reads'],
      ['ns/wf/run/incoming'],
      // Also a file that was on its way and never recorded.
      ['ns/wf/run'],
    ]);
  });

  it.each([
    ['RUN', { outputs: staged }, {}],
    [
      'TEST',
      {},
      { result: { outputs: [{ name: 'totals', columns: staged[0].columns }] } },
    ],
  ])(
    'fails a %s whose table lacks a column it promised',
    async (kind, over, payload) => {
      const snapshot = {
        ...workflow,
        outputs: [{ name: 'totals', columns: [{ name: 'country' }] }],
      };
      const { service, row, cliRunner } = setup(
        run({ kind, snapshot, ...over }),
      );
      await service.finish('run', { status: 'success', ...payload });
      expect(row).toMatchObject({
        status: 'ERROR',
        error: {
          code: 'schema_mismatch',
          message: expect.stringContaining('`country` is missing') as string,
        },
      });
      expect(cliRunner.startRun).not.toHaveBeenCalled();
    },
  );

  it('ends after the code when there is no table to publish', async () => {
    const none = { ...workflow, outputs: [], publishedRunId: null };
    const { service, row, prisma } = setup(run({ snapshot: none }));
    prisma.workflow.findUnique.mockResolvedValue({ publishedRunId: null });
    await service.finish('run', { status: 'success' });
    expect(row).toMatchObject({
      status: 'SUCCESS',
      finishedAt: expect.any(Date) as Date,
    });
  });

  it('still publishes nothing over the tables of before', async () => {
    const none = { ...workflow, outputs: [] };
    const { service, row, prisma } = setup(run({ snapshot: none }));
    prisma.workflow.findUnique.mockResolvedValue({ publishedRunId: 'old' });
    prisma.workflowRun.findUnique.mockImplementation(({ where }) =>
      Promise.resolve(where.id === 'old' ? run({ outputs: staged }) : row),
    );
    jest.spyOn(service, 'advanceCheck').mockResolvedValue(false);
    await service.finish('run', { status: 'success' });
    expect(row.status).toBe('CHECKING');
  });

  it('counts once: a late answer changes nothing', async () => {
    const { service, updates } = setup(run({ status: 'CANCELLED' }));
    await service.finish('run', { status: 'success' });
    expect(updates).toHaveLength(0);
  });

  it('publishes after a complete check', async () => {
    const { service, row, prisma } = setup(
      run({
        status: 'CHECKING',
        runnerId: 'scan',
        outputs: staged,
        reads: [
          {
            queryRunId: 'q',
            rules: [
              { assetId: 'a-orders', columns: ['ID'], masks: [], rows: '' },
            ],
          },
        ],
      }),
    );
    prisma.runner.findUnique.mockResolvedValue({ status: 'COMPLETED' });
    await expect(service.advanceCheck('run')).resolves.toBe(false);
    expect(row.status).toBe('SUCCESS');
    expect(prisma.workflow.updateMany).toHaveBeenCalledWith({
      where: { id: 'wf', ownerSub: 'ann' },
      data: { publishedRunId: 'run' },
    });
    expect(row.outputs).toEqual([
      { ...staged[0], classes: { id: 'INTERNAL' } },
    ]);
    expect(prisma.edge.createMany.mock.calls[0][0].data).toEqual([
      expect.objectContaining({
        fromId: 'a-orders',
        toId: 'a-totals',
        granularity: 'FIELD',
      }),
    ]);
  });

  it.each(['WARNING', 'ERROR', 'STOPPED'])(
    'keeps the previous result when the check ends in %s',
    async (status) => {
      const { service, row, prisma, store } = setup(
        run({ status: 'CHECKING', runnerId: 'scan', outputs: staged }),
      );
      prisma.runner.findUnique.mockResolvedValue({ status });
      await service.advanceCheck('run');
      expect(row.status).toBe('ERROR');
      expect(prisma.workflow.updateMany).not.toHaveBeenCalled();
      expect(store.deletePrefix).toHaveBeenCalledWith('ns/wf/run');
    },
  );

  it('tells its owner when a scheduled run begins to fail, and when it works again', async () => {
    const failing = setup(run({ triggeredBy: 'system:scheduler', workflow }));
    await failing.service.finish('run', { status: 'error' });
    expect(failing.notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'workflow.failed',
        to: [{ ref: 'user:ann', reason: 'owner' }],
      }),
    );

    const still = setup(run({ triggeredBy: 'system:scheduler', workflow }));
    still.prisma.notification.findFirst.mockResolvedValue({
      event: 'workflow.failed',
    });
    await still.service.finish('run', { status: 'error' });
    expect(still.notifications.notify).not.toHaveBeenCalled();

    const again = setup(run({ status: 'CHECKING', runnerId: 's', workflow }));
    again.prisma.runner.findUnique.mockResolvedValue({ status: 'COMPLETED' });
    again.prisma.notification.findFirst.mockResolvedValue({
      event: 'workflow.failed',
    });
    await again.service.advanceCheck('run');
    expect(again.notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'workflow.recovered' }),
    );
  });

  it('names the scan together with starting it', async () => {
    const { service, cliRunner, prisma } = setup(run({ status: 'CHECKING' }));
    await service.advanceCheck('run');
    expect(cliRunner.startRun).toHaveBeenCalledWith(
      'src',
      'MANUAL',
      'user:ann',
      false,
      { checksRunId: 'run' },
    );
    expect(prisma.workflowRun.update).not.toHaveBeenCalled();
  });

  it('waits while an earlier check of the same results goes on', async () => {
    const { service, row, cliRunner } = setup(run({ status: 'CHECKING' }));
    cliRunner.startRun.mockRejectedValue(new ConflictException('running'));
    await expect(service.advanceCheck('run')).resolves.toBe(true);
    expect(row.status).toBe('CHECKING');
  });
});

describe('every minute', () => {
  const later = new Date('2026-12-23T10:10:00Z');

  it('ends a run whose job is gone, and leaves one that still works', async () => {
    const gone = setup(run());
    gone.prisma.workflowRun.findMany.mockResolvedValue([gone.row]);
    await gone.service.tick(later);
    expect(gone.row).toMatchObject({
      status: 'ERROR',
      error: { code: 'lost' },
    });

    const working = setup(run());
    working.prisma.workflowRun.findMany.mockResolvedValue([working.row]);
    working.cliRunner.isWorkflowExecutionActive.mockResolvedValue(true);
    await working.service.tick(later);
    expect(working.row.status).toBe('RUNNING');
  });

  it('deletes copies again once no upload link works any more', async () => {
    const { service, prisma, store } = setup(run());
    prisma.workflowRun.findMany.mockImplementation(({ where }) =>
      Promise.resolve(
        where.finishedAt
          ? [
              { id: 'old', workflowId: 'wf', publishedAt: later },
              { id: 'failed', workflowId: 'wf', publishedAt: null },
              { id: 'stuck', workflowId: 'wf' },
            ]
          : [],
      ),
    );
    store.deletePrefix.mockImplementation((prefix: string) =>
      prefix.includes('stuck')
        ? Promise.reject(new Error('storage is down'))
        : Promise.resolve(),
    );
    await service.tick(later);
    const { where } = prisma.workflowRun.findMany.mock.calls.find(
      ([args]) => args.where.finishedAt,
    )[0];
    expect(later.getTime() - where.finishedAt.lt.getTime()).toBeGreaterThan(
      10 * 60_000,
    );
    // However long the API was away: until it is done, not in a window.
    expect(where.finishedAt).not.toHaveProperty('gte');
    expect(where.copiesDeletedAt).toBeNull();
    expect(store.deletePrefix).toHaveBeenCalledWith('ns/wf/old/reads');
    expect(store.deletePrefix).toHaveBeenCalledWith('ns/wf/old/incoming');
    // Readers may still have it; the tables of one that failed all go.
    expect(store.deletePrefix).not.toHaveBeenCalledWith('ns/wf/old');
    expect(store.deletePrefix).toHaveBeenCalledWith('ns/wf/failed');
    expect(prisma.workflowRun.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['old', 'failed'] } },
      data: { copiesDeletedAt: later },
    });
    // The one that is not clean yet still names its storage, which keeps
    // that source from being deleted.
    expect(prisma.workflowRun.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['old', 'failed'] }, publishedAt: null },
      data: { storagePlaceId: null },
    });
  });

  const scheduled = {
    ...workflow,
    scheduleEnabled: true,
    scheduleCron: '0 10 * * *',
    scheduleTimezone: 'UTC',
    scheduleSetAt: new Date('2026-12-20T00:00:00Z'),
  };

  it('starts a due schedule once', async () => {
    const { service, prisma } = setup(run());
    const start = jest.spyOn(service, 'start').mockResolvedValue({} as never);
    prisma.workflow.findMany.mockResolvedValue([scheduled]);
    await service.tick(later);
    expect(start).toHaveBeenCalledTimes(1);
    prisma.workflowRun.findFirst.mockResolvedValue({ id: 'served' });
    await service.tick(later);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('does not start for a time before the schedule was set', async () => {
    const { service, prisma } = setup(run());
    const start = jest.spyOn(service, 'start').mockResolvedValue({} as never);
    prisma.workflow.findMany.mockResolvedValue([
      { ...scheduled, scheduleSetAt: new Date('2026-12-23T10:05:00Z') },
    ]);
    await service.tick(later);
    expect(start).not.toHaveBeenCalled();
  });
});

describe('starting', () => {
  it('sends names of inputs, never table ids, and the token once', async () => {
    const { service, cliRunner } = setup(run());
    cliRunner.runWorkflowExecution.mockResolvedValue({
      payload: { status: 'error', error: { type: 'X', message: 'no' } },
      output: '',
      exitCode: 1,
    });
    await service.start(workflow as never, {
      kind: 'RUN',
      triggeredBy: 'user:ann',
    });
    await new Promise((resolve) => setImmediate(resolve));
    const { request } = cliRunner.runWorkflowExecution.mock.calls[0][0];
    expect(request.workflow).toMatchObject({
      inputs: ['orders'],
      outputs: ['totals'],
      callbackUrl: expect.stringMatching(/^http:\/\/api\/ns\/workflow-runs\//),
    });
    expect(JSON.stringify(request)).not.toContain('a-orders');
  });

  it('refuses a second run at the same time', async () => {
    const { service, prisma } = setup(run());
    prisma.workflowRun.findFirst.mockResolvedValue({ id: 'other' });
    const start = () =>
      service.start(workflow as never, { kind: 'RUN', triggeredBy: null });
    await expect(start()).rejects.toThrow(/running already/);
    // Two that both saw none: the database lets one through.
    prisma.workflowRun.findFirst.mockResolvedValue(null);
    prisma.workflowRun.create.mockRejectedValue({ code: 'P2002' });
    await expect(start()).rejects.toBeInstanceOf(ConflictException);
  });

  it('waits for a free place, without a token, and starts when there is one', async () => {
    const { service, registry, prisma, cliRunner, row } = setup(run());
    cliRunner.runWorkflowExecution.mockResolvedValue({
      output: '',
      exitCode: 1,
    });
    registry.countRowsAcrossNamespaces.mockResolvedValue(2);
    row.tokenHash = null as never;
    await service.start(workflow as never, { kind: 'RUN', triggeredBy: null });
    expect(row.status).toBe('PENDING');
    expect(row.tokenHash).toBeNull();
    expect(cliRunner.runWorkflowExecution).not.toHaveBeenCalled();

    prisma.workflowRun.findMany.mockImplementation(({ where }) =>
      Promise.resolve(
        where.status === 'PENDING' && where.kind.in.includes('RUN')
          ? [row]
          : [],
      ),
    );
    // Waiting is no failure, however long it takes.
    await service.tick(new Date('2026-12-24T10:10:00Z'));
    expect(row.status).toBe('PENDING');

    registry.countRowsAcrossNamespaces.mockResolvedValue(1);
    await service.tick(new Date('2026-12-24T10:11:00Z'));
    await new Promise((resolve) => setImmediate(resolve));
    expect(cliRunner.runWorkflowExecution).toHaveBeenCalledTimes(1);
  });

  it('starts nothing that waits in a paused workspace', async () => {
    const { service, pause, prisma, cliRunner, row } = setup(
      run({ status: 'PENDING' }),
    );
    pause.isPaused.mockResolvedValue(true);
    prisma.workflowRun.findMany.mockResolvedValue([row]);
    await service.tick(new Date('2026-12-24T10:10:00Z'));
    expect(row.status).toBe('PENDING');
    expect(cliRunner.runWorkflowExecution).not.toHaveBeenCalled();
  });

  it('does not count somebody trying a cell against the runs', async () => {
    const { service, registry, cliRunner } = setup(run());
    cliRunner.runWorkflowExecution.mockResolvedValue({
      output: '',
      exitCode: 1,
    });
    await service.start(workflow as never, {
      kind: 'CELL',
      targetCellId: 'c1',
      triggeredBy: null,
    });
    expect(registry.countRowsAcrossNamespaces).toHaveBeenCalledWith(
      'workflow_runs',
      expect.stringContaining("'CELL', 'TEST'"),
    );
  });

  it('does not start a job when the owner lost their rights', async () => {
    const { service, who, cliRunner, row } = setup(run());
    who.asOwner.mockRejectedValue(new WorkflowRefused('may no longer'));
    await service.start(workflow as never, { kind: 'RUN', triggeredBy: null });
    await new Promise((resolve) => setImmediate(resolve));
    expect(cliRunner.runWorkflowExecution).not.toHaveBeenCalled();
    expect(row).toMatchObject({ status: 'ERROR', error: { code: 'refused' } });
  });

  it('does not feed a Data Product from a table it was not approved for', async () => {
    const product = (status: string, expiresAt: Date | null = null) => ({
      name: 'Totals',
      inputPorts: [{ sourceAssetId: 'a-orders' }],
      inputConsents: [{ assetId: 'a-orders', status, expiresAt }],
    });
    const pending = setup(run());
    pending.prisma.dataProduct.findMany.mockResolvedValue([product('pending')]);
    await pending.service.start(workflow as never, {
      kind: 'RUN',
      triggeredBy: null,
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(pending.cliRunner.runWorkflowExecution).not.toHaveBeenCalled();
    expect(pending.row).toMatchObject({
      error: {
        code: 'refused',
        message: expect.stringContaining('"Totals"'),
      },
    });

    // An approval that ended gives nothing any more, as for the product itself.
    const ended = setup(run());
    ended.prisma.dataProduct.findMany.mockResolvedValue([
      product('approved', new Date(Date.now() - 1000)),
    ]);
    await ended.service.start(workflow as never, {
      kind: 'RUN',
      triggeredBy: null,
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(ended.cliRunner.runWorkflowExecution).not.toHaveBeenCalled();

    const agreed = setup(run());
    agreed.prisma.dataProduct.findMany.mockResolvedValue([product('approved')]);
    agreed.cliRunner.runWorkflowExecution.mockResolvedValue({
      output: '',
      exitCode: 1,
    });
    await agreed.service.start(workflow as never, {
      kind: 'RUN',
      triggeredBy: null,
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(agreed.cliRunner.runWorkflowExecution).toHaveBeenCalled();
    // A retired product has no readers, so nobody has to agree for it.
    expect(agreed.prisma.dataProduct.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          lifecycleStatus: { not: 'retired' },
        }),
      }),
    );
  });
});

describe('errorOf', () => {
  it('keeps where the code failed', () => {
    expect(
      errorOf({
        status: 'error',
        error: { type: 'KeyError', message: 'x', cellId: 'c1', line: 4 },
      }),
    ).toEqual({ code: 'KeyError', message: 'x', cellId: 'c1', line: 4 });
    expect(errorOf({ status: 'success' })).toBeNull();
  });
});

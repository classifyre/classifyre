import { StorageAccessService } from './storage-access.service';
import { StorageProblem } from './storage-errors';

const s3 = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  name: `Lake ${id}`,
  type: 'S3_COMPATIBLE_STORAGE',
  workflowStorage: false,
  config: {
    required: { bucket: `${id}-files` },
    masked: { aws_access_key_id: 'enc:id', aws_secret_access_key: 'enc:s' },
  },
  ...over,
});

const postgres = (id: string) =>
  s3(id, {
    type: 'POSTGRESQL',
    config: {
      required: { host: 'db', port: 5432 },
      masked: { username: 'enc:u', password: 'enc:p' },
      optional: { scope: { database: 'analytics' } },
    },
  });

const w1 = { id: 'w1', name: 'Totals' };

function setup(
  sources: ReturnType<typeof s3>[],
  {
    can = ['workflow.manage'],
    queries = [],
  }: { can?: string[]; queries?: string[] } = {},
) {
  const place = (
    id: string,
    sourceId = id.slice(2),
    container = 'results',
  ) => ({
    id,
    sourceId,
    container,
    test: null,
    source: {
      name: `Lake ${sourceId}`,
      type: sources.find((one) => one.id === sourceId)?.type,
    },
  });
  const none = { findMany: jest.fn().mockResolvedValue([]) };
  const prisma = {
    source: {
      findMany: jest.fn().mockResolvedValue(sources),
      findUnique: jest.fn(({ where }) =>
        Promise.resolve(
          sources
            .filter(({ id }) => id === where.id)
            .map((one) => ({ ...one }))[0] ?? null,
        ),
      ),
      update: jest.fn(({ where, data }) => {
        Object.assign(
          sources.find(({ id }) => id === where.id)!,
          data,
        );
        return Promise.resolve();
      }),
    },
    storagePlace: {
      // `p-<source>` is a place of that source.
      findUnique: jest.fn(({ where }) =>
        Promise.resolve(where.id.startsWith('p-') ? place(where.id) : null),
      ),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ test: null }),
      upsert: jest.fn(({ create }) =>
        Promise.resolve(
          place(`p-${create.sourceId}`, create.sourceId, create.container),
        ),
      ),
      update: jest.fn().mockResolvedValue({}),
    },
    workflow: { ...none },
    workflowRun: { ...none },
    uploadedSourceFile: { ...none },
  };
  const store = {
    stat: jest.fn().mockResolvedValue({ bytes: 51 }),
    deletePrefix: jest.fn().mockResolvedValue(undefined),
  };
  const storage = {
    hasLocal: jest.fn().mockReturnValue(false),
    open: jest.fn().mockResolvedValue({
      store,
      uploadTarget: (_key: string, bytes: number) => {
        store.stat.mockResolvedValue({ bytes });
        return Promise.resolve({ url: 'https://s3/put?signature=x' });
      },
    }),
    check: jest.fn().mockResolvedValue(undefined),
    tables: jest.fn().mockResolvedValue({
      check: (read: (place: object) => Promise<void>) =>
        read({
          database: 'results',
          schema: 'classifyre_results',
          table: 'r_1',
        }),
    }),
    checkPlace: jest.fn().mockResolvedValue(undefined),
  };
  const cli = {
    startRecordedTest: jest.fn().mockResolvedValue({
      status: 'RUNNING',
      logs: ['[api] Starting', 'found secret-report.pdf'],
      result: null,
    }),
    testConnection: jest
      .fn()
      .mockResolvedValue({ status: 'SUCCESS', object_count: 100 }),
    recordedTest: (test: unknown) => test,
  };
  const audit = { record: jest.fn(), describe: jest.fn() };
  const service = new StorageAccessService(
    prisma as never,
    storage as never,
    {
      requestPrincipal: () => Promise.resolve({ capabilities: new Set(can) }),
      scope: () => Promise.resolve({ all: false, sourceIds: new Set(queries) }),
    } as never,
    cli as never,
    { current: () => ({ ref: 'user:ada', via: 'WEB' }) } as never,
    audit as never,
  );
  return { service, prisma, storage, store, cli, audit };
}

describe('who may keep files in an S3 source', () => {
  const both = () => [s3('open', { workflowStorage: true }), s3('shut')];
  const offered = async (options?: Parameters<typeof setup>[1]) => {
    const { sources, closed } = await setup(both(), options).service.options();
    return [sources.map(({ id }) => id), closed];
  };

  it('people who manage sources: any of them', async () => {
    expect(await offered({ can: ['source.manage'] })).toEqual([
      ['open', 'shut'],
      0,
    ]);
  });

  it('others: those they may query and where it is switched on', async () => {
    expect(await offered({ queries: ['open', 'shut'] })).toEqual([['open'], 1]);
    expect(await offered({ queries: ['shut'] })).toEqual([[], 2]);
    expect(await offered({ can: [], queries: ['open'] })).toEqual([[], 2]);
  });

  it('refuses a choice of one that is closed, gone or cannot keep files', async () => {
    const { service } = setup(both(), { queries: ['open', 'shut'] });
    await expect(
      service.assertUsable('p-open', 'uploads'),
    ).resolves.toBeUndefined();
    await expect(service.assertUsable('p-shut', 'uploads')).rejects.toThrow(
      'cannot keep',
    );
    await expect(service.assertUsable('x', 'uploads')).rejects.toThrow(
      'no such storage',
    );
    const bare = setup([s3('a', { config: { masked: {} } })], {
      can: ['source.manage'],
    });
    await expect(bare.service.assertUsable('p-a', 'workflows')).rejects.toThrow(
      'no access keys',
    );
    expect((await bare.service.options()).sources[0].reason).toContain(
      'no access keys',
    );
  });
});

describe('databases', () => {
  it('are offered with what they are divided into, for results only', async () => {
    const { service } = setup([postgres('a')], { can: ['source.manage'] });
    expect((await service.options()).sources).toEqual([
      {
        id: 'a',
        name: 'Lake a',
        type: 'POSTGRESQL',
        containerKind: 'database',
        container: 'analytics',
        keeps: ['workflows'],
        reason: null,
      },
    ]);
    await expect(
      service.assertUsable('p-a', 'workflows'),
    ).resolves.toBeUndefined();
    await expect(service.assertUsable('p-a', 'uploads')).rejects.toThrow(
      'only be kept in an S3 source',
    );
  });

  it('are tested by a table a job reads back', async () => {
    const { service, cli } = setup([postgres('a')], {
      can: ['source.manage'],
    });
    await service.test('a', 'results');
    const [test] = cli.startRecordedTest.mock.calls[0];
    await expect(test.run({})).resolves.toMatchObject({ status: 'SUCCESS' });
    const [, , { change }] = cli.testConnection.mock.calls[0];
    expect(change({ type: 'POSTGRESQL' })).toEqual({
      type: 'POSTGRESQL',
      storage_check: {
        table: {
          database: 'results',
          schema: 'classifyre_results',
          table: 'r_1',
        },
      },
    });
    cli.testConnection.mockResolvedValue({ status: 'FAILURE', message: 'no' });
    await expect(test.run({})).resolves.toMatchObject({
      status: 'FAILURE',
      message: 'no',
    });
  });

  it('take no name that would break out of a path or a quote', async () => {
    const { service } = setup([postgres('a')], { can: ['source.manage'] });
    await expect(service.test('a', 'x"; drop')).rejects.toThrow(
      'A database name has',
    );
  });
});

describe('before a run', () => {
  it('asks again, tries it, and writes the use down', async () => {
    const { service, storage, audit } = setup(
      [s3('a', { workflowStorage: true })],
      { queries: ['a'] },
    );
    await service.openForWorkflow('p-a', w1);
    expect(storage.checkPlace).toHaveBeenCalledWith('workflows', 'p-a');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: 'sources.keep-results',
        entityId: 'a',
        changes: [
          { field: 'workflow', to: 'Totals' },
          { field: 'container', to: 'results' },
        ],
      }),
    );
  });

  it('refuses once the switch or the access is gone, or the bucket', async () => {
    const off = setup([s3('a')], { queries: ['a'] });
    await expect(off.service.openForWorkflow('p-a', w1)).rejects.toThrow(
      new StorageProblem(
        'The workflow’s owner may no longer write to "Lake a", where its results are kept.',
      ),
    );
    expect(off.storage.checkPlace).not.toHaveBeenCalled();
    const broken = setup([s3('a')], { can: ['source.manage'] });
    broken.storage.checkPlace.mockRejectedValue(
      new StorageProblem('There is no bucket "results".'),
    );
    await expect(broken.service.openForWorkflow('p-a', w1)).rejects.toThrow(
      StorageProblem,
    );
    expect(broken.audit.record).not.toHaveBeenCalled();
  });
});

it('knows which places take the files of a read, also one that is gone', async () => {
  const { service } = setup([s3('a'), postgres('b')]);
  await expect(service.sendsFiles('p-a')).resolves.toBe(true);
  await expect(service.sendsFiles('p-b')).resolves.toBe(false);
  await expect(service.sendsFiles('gone')).resolves.toBe(true);
});

describe('testing a bucket', () => {
  const started = async () => {
    const context = setup([s3('a')], { can: ['source.manage'] });
    const answer = await context.service.test('a', 'results');
    const [test] = context.cli.startRecordedTest.mock.calls[0];
    return { ...context, answer, test };
  };

  it('answers at once, and shows nothing that is in the bucket', async () => {
    const { answer } = await started();
    expect(answer).toMatchObject({
      id: 'p-a',
      container: 'results',
      sourceType: 'S3_COMPATIBLE_STORAGE',
      test: { status: 'RUNNING', logs: ['[api] Starting'] },
    });
  });

  it.each(['', 'x', '../x', 'a/b', 'a..b', undefined])(
    'takes no bucket named %p',
    async (bucket) => {
      const { service, cli } = setup([s3('a')], { can: ['source.manage'] });
      await expect(service.test('a', bucket as string)).rejects.toThrow(
        'A bucket name has',
      );
      expect(cli.startRecordedTest).not.toHaveBeenCalled();
    },
  );

  it('has a job list this bucket, all of it, and store a file', async () => {
    const { test, cli, store } = await started();
    await expect(test.run({})).resolves.toMatchObject({
      status: 'SUCCESS',
      files: 100,
    });
    const [sourceId, , { change, key }] = cli.testConnection.mock.calls[0];
    expect([sourceId, key]).toEqual(['a', 'place:p-a']);
    const recipe = change({
      required: { bucket: 'other' },
      optional: { scope: { prefix: 'x/' }, connection: { region_name: 'eu' } },
    });
    expect(recipe).toMatchObject({
      required: { bucket: 'results' },
      optional: { connection: { region_name: 'eu' } },
      storage_check: { target: { url: expect.any(String) } },
    });
    expect(recipe.optional.scope).toBeUndefined();
    expect(store.deletePrefix).toHaveBeenCalled();
  });

  it('fails when this server cannot write, before any job', async () => {
    const { test, cli, storage } = await started();
    storage.check.mockRejectedValue(new StorageProblem('may not'));
    await expect(test.run({})).rejects.toThrow('may not');
    expect(cli.testConnection).not.toHaveBeenCalled();
  });

  it('fails when the file of the job did not arrive', async () => {
    const { test, cli, store } = await started();
    cli.testConnection.mockImplementation(() => {
      store.stat.mockResolvedValue(null);
      return Promise.resolve({ status: 'SUCCESS' });
    });
    await expect(test.run({})).resolves.toMatchObject({ status: 'FAILURE' });
  });
});

describe('the S3 source’s own page', () => {
  it('names what is kept there, workflows only to who may see them', async () => {
    const { service, prisma } = setup([s3('a')], { can: ['workflow.view'] });
    const storagePlace = { container: 'results' };
    prisma.workflow.findMany = jest
      .fn()
      .mockResolvedValue([{ id: 'w1', name: 'Totals', storagePlace }]);
    prisma.workflowRun.findMany = jest.fn().mockResolvedValue([
      { workflow: { id: 'w1', name: 'Totals' }, storagePlace },
      { workflow: { id: 'w2', name: 'Moved' }, storagePlace },
    ]);
    expect((await service.ofSource('a')).workflows).toEqual([
      { id: 'w1', name: 'Totals', container: 'results', now: true },
      { id: 'w2', name: 'Moved', container: 'results', now: false },
    ]);
    const other = setup([s3('a')], { can: ['source.view'] });
    other.prisma.workflow.findMany = prisma.workflow.findMany;
    expect((await other.service.ofSource('a')).workflows).toEqual([]);
  });

  it('switches it on for workflows, and writes that down', async () => {
    const { service, audit } = setup([s3('a')], { can: ['source.manage'] });
    expect((await service.setWorkflowStorage('a', true)).workflowStorage).toBe(
      true,
    );
    expect(audit.describe).toHaveBeenCalledWith('a', {
      entityName: 'Lake a',
      changes: [{ field: 'workflowStorage', from: 'false', to: 'true' }],
    });
  });
});

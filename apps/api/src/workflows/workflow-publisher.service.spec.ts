import { runPrefix, WorkflowPublisher } from './workflow-publisher.service';

const file = (name: string, columns = ['id']) => ({
  name,
  key: `k/${name}`,
  bytes: 10,
  rowCount: 2,
  columns: columns.map((column) => ({ name: column, type: 'BIGINT' })),
});

const run = (over: Record<string, unknown> = {}) =>
  ({
    id: 'run',
    workflowId: 'wf',
    storagePlaceId: null,
    status: 'CHECKING',
    runAs: 'user:ann',
    snapshot: {
      inputs: [
        { name: 'orders', assetId: 'a-orders' },
        { name: 'unread', assetId: 'a-unread' },
      ],
      outputs: [{ name: 'totals', description: 'One per day' }],
    },
    reads: [
      {
        queryRunId: 'q',
        rules: [{ assetId: 'a-orders', columns: ['ID'], masks: [], rows: '' }],
      },
    ],
    outputs: [file('totals')],
    workflow: { id: 'wf', sourceId: 'src', ownerSub: 'ann' },
    ...over,
  }) as never;

function setup({ checking = 1, owned = 1, assets = ['totals'] } = {}) {
  const prisma = {
    asset: {
      findMany: jest.fn().mockResolvedValue(
        assets.map((name) => ({
          id: `a-${name}`,
          metadata: { object_key: name },
        })),
      ),
    },
    workflowRun: {
      updateMany: jest.fn().mockResolvedValue({ count: checking }),
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    workflow: { updateMany: jest.fn().mockResolvedValue({ count: owned }) },
    edge: { deleteMany: jest.fn(), createMany: jest.fn() },
    assetGovernance: { createMany: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn((work: unknown): unknown =>
      typeof work === 'function' ? work(prisma) : Promise.all(work as []),
    ),
  };
  const cls = { get: () => 'ns' };
  const catalog = {
    invalidate: jest.fn(),
    classificationsOf: jest
      .fn()
      .mockResolvedValue(
        new Map([['a-totals', new Map([['id', 'INTERNAL']])]]),
      ),
  };
  const store = {
    deletePrefix: jest.fn().mockResolvedValue(undefined),
    show: jest.fn().mockResolvedValue(undefined),
  };
  const products = { fillWaitingPorts: jest.fn().mockResolvedValue(undefined) };
  const publisher = new WorkflowPublisher(
    prisma as never,
    cls as never,
    catalog as never,
    store as never,
    products as never,
  );
  return { publisher, prisma, catalog, store, cls, products };
}

describe('WorkflowPublisher', () => {
  it('stays published when the Data Products behind it cannot be filled', async () => {
    const { publisher, products } = setup();
    products.fillWaitingPorts.mockRejectedValue(new Error('busy'));
    await expect(publisher.publish(run())).resolves.toBeNull();
  });

  it('shows readers the run with the classes its check found', async () => {
    const { publisher, prisma, catalog, products } = setup();
    await expect(publisher.publish(run())).resolves.toBeNull();
    expect(prisma.workflowRun.updateMany).toHaveBeenCalledWith({
      where: { id: 'run', status: 'CHECKING' },
      data: expect.objectContaining({
        status: 'SUCCESS',
        outputs: [{ ...file('totals'), classes: { id: 'INTERNAL' } }],
      }),
    });
    expect(products.fillWaitingPorts).toHaveBeenCalledWith('wf');
    expect(prisma.workflow.updateMany).toHaveBeenCalledWith({
      where: { id: 'wf', ownerSub: 'ann' },
      data: { publishedRunId: 'run' },
    });
    // Before, for the assets the check just made; after, for the readers.
    expect(catalog.invalidate).toHaveBeenCalledTimes(2);
  });

  it('publishes nothing the check did not see', async () => {
    const { publisher, prisma } = setup({ assets: [] });
    await expect(publisher.publish(run())).resolves.toMatchObject({
      code: 'check_failed',
      message: expect.stringContaining('totals'),
    });
    expect(prisma.workflow.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    ['it was cancelled meanwhile', { checking: 0 }],
    ['somebody else took the workflow over', { owned: 0 }],
  ])('leaves no trace when %s', async (_why, state) => {
    const { publisher, prisma } = setup(state);
    await expect(publisher.publish(run())).resolves.toBeNull();
    expect(prisma.edge.createMany).not.toHaveBeenCalled();
    expect(prisma.assetGovernance.createMany).not.toHaveBeenCalled();
    expect(prisma.workflowRun.deleteMany).not.toHaveBeenCalled();
  });

  it('publishes for nobody when it did not run as a person', async () => {
    const { publisher, prisma } = setup();
    await publisher.publish(run({ runAs: 'system:scheduler' }));
    expect(prisma.workflow.updateMany).not.toHaveBeenCalled();
  });

  it('draws lineage from what was read, by column where names agree', async () => {
    const { publisher, prisma } = setup();
    await publisher.publish(run({ outputs: [file('totals', ['id', 'sum'])] }));
    // `unread` is declared, but the code never read it.
    expect(prisma.edge.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          fromId: 'a-orders',
          toId: 'a-totals',
          granularity: 'FIELD',
          fieldMappings: [
            { downstream: 'id', upstreams: ['ID'], type: 'IDENTITY' },
          ],
        }),
      ],
      skipDuplicates: true,
    });
    expect(prisma.edge.deleteMany).toHaveBeenCalledWith({
      where: { assertedBySourceId: 'src', viaType: 'workflow' },
    });
  });

  it('keeps to the table when no column has the same name', async () => {
    const { publisher, prisma } = setup();
    await publisher.publish(run({ outputs: [file('totals', ['sum'])] }));
    const [{ data }] = prisma.edge.createMany.mock.calls[0];
    expect(data).toEqual([
      expect.objectContaining({ granularity: 'DATASET', confidence: 1 }),
    ]);
    expect(data[0]).not.toHaveProperty('fieldMappings');
  });

  it('describes an output, without replacing what somebody wrote', async () => {
    const { publisher, prisma } = setup({ assets: ['totals', 'plain'] });
    await publisher.publish(
      run({
        outputs: [file('totals'), file('plain')],
        snapshot: {
          inputs: [],
          outputs: [
            { name: 'totals', description: 'One per day' },
            { name: 'plain' },
          ],
        },
      }),
    );
    expect(prisma.assetGovernance.createMany).toHaveBeenCalledWith({
      data: [
        {
          assetId: 'a-totals',
          description: 'One per day',
          updatedBy: 'user:ann',
        },
      ],
      skipDuplicates: true,
    });
  });

  it('removes old files and old runs once, and asks again for a file that stays', async () => {
    const { publisher, prisma, store, cls } = setup();
    const long = new Date('2026-01-01T00:00:00Z');
    const old = (id: string, storagePlaceId: string | null = null) => ({
      id,
      workflowId: 'wf',
      storagePlaceId,
    });
    prisma.workflowRun.findMany
      .mockResolvedValueOnce([
        old('run'),
        old('last', 'p1'),
        old('before'),
        old('old-1'),
        old('old-2', 'p1'),
      ])
      .mockResolvedValueOnce([{ createdAt: long }]);
    store.deletePrefix.mockRejectedValueOnce(new Error('storage is down'));
    await expect(publisher.publish(run())).resolves.toBeNull();

    const [files, rows] = prisma.workflowRun.findMany.mock.calls.map(
      ([query]) => query,
    );
    // The latest three stay for queries still reading them.
    expect(files).toMatchObject({
      where: {
        workflowId: 'wf',
        publishedAt: { not: null },
        filesDeletedAt: null,
      },
    });
    expect(store.deletePrefix.mock.calls).toEqual([
      [runPrefix(cls as never, old('old-1'))],
      [runPrefix(cls as never, old('old-2', 'p1'))],
    ]);
    expect(rows).toMatchObject({
      where: { kind: 'RUN', finishedAt: { not: null } },
      skip: 100,
    });
    // A published run is named by what was made from it, so it stays.
    expect(prisma.workflowRun.deleteMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        workflowId: 'wf',
        kind: 'RUN',
        createdAt: { lte: long },
        publishedAt: null,
        // Until then the run is what says where its files are.
        copiesDeletedAt: { not: null },
      }),
    });
    expect(prisma.workflowRun.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['old-2'] } },
      data: { filesDeletedAt: expect.any(Date), storagePlaceId: null },
    });
    // What its cells printed goes; that it ran and was published stays.
    expect(prisma.workflowRun.updateMany).toHaveBeenLastCalledWith({
      where: expect.objectContaining({ createdAt: { lte: long } }),
      data: { result: expect.anything() },
    });
  });
});

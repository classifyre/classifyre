import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { WorkflowsService } from './workflows.service';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'w-1',
  name: 'Totals',
  description: null,
  ownerSub: 'ann',
  sourceId: 's-1',
  revision: 3,
  cells: [{ id: 'main', type: 'code', source: 'print(1)' }],
  inputs: [],
  outputs: [{ name: 'totals' }],
  packages: [],
  variables: {},
  secrets: { TOKEN: 'enc:old' },
  scheduleEnabled: false,
  scheduleCron: null,
  scheduleTimezone: null,
  scheduleSetAt: null,
  publishedRunId: 'r-1',
  createdAt: new Date('2026-12-23T10:00:00Z'),
  updatedAt: new Date('2026-12-23T10:00:00Z'),
  ...over,
});

const runRow = (over: Record<string, unknown> = {}) => ({
  id: 'r-1',
  workflowId: 'w-1',
  kind: 'RUN',
  status: 'ERROR',
  revision: 3,
  runAs: 'user:ann',
  triggeredBy: 'user:ann',
  outputs: [],
  error: { code: 'ValueError', message: 'bad value: ann@example.com' },
  result: { cells: [{ outputs: [{ text: 'a row' }] }] },
  runnerId: null,
  createdAt: new Date('2026-12-23T10:00:00Z'),
  ...over,
});

function setup(caller = 'ann', workflow = row()) {
  const saved = { count: 1 };
  const prisma = {
    workflow: {
      findUnique: jest.fn(() => Promise.resolve(workflow)),
      findMany: jest.fn(() => Promise.resolve([workflow])),
      create: jest.fn(({ data }) => {
        Object.assign(workflow, data);
        return Promise.resolve(workflow);
      }),
      updateMany: jest.fn(() => Promise.resolve(saved)),
    },
    workflowRun: {
      findUnique: jest.fn(() => Promise.resolve({ ...runRow(), workflow })),
      findFirst: jest.fn(() => Promise.resolve(null)),
      findMany: jest.fn(() => Promise.resolve([runRow()])),
    },
    workflowVersion: {
      create: jest.fn(() => Promise.resolve({})),
      findMany: jest.fn((): Promise<unknown[]> => Promise.resolve([])),
      findFirst: jest.fn(() => Promise.resolve(null)),
      updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
    },
    source: {
      create: jest.fn(() => Promise.resolve({ id: 's-1' })),
      update: jest.fn(() => Promise.resolve({})),
    },
    governanceRole: {
      create: jest.fn(() => Promise.resolve({})),
      updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
      deleteMany: jest.fn(() => Promise.resolve({ count: 1 })),
    },
    dataProductOutputPort: {
      findMany: jest.fn((): Promise<unknown[]> => Promise.resolve([])),
    },
    $transaction: jest.fn((work: (tx: unknown) => unknown): unknown =>
      work(prisma),
    ),
  };
  const runs = {
    start: jest.fn(() => Promise.resolve(runRow({ status: 'PENDING' }))),
    cancel: jest.fn(() => Promise.resolve()),
    cancelAll: jest.fn(() => Promise.resolve()),
    deleteFiles: jest.fn(() => Promise.resolve()),
  };
  const sources = { removeSource: jest.fn(() => Promise.resolve()) };
  const notifications = {
    notify: jest.fn(() => Promise.resolve()),
    followOwn: jest.fn(() => Promise.resolve()),
  };
  const worker = { startTicking: jest.fn(() => Promise.resolve()) };
  const audit = { describe: jest.fn() };
  const engines = {
    find: jest.fn(() => Promise.resolve(null)),
    isUsable: jest.fn((id: string) => Promise.resolve(id === 'spark-open')),
    assertUsable: jest.fn((id: string) =>
      id === 'spark-open'
        ? Promise.resolve()
        : Promise.reject(new Error('no query access')),
    ),
  };
  const storage = {
    find: jest.fn(() => Promise.resolve(null)),
    isUsable: jest.fn((id: string) => Promise.resolve(id === 'p-open')),
    assertUsable: jest.fn((id: string) =>
      id === 'p-open'
        ? Promise.resolve()
        : Promise.reject(new Error('cannot keep files')),
    ),
  };
  const capabilities = new Set(['data_product.view']);
  const service = new WorkflowsService(
    prisma as never,
    {
      callerSub: () => caller,
      callerSubOrThrow: () => caller,
      callerRef: () => `user:${caller}@mcp:t-1`,
    } as never,
    runs as never,
    {
      requestPrincipal: () => Promise.resolve({ capabilities }),
      catalog: () => Promise.resolve({ sources: [] }),
      invalidate: jest.fn(),
    } as never,
    {
      resolve: (refs: string[]) =>
        Promise.resolve(refs.map((ref) => ({ ref, displayName: ref }))),
    } as never,
    { encryptString: (value: string) => `enc:${value}` } as never,
    sources as never,
    { canKeep: (place: string | null) => place !== null } as never,
    notifications as never,
    worker as never,
    audit as never,
    engines as never,
    storage as never,
  );
  const kept = () =>
    (prisma.workflowVersion.create.mock.calls as unknown[][]).map(
      ([call]) => (call as { data: Record<string, unknown> }).data,
    );
  const update = () =>
    (prisma.workflow.updateMany.mock.calls as unknown[][])[0][0] as {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    };
  return {
    service,
    engines,
    storage,
    prisma,
    runs,
    sources,
    notifications,
    worker,
    saved,
    update,
    audit,
    kept,
    capabilities,
  };
}

const productPort = (output: string | null) => ({
  portName: 'main',
  workflowId: output ? 'w-1' : null,
  workflowOutput: output,
  backingAssetId: null,
  publishAs: 'user:ann',
  dataProduct: {
    id: 'dp-1',
    name: 'Sales',
    slug: 'sales',
    lifecycleStatus: 'draft',
  },
});

describe('WorkflowsService', () => {
  it('makes whoever creates a workflow the owner of its results', async () => {
    const { service, prisma, worker } = setup();
    const created = await service.create({ name: ' Totals ' });
    expect(created).toMatchObject({ name: 'Totals', mine: true });
    expect(prisma.governanceRole.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        scopeType: 'SOURCE',
        scopeId: 's-1',
        role: 'OWNER',
        principalRef: 'user:ann',
      }),
    });
    expect(worker.startTicking).toHaveBeenCalled();
  });

  it('lets only the owner change, run, stop or delete it (rule 2)', async () => {
    const { service, prisma, runs, sources } = setup('ben');
    for (const attempt of [
      () => service.update('w-1', { revision: 3 }),
      () => service.start('w-1', { kind: 'RUN' }),
      () => service.cancel('r-1'),
      () => service.remove('w-1'),
    ]) {
      await expect(attempt()).rejects.toThrow(ForbiddenException);
    }
    expect(prisma.workflow.updateMany).not.toHaveBeenCalled();
    expect(runs.start).not.toHaveBeenCalled();
    expect(sources.removeSource).not.toHaveBeenCalled();
  });

  it('runs an unsaved draft only into storage its owner may use', async () => {
    const { service, storage, runs } = setup();
    const start = (storagePlaceId: string) =>
      service.start('w-1', {
        kind: 'CELL',
        draft: { storagePlaceId },
      } as never);
    await expect(start('p-closed')).rejects.toThrow('cannot keep files');
    expect(runs.start).not.toHaveBeenCalled();
    await start('p-open');
    expect(storage.assertUsable).toHaveBeenLastCalledWith(
      'p-open',
      'workflows',
    );
    expect(runs.start).toHaveBeenCalledTimes(1);
  });

  it('shows the values of a run to the person it ran as, and nobody else', async () => {
    const own = await setup('ann').service.getRun('r-1');
    expect(own.result).not.toBeNull();
    expect(own.error?.message).toContain('ann@example.com');

    const other = await setup('ben').service.getRun('r-1');
    expect(other.result).toBeNull();
    expect(other.error).toEqual({
      code: 'ValueError',
      message: 'Its owner sees the details.',
    });
    const [listed] = await setup('ben').service.list();
    expect(JSON.stringify(listed)).not.toContain('ann@example.com');
  });

  describe('update', () => {
    it('changes the revision the page had, or nothing', async () => {
      const { service, saved, update } = setup();
      await service.update('w-1', { revision: 3, name: 'Sums' });
      expect(update().where).toEqual({
        id: 'w-1',
        revision: 3,
        ownerSub: 'ann',
      });
      saved.count = 0;
      await expect(service.update('w-1', { revision: 2 })).rejects.toThrow(
        ConflictException,
      );
    });

    it('keeps, adds and removes secrets, and never sends one back', async () => {
      const { service, update } = setup(
        'ann',
        row({ secrets: { TOKEN: 'enc:old', GONE: 'enc:gone' } }),
      );
      const detail = await service.update('w-1', {
        revision: 3,
        secrets: { KEY: 'new', GONE: null },
      });
      expect(update().data.secrets).toEqual({
        TOKEN: 'enc:old',
        KEY: 'enc:new',
      });
      expect(JSON.stringify(detail)).not.toContain('enc:');
    });

    it('refuses a name that is a variable and a secret', async () => {
      await expect(
        setup().service.update('w-1', {
          revision: 3,
          variables: { TOKEN: 'x' },
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('starts a changed schedule anew, and leaves the same one alone', async () => {
      const planned = row({
        scheduleEnabled: true,
        scheduleCron: '0 6 * * *',
        scheduleTimezone: 'UTC',
      });
      const same = setup('ann', planned);
      await same.service.update('w-1', {
        revision: 3,
        name: 'Sums',
        scheduleEnabled: true,
        scheduleCron: '0 6 * * *',
        scheduleTimezone: 'UTC',
      });
      expect(same.update().data).not.toHaveProperty('scheduleSetAt');

      const other = setup('ann', planned);
      await other.service.update('w-1', {
        revision: 3,
        scheduleCron: '0 7 * * *',
      });
      expect(other.update().data).toMatchObject({
        scheduleCron: '0 7 * * *',
        scheduleSetAt: expect.any(Date),
      });

      await expect(
        setup().service.update('w-1', {
          revision: 3,
          scheduleTimezone: 'Mars/Base',
        }),
      ).rejects.toThrow('not a time zone');
    });
  });

  describe('versions', () => {
    it('keeps what was saved, by whom, through what and why', async () => {
      const { service, kept, audit } = setup();
      await service.update('w-1', {
        revision: 3,
        note: ' Print two ',
        cells: [
          { id: 'main', type: 'code', source: 'print(2)' },
          { id: 'more', type: 'code', source: 'print(3)' },
        ],
      });
      expect(kept()).toEqual([
        expect.objectContaining({
          workflowId: 'w-1',
          revision: 4,
          actor: 'user:ann@mcp:t-1',
          note: 'Print two',
          restoredFrom: null,
          changes: [
            { what: 'cell', change: 'changed', name: 'main' },
            { what: 'cell', change: 'added', name: 'more' },
          ],
        }),
      ]);
      expect(audit.describe).toHaveBeenCalledWith('w-1', {
        entityName: 'Totals',
        changes: expect.arrayContaining([
          { field: 'version', from: '3', to: '4' },
          { field: 'changed', to: 'cell main changed, cell more added' },
          { field: 'note', to: 'Print two' },
        ]),
      });
    });

    it('makes no version when nothing changed, and still refuses an old revision', async () => {
      const { service, prisma, kept, saved } = setup();
      await service.update('w-1', { revision: 3, name: 'Totals' });
      expect(prisma.workflow.updateMany).not.toHaveBeenCalled();
      expect(kept()).toEqual([]);

      saved.count = 0;
      await expect(
        service.update('w-1', { revision: 2, name: 'Totals' }),
      ).rejects.toThrow(ConflictException);
      expect(kept()).toEqual([]);
    });

    it('names a secret, and never keeps its value', async () => {
      const { service, kept } = setup();
      await service.update('w-1', {
        revision: 3,
        secrets: { TOKEN: 'sesame', KEY: 'open' },
      });
      const [version] = kept();
      expect(version.changes).toEqual([
        { what: 'secret', change: 'added', name: 'KEY' },
        { what: 'secret', change: 'changed', name: 'TOKEN' },
      ]);
      expect(JSON.stringify(version)).not.toMatch(/enc:|sesame|open/);
    });

    it('puts an earlier version back as a new one, without its schedule or secrets', async () => {
      const { service, prisma, kept, update } = setup();
      const snapshot = {
        name: 'Totals',
        description: null,
        cells: [{ id: 'main', type: 'code', source: 'print(0)' }],
        inputs: [],
        outputs: [{ name: 'totals' }],
        packages: [],
        variables: {},
        secretNames: ['OLD'],
        schedule: { cron: '0 6 * * *', timezone: 'UTC' },
      };
      prisma.workflowVersion.findMany.mockResolvedValue([
        { revision: 1, changes: [], snapshot },
      ]);
      await service.restore('w-1', 1, { revision: 3 });
      expect(update().data).toMatchObject({ cells: snapshot.cells });
      expect(update().data).not.toHaveProperty('secrets');
      expect(update().data).not.toHaveProperty('scheduleEnabled');
      expect(kept()[0]).toMatchObject({ revision: 4, restoredFrom: 1 });

      await expect(service.restore('w-1', 2, { revision: 3 })).rejects.toThrow(
        'no such version',
      );
    });

    it('puts variables back for a person, and leaves them for an agent', async () => {
      const snapshot = {
        name: 'Totals',
        description: null,
        cells: [{ id: 'main', type: 'code', source: 'print(0)' }],
        inputs: [],
        outputs: [{ name: 'totals' }],
        packages: [],
        // TOKEN is a secret by now.
        variables: { REGION: 'EU', TOKEN: 'was one' },
        secretNames: [],
        schedule: null,
      };
      const restoring = (variables: object) => {
        const all = setup('ann', row({ variables: { REGION: 'US' } }));
        all.prisma.workflowVersion.findMany.mockResolvedValue([
          { revision: 1, changes: [], snapshot: { ...snapshot, variables } },
        ]);
        return all;
      };
      const person = restoring({ REGION: 'EU' });
      await person.service.restore('w-1', 1, { revision: 3 });
      expect(person.update().data.variables).toEqual({ REGION: 'EU' });

      const agent = restoring(snapshot.variables);
      await agent.service.restore(
        'w-1',
        1,
        { revision: 3 },
        { keepSettings: true },
      );
      expect(agent.update().data.variables).toEqual({ REGION: 'US' });
      expect(agent.kept()[0].changes).toEqual([
        { what: 'cell', change: 'changed', name: 'main' },
      ]);
    });

    it('checks a new place to run, and not one it already had', async () => {
      const { service, update, kept } = setup();
      await expect(
        service.update('w-1', { revision: 3, engineSourceId: 'spark-closed' }),
      ).rejects.toThrow('no query access');
      await service.update('w-1', {
        revision: 3,
        engineSourceId: 'spark-open',
      });
      expect(update().data).toMatchObject({ engineSourceId: 'spark-open' });
      expect(kept()[0].changes).toEqual([
        { what: 'engine', change: 'changed' },
      ]);

      const had = setup('ann', row({ engineSourceId: 'spark-closed' }));
      await had.service.update('w-1', { revision: 3, name: 'Other' });
      expect(had.engines.assertUsable).not.toHaveBeenCalled();
      expect(had.update().data.engineSourceId).toBe('spark-closed');
    });

    it('restores where it ran only while its owner may use that', async () => {
      const restoring = (engineSourceId?: string) => {
        const all = setup('ann', row({ engineSourceId: null }));
        all.prisma.workflowVersion.findMany.mockResolvedValue([
          {
            revision: 1,
            changes: [],
            snapshot: {
              name: 'Totals',
              description: null,
              cells: [{ id: 'main', type: 'code', source: 'print(0)' }],
              inputs: [],
              outputs: [{ name: 'totals' }],
              packages: [],
              variables: {},
              secretNames: [],
              schedule: null,
              ...(engineSourceId ? { engineSourceId } : {}),
            },
          },
        ]);
        return all;
      };
      for (const [then, now] of [
        ['spark-open', 'spark-open'],
        ['spark-closed', null],
        // From before the choice existed.
        [undefined, null],
      ] as const) {
        const { service, update } = restoring(then);
        await service.restore('w-1', 1, { revision: 3 });
        expect(update().data.engineSourceId).toBe(now);
      }
      const agent = restoring('spark-open');
      await agent.service.restore(
        'w-1',
        1,
        { revision: 3 },
        { keepSettings: true },
      );
      expect(agent.update().data.engineSourceId).toBeNull();
    });

    it('checks new storage for its results, and keeps what it had', async () => {
      const { service, update, kept } = setup();
      await expect(
        service.update('w-1', { revision: 3, storagePlaceId: 'p-closed' }),
      ).rejects.toThrow('cannot keep files');
      await service.update('w-1', { revision: 3, storagePlaceId: 'p-open' });
      expect(update().data).toMatchObject({ storagePlaceId: 'p-open' });
      expect(kept()[0].changes).toEqual([
        { what: 'storage', change: 'changed' },
      ]);

      const had = setup('ann', row({ storagePlaceId: 'p-closed' }));
      await had.service.update('w-1', { revision: 3, name: 'Other' });
      expect(had.storage.assertUsable).not.toHaveBeenCalled();
      expect(had.update().data.storagePlaceId).toBe('p-closed');
    });

    it.each([
      ['p-open', 'p-open'],
      ['p-closed', 'p-now'],
      // From before storage was chosen: the choice made since stays.
      [null, 'p-now'],
    ])('restores storage %s as %s', async (then, now) => {
      const { service, update, prisma } = setup(
        'ann',
        row({ storagePlaceId: 'p-now' }),
      );
      prisma.workflowVersion.findMany.mockResolvedValue([
        {
          revision: 1,
          changes: [],
          snapshot: {
            name: 'Totals',
            description: null,
            cells: [{ id: 'main', type: 'code', source: 'print(0)' }],
            inputs: [],
            outputs: [{ name: 'totals' }],
            packages: [],
            variables: {},
            secretNames: [],
            schedule: null,
            storagePlaceId: then,
          },
        },
      ]);
      await service.restore('w-1', 1, { revision: 3 });
      expect(update().data.storagePlaceId).toBe(now);
    });

    it('saves a new time for a schedule that is off', async () => {
      const off = {
        scheduleEnabled: false,
        scheduleCron: '0 6 * * *',
        scheduleTimezone: 'UTC',
      };
      const { service, update, kept } = setup('ann', row(off));
      await service.update('w-1', { revision: 3, scheduleCron: '0 7 * * *' });
      expect(update().data).toMatchObject({ scheduleCron: '0 7 * * *' });
      expect(kept()[0].changes).toEqual([
        { what: 'schedule', change: 'changed' },
      ]);

      // Off as before, with nothing planned: that is no change.
      const never = setup();
      await never.service.update('w-1', {
        revision: 3,
        ...off,
        scheduleCron: null,
      });
      expect(never.kept()).toEqual([]);

      const turnedOff = setup('ann', row({ ...off, scheduleEnabled: true }));
      await turnedOff.service.update('w-1', {
        revision: 3,
        scheduleEnabled: false,
      });
      expect(turnedOff.kept()[0].changes).toEqual([
        { what: 'schedule', change: 'removed' },
      ]);
    });

    it('lets only the owner restore, annotate or let agents in', async () => {
      const { service, prisma } = setup('ben');
      for (const attempt of [
        () => service.restore('w-1', 1, { revision: 3 }),
        () => service.annotate('w-1', 1, 'x'),
        () => service.setAgentAccess('w-1', true),
      ]) {
        await expect(attempt()).rejects.toThrow(ForbiddenException);
      }
      expect(prisma.workflow.updateMany).not.toHaveBeenCalled();
      expect(prisma.workflowVersion.updateMany).not.toHaveBeenCalled();
    });
  });

  it('ends what the former owner’s rights gave when it is taken over', async () => {
    const { service, prisma, runs, notifications, update } = setup('ben');
    await service.takeOver('w-1');
    expect(update()).toMatchObject({
      where: { id: 'w-1', ownerSub: 'ann' },
      data: {
        ownerSub: 'ben',
        secrets: {},
        scheduleEnabled: false,
        publishedRunId: null,
        agentAccess: false,
      },
    });
    expect(prisma.governanceRole.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ principalRef: 'user:ann' }),
      data: { dateOut: expect.any(Date) },
    });
    expect(runs.cancelAll).toHaveBeenCalledWith('w-1');
    expect(notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'workflow.taken_over',
        to: [{ ref: 'user:ann', reason: 'named' }],
        actorRef: 'user:ben',
      }),
    );
  });

  it('changes nothing when somebody else was faster to take it over', async () => {
    const { service, saved, runs } = setup('ben');
    saved.count = 0;
    await expect(service.takeOver('w-1')).rejects.toThrow(ConflictException);
    expect(runs.cancelAll).not.toHaveBeenCalled();
  });

  it('stays while a Data Product in use is built on it', async () => {
    const { service, prisma, runs, sources } = setup();
    prisma.dataProductOutputPort.findMany.mockResolvedValueOnce([
      productPort('orders'),
      productPort(null),
    ]);
    await expect(service.remove('w-1')).rejects.toThrow(
      'Data Product "Sales" is built on this workflow',
    );
    expect(sources.removeSource).not.toHaveBeenCalled();
    expect(prisma.dataProductOutputPort.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dataProduct: { lifecycleStatus: { not: 'retired' } },
        }),
      }),
    );

    await service.remove('w-1');
    expect(runs.deleteFiles).toHaveBeenCalledWith('w-1');
    expect(sources.removeSource).toHaveBeenCalledWith({ id: 's-1' });
  });

  describe('an output a Data Product shares', () => {
    const shared = [{ name: 'orders' }, { name: 'spare' }];
    const ready = () => {
      const world = setup('ann', row({ outputs: shared }));
      world.prisma.dataProductOutputPort.findMany.mockResolvedValue([
        productPort('orders'),
      ]);
      return world;
    };

    it('is neither renamed nor removed', async () => {
      const { service, prisma } = ready();
      for (const outputs of [[{ name: 'sales' }, { name: 'spare' }], []]) {
        await expect(
          service.update('w-1', { revision: 3, outputs }),
        ).rejects.toThrow('Data Product "Sales" shares "orders"');
      }
      // Refused inside the transaction that saves, so nothing of it stays.
      expect(prisma.workflowVersion.create).not.toHaveBeenCalled();
    });

    it('does not hold the others', async () => {
      const { service, prisma } = ready();
      await service.update('w-1', { revision: 3, outputs: [shared[0]] });
      expect(prisma.workflow.updateMany).toHaveBeenCalled();
    });

    it('is listed with its product', async () => {
      const { service } = ready();
      expect((await service.get('w-1')).dataProducts).toEqual([
        expect.objectContaining({
          name: 'Sales',
          output: 'orders',
          published: false,
          publishOnFirstRun: true,
        }),
      ]);
    });

    it('names the one product the workflow builds, to who may see it', async () => {
      const { service, capabilities } = ready();
      expect((await service.get('w-1')).builds).toEqual({
        id: 'dp-1',
        name: 'Sales',
      });
      // Taken all the same, for somebody who may not know by what.
      capabilities.clear();
      expect((await service.get('w-1')).builds).toEqual({
        id: 'dp-1',
        name: null,
      });
    });

    it('leaves a workflow no product shares free', async () => {
      expect((await setup().service.get('w-1')).builds).toBeNull();
    });
  });
});

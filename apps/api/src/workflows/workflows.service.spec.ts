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
    source: {
      create: jest.fn(() => Promise.resolve({ id: 's-1' })),
      update: jest.fn(() => Promise.resolve({})),
    },
    governanceRole: {
      create: jest.fn(() => Promise.resolve({})),
      updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
      deleteMany: jest.fn(() => Promise.resolve({ count: 1 })),
    },
    dataProductInputPort: {
      findMany: jest.fn((): Promise<{ id: string }[]> => Promise.resolve([])),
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
  const notifications = { createFor: jest.fn(() => Promise.resolve()) };
  const worker = { startTicking: jest.fn(() => Promise.resolve()) };
  const service = new WorkflowsService(
    prisma as never,
    { callerSub: () => caller, callerSubOrThrow: () => caller } as never,
    runs as never,
    {
      requestPrincipal: () => Promise.resolve({}),
      catalog: () => Promise.resolve({ sources: [] }),
      invalidate: jest.fn(),
    } as never,
    {
      resolve: (refs: string[]) =>
        Promise.resolve(refs.map((ref) => ({ ref, displayName: ref }))),
    } as never,
    { encryptString: (value: string) => `enc:${value}` } as never,
    sources as never,
    { enabled: true } as never,
    notifications as never,
    worker as never,
  );
  const update = () =>
    (prisma.workflow.updateMany.mock.calls as unknown[][])[0][0] as {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    };
  return {
    service,
    prisma,
    runs,
    sources,
    notifications,
    worker,
    saved,
    update,
  };
}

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
      },
    });
    expect(prisma.governanceRole.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ principalRef: 'user:ann' }),
      data: { dateOut: expect.any(Date) },
    });
    expect(runs.cancelAll).toHaveBeenCalledWith('w-1');
    expect(notifications.createFor).toHaveBeenCalledWith(expect.anything(), {
      personRefs: ['user:ann'],
    });
  });

  it('changes nothing when somebody else was faster to take it over', async () => {
    const { service, saved, runs } = setup('ben');
    saved.count = 0;
    await expect(service.takeOver('w-1')).rejects.toThrow(ConflictException);
    expect(runs.cancelAll).not.toHaveBeenCalled();
  });

  it('stays while a Data Product in use is built on it', async () => {
    const { service, prisma, runs, sources } = setup();
    prisma.dataProductInputPort.findMany.mockResolvedValueOnce([{ id: 'p' }]);
    await expect(service.remove('w-1')).rejects.toThrow(ConflictException);
    expect(sources.removeSource).not.toHaveBeenCalled();
    expect(prisma.dataProductInputPort.findMany).toHaveBeenCalledWith(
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
});

import { NotificationWorker } from './notification.worker';

function build({
  email = true,
  fannedOutAt = null as Date | null,
  claimed = true,
  waiting = 0,
} = {}) {
  const notification = {
    id: 'n1',
    kind: 'asset_quality',
    subjectType: 'asset',
    subjectId: 'a1',
    audience: { to: [{ ref: 'group:g', reason: 'reader' }], except: null },
    fannedOutAt,
    source: null,
  };
  let stored: any[] = [];
  const prisma: any = {
    $transaction: jest.fn((work: (tx: unknown) => Promise<unknown>) =>
      work(prisma),
    ),
    $executeRaw: jest.fn().mockResolvedValue(0),
    domainEvent: { count: jest.fn().mockResolvedValue(waiting) },
    notification: {
      count: jest.fn().mockResolvedValue(0),
      findUnique: jest.fn().mockResolvedValue(notification),
      findUniqueOrThrow: jest.fn(() =>
        Promise.resolve({ ...notification, recipients: stored }),
      ),
      updateMany: jest.fn().mockResolvedValue({ count: claimed ? 1 : 0 }),
      findMany: jest.fn().mockResolvedValue([{ id: 'late' }]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    notificationRecipient: {
      count: jest.fn().mockResolvedValue(0),
      createMany: jest.fn(({ data }) => {
        stored = data;
        return Promise.resolve({ count: data.length });
      }),
      findMany: jest
        .fn()
        .mockResolvedValue([{ notificationId: 'n0', actorRef: 'user:x' }]),
    },
  };
  const queue = { email: jest.fn(), fanOut: jest.fn() };
  const recipients = {
    resolve: jest.fn().mockResolvedValue([
      { actorRef: 'user:ann', reason: 'reader', inApp: true, email: true },
      { actorRef: 'user:bob', reason: 'reader', inApp: true, email: false },
      { actorRef: 'user:cem', reason: 'reader', inApp: false, email: true },
    ]),
  };
  const gateway = { emitNotificationCreated: jest.fn() };
  const worker = new NotificationWorker(
    prisma,
    { get: () => 'ns-1' } as any,
    {} as any,
    queue as any,
    recipients as any,
    { toResponse: (row: { recipients: unknown[] }) => row } as any,
    { enabled: email } as any,
    gateway as any,
  );
  return { worker, prisma, queue, recipients, gateway, stored: () => stored };
}

describe('NotificationWorker', () => {
  it('gives everyone their own row, and an email of their own', async () => {
    const { worker, queue, gateway, stored } = build();
    await worker.fanOut('n1');
    expect(stored().map((r) => [r.actorRef, r.inApp, r.emailStatus])).toEqual([
      ['user:ann', true, 'pending'],
      ['user:bob', true, null],
      ['user:cem', false, 'pending'],
    ]);
    expect(queue.email.mock.calls).toEqual([
      ['n1', 'user:ann'],
      ['n1', 'user:cem'],
    ]);
    // Each socket hears of its own row only.
    expect(gateway.emitNotificationCreated.mock.calls).toEqual([
      ['user:ann', expect.objectContaining({ recipients: [stored()[0]] })],
      ['user:bob', expect.objectContaining({ recipients: [stored()[1]] })],
    ]);
  });

  it('stays in the app without a mail server', async () => {
    const { worker, queue, stored } = build({ email: false });
    await worker.fanOut('n1');
    expect(stored().map((r) => r.actorRef)).toEqual(['user:ann', 'user:bob']);
    expect(queue.email).not.toHaveBeenCalled();
  });

  it('does it once', async () => {
    const { worker, recipients } = build({ fannedOutAt: new Date() });
    await worker.fanOut('n1');
    expect(recipients.resolve).not.toHaveBeenCalled();
  });

  it('leaves it to the other worker that was asked at the same time', async () => {
    const { worker, prisma, queue, gateway } = build({ claimed: false });
    await worker.fanOut('n1');
    expect(prisma.notificationRecipient.createMany).not.toHaveBeenCalled();
    expect(queue.email).not.toHaveBeenCalled();
    expect(gateway.emitNotificationCreated).not.toHaveBeenCalled();
  });

  it('fails only the job that failed', async () => {
    const { worker } = build();
    const each = (failing: string[]) =>
      worker['each'](
        ['a', 'b'].map((id) => ({ id, data: id })) as any,
        (id: string) =>
          failing.includes(id)
            ? Promise.reject(new Error('no answer'))
            : Promise.resolve(),
      );
    expect(await each(['b'])).toEqual([
      { id: 'a', status: 'completed' },
      { id: 'b', status: 'failed', output: { message: 'Error: no answer' } },
    ]);
    await expect(each(['a', 'b'])).rejects.toThrow('no answer');
  });

  it('forgets old notifications in small steps', async () => {
    const { worker, prisma } = build();
    const full = Array.from({ length: 500 }, (_, i) => ({ id: `o${i}` }));
    prisma.notification.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(full)
      .mockResolvedValueOnce([{ id: 'last' }]);
    await worker.sweep();
    expect(
      prisma.notification.deleteMany.mock.calls.map(
        ([{ where }]: any) => where.id.in.length,
      ),
    ).toEqual([500, 1]);
  });

  it('keeps who follows a deleted source until they were told', async () => {
    const busy = build({ waiting: 1 });
    await busy.worker.sweep();
    expect(busy.prisma.$executeRaw).not.toHaveBeenCalled();
    const idle = build();
    await idle.worker.sweep();
    expect(idle.prisma.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('asks again for what was left behind', async () => {
    const { worker, queue } = build();
    await worker.sweep();
    expect(queue.fanOut).toHaveBeenCalledWith('late');
    expect(queue.email).toHaveBeenCalledWith('n0', 'user:x');
  });
});

import { CLS_PERSON } from '../identity/iam-access-policy';
import {
  NotificationEvent,
  NotificationType,
} from '../types/notification.types';
import type { NotifyInput } from './notifications.service';
import { NotificationsService } from './notifications.service';

const ADA = { actorRef: 'user:ada', groupIds: ['finance'] };

function build({
  person = ADA,
  recent = false,
}: { person?: typeof ADA | null; recent?: boolean } = {}) {
  const prisma = {
    notification: {
      create: jest.fn().mockResolvedValue({ id: 'n1' }),
      findFirst: jest.fn().mockResolvedValue(recent ? { id: 'n0' } : null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    notificationFollow: {
      findFirst: jest.fn().mockResolvedValue(null),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    notificationRecipient: { updateMany: jest.fn() },
  };
  const cls = {
    isActive: () => true,
    get: jest.fn((key: string) => (key === CLS_PERSON ? person : undefined)),
  };
  const queue = { fanOut: jest.fn().mockResolvedValue(undefined) };
  const events = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new NotificationsService(
    prisma as any,
    cls as any,
    queue as any,
    undefined,
    events as any,
  );
  return { service, prisma, queue, events };
}

const scanFailed: NotifyInput = {
  type: NotificationType.SCAN,
  event: NotificationEvent.SCAN_FAILED,
  severity: 'HIGH',
  title: 'Orders scan failed',
  message: 'm',
  sourceId: 's1',
  runnerId: 'r1',
  subject: { type: 'source', id: 's1', name: 'Orders' },
  to: [
    { ref: 'user:ann', reason: 'steward' },
    { ref: 'user:ann', reason: 'owner' },
    { ref: 'group:finance', reason: 'custodian' },
    { ref: 'mcp:t1', reason: 'owner' },
  ],
  actorRef: 'user:bob@mcp:t9',
};

describe('NotificationsService.notify', () => {
  it('writes down who is meant, each once, and asks the worker', async () => {
    const { service, prisma, queue } = build();
    await service.notify(scanFailed);
    expect(prisma.notification.create.mock.calls[0][0].data).toMatchObject({
      kind: 'source_scans',
      subjectType: 'source',
      subjectId: 's1',
      audience: {
        to: [
          { ref: 'user:ann', reason: 'owner' },
          { ref: 'group:finance', reason: 'custodian' },
        ],
        except: 'user:bob',
      },
    });
    expect(queue.fanOut).toHaveBeenCalledWith('n1');
  });

  it('tells the event log also when nobody is meant', async () => {
    const { service, prisma, events } = build();
    await service.notify({ ...scanFailed, to: [], subject: undefined });
    expect(prisma.notification.create).not.toHaveBeenCalled();
    expect(events.record).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'scan.failed',
        subject: { id: 'r1', name: null },
        data: expect.objectContaining({ sourceId: 's1' }),
      }),
    );
  });

  it('writes one for followers alone, but not of what is personal', async () => {
    const { service, prisma } = build();
    prisma.notificationFollow.findFirst.mockResolvedValue({ actorRef: 'x' });
    await service.notify({ ...scanFailed, to: [] });
    expect(prisma.notification.create).toHaveBeenCalledTimes(1);
    await service.notify({
      ...scanFailed,
      event: NotificationEvent.GOVERNANCE_ROLE_ASSIGNED,
      to: [],
    });
    expect(prisma.notification.create).toHaveBeenCalledTimes(1);
  });

  it('says the same thing once within its time', async () => {
    const { service, prisma } = build({ recent: true });
    await service.notify({ ...scanFailed, once: { key: 'k', minutes: 30 } });
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it('never fails the change it reports', async () => {
    const { service, prisma, events } = build();
    prisma.notification.create.mockRejectedValue(new Error('no database'));
    await expect(service.notify(scanFailed)).resolves.toBeUndefined();
    expect(events.record).toHaveBeenCalled();
  });

  it('ends what was asked', async () => {
    const { service, prisma } = build();
    await service.settle('data-access:1');
    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: { actionKey: 'data-access:1', resolvedAt: null },
      data: { resolvedAt: expect.any(Date) },
    });
  });
});

describe('NotificationsService reads', () => {
  it('lists only what was handed to the person, and never who else', async () => {
    const { service, prisma } = build();
    prisma.notification.findMany.mockResolvedValue([
      {
        id: 'n1',
        kind: 'access_requests',
        resolvedAt: null,
        isImportant: false,
        actionUrl: '/assets/a1',
        audience: { to: [{ ref: 'user:secret', reason: 'decider' }] },
        recipients: [{ actorRef: 'user:ada', reason: 'decider' }],
      },
    ]);
    const { notifications } = await service.findAll({ needsAction: true });
    const { where } = prisma.notification.findMany.mock.calls[0][0];
    expect(where.AND[0]).toEqual({
      recipients: {
        some: { actorRef: 'user:ada', inApp: true, dismissedAt: null },
      },
    });
    expect(where.AND[1]).toMatchObject({ resolvedAt: null });
    expect(notifications[0]).toMatchObject({
      needsAction: true,
      reason: 'decider',
    });
    expect(JSON.stringify(notifications)).not.toContain('secret');
  });

  it('answers only signed-in people, about what is theirs', async () => {
    await expect(build({ person: null }).service.findAll({})).rejects.toThrow(
      /signed-in/,
    );
    await expect(build().service.markRead('n-other')).rejects.toThrow(
      /not found/,
    );
  });
});

import type { z } from 'zod';
import { CLS_PERSON } from '../identity/iam-access-policy';
import { CLS_SLUG } from '../namespace/namespace.constants';
import { registerNotificationMcpTools } from './notifications-mcp-tools';
import { NotificationsService } from './notifications.service';

interface Tool {
  config: { inputSchema: z.ZodTypeAny; annotations: { readOnlyHint: boolean } };
  handler: (args: unknown) => Promise<{ content: { text: string }[] }>;
}

const ID = '6b0f1a4e-5f8e-4c43-9d57-0f1f4c1e2a33';
const row = {
  id: ID,
  type: 'GOVERNANCE',
  event: 'ACCESS_REQUESTED',
  kind: 'access_requests',
  severity: 'MEDIUM',
  title: 'Ben asks to read Orders',
  message: 'ERROR: password=hunter2',
  emailMessage: 'Ben asks to read Orders.',
  actionUrl: '/assets/a1?tab=governance',
  subjectType: 'asset',
  subjectId: 'a1',
  subjectName: 'Orders',
  sourceId: null,
  source: null,
  runnerId: null,
  findingId: null,
  triggeredBy: null,
  metadata: null,
  isImportant: false,
  resolvedAt: null,
  createdAt: new Date('2026-12-27T10:00:00Z'),
  updatedAt: new Date('2026-12-27T10:00:00Z'),
  recipients: [{ reason: 'decider', readAt: null, important: null }],
};

function setup(actorRef = 'user:ada') {
  const prisma = {
    notification: {
      findMany: jest.fn().mockResolvedValue([row]),
      count: jest.fn().mockResolvedValue(1),
    },
  };
  const values: Record<string, unknown> = {
    [CLS_PERSON]: { actorRef, groupIds: ['finance'] },
    [CLS_SLUG]: 'acme',
  };
  const service = new NotificationsService(
    prisma as any,
    { isActive: () => true, get: (key: string) => values[key] } as any,
    {} as any,
  );
  const tools = new Map<string, Tool>();
  registerNotificationMcpTools(
    {
      registerTool: (name: string, config: unknown, handler: unknown) =>
        tools.set(name, { config, handler } as Tool),
    },
    service,
  );
  const call = async (name: string, input: unknown) => {
    const { config, handler } = tools.get(name)!;
    const { content } = await handler(config.inputSchema.parse(input));
    return JSON.parse(content[0].text);
  };
  return { prisma, service, call };
}

describe('notification tools for agents', () => {
  const base = process.env.CLASSIFYRE_PUBLIC_URL;
  beforeAll(() => {
    process.env.CLASSIFYRE_PUBLIC_URL = 'https://data.example.com';
  });
  afterAll(() => {
    if (base === undefined) delete process.env.CLASSIFYRE_PUBLIC_URL;
    else process.env.CLASSIFYRE_PUBLIC_URL = base;
  });

  it('says what waits for the person, why, and where to act', async () => {
    const { call } = setup();
    const { needsMe, notifications } = await call('list_my_notifications', {
      show: 'needs_me',
    });
    expect(needsMe).toBe(1);
    expect(notifications).toEqual([
      {
        id: ID,
        at: '2026-12-27T10:00:00.000Z',
        kind: 'access_requests',
        title: 'Ben asks to read Orders',
        message: 'Ben asks to read Orders.',
        needsMe: true,
        read: false,
        important: false,
        why: 'You get this because you can decide it.',
        about: { type: 'asset', id: 'a1', name: 'Orders' },
        link: 'https://data.example.com/acme/assets/a1?tab=governance',
      },
    ]);
  });

  it.each(['needs_me', 'unread', 'important', 'all'])(
    'only ever reads what was handed to the person asking (%s)',
    async (show) => {
      const { call, prisma } = setup('user:eve');
      await call('list_my_notifications', { show });
      const queries = [
        ...prisma.notification.findMany.mock.calls,
        ...prisma.notification.count.mock.calls,
      ];
      expect(queries.length).toBe(4);
      for (const [query] of queries) {
        expect(query.where.AND[0]).toEqual({
          recipients: {
            some: { actorRef: 'user:eve', inApp: true, dismissedAt: null },
          },
        });
      }
    },
  );

  it('marks one as read', async () => {
    const { call, service } = setup();
    const markRead = jest
      .spyOn(service, 'markRead')
      .mockResolvedValue({ id: ID, title: 't', read: true } as never);
    expect(
      await call('mark_notification_read', { notificationId: ID }),
    ).toEqual({ id: ID, title: 't', read: true });
    expect(markRead).toHaveBeenCalledWith(ID);
  });
});

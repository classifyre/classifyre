import { ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import type { NotificationsService } from './notifications.service';

interface NotificationsMcpServer {
  registerTool(
    name: string,
    config: {
      title: string;
      description: string;
      inputSchema?: z.ZodTypeAny;
      annotations: {
        readOnlyHint: boolean;
        destructiveHint?: boolean;
        idempotentHint?: boolean;
        openWorldHint?: boolean;
      };
    },
    handler: (args: never) => Promise<unknown>,
  ): unknown;
}

const answer = (value: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
});

/**
 * A person's own notifications, for the agent they connected: what happened,
 * and what waits for them. Never anybody else's: the service only ever reads
 * those of the person who is asking.
 */
export function registerNotificationMcpTools(
  server: NotificationsMcpServer,
  notifications: NotificationsService | undefined,
): void {
  const service = () => {
    if (!notifications) {
      throw new ServiceUnavailableException('Notifications are unavailable.');
    }
    return notifications;
  };

  server.registerTool(
    'list_my_notifications',
    {
      title: 'List My Notifications',
      description:
        'What the person you act for was told in this workspace, newest first: new versions and problems of Data Products, failed scans and workflows, changes, and requests. Start with `show: "needs_me"` for what they are expected to do (an access request to decide, a table owner’s approval, an agent’s question), then `"unread"` for the rest. Each has the reason they were told, and a link to where to act. Deciding a request has its own tools, and is the person’s decision: ask them first.',
      inputSchema: z.strictObject({
        show: z
          .enum(['needs_me', 'unread', 'important', 'all'])
          .default('unread'),
        limit: z.number().int().min(1).max(50).default(20),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (input: {
      show: 'needs_me' | 'unread' | 'important' | 'all';
      limit: number;
    }) => answer(await service().listForAgent(input.show, input.limit)),
  );

  server.registerTool(
    'mark_notification_read',
    {
      title: 'Mark Notification Read',
      description:
        'Mark one notification of the person you act for as read, once they have heard about it. It stays in their list, and a request still waits for its decision.',
      inputSchema: z.strictObject({
        notificationId: z.string().uuid(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ notificationId }: { notificationId: string }) => {
      const { id, title, read } = await service().markRead(notificationId);
      return answer({ id, title, read });
    },
  );
}

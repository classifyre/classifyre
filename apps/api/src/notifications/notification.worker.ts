import { Injectable, Logger } from '@nestjs/common';
import type { Job } from 'pg-boss';
import { ClsService } from 'nestjs-cls';
import { CLS_NAMESPACE_ID } from '../namespace/namespace.constants';
import { PrismaService } from '../prisma.service';
import { PgBossService } from '../scheduler/pg-boss.service';
import { NotificationEventsGateway } from '../websocket/notification-events.gateway';
import {
  EMAIL_EXPIRES_MS,
  NotificationEmailService,
} from './email/notification-email.service';
import { readAudience } from './notification-audience.service';
import { isNotificationKind } from './notification-catalog';
import {
  NOTIFICATION_EMAIL_QUEUE,
  NOTIFICATION_FANOUT_QUEUE,
  NOTIFICATION_SWEEP_QUEUE,
  NotificationQueue,
  type EmailJob,
  type FanOutJob,
} from './notification-queue';
import { NotificationRecipientsService } from './notification-recipients.service';
import { NotificationsService } from './notifications.service';
import { SOURCE_CHANGE_EVENTS } from './source-changes.consumer';

/** How long notifications are kept. */
const KEEP_DAYS = 90;
/** Left alone this long, a notification or email was forgotten: ask again. */
const FAN_OUT_LATE_MS = 2 * 60_000;
const EMAIL_LATE_MS = 20 * 60_000;
const SWEEP_BATCH = 500;
const EMAILS_AT_ONCE = 5;

/**
 * Hands notifications to their people and sends their emails, in the worker
 * and per workspace. Every step can run twice: people are added once (primary
 * key), emails check whether they were sent.
 */
@Injectable()
export class NotificationWorker {
  private readonly logger = new Logger(NotificationWorker.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    private readonly pgBoss: PgBossService,
    private readonly queue: NotificationQueue,
    private readonly recipients: NotificationRecipientsService,
    private readonly notifications: NotificationsService,
    private readonly emails: NotificationEmailService,
    private readonly gateway: NotificationEventsGateway,
  ) {}

  /** Registers on the CURRENT namespace's pg-boss (inside its CLS context). */
  async registerForNamespace(): Promise<void> {
    await this.queue.createQueues();
    await this.pgBoss.work<FanOutJob>(
      NOTIFICATION_FANOUT_QUEUE,
      { localConcurrency: 1 },
      (jobs) => this.each(jobs, (job) => this.fanOut(job.notificationId)),
    );
    await this.pgBoss.work<EmailJob>(
      NOTIFICATION_EMAIL_QUEUE,
      { localConcurrency: 1, batchSize: EMAILS_AT_ONCE },
      (jobs) => this.each(jobs, (job) => this.emails.send(job)),
    );
    await this.pgBoss.work(
      NOTIFICATION_SWEEP_QUEUE,
      { localConcurrency: 1 },
      () => this.sweep(),
    );
    const boss = await this.pgBoss.getBossAsync();
    await boss.schedule(
      NOTIFICATION_SWEEP_QUEUE,
      '*/5 * * * *',
      {},
      { tz: 'UTC' },
    );
  }

  /**
   * What is still to do here. Cold mode asks before it puts a workspace's
   * worker to sleep, and wakes a sleeping one for it.
   */
  async waiting(): Promise<number> {
    const since = new Date(Date.now() - EMAIL_EXPIRES_MS);
    const [notifications, emails, changes] = [
      await this.prisma.notification.count({
        where: { fannedOutAt: null, createdAt: { gte: since } },
      }),
      await this.prisma.notificationRecipient.count({
        where: { emailStatus: 'pending', createdAt: { gte: since } },
      }),
      await this.prisma.domainEvent.count({
        where: {
          type: { in: SOURCE_CHANGE_EVENTS },
          dispatchedAt: null,
          occurredAt: { gte: since },
        },
      }),
    ];
    return notifications + emails + changes;
  }

  private async each<T>(
    jobs: Job<T>[],
    work: (data: T) => Promise<void>,
  ): Promise<void> {
    // Side by side, and one that fails takes no other with it: what was done
    // is not done again when the batch is retried.
    const results = await Promise.allSettled(jobs.map((job) => work(job.data)));
    const failed = results.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
  }

  async fanOut(id: string): Promise<void> {
    const notification = await this.prisma.notification.findUnique({
      where: { id },
    });
    const namespaceId = this.cls.get<string>(CLS_NAMESPACE_ID);
    if (!notification || notification.fannedOutAt || !namespaceId) return;
    const people = isNotificationKind(notification.kind)
      ? await this.recipients.resolve(
          {
            kind: notification.kind,
            subjectType: notification.subjectType,
            subjectId: notification.subjectId,
            audience: readAudience(notification.audience),
          },
          namespaceId,
        )
      : [];
    await this.prisma.$transaction([
      this.prisma.notificationRecipient.createMany({
        data: people
          // Nothing left to send: a person who only wants emails, without one.
          .filter((person) => person.inApp || this.emails.enabled)
          .map((person) => ({
            notificationId: id,
            actorRef: person.actorRef,
            reason: person.reason,
            inApp: person.inApp,
            emailStatus: person.email && this.emails.enabled ? 'pending' : null,
          })),
        skipDuplicates: true,
      }),
      this.prisma.notification.update({
        where: { id },
        data: { fannedOutAt: new Date() },
      }),
    ]);

    const rows = await this.prisma.notification.findUniqueOrThrow({
      where: { id },
      include: {
        source: { select: { id: true, name: true } },
        recipients: true,
      },
    });
    for (const own of rows.recipients) {
      if (own.inApp) {
        this.gateway.emitNotificationCreated(
          own.actorRef,
          this.notifications.toResponse({ ...rows, recipients: [own] }),
        );
      }
      if (own.emailStatus === 'pending') {
        await this.queue.email(id, own.actorRef);
      }
    }
  }

  /** Asks again for what was left behind, and forgets old notifications. */
  async sweep(): Promise<void> {
    const now = Date.now();
    const since = new Date(now - EMAIL_EXPIRES_MS);
    const waiting = await this.prisma.notification.findMany({
      where: {
        fannedOutAt: null,
        createdAt: { gte: since, lt: new Date(now - FAN_OUT_LATE_MS) },
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: SWEEP_BATCH,
    });
    for (const { id } of waiting) await this.queue.fanOut(id);

    // No lower bound: the sender ends the ones that are too old to send.
    const unsent = await this.prisma.notificationRecipient.findMany({
      where: {
        emailStatus: 'pending',
        createdAt: { lt: new Date(now - EMAIL_LATE_MS) },
      },
      select: { notificationId: true, actorRef: true },
      orderBy: { createdAt: 'asc' },
      take: SWEEP_BATCH,
    });
    for (const row of unsent) {
      await this.queue.email(row.notificationId, row.actorRef);
    }

    const { count } = await this.prisma.notification.deleteMany({
      where: { createdAt: { lt: new Date(now - KEEP_DAYS * 86_400_000) } },
    });
    if (count) this.logger.log(`Forgot ${count} old notifications.`);
  }
}

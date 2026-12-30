import { Injectable, Logger } from '@nestjs/common';
import type { Job, JobResult } from 'pg-boss';
import { ClsService } from 'nestjs-cls';
import { CLS_NAMESPACE_ID } from '../namespace/namespace.constants';
import { PrismaService } from '../prisma.service';
import { PgBossService } from '../scheduler/pg-boss.service';
import { mapLimited } from '../utils/map-limited';
import { NotificationEventsGateway } from '../websocket/notification-events.gateway';
import {
  EMAIL_EXPIRES_MS,
  EMAIL_STUCK_MS,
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
const QUEUE_AT_ONCE = 5;
/** Old notifications go in small deletes; what is left waits for the next sweep. */
const DELETE_ROUNDS = 20;

/**
 * Hands notifications to their people and sends their emails, in the worker
 * and per workspace. Every step can run twice: people are added once (primary
 * key), an email is claimed before it is sent.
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
      { localConcurrency: 1, perJobResults: true },
      (jobs) => this.each(jobs, (job) => this.fanOut(job.notificationId)),
    );
    await this.pgBoss.work<EmailJob>(
      NOTIFICATION_EMAIL_QUEUE,
      { localConcurrency: 1, batchSize: EMAILS_AT_ONCE, perJobResults: true },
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
    // Made before the queues were there, as after the first scan of a new
    // workspace: nobody could ask for them yet.
    await this.fanOutWaiting(new Date()).catch((error: unknown) => {
      this.logger.warn(`Waiting notifications not asked: ${String(error)}`);
    });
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
        where: {
          emailStatus: { in: ['pending', 'sending'] },
          createdAt: { gte: since },
        },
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
  ): Promise<JobResult[]> {
    // Side by side, and each succeeds or fails on its own: one address that
    // does not work uses up nobody else's retries.
    const settled = await Promise.allSettled(jobs.map((job) => work(job.data)));
    const failed = settled.filter((result) => result.status === 'rejected');
    // All of them: the queue shows it as a failure, with its reason.
    if (failed.length && failed.length === jobs.length) throw failed[0].reason;
    return settled.map((result, index) => {
      if (result.status === 'fulfilled') {
        return { id: jobs[index].id, status: 'completed' };
      }
      const message = String(result.reason);
      this.logger.warn(message);
      return { id: jobs[index].id, status: 'failed', output: { message } };
    });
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
    const mine = await this.prisma.$transaction(async (tx) => {
      // Asked twice at once, one of them hands it out.
      const { count } = await tx.notification.updateMany({
        where: { id, fannedOutAt: null },
        data: { fannedOutAt: new Date() },
      });
      if (!count) return false;
      await tx.notificationRecipient.createMany({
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
      });
      return true;
    });
    if (!mine) return;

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
    }
    await mapLimited(
      rows.recipients.filter((own) => own.emailStatus === 'pending'),
      QUEUE_AT_ONCE,
      (own) => this.queue.email(id, own.actorRef),
    );
  }

  /** Asks again for what was left behind, and forgets old notifications. */
  async sweep(): Promise<void> {
    const now = Date.now();
    await this.fanOutWaiting(new Date(now - FAN_OUT_LATE_MS));

    // No lower bound: the sender ends the ones that are too old to send.
    const unsent = await this.prisma.notificationRecipient.findMany({
      where: {
        OR: [
          {
            emailStatus: 'pending',
            createdAt: { lt: new Date(now - EMAIL_LATE_MS) },
          },
          {
            emailStatus: 'sending',
            updatedAt: { lt: new Date(now - EMAIL_STUCK_MS) },
          },
        ],
      },
      select: { notificationId: true, actorRef: true },
      orderBy: { createdAt: 'asc' },
      take: SWEEP_BATCH,
    });
    await mapLimited(unsent, QUEUE_AT_ONCE, (row) =>
      this.queue.email(row.notificationId, row.actorRef),
    );

    await this.forgetOld(new Date(now - KEEP_DAYS * 86_400_000));
    // Not while something waits: people who follow a deleted source are still
    // to be told that it is gone.
    if (!(await this.waiting())) await this.forgetFollowsOfDeleted();
  }

  private async fanOutWaiting(before: Date): Promise<void> {
    const waiting = await this.prisma.notification.findMany({
      where: {
        fannedOutAt: null,
        createdAt: { gte: new Date(Date.now() - EMAIL_EXPIRES_MS), lt: before },
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: SWEEP_BATCH,
    });
    for (const { id } of waiting) await this.queue.fanOut(id);
  }

  private async forgetOld(before: Date): Promise<void> {
    let forgotten = 0;
    for (let round = 0; round < DELETE_ROUNDS; round++) {
      const old = await this.prisma.notification.findMany({
        where: { createdAt: { lt: before } },
        select: { id: true },
        take: SWEEP_BATCH,
      });
      if (!old.length) break;
      const { count } = await this.prisma.notification.deleteMany({
        where: { id: { in: old.map(({ id }) => id) } },
      });
      forgotten += count;
      if (old.length < SWEEP_BATCH) break;
    }
    if (forgotten) this.logger.log(`Forgot ${forgotten} old notifications.`);
  }

  /** `subject_id` points at four tables, so no foreign key does this. */
  private async forgetFollowsOfDeleted(): Promise<void> {
    await this.prisma.$executeRaw`
      DELETE FROM "notification_follows"
      WHERE ("actor_ref", "subject_type", "subject_id") IN (
        SELECT f."actor_ref", f."subject_type", f."subject_id"
        FROM "notification_follows" f
        WHERE (f."subject_type" = 'data_product' AND NOT EXISTS (
                SELECT 1 FROM "data_products" t WHERE t."id" = f."subject_id"))
           OR (f."subject_type" = 'asset' AND NOT EXISTS (
                SELECT 1 FROM "assets" t WHERE t."id" = f."subject_id"))
           OR (f."subject_type" = 'source' AND NOT EXISTS (
                SELECT 1 FROM "sources" t WHERE t."id" = f."subject_id"))
           OR (f."subject_type" = 'workflow' AND NOT EXISTS (
                SELECT 1 FROM "workflows" t WHERE t."id" = f."subject_id"))
        LIMIT ${SWEEP_BATCH}
      )`;
  }
}

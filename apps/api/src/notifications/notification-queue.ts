import { Injectable, Logger } from '@nestjs/common';
import { PgBossService } from '../scheduler/pg-boss.service';

/** Hands a notification to each of its people. */
export const NOTIFICATION_FANOUT_QUEUE = 'notifications-fan-out';
/** Sends one person's email about one notification. */
export const NOTIFICATION_EMAIL_QUEUE = 'notifications-email';
/** Picks up what was left behind, and forgets old notifications. */
export const NOTIFICATION_SWEEP_QUEUE = 'notifications-sweep';

export interface FanOutJob {
  notificationId: string;
}
export interface EmailJob {
  notificationId: string;
  actorRef: string;
}

/**
 * Asks the worker to do its part. A lost ask costs only time: the database
 * says what is still to do, and the sweep asks again. `exclusive` queues hold
 * one job per notification (and person), so asking twice is harmless.
 */
@Injectable()
export class NotificationQueue {
  private readonly logger = new Logger(NotificationQueue.name);

  constructor(private readonly pgBoss: PgBossService) {}

  fanOut(notificationId: string): Promise<void> {
    return this.send(
      NOTIFICATION_FANOUT_QUEUE,
      { notificationId } satisfies FanOutJob,
      { singletonKey: notificationId, retryLimit: 5, retryDelay: 30 },
    );
  }

  email(notificationId: string, actorRef: string): Promise<void> {
    return this.send(
      NOTIFICATION_EMAIL_QUEUE,
      { notificationId, actorRef } satisfies EmailJob,
      {
        singletonKey: `${notificationId}|${actorRef}`,
        // 1, 2, 4, 8 minutes; after that every sweep tries again.
        retryLimit: 4,
        retryDelay: 60,
      },
    );
  }

  /** On the current workspace's pg-boss; the worker calls it before listening. */
  async createQueues(): Promise<void> {
    const boss = await this.pgBoss.getBossAsync();
    await boss.createQueue(NOTIFICATION_FANOUT_QUEUE, { policy: 'exclusive' });
    await boss.createQueue(NOTIFICATION_EMAIL_QUEUE, { policy: 'exclusive' });
    await boss.createQueue(NOTIFICATION_SWEEP_QUEUE);
  }

  private async send(
    queue: string,
    data: FanOutJob | EmailJob,
    options: { singletonKey: string; retryLimit: number; retryDelay: number },
  ): Promise<void> {
    try {
      const boss = await this.pgBoss.getBossAsync();
      await boss.send(queue, data, {
        ...options,
        retryBackoff: true,
        expireInSeconds: 300,
      });
    } catch (error) {
      this.logger.debug(`${queue} not asked: ${String(error)}`);
    }
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { CLS_NAMESPACE_ID, CLS_SLUG } from '../namespace/namespace.constants';
import { PrismaService } from '../prisma.service';
import { PgBossService } from '../scheduler/pg-boss.service';
import {
  DomainEventConsumerRegistry,
  type DomainEventRecord,
  type DomainEventWorkspace,
} from './domain-event-consumer';
import {
  DOMAIN_EVENTS_BATCH,
  DOMAIN_EVENTS_DISPATCH_QUEUE,
  DOMAIN_EVENTS_SWEEP_CRON,
  domainEventRetentionDays,
} from './domain-events.constants';

interface EventRow {
  id: string;
  type: string;
  occurred_at: Date;
  actor_ref: string | null;
  actor_kind: string;
  channel: string;
  subject_type: string | null;
  subject_id: string | null;
  subject_name: string | null;
  subject_path: string | null;
  data: unknown;
}

/** Rounds per job: a backlog beyond this waits for the next ask or sweep. */
const MAX_ROUNDS = 25;
/** Old events are pruned at most this often per workspace and process. */
const PRUNE_EVERY_MS = 60 * 60 * 1000;

function toRecord(row: EventRow): DomainEventRecord {
  return {
    id: row.id,
    type: row.type,
    occurredAt: row.occurred_at,
    actorRef: row.actor_ref,
    actorKind: row.actor_kind,
    channel: row.channel,
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    subjectName: row.subject_name,
    subjectPath: row.subject_path,
    data:
      row.data && typeof row.data === 'object' && !Array.isArray(row.data)
        ? (row.data as Record<string, unknown>)
        : {},
  };
}

/**
 * Consumes {@link DOMAIN_EVENTS_DISPATCH_QUEUE}: hands a workspace's new
 * domain events, oldest first, to every registered consumer and marks them
 * dispatched once all took them. Rows are claimed with `FOR UPDATE SKIP
 * LOCKED` inside the transaction that marks them, so two workers never hand
 * out the same event and a crash leaves it for the next round.
 */
@Injectable()
export class DomainEventsWorker {
  private readonly logger = new Logger(DomainEventsWorker.name);
  private readonly prunedAt = new Map<string, number>();

  constructor(
    private readonly pgBoss: PgBossService,
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    private readonly consumers: DomainEventConsumerRegistry,
  ) {}

  /** Registers on the CURRENT namespace's pg-boss (inside its CLS context). */
  async registerForNamespace(): Promise<void> {
    const boss = await this.pgBoss.getBossAsync();
    await boss.createQueue(DOMAIN_EVENTS_DISPATCH_QUEUE);
    await this.pgBoss.work(
      DOMAIN_EVENTS_DISPATCH_QUEUE,
      { localConcurrency: 1 },
      () => this.dispatch(),
    );
    await boss.schedule(
      DOMAIN_EVENTS_DISPATCH_QUEUE,
      DOMAIN_EVENTS_SWEEP_CRON,
      {},
      { tz: 'UTC' },
    );
    await this.catchUp(boss);
    this.logger.log(
      `Registered worker for queue ${DOMAIN_EVENTS_DISPATCH_QUEUE}`,
    );
  }

  /**
   * A new workspace can finish its first scan before its queues exist: ask for
   * what was recorded until now, instead of leaving it to the next sweep.
   */
  private async catchUp(
    boss: Awaited<ReturnType<PgBossService['getBossAsync']>>,
  ): Promise<void> {
    try {
      const waiting = await this.prisma.domainEvent.findFirst({
        where: { dispatchedAt: null },
        select: { id: true },
      });
      if (!waiting) return;
      await boss.send(
        DOMAIN_EVENTS_DISPATCH_QUEUE,
        {},
        { singletonKey: 'dispatch', expireInSeconds: 600 },
      );
    } catch (error) {
      this.logger.warn(`Waiting domain events not asked: ${String(error)}`);
    }
  }

  /** Dispatches everything pending in the current workspace. */
  async dispatch(): Promise<number> {
    const workspace = this.workspace();
    if (!workspace) return 0;
    let total = 0;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const handed = await this.round(workspace);
      total += handed;
      if (handed < DOMAIN_EVENTS_BATCH) break;
    }
    await this.pruneIfDue(workspace.namespaceId);
    return total;
  }

  private workspace(): DomainEventWorkspace | null {
    const namespaceId = this.cls.get<string>(CLS_NAMESPACE_ID);
    const slug = this.cls.get<string>(CLS_SLUG);
    return namespaceId && slug ? { namespaceId, slug } : null;
  }

  private round(workspace: DomainEventWorkspace): Promise<number> {
    const consumers = this.consumers.all();
    return this.prisma.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<EventRow[]>`
          SELECT id, type, occurred_at, actor_ref, actor_kind, channel,
                 subject_type, subject_id, subject_name, subject_path, data
            FROM domain_events
           WHERE dispatched_at IS NULL
           ORDER BY occurred_at, id
           LIMIT ${DOMAIN_EVENTS_BATCH}
             FOR UPDATE SKIP LOCKED`;
        if (!rows.length) return 0;
        const events = rows.map(toRecord);
        for (const consumer of consumers) {
          await consumer.consume(events, workspace);
        }
        const ids = rows.map((row) => row.id);
        await tx.$executeRaw`
          UPDATE domain_events SET dispatched_at = now()
           WHERE id = ANY(${ids}::text[])`;
        return rows.length;
      },
      { maxWait: 10_000, timeout: 120_000 },
    );
  }

  private async pruneIfDue(namespaceId: string): Promise<void> {
    const now = Date.now();
    if (now - (this.prunedAt.get(namespaceId) ?? 0) < PRUNE_EVERY_MS) return;
    this.prunedAt.set(namespaceId, now);
    const days = domainEventRetentionDays();
    try {
      const removed = await this.prisma.$executeRaw`
        DELETE FROM domain_events
         WHERE occurred_at < now() - make_interval(days => ${days}::int)`;
      if (removed > 0) {
        this.logger.log(
          `Pruned ${removed} domain events older than ${days} days.`,
        );
      }
    } catch (error) {
      this.logger.warn(`Domain event pruning failed: ${String(error)}`);
    }
  }
}

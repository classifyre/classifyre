import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Job } from 'pg-boss';
import {
  DomainEventConsumerRegistry,
  type DomainEventConsumer,
  type DomainEventRecord,
} from '../events/domain-event-consumer';
import { PgBossService } from '../scheduler/pg-boss.service';
import { INCIDENT_EVENTS, type IncidentEvent } from './incident-rules';
import { INCIDENT_SIGNALS_QUEUE } from './incidents.constants';
import { IncidentsService } from './incidents.service';

/** An event as it waits in the queue. */
type QueuedSignal = Omit<IncidentEvent, 'occurredAt'> & { occurredAt: string };

/**
 * Picks failures and recoveries out of the workspace's events and queues them.
 * Only queues: it runs inside the dispatcher's transaction.
 */
@Injectable()
export class IncidentSignalsConsumer
  implements DomainEventConsumer, OnModuleInit
{
  readonly name = 'automatic-incidents';

  constructor(
    private readonly registry: DomainEventConsumerRegistry,
    private readonly pgBoss: PgBossService,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async consume(events: DomainEventRecord[]): Promise<void> {
    const signals = events.filter((e) => INCIDENT_EVENTS.has(e.type));
    if (!signals.length) return;
    const boss = await this.pgBoss.getBossAsync();
    for (const event of signals) {
      const payload: QueuedSignal = {
        type: event.type,
        occurredAt: event.occurredAt.toISOString(),
        subjectId: event.subjectId,
        data: event.data,
      };
      await boss.send(INCIDENT_SIGNALS_QUEUE, payload, {
        retryLimit: 3,
        retryDelay: 10,
        expireInSeconds: 300,
      });
    }
  }
}

/** Works through them, one at a time in the whole workspace. */
@Injectable()
export class IncidentSignalsWorker {
  private readonly logger = new Logger(IncidentSignalsWorker.name);

  constructor(
    private readonly pgBoss: PgBossService,
    private readonly incidents: IncidentsService,
  ) {}

  async registerForNamespace(): Promise<void> {
    const boss = await this.pgBoss.getBossAsync();
    // `singleton`: one active job, whatever number of workers run.
    await boss.createQueue(INCIDENT_SIGNALS_QUEUE, { policy: 'singleton' });
    await this.pgBoss.work(
      INCIDENT_SIGNALS_QUEUE,
      { localConcurrency: 1 },
      (jobs) => this.handle(jobs as Job<QueuedSignal>[]),
    );
    this.logger.log(`Registered worker for queue ${INCIDENT_SIGNALS_QUEUE}`);
  }

  private async handle(jobs: Job<QueuedSignal>[]): Promise<void> {
    for (const { data } of jobs) {
      await this.incidents.handle({
        ...data,
        occurredAt: new Date(data.occurredAt),
      });
    }
  }
}

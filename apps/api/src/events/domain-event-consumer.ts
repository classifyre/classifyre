import { Injectable, Logger } from '@nestjs/common';

/** A domain event as consumers get it (the `domain_events` row). */
export interface DomainEventRecord {
  id: string;
  type: string;
  occurredAt: Date;
  actorRef: string | null;
  actorKind: string;
  channel: string;
  subjectType: string | null;
  subjectId: string | null;
  subjectName: string | null;
  /** Workspace-relative link (`/sources/<id>`), or null. */
  subjectPath: string | null;
  data: Record<string, unknown>;
}

/** The workspace the events happened in. */
export interface DomainEventWorkspace {
  namespaceId: string;
  slug: string;
}

/**
 * Something that reacts to a workspace's domain events: tenant webhooks now;
 * custom agents of the harness later. The dispatcher hands every consumer
 * each batch, in the order the events occurred, and marks the batch
 * dispatched only when all of them took it. A consumer that throws gets the
 * same events again, so consuming must be idempotent (key on the event id).
 */
export interface DomainEventConsumer {
  /** For logs. */
  readonly name: string;
  consume(
    events: DomainEventRecord[],
    workspace: DomainEventWorkspace,
  ): Promise<void>;
}

/**
 * The consumers of this process. Consumers register themselves when their
 * module starts (`onModuleInit`), so the event log knows none of them.
 */
@Injectable()
export class DomainEventConsumerRegistry {
  private readonly logger = new Logger(DomainEventConsumerRegistry.name);
  private readonly consumers = new Map<string, DomainEventConsumer>();

  register(consumer: DomainEventConsumer): void {
    if (this.consumers.has(consumer.name)) {
      this.logger.warn(`Domain event consumer '${consumer.name}' replaced.`);
    }
    this.consumers.set(consumer.name, consumer);
  }

  all(): DomainEventConsumer[] {
    return [...this.consumers.values()];
  }
}

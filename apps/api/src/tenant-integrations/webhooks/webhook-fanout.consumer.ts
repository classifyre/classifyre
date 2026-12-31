import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  DomainEventConsumerRegistry,
  type DomainEventConsumer,
  type DomainEventRecord,
  type DomainEventWorkspace,
} from '../../events/domain-event-consumer';
import { ActorDirectoryService } from '../../identity/actor-directory.service';
import { buildEnvelope } from './webhook-envelope';
import { endpointWants } from './webhook-matching';
import { TenantWebhooksStore, type NewDelivery } from './tenant-webhooks.store';

const INSERT_CHUNK = 500;

/**
 * The tenant webhooks' consumer of domain events: one delivery per event and
 * matching endpoint of the workspace's tenant, with the body built now, so a
 * later resend sends what was meant. Paused endpoints get theirs too, and
 * receive them when resumed; disabled ones get none.
 */
@Injectable()
export class WebhookFanoutConsumer
  implements DomainEventConsumer, OnModuleInit
{
  readonly name = 'tenant-webhooks';
  private readonly logger = new Logger(WebhookFanoutConsumer.name);

  constructor(
    private readonly store: TenantWebhooksStore,
    private readonly registry: DomainEventConsumerRegistry,
    private readonly directory: ActorDirectoryService,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async consume(
    events: DomainEventRecord[],
    workspace: DomainEventWorkspace,
  ): Promise<void> {
    if (!events.length) return;
    const info = await this.store.workspace(workspace.namespaceId);
    if (!info) return;
    const endpoints = await this.store.receivingEndpoints(info.tenantId);
    if (!endpoints.length) return;
    const ws = { id: workspace.namespaceId, slug: info.slug, name: info.name };
    const wanted = events.flatMap((event) => {
      const takers = endpoints.filter((endpoint) =>
        endpointWants(endpoint, workspace.namespaceId, event.type),
      );
      return takers.length ? [{ event, takers }] : [];
    });
    const names = await this.namesOf(
      wanted.map(({ event }) => event.actorRef),
      info.tenantId,
    );
    const rows: NewDelivery[] = [];
    for (const { event, takers } of wanted) {
      const payload = buildEnvelope(
        event,
        ws,
        names.get(event.actorRef ?? '') ?? null,
      ) as unknown as Record<string, unknown>;
      for (const endpoint of takers) {
        rows.push({
          tenantId: info.tenantId,
          endpointId: endpoint.id,
          namespaceId: workspace.namespaceId,
          eventId: event.id,
          eventType: event.type,
          payload,
        });
      }
    }
    for (let at = 0; at < rows.length; at += INSERT_CHUNK) {
      await this.store.addDeliveries(rows.slice(at, at + INSERT_CHUNK));
    }
  }

  /** Who did it, by name. An event without the name is better than none. */
  private async namesOf(
    refs: (string | null)[],
    tenantId: string,
  ): Promise<Map<string, string>> {
    const known = refs.filter((ref): ref is string => ref !== null);
    if (!known.length) return new Map();
    try {
      return await this.directory.namesOf(known, tenantId);
    } catch (error) {
      this.logger.warn(`Names for webhook events: ${String(error)}`);
      return new Map();
    }
  }
}

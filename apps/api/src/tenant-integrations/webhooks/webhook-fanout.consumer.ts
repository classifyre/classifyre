import { Injectable, OnModuleInit } from '@nestjs/common';
import {
  DomainEventConsumerRegistry,
  type DomainEventConsumer,
  type DomainEventRecord,
  type DomainEventWorkspace,
} from '../../events/domain-event-consumer';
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

  constructor(
    private readonly store: TenantWebhooksStore,
    private readonly registry: DomainEventConsumerRegistry,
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
    const rows: NewDelivery[] = [];
    for (const event of events) {
      let payload: Record<string, unknown> | null = null;
      for (const endpoint of endpoints) {
        if (!endpointWants(endpoint, workspace.namespaceId, event.type)) {
          continue;
        }
        payload ??= buildEnvelope(event, ws) as unknown as Record<
          string,
          unknown
        >;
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
}

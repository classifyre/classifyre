import { Module } from '@nestjs/common';
import { MaskedConfigCryptoService } from '../../masked-config-crypto.service';
import { TenantWebhooksController } from './tenant-webhooks.controller';
import { TenantWebhooksService } from './tenant-webhooks.service';
import { TenantWebhooksStore } from './tenant-webhooks.store';
import { WebhookDeliveryWorker } from './webhook-delivery.worker';
import { WebhookFanoutConsumer } from './webhook-fanout.consumer';
import { WebhookHttpClient } from './webhook-http';

/**
 * Tenant webhooks (docs/prd/G3; docs: Webhooks): endpoints and their delivery
 * log in the control database, the consumer that turns workspace domain
 * events into deliveries, and the worker that sends them.
 */
@Module({
  controllers: [TenantWebhooksController],
  providers: [
    MaskedConfigCryptoService,
    TenantWebhooksStore,
    TenantWebhooksService,
    WebhookHttpClient,
    WebhookFanoutConsumer,
    WebhookDeliveryWorker,
  ],
})
export class TenantWebhooksModule {}

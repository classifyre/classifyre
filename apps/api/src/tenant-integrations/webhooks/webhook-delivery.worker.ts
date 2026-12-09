import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { TenancyService } from '../../identity/tenancy.service';
import { MaskedConfigCryptoService } from '../../masked-config-crypto.service';
import { runsBackgroundWorkers } from '../../service-role';
import {
  WEBHOOK_DISABLE_AFTER_MS,
  webhookConcurrency,
  webhookLogRetentionDays,
  webhookTargetPolicy,
} from './webhook-config';
import { WebhookHttpClient, type WebhookHttpResult } from './webhook-http';
import { nextRetryDelay } from './webhook-retry';
import { signingSecrets } from './webhook-signer';
import type {
  DestinationOutcome,
  PreparedRequest,
} from './destinations/destination';
import {
  redactHeaders,
  redactSecrets,
  secretFragments,
} from './destinations/redaction';
import { destinationFor } from './destinations/registry';
import { storedConfig } from './destinations/stored-config';
import {
  TenantWebhooksStore,
  type WebhookDelivery,
  type WebhookEndpoint,
} from './tenant-webhooks.store';
import { WEBHOOK_NOTIFY_CHANNEL } from './webhooks.sql';

const POLL_MS = 5_000;
const RELISTEN_MS = 5_000;
const PRUNE_EVERY_MS = 60 * 60 * 1000;
const WEBHOOK_ACTOR = 'system:webhooks';

/** Sent with every request, with the API's version when the process knows it. */
export const WEBHOOK_USER_AGENT = process.env.npm_package_version
  ? `Classifyre-Webhooks/${process.env.npm_package_version}`
  : 'Classifyre-Webhooks';

/**
 * Sends tenant webhook deliveries (docs/prd/G3; docs: Webhooks -> Delivery).
 *
 * Runs where background workers run, one loop per process, woken by
 * `NOTIFY classifyre_webhooks` when deliveries are added and by a poll for
 * retries that come due. At most WEBHOOK_DELIVERY_CONCURRENCY requests at a
 * time, and one per endpoint (TenantWebhooksStore.claimDue), so a slow or
 * dead endpoint holds only its own deliveries.
 *
 * Each endpoint sends through its destination (destinations/registry.ts): a
 * custom endpoint gets the signed envelope, a chat app a formatted message.
 * Every try is recorded, with what was sent (without signature, token or
 * authorization) and what came back. What counts as success and what is
 * retried is the destination's reading of the answer; retries follow
 * webhook-retry.ts. A 410 (or what a destination reads as gone) disables the
 * endpoint at once, five days of failures without one success too; both are
 * written to the tenant's activity and shown on the webhook.
 */
@Injectable()
export class WebhookDeliveryWorker
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(WebhookDeliveryWorker.name);
  private readonly concurrency = webhookConcurrency();
  private inFlight = 0;
  private pumping = false;
  private again = false;
  private stopping = false;
  private pollTimer?: NodeJS.Timeout;
  private relistenTimer?: NodeJS.Timeout;
  private listener?: PoolClient;
  private lastPrune = 0;
  private readonly running = new Set<Promise<void>>();

  constructor(
    private readonly store: TenantWebhooksStore,
    private readonly http: WebhookHttpClient,
    private readonly crypto: MaskedConfigCryptoService,
    private readonly tenancy: TenancyService,
  ) {}

  onApplicationBootstrap(): void {
    if (!runsBackgroundWorkers()) return;
    void this.listen();
    this.pollTimer = setInterval(() => this.kick(), POLL_MS);
    this.pollTimer.unref();
    this.kick();
  }

  /**
   * Stops before the store closes its pool (the store waits for
   * onApplicationShutdown): the pool's end waits for every client, the
   * LISTEN one included, so that one must be back first.
   */
  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.relistenTimer) clearTimeout(this.relistenTimer);
    const listener = this.listener;
    this.listener = undefined;
    listener?.release(true);
    await Promise.allSettled([...this.running]);
  }

  private async listen(): Promise<void> {
    if (this.stopping) return;
    try {
      const client = await this.store.connect();
      if (this.stopping) {
        // Shut down while connecting: nobody would release it later.
        client.release(true);
        return;
      }
      client.on('notification', () => this.kick());
      client.on('error', (error) => {
        this.logger.warn(`Webhook listener lost: ${error.message}`);
        client.release(true);
        if (this.listener === client) this.listener = undefined;
        this.scheduleRelisten();
      });
      await client.query(`LISTEN ${WEBHOOK_NOTIFY_CHANNEL}`);
      if (this.stopping) {
        client.release(true);
        return;
      }
      this.listener = client;
    } catch (error) {
      this.logger.warn(`Webhook listener not started: ${String(error)}`);
      this.scheduleRelisten();
    }
  }

  private scheduleRelisten(): void {
    if (this.stopping || this.relistenTimer) return;
    this.relistenTimer = setTimeout(() => {
      this.relistenTimer = undefined;
      void this.listen();
    }, RELISTEN_MS);
    this.relistenTimer.unref();
  }

  /** Claims what is due, up to the free capacity, and sends it. */
  kick(): void {
    if (this.stopping) return;
    if (this.pumping) {
      this.again = true;
      return;
    }
    this.pumping = true;
    void this.pump().finally(() => {
      this.pumping = false;
      if (this.again) {
        this.again = false;
        this.kick();
      }
    });
  }

  private async pump(): Promise<void> {
    try {
      await this.pruneIfDue();
      const free = this.concurrency - this.inFlight;
      if (free <= 0) return;
      const claimed = await this.store.claimDue(free);
      for (const delivery of claimed) {
        this.inFlight++;
        const sending: Promise<void> = this.deliver(delivery)
          .catch((error) =>
            this.logger.error(
              `Webhook delivery ${delivery.id} failed unexpectedly: ${String(error)}`,
            ),
          )
          .finally(() => {
            this.inFlight--;
            this.running.delete(sending);
            this.kick();
          });
        this.running.add(sending);
      }
    } catch (error) {
      this.logger.warn(`Webhook deliveries not claimed: ${String(error)}`);
    }
  }

  /** One try of one delivery, start to finish. */
  async deliver(delivery: WebhookDelivery): Promise<void> {
    const endpoint = await this.store.endpointById(delivery.endpointId);
    if (!endpoint) {
      await this.store.finishDelivery(delivery.id, {
        status: 'gave_up',
        lastStatus: null,
        lastError: 'The webhook was deleted.',
      });
      return;
    }
    if (endpoint.status !== 'active') {
      await this.store.release(delivery.id);
      return;
    }

    const destination = destinationFor(endpoint.kind);
    // The event's id: the same for every try and resend. A test has its own.
    const payloadId =
      typeof delivery.payload.id === 'string' ? delivery.payload.id : null;
    const messageId = delivery.eventId ?? payloadId ?? delivery.id;
    const startedAt = new Date();
    let result: WebhookHttpResult;
    let logged: Pick<PreparedRequest, 'logUrl' | 'logHeaders'> = {
      logUrl: endpoint.url,
      logHeaders: {},
    };
    let fragments: string[] = [];
    try {
      const config = storedConfig(endpoint, this.crypto);
      fragments = secretFragments(config.credentials);
      const prepared = destination.prepare({
        payload: delivery.payload,
        config,
        endpointUrl: endpoint.url,
        messageId,
        secrets: destination.signed ? this.secrets(endpoint) : [],
        at: startedAt,
        userAgent: WEBHOOK_USER_AGENT,
      });
      logged = prepared;
      result = await this.http.post({
        url: prepared.url,
        headers: prepared.headers,
        body: prepared.body,
        // Chat apps are on the internet; only a URL of the person's own may
        // be private, as the operator's target policy allows.
        policy: destination.ownUrl ? webhookTargetPolicy() : 'public-only',
      });
    } catch (error) {
      result = {
        status: null,
        headers: {},
        body: null,
        durationMs: Date.now() - startedAt.getTime(),
        error: `Not sent: ${String(error)}`.slice(0, 500),
        blocked: true,
      };
    }
    // Nothing secret reaches the log, not even a piece of it inside an
    // error, an answer or an answer's headers.
    result = {
      ...result,
      error: redactSecrets(result.error, fragments),
      body: redactSecrets(result.body, fragments),
      headers: redactHeaders(result.headers, fragments),
    };

    await this.store.addAttempt({
      deliveryId: delivery.id,
      attempt: delivery.attempts,
      startedAt,
      durationMs: result.durationMs,
      url: logged.logUrl,
      requestHeaders: logged.logHeaders,
      responseStatus: result.status,
      responseHeaders: result.status === null ? null : result.headers,
      responseBody: result.body,
      error: result.error,
    });

    const outcome: DestinationOutcome = result.blocked
      ? { verdict: 'permanent', retryAfterMs: null, error: result.error }
      : destination.outcome(result);
    await this.settle(delivery, endpoint, outcome, result.status);
  }

  private async settle(
    delivery: WebhookDelivery,
    endpoint: WebhookEndpoint,
    outcome: DestinationOutcome,
    lastStatus: number | null,
  ): Promise<void> {
    const { verdict } = outcome;
    const lastError =
      verdict === 'success' ? null : (outcome.error ?? `HTTP ${lastStatus}`);
    // A test send (manual, of no event) is tried once and does not count
    // toward the endpoint's health.
    const isTest = delivery.manual && delivery.eventId === null;

    if (verdict === 'success') {
      await this.store.finishDelivery(delivery.id, {
        status: 'succeeded',
        lastStatus,
        lastError: null,
      });
      if (!isTest) await this.store.recordSuccess(endpoint.id);
      return;
    }

    const delay =
      verdict === 'retry' && !isTest
        ? nextRetryDelay(delivery.attempts, outcome.retryAfterMs)
        : null;
    await this.store.finishDelivery(
      delivery.id,
      delay === null
        ? {
            status: verdict === 'retry' && !isTest ? 'gave_up' : 'failed',
            lastStatus,
            lastError,
          }
        : {
            status: 'pending',
            nextAttemptAt: new Date(Date.now() + delay),
            lastStatus,
            lastError,
          },
    );
    if (isTest) return;

    if (verdict === 'gone') {
      await this.disable(
        endpoint,
        lastStatus === 410
          ? `The endpoint answered 410 Gone on ${new Date().toISOString()}: it asked not to be sent to any more.`
          : `The endpoint answered ${lastStatus ?? 'nothing'} on ${new Date().toISOString()}${outcome.error ? ` (${outcome.error})` : ''}: it no longer exists.`,
      );
      return;
    }
    const failingSince = await this.store.recordFailure(endpoint.id);
    if (
      failingSince &&
      Date.now() - failingSince.getTime() > WEBHOOK_DISABLE_AFTER_MS
    ) {
      await this.disable(
        endpoint,
        `No delivery succeeded for more than 5 days (failing since ${failingSince.toISOString()}). Last answer: ${lastError ?? 'none'}.`,
      );
    }
  }

  private async disable(
    endpoint: WebhookEndpoint,
    reason: string,
  ): Promise<void> {
    await this.store.setStatus(endpoint.tenantId, endpoint.id, 'disabled', {
      reason,
      updatedBy: WEBHOOK_ACTOR,
    });
    this.logger.warn(
      `Webhook ${endpoint.id} (${endpoint.name}) disabled: ${reason}`,
    );
    await this.tenancy
      .recordTenantEvent(endpoint.tenantId, WEBHOOK_ACTOR, 'webhook.disabled', {
        webhookId: endpoint.id,
        name: endpoint.name,
        reason,
      })
      .catch(() => undefined);
  }

  /** The secret, and the one before a rotation while it still counts. */
  private secrets(endpoint: WebhookEndpoint): string[] {
    const { current, previous } = signingSecrets(endpoint);
    return [current, previous]
      .filter((value): value is string => value !== null)
      .map((value) => this.crypto.decryptString(value));
  }

  private async pruneIfDue(): Promise<void> {
    if (Date.now() - this.lastPrune < PRUNE_EVERY_MS) return;
    this.lastPrune = Date.now();
    const days = webhookLogRetentionDays();
    const removed = await this.store.prune(days).catch(() => 0);
    if (removed > 0) {
      this.logger.log(
        `Pruned ${removed} webhook deliveries older than ${days} days.`,
      );
    }
  }
}

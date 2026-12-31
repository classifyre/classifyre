import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DOMAIN_EVENT_CATEGORIES,
  DOMAIN_EVENTS,
  domainEvent,
  expandSelectors,
  isEventSelector,
} from '../../events/domain-event-catalog';
import type {
  IdentityService,
  Principal,
} from '../../identity/identity.service';
import { IDENTITY } from '../../identity/identity.tokens';
import { TenancyService } from '../../identity/tenancy.service';
import { MaskedConfigCryptoService } from '../../masked-config-crypto.service';
import {
  assertResolvesAllowed,
  BlockedTargetError,
} from '../../utils/network-guard';
import {
  canCreate,
  canManageAll,
  canManageEndpoint,
  canViewEndpoint,
  deliveryScope,
  sendableEventTypes,
  subscriptionRefusal,
  type WebhookCaller,
} from './webhook-access';
import { publicAppUrl } from '../../public-url';
import { webhookTargetPolicy } from './webhook-config';
import {
  DestinationConfigError,
  EMPTY_CONFIG,
  type DestinationConfig,
  type WebhookDestination,
} from './destinations/destination';
import {
  credentialPreview,
  DESTINATIONS,
  destinationFor,
  destinationKind,
  initialConfig,
  mergeConfig,
} from './destinations/registry';
import { sealCredentials, storedConfig } from './destinations/stored-config';
import { buildEnvelope } from './webhook-envelope';
import { coversWorkspace } from './webhook-matching';
import {
  newSigningSecret,
  secretPreview,
  signingSecrets,
} from './webhook-signer';
import {
  TenantWebhooksStore,
  type EndpointHealth,
  type WebhookDelivery,
  type WebhookDeliveryStatus,
  type WebhookEndpoint,
} from './tenant-webhooks.store';
import type {
  CreateTenantWebhookDto,
  ReplayTenantWebhookDto,
  RotateTenantWebhookSecretDto,
  SendTenantWebhookTestDto,
  TenantWebhookCreatedDto,
  TenantWebhookDeliveriesDto,
  TenantWebhookDeliveryDetailDto,
  TenantWebhookDeliveryDto,
  TenantWebhookDto,
  TenantWebhookOptionsDto,
  TenantWebhookReplayResultDto,
  TenantWebhookSecretDto,
  UpdateTenantWebhookDto,
} from './tenant-webhooks.dto';

const MAX_NAME = 120;
const MAX_DESCRIPTION = 500;
const MAX_URL = 2048;
const MAX_SELECTORS = 100;
const MAX_GRACE_HOURS = 168;
export const DELIVERY_STATUSES: readonly WebhookDeliveryStatus[] = [
  'pending',
  'sending',
  'succeeded',
  'failed',
  'gave_up',
];
const EMPTY_HEALTH: EndpointHealth = {
  succeeded24h: 0,
  failed24h: 0,
  succeeded7d: 0,
  failed7d: 0,
  pending: 0,
  lastDeliveryAt: null,
};

/** Who is calling, what they hold, and the tenant's live workspaces. */
export interface WebhookCallContext {
  principal: Principal;
  caller: WebhookCaller;
  live: Map<string, { slug: string; name: string }>;
}

export interface DeliveryListQuery {
  status?: string;
  eventType?: string;
  workspaceId?: string;
  before?: string;
  limit?: string;
}

/**
 * Tenant webhooks (docs/prd/G3; docs: Webhooks): what the controller's routes
 * do. Endpoints belong to the tenant and each covers the workspaces chosen for
 * it; who may do what is decided in webhook-access.ts, and every change is
 * written to the tenant's activity.
 */
@Injectable()
export class TenantWebhooksService {
  constructor(
    private readonly store: TenantWebhooksStore,
    private readonly tenancy: TenancyService,
    private readonly crypto: MaskedConfigCryptoService,
    @Inject(IDENTITY) private readonly identity: IdentityService,
  ) {}

  async context(principal: Principal): Promise<WebhookCallContext> {
    const [workspaces, live] = await Promise.all([
      this.identity.visibleWorkspaces(principal),
      this.store.workspaces(principal.tenant.id),
    ]);
    return {
      principal,
      caller: {
        tenant: this.identity.tenantCapabilities(principal),
        workspaces,
      },
      live,
    };
  }

  // ── Reading ─────────────────────────────────────────────────────────────

  options(ctx: WebhookCallContext): TenantWebhookOptionsDto {
    const all = canManageAll(ctx.caller);
    const workspaces = [...ctx.live.entries()]
      .map(([id, info]) => {
        const caps = all ? ctx.caller.tenant : ctx.caller.workspaces.get(id);
        if (!caps) return null;
        const manage = all || caps.has('webhook.manage');
        return {
          id,
          slug: info.slug,
          name: info.name,
          canManage: manage,
          eventTypes: manage ? sendableEventTypes(caps) : [],
        };
      })
      .filter((row) => row !== null)
      .sort((a, b) => a.name.localeCompare(b.name));
    return {
      destinations: Object.values(DESTINATIONS).map((destination) => ({
        kind: destination.kind,
        provider: destination.provider,
        signed: destination.signed,
        fields: destination.fields.map((field) => ({
          ...field,
          options: [...field.options],
        })),
      })),
      categories: DOMAIN_EVENT_CATEGORIES.map((category) => ({ ...category })),
      eventTypes: DOMAIN_EVENTS.map((event) => ({
        type: event.type,
        category: event.category,
        description: event.description,
        viewCapability: event.viewCapability,
        subjectType: event.subjectType,
        example: event.example,
      })),
      workspaces,
      canManageAll: all,
      canCreate: canCreate(ctx.caller),
      targetPolicy: webhookTargetPolicy(),
      publicUrl: publicAppUrl(),
    };
  }

  async list(
    ctx: WebhookCallContext,
    filter: { workspaceId?: string; workspaceSlug?: string },
  ): Promise<TenantWebhookDto[]> {
    const workspaceId = filter.workspaceSlug
      ? ([...ctx.live.entries()].find(
          ([, info]) => info.slug === filter.workspaceSlug,
        )?.[0] ?? '-')
      : filter.workspaceId;
    const live = this.liveIds(ctx);
    const endpoints = (await this.store.listEndpoints(ctx.principal.tenant.id))
      .filter((endpoint) => canViewEndpoint(ctx.caller, endpoint, live))
      .filter(
        (endpoint) => !workspaceId || coversWorkspace(endpoint, workspaceId),
      );
    return this.present(ctx, endpoints);
  }

  async get(ctx: WebhookCallContext, id: string): Promise<TenantWebhookDto> {
    const endpoint = await this.visible(ctx, id);
    return (await this.present(ctx, [endpoint]))[0];
  }

  async deliveries(
    ctx: WebhookCallContext,
    id: string,
    query: DeliveryListQuery,
  ): Promise<TenantWebhookDeliveriesDto> {
    const endpoint = await this.visible(ctx, id);
    if (
      query.status &&
      !DELIVERY_STATUSES.includes(query.status as WebhookDeliveryStatus)
    ) {
      throw new BadRequestException(`Unknown status '${query.status}'.`);
    }
    const limit = query.limit ? Number(query.limit) : undefined;
    if (limit !== undefined && !Number.isFinite(limit)) {
      throw new BadRequestException('limit must be a number.');
    }
    const page = await this.store.listDeliveries(
      ctx.principal.tenant.id,
      endpoint.id,
      {
        status: query.status as WebhookDeliveryStatus | undefined,
        eventType: query.eventType || undefined,
        workspaceId: query.workspaceId || undefined,
        before: query.before || undefined,
        limit,
        scope: deliveryScope(ctx.caller, endpoint, this.liveIds(ctx)),
      },
    );
    return {
      deliveries: page.deliveries.map((delivery) =>
        this.presentDelivery(ctx, delivery),
      ),
      nextCursor: page.nextCursor,
    };
  }

  async delivery(
    ctx: WebhookCallContext,
    id: string,
    deliveryId: string,
  ): Promise<TenantWebhookDeliveryDetailDto> {
    const endpoint = await this.visible(ctx, id);
    const live = this.liveIds(ctx);
    const { delivery, attempts } = await this.store.getDelivery(
      ctx.principal.tenant.id,
      endpoint.id,
      deliveryId,
      deliveryScope(ctx.caller, endpoint, live),
    );
    // The full URL (often with a token in it) only for who may change it.
    const fullUrl = canManageEndpoint(ctx.caller, endpoint, live);
    return {
      ...this.presentDelivery(ctx, delivery),
      payload: delivery.payload,
      attemptLog: attempts.map((attempt) => ({
        attempt: attempt.attempt,
        startedAt: attempt.startedAt,
        durationMs: attempt.durationMs,
        url: fullUrl ? attempt.url : redactedUrl(attempt.url),
        requestHeaders: attempt.requestHeaders,
        responseStatus: attempt.responseStatus,
        responseHeaders: attempt.responseHeaders,
        responseBody: attempt.responseBody,
        error: attempt.error,
      })),
    };
  }

  // ── Changing ────────────────────────────────────────────────────────────

  async create(
    ctx: WebhookCallContext,
    body: CreateTenantWebhookDto | undefined,
  ): Promise<TenantWebhookCreatedDto> {
    const workspaceIds = this.workspaceIds(ctx, body?.workspaceIds ?? null);
    const eventTypes = this.selectors(body?.eventTypes);
    this.assertMaySubscribe(ctx, workspaceIds, eventTypes);
    const name = this.name(body?.name);
    const description = this.description(body?.description);
    if (body?.enabled !== undefined && typeof body.enabled !== 'boolean') {
      throw new BadRequestException('enabled must be true or false.');
    }
    const destination = destinationFor(
      checked(() => destinationKind(body?.kind)),
    );
    assertTargetShape(destination, body);
    const secret = destination.signed ? newSigningSecret() : null;
    const config = destination.ownUrl
      ? EMPTY_CONFIG
      : checked(() => destination.parse(initialConfig(body ?? {})));
    const endpoint = await this.store.createEndpoint({
      tenantId: ctx.principal.tenant.id,
      name,
      description,
      url: destination.ownUrl
        ? await this.url(body?.url)
        : destination.describe(config),
      kind: destination.kind,
      settings: config.settings,
      credentialsEnc: sealCredentials(config.credentials, this.crypto),
      workspaceIds,
      eventTypes,
      secretEnc: secret ? this.crypto.encryptString(secret) : '',
      status: body?.enabled === false ? 'paused' : 'active',
      createdBy: ctx.principal.actor.ref ?? null,
    });
    await this.record(ctx, 'webhook.created', endpoint);
    const [dto] = await this.present(ctx, [endpoint]);
    return { ...dto, secret };
  }

  async update(
    ctx: WebhookCallContext,
    id: string,
    body: UpdateTenantWebhookDto | undefined,
  ): Promise<TenantWebhookDto> {
    const current = await this.manageable(ctx, id);
    const workspaceIds =
      body?.workspaceIds === undefined
        ? current.workspaceIds
        : this.workspaceIds(ctx, body.workspaceIds);
    const eventTypes =
      body?.eventTypes === undefined
        ? // A type that no longer exists sends nothing, and must not keep a
          // person from renaming the webhook or changing its URL.
          current.eventTypes.filter(isEventSelector)
        : this.selectors(body.eventTypes);
    // Every change, a new URL too, is checked against what the caller may
    // send now: rights change, and a webhook must not keep carrying events
    // its editor could no longer subscribe to.
    this.assertMaySubscribe(ctx, workspaceIds, eventTypes);
    const target = await this.target(current, body);
    const updated = await this.store.updateEndpoint(
      ctx.principal.tenant.id,
      current.id,
      {
        name: body?.name === undefined ? undefined : this.name(body.name),
        description:
          body?.description === undefined
            ? undefined
            : this.description(body.description),
        ...target,
        workspaceIds:
          body?.workspaceIds === undefined ? undefined : workspaceIds,
        eventTypes: body?.eventTypes === undefined ? undefined : eventTypes,
        updatedBy: ctx.principal.actor.ref ?? null,
      },
    );
    await this.record(ctx, 'webhook.updated', updated, {
      // Which parts changed, never their values: credentials are secrets.
      changed: Object.keys(body ?? {}).filter((key) =>
        [
          'name',
          'description',
          'url',
          'settings',
          'credentials',
          'workspaceIds',
          'eventTypes',
        ].includes(key),
      ),
    });
    return (await this.present(ctx, [updated]))[0];
  }

  /**
   * Where an edited webhook sends. A custom one changes its URL; a chat one
   * its settings and secrets, merged into what is stored (a secret left out
   * stays). The kind itself never changes.
   */
  private async target(
    current: WebhookEndpoint,
    body: UpdateTenantWebhookDto | undefined,
  ): Promise<{
    url?: string;
    settings?: DestinationConfig['settings'];
    credentialsEnc?: string | null;
  }> {
    const destination = destinationFor(current.kind);
    assertTargetShape(destination, body);
    if (destination.ownUrl) {
      return {
        url: body?.url === undefined ? undefined : await this.url(body.url),
      };
    }
    if (body?.settings === undefined && body?.credentials === undefined) {
      return {};
    }
    const config = checked(() =>
      destination.parse(mergeConfig(this.configOf(current), body ?? {})),
    );
    return {
      url: destination.describe(config),
      settings: config.settings,
      credentialsEnc: sealCredentials(config.credentials, this.crypto),
    };
  }

  async pause(ctx: WebhookCallContext, id: string): Promise<TenantWebhookDto> {
    const current = await this.manageable(ctx, id);
    const updated = await this.store.setStatus(
      ctx.principal.tenant.id,
      current.id,
      'paused',
      { updatedBy: ctx.principal.actor.ref ?? null },
    );
    await this.record(ctx, 'webhook.paused', updated);
    return (await this.present(ctx, [updated]))[0];
  }

  async resume(ctx: WebhookCallContext, id: string): Promise<TenantWebhookDto> {
    const current = await this.manageable(ctx, id);
    const updated = await this.store.setStatus(
      ctx.principal.tenant.id,
      current.id,
      'active',
      { updatedBy: ctx.principal.actor.ref ?? null },
    );
    await this.record(ctx, 'webhook.resumed', updated, {
      from: current.status,
    });
    return (await this.present(ctx, [updated]))[0];
  }

  async remove(ctx: WebhookCallContext, id: string): Promise<void> {
    const current = await this.manageable(ctx, id);
    await this.store.deleteEndpoint(ctx.principal.tenant.id, current.id);
    await this.record(ctx, 'webhook.deleted', current);
  }

  async revealSecret(
    ctx: WebhookCallContext,
    id: string,
  ): Promise<TenantWebhookSecretDto> {
    const endpoint = await this.manageable(ctx, id);
    assertSigned(endpoint);
    await this.record(ctx, 'webhook.secret_revealed', endpoint);
    return this.secretOf(endpoint);
  }

  async rotateSecret(
    ctx: WebhookCallContext,
    id: string,
    body: RotateTenantWebhookSecretDto | undefined,
  ): Promise<TenantWebhookSecretDto> {
    const endpoint = await this.manageable(ctx, id);
    assertSigned(endpoint);
    const graceHours = body?.graceHours ?? 24;
    if (
      typeof graceHours !== 'number' ||
      !Number.isFinite(graceHours) ||
      graceHours < 0 ||
      graceHours > MAX_GRACE_HOURS
    ) {
      throw new BadRequestException(
        `graceHours must be between 0 and ${MAX_GRACE_HOURS}.`,
      );
    }
    const secret = newSigningSecret();
    const rotated = await this.store.rotateSecret(
      ctx.principal.tenant.id,
      endpoint.id,
      {
        secretEnc: this.crypto.encryptString(secret),
        previousSecretEnc: graceHours > 0 ? endpoint.secretEnc : null,
        previousSecretExpiresAt:
          graceHours > 0 ? new Date(Date.now() + graceHours * 3_600_000) : null,
        updatedBy: ctx.principal.actor.ref ?? null,
      },
    );
    await this.record(ctx, 'webhook.secret_rotated', rotated, { graceHours });
    return this.secretOf(rotated);
  }

  async test(
    ctx: WebhookCallContext,
    id: string,
    body: SendTenantWebhookTestDto | undefined,
  ): Promise<TenantWebhookDeliveryDto> {
    const endpoint = await this.manageable(ctx, id);
    if (endpoint.status !== 'active') {
      throw new BadRequestException(
        'Resume the webhook first: a paused or disabled webhook sends nothing.',
      );
    }
    const types = expandSelectors(endpoint.eventTypes);
    const type = body?.eventType ?? types[0];
    const definition = type ? domainEvent(type) : undefined;
    if (!definition || !types.includes(definition.type)) {
      throw new BadRequestException(
        'Choose one of the event types this webhook takes.',
      );
    }
    const workspaceId =
      body?.workspaceId ??
      (endpoint.workspaceIds ?? [...ctx.live.keys()]).find((wid) =>
        ctx.live.has(wid),
      );
    const info = workspaceId ? ctx.live.get(workspaceId) : undefined;
    if (!workspaceId || !info || !coversWorkspace(endpoint, workspaceId)) {
      throw new BadRequestException(
        'Choose one of the workspaces this webhook covers.',
      );
    }
    const envelope = {
      ...buildEnvelope(
        {
          id: `test_${randomUUID()}`,
          type: definition.type,
          occurredAt: new Date(),
          actorRef: ctx.principal.actor.ref ?? null,
          actorKind: 'person',
          channel: 'rest',
          subjectType: definition.subjectType,
          subjectId: null,
          subjectName: null,
          subjectPath: null,
          data: definition.example,
        },
        { id: workspaceId, slug: info.slug, name: info.name },
        ctx.principal.actor.displayName,
      ),
      test: true as const,
    };
    const delivery = await this.store.addManualDelivery({
      tenantId: ctx.principal.tenant.id,
      endpointId: endpoint.id,
      namespaceId: workspaceId,
      eventId: null,
      eventType: definition.type,
      payload: envelope,
      requestedBy: ctx.principal.actor.ref ?? null,
    });
    await this.record(ctx, 'webhook.test_sent', endpoint, {
      eventType: definition.type,
    });
    return this.presentDelivery(ctx, delivery);
  }

  async resend(
    ctx: WebhookCallContext,
    id: string,
    deliveryId: string,
  ): Promise<TenantWebhookDeliveryDto> {
    const endpoint = await this.manageable(ctx, id);
    const { delivery } = await this.store.getDelivery(
      ctx.principal.tenant.id,
      endpoint.id,
      deliveryId,
    );
    const resent = await this.store.addManualDelivery({
      tenantId: delivery.tenantId,
      endpointId: delivery.endpointId,
      namespaceId: delivery.namespaceId,
      eventId: delivery.eventId,
      eventType: delivery.eventType,
      payload: delivery.payload,
      requestedBy: ctx.principal.actor.ref ?? null,
    });
    await this.record(ctx, 'webhook.redelivered', endpoint, {
      deliveryId: delivery.id,
      eventType: delivery.eventType,
    });
    return this.presentDelivery(ctx, resent);
  }

  async replay(
    ctx: WebhookCallContext,
    id: string,
    body: ReplayTenantWebhookDto | undefined,
  ): Promise<TenantWebhookReplayResultDto> {
    const endpoint = await this.manageable(ctx, id);
    if (endpoint.status !== 'active') {
      throw new BadRequestException(
        'Resume the webhook first: a replay to a paused or disabled webhook would only wait.',
      );
    }
    const since = new Date(typeof body?.since === 'string' ? body.since : '');
    if (Number.isNaN(since.getTime())) {
      throw new BadRequestException('since must be a date (ISO 8601).');
    }
    const queued = await this.store.replay(
      ctx.principal.tenant.id,
      endpoint.id,
      since,
      ctx.principal.actor.ref ?? null,
    );
    await this.record(ctx, 'webhook.replayed', endpoint, {
      since: since.toISOString(),
      queued,
    });
    return { queued };
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  private liveIds(ctx: WebhookCallContext): Set<string> {
    return new Set(ctx.live.keys());
  }

  private async visible(
    ctx: WebhookCallContext,
    id: string,
  ): Promise<WebhookEndpoint> {
    const endpoint = await this.store.getEndpoint(ctx.principal.tenant.id, id);
    if (!canViewEndpoint(ctx.caller, endpoint, this.liveIds(ctx))) {
      // Looks exactly like a webhook that does not exist.
      throw new NotFoundException(`Webhook ${id} not found`);
    }
    return endpoint;
  }

  private async manageable(
    ctx: WebhookCallContext,
    id: string,
  ): Promise<WebhookEndpoint> {
    const endpoint = await this.visible(ctx, id);
    if (!canManageEndpoint(ctx.caller, endpoint, this.liveIds(ctx))) {
      throw new ForbiddenException(
        endpoint.workspaceIds === null
          ? 'Only people who manage every webhook of the tenant can change a webhook for all workspaces.'
          : 'Changing this webhook needs the right to send events (webhook.manage) in every workspace it covers.',
      );
    }
    return endpoint;
  }

  private assertMaySubscribe(
    ctx: WebhookCallContext,
    workspaceIds: string[] | null,
    eventTypes: string[],
  ): void {
    const refusal = subscriptionRefusal(ctx.caller, workspaceIds, eventTypes);
    if (refusal) {
      throw refusal.startsWith('Unknown') || refusal.startsWith('Choose')
        ? new BadRequestException(refusal)
        : new ForbiddenException(refusal);
    }
  }

  /** null: all workspaces. Each id must be a live workspace of the tenant. */
  private workspaceIds(
    ctx: WebhookCallContext,
    value: unknown,
  ): string[] | null {
    if (value === null) return null;
    if (!Array.isArray(value) || value.some((id) => typeof id !== 'string')) {
      throw new BadRequestException(
        'workspaceIds must be a list of ids, or null for all workspaces.',
      );
    }
    const ids = [...new Set(value as string[])];
    const unknown = ids.filter((id) => !ctx.live.has(id));
    if (unknown.length) {
      throw new BadRequestException(
        `Unknown workspace id(s): ${unknown.join(', ')}`,
      );
    }
    return ids;
  }

  private selectors(value: unknown): string[] {
    if (
      !Array.isArray(value) ||
      value.length === 0 ||
      value.length > MAX_SELECTORS ||
      value.some((item) => typeof item !== 'string')
    ) {
      throw new BadRequestException(
        `eventTypes must list 1 to ${MAX_SELECTORS} event types or categories.`,
      );
    }
    return [...new Set(value as string[])].sort();
  }

  private name(value: unknown): string {
    const name = typeof value === 'string' ? value.trim() : '';
    if (!name || name.length > MAX_NAME) {
      throw new BadRequestException(
        `A webhook needs a name of 1 to ${MAX_NAME} characters.`,
      );
    }
    return name;
  }

  private description(value: unknown): string | null {
    if (value === null || value === undefined) return null;
    if (typeof value !== 'string' || value.length > MAX_DESCRIPTION) {
      throw new BadRequestException(
        `The description must be text of at most ${MAX_DESCRIPTION} characters.`,
      );
    }
    return value.trim() || null;
  }

  /**
   * http or https; a host that resolves to an address the target policy
   * refuses is refused now. One that does not resolve from here is taken: it
   * may exist only where requests go out, and every request checks again.
   */
  private async url(value: unknown): Promise<string> {
    const url = typeof value === 'string' ? value.trim() : '';
    if (!url || url.length > MAX_URL) {
      throw new BadRequestException(
        `A webhook needs a URL of at most ${MAX_URL} characters.`,
      );
    }
    try {
      await assertResolvesAllowed(url, webhookTargetPolicy(), 'The URL');
    } catch (error) {
      if (error instanceof BlockedTargetError) {
        throw new BadRequestException(error.message);
      }
      throw new BadRequestException(
        `The URL's host could not be looked up: ${(error as Error).message}`,
      );
    }
    return url;
  }

  /** A chat destination's stored configuration, secrets decrypted. */
  private configOf(endpoint: WebhookEndpoint): DestinationConfig {
    try {
      return storedConfig(endpoint, this.crypto);
    } catch {
      // Unreadable (the key changed): every secret has to be entered again.
      return { settings: endpoint.settings, credentials: {} };
    }
  }

  /** The stored secrets as previews, for people who manage the webhook. */
  private credentialPreviews(
    endpoint: WebhookEndpoint,
    destination: WebhookDestination,
  ): { key: string; preview: string }[] {
    const { credentials } = this.configOf(endpoint);
    return destination.fields
      .filter((field) => field.secret && credentials[field.key])
      .map((field) => ({
        key: field.key,
        preview: credentialPreview(credentials[field.key]),
      }));
  }

  private secretOf(endpoint: WebhookEndpoint): TenantWebhookSecretDto {
    const { current, previous } = signingSecrets(endpoint);
    return {
      secret: this.crypto.decryptString(current),
      previousSecret: previous ? this.crypto.decryptString(previous) : null,
      previousSecretExpiresAt: previous
        ? endpoint.previousSecretExpiresAt
        : null,
    };
  }

  /** Tenant activity: who made, changed, paused or deleted which webhook. */
  private record(
    ctx: WebhookCallContext,
    action: string,
    endpoint: WebhookEndpoint,
    extra: Record<string, unknown> = {},
  ): Promise<void> {
    return this.tenancy.recordTenantEvent(
      ctx.principal.tenant.id,
      ctx.principal.actor.ref,
      action,
      {
        webhookId: endpoint.id,
        name: endpoint.name,
        kind: endpoint.kind,
        // The origin only: URLs often carry a token in their path.
        target: originOf(endpoint.url),
        workspaceIds: endpoint.workspaceIds,
        eventTypes: endpoint.eventTypes,
        status: endpoint.status,
        ...extra,
      },
    );
  }

  private async present(
    ctx: WebhookCallContext,
    endpoints: WebhookEndpoint[],
  ): Promise<TenantWebhookDto[]> {
    const live = this.liveIds(ctx);
    const all = canManageAll(ctx.caller);
    // A workspace the caller cannot see stays unnamed: not even its id.
    const seen = (id: string) =>
      ctx.live.has(id) && (all || ctx.caller.workspaces.has(id));
    const health = await this.store.health(
      ctx.principal.tenant.id,
      endpoints.map((e) => e.id),
    );
    const subs = [
      ...new Set(
        endpoints
          .map((e) => e.createdBy)
          .filter((ref): ref is string => Boolean(ref?.startsWith('user:')))
          .map((ref) => ref.slice('user:'.length)),
      ),
    ];
    const names = await this.tenancy.principalNames(subs);
    return endpoints.map((endpoint) => {
      const manage = canManageEndpoint(ctx.caller, endpoint, live);
      const covered = (endpoint.workspaceIds ?? [...ctx.live.keys()]).filter(
        seen,
      );
      const destination = destinationFor(endpoint.kind);
      let preview: string | null = null;
      if (destination.signed) {
        preview = 'whsec_…';
        try {
          preview = secretPreview(
            this.crypto.decryptString(endpoint.secretEnc),
          );
        } catch {
          // An unreadable secret (key changed) shows as unknown.
        }
      }
      const { previous } = signingSecrets(endpoint);
      return {
        id: endpoint.id,
        name: endpoint.name,
        description: endpoint.description,
        kind: destination.kind,
        provider: destination.provider,
        url: manage ? endpoint.url : redactedUrl(endpoint.url),
        settings: manage ? endpoint.settings : {},
        credentials: manage
          ? this.credentialPreviews(endpoint, destination)
          : [],
        workspaceIds:
          endpoint.workspaceIds === null
            ? null
            : endpoint.workspaceIds.filter(seen),
        workspaces: covered.map((id) => ({
          id,
          slug: ctx.live.get(id)!.slug,
          name: ctx.live.get(id)!.name,
        })),
        eventTypes: endpoint.eventTypes,
        status: endpoint.status,
        disabledReason: endpoint.disabledReason,
        secretPreview: preview,
        previousSecretExpiresAt: previous
          ? endpoint.previousSecretExpiresAt
          : null,
        payloadVersion: endpoint.payloadVersion,
        health: health.get(endpoint.id) ?? EMPTY_HEALTH,
        consecutiveFailures: endpoint.consecutiveFailures,
        failingSince: endpoint.failingSince,
        lastSuccessAt: endpoint.lastSuccessAt,
        lastFailureAt: endpoint.lastFailureAt,
        canManage: manage,
        createdBy: endpoint.createdBy,
        createdByName: endpoint.createdBy?.startsWith('user:')
          ? (names.get(endpoint.createdBy.slice('user:'.length))?.displayName ??
            null)
          : null,
        createdAt: endpoint.createdAt,
        updatedAt: endpoint.updatedAt,
      };
    });
  }

  private presentDelivery(
    ctx: WebhookCallContext,
    delivery: WebhookDelivery,
  ): TenantWebhookDeliveryDto {
    return {
      id: delivery.id,
      endpointId: delivery.endpointId,
      workspaceId: delivery.namespaceId,
      workspaceSlug: delivery.namespaceId
        ? (ctx.live.get(delivery.namespaceId)?.slug ?? null)
        : null,
      eventId: delivery.eventId,
      eventType: delivery.eventType,
      status: delivery.status,
      attempts: delivery.attempts,
      nextAttemptAt: delivery.nextAttemptAt,
      manual: delivery.manual,
      requestedBy: delivery.requestedBy,
      lastStatus: delivery.lastStatus,
      lastError: delivery.lastError,
      createdAt: delivery.createdAt,
      finishedAt: delivery.finishedAt,
    };
  }
}

/** Runs a destination check; what a person must fix becomes a 400. */
function checked<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof DestinationConfigError) {
      throw new BadRequestException(error.message);
    }
    throw error;
  }
}

/**
 * What a create or an update may say about where it sends: a custom webhook
 * has a URL and nothing else; a chat app has settings and credentials, never
 * a URL (its target is its app's, from its configuration).
 */
function assertTargetShape(
  destination: WebhookDestination,
  body:
    { url?: unknown; settings?: unknown; credentials?: unknown } | undefined,
): void {
  if (destination.ownUrl) {
    if (body?.settings !== undefined || body?.credentials !== undefined) {
      throw new BadRequestException(
        'A custom webhook has a URL, no settings or credentials.',
      );
    }
  } else if (body?.url !== undefined) {
    throw new BadRequestException(
      `A ${destination.kind} webhook is configured with settings and credentials, not a URL.`,
    );
  }
}

/** Only custom webhooks are signed: chat apps get no secret to verify. */
function assertSigned(endpoint: WebhookEndpoint): void {
  if (!destinationFor(endpoint.kind).signed) {
    throw new BadRequestException(
      `A ${endpoint.kind} webhook is not signed: it has no signing secret.`,
    );
  }
}

export function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return 'invalid URL';
  }
}

/** A URL as shown to who may not change it: the origin, the rest elided. */
export function redactedUrl(url: string): string {
  return `${originOf(url)}/…`;
}

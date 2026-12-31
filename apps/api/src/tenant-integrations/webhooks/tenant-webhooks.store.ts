import * as crypto from 'node:crypto';
import {
  Injectable,
  NotFoundException,
  OnApplicationShutdown,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { createPgPool } from '../../db/pg-pool';
import {
  PUBLIC_SEARCH_PATH_OPTION,
  publicConnectionString,
} from '../../registry/namespace-registry.sql';
import { WEBHOOK_NOTIFY_CHANNEL } from './webhooks.sql';

export type WebhookEndpointStatus = 'active' | 'paused' | 'disabled';
export type WebhookDeliveryStatus =
  'pending' | 'sending' | 'succeeded' | 'failed' | 'gave_up';

/** A stored endpoint; the secrets stay encrypted. */
export interface WebhookEndpoint {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  /** custom: the target. A chat kind: where it sends, without its token. */
  url: string;
  /** destinations/destination.ts DESTINATION_KINDS; `custom` before them. */
  kind: string;
  /** A chat kind's settings that are not secret. */
  settings: Record<string, string | boolean>;
  /** A chat kind's secrets, one encrypted JSON object; null for custom. */
  credentialsEnc: string | null;
  /** Null: every workspace of the tenant, later ones too. */
  workspaceIds: string[] | null;
  eventTypes: string[];
  payloadVersion: string;
  secretEnc: string;
  previousSecretEnc: string | null;
  previousSecretExpiresAt: Date | null;
  status: WebhookEndpointStatus;
  disabledReason: string | null;
  consecutiveFailures: number;
  failingSince: Date | null;
  lastSuccessAt: Date | null;
  lastFailureAt: Date | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface WebhookDelivery {
  id: string;
  tenantId: string;
  endpointId: string;
  namespaceId: string | null;
  eventId: string | null;
  eventType: string;
  payload: Record<string, unknown>;
  status: WebhookDeliveryStatus;
  attempts: number;
  nextAttemptAt: Date;
  manual: boolean;
  requestedBy: string | null;
  lastStatus: number | null;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
  finishedAt: Date | null;
}

export interface WebhookAttempt {
  id: string;
  deliveryId: string;
  attempt: number;
  startedAt: Date;
  durationMs: number | null;
  url: string;
  requestHeaders: Record<string, string>;
  responseStatus: number | null;
  responseHeaders: Record<string, string> | null;
  responseBody: string | null;
  error: string | null;
}

export interface EndpointHealth {
  succeeded24h: number;
  failed24h: number;
  succeeded7d: number;
  failed7d: number;
  pending: number;
  lastDeliveryAt: Date | null;
}

export interface NewDelivery {
  tenantId: string;
  endpointId: string;
  namespaceId: string | null;
  eventId: string | null;
  eventType: string;
  payload: Record<string, unknown>;
}

/** What one caller may read of a delivery log: per workspace, which event types. */
export interface DeliveryScope {
  workspaceId: string;
  eventTypes: string[];
}

export interface DeliveryQuery {
  status?: WebhookDeliveryStatus;
  eventType?: string;
  workspaceId?: string;
  /** Deliveries made before this one (cursor: a delivery id of this endpoint). */
  before?: string;
  limit?: number;
  /** Null: everything (manages every webhook). Else only these pairs. */
  scope?: DeliveryScope[] | null;
}

/** Most deliveries one replay queues. */
export const REPLAY_CAP = 5000;

/** `(namespace_id, event_type)` pairs a caller may read, as two parallel arrays. */
function scopeArrays(
  scope: DeliveryScope[] | null | undefined,
): [string[] | null, string[] | null] {
  if (!scope) return [null, null];
  const ws: string[] = [];
  const types: string[] = [];
  for (const entry of scope) {
    for (const type of entry.eventTypes) {
      ws.push(entry.workspaceId);
      types.push(type);
    }
  }
  return [ws, types];
}

/** The SQL condition for a scope, given the placeholders of its arrays. */
const SCOPE_SQL = (ws: string, types: string) =>
  `(${ws}::uuid[] IS NULL OR (namespace_id, event_type) IN (
     SELECT * FROM unnest(${ws}::uuid[], ${types}::text[])))`;

const ENDPOINT_COLUMNS = `id, tenant_id, name, description, url, kind, settings, credentials_enc,
  workspace_ids, event_types,
  payload_version, secret_enc, previous_secret_enc, previous_secret_expires_at, status,
  disabled_reason, consecutive_failures, failing_since, last_success_at, last_failure_at,
  created_by, updated_by, created_at, updated_at`;

const DELIVERY_COLUMNS = `id, tenant_id, endpoint_id, namespace_id, event_id, event_type, payload,
  status, attempts, next_attempt_at, manual, requested_by, last_status, last_error,
  created_at, updated_at, finished_at`;

/** How long a worker holds a delivery it is sending. */
const LEASE_SECONDS = 60;

type Row = Record<string, any>;

function toEndpoint(row: Row): WebhookEndpoint {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name,
    description: row.description,
    url: row.url,
    kind: row.kind ?? 'custom',
    settings: row.settings ?? {},
    credentialsEnc: row.credentials_enc ?? null,
    workspaceIds: row.workspace_ids,
    eventTypes: row.event_types ?? [],
    payloadVersion: row.payload_version,
    secretEnc: row.secret_enc,
    previousSecretEnc: row.previous_secret_enc,
    previousSecretExpiresAt: row.previous_secret_expires_at,
    status: row.status,
    disabledReason: row.disabled_reason,
    consecutiveFailures: row.consecutive_failures,
    failingSince: row.failing_since,
    lastSuccessAt: row.last_success_at,
    lastFailureAt: row.last_failure_at,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toDelivery(row: Row): WebhookDelivery {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    endpointId: row.endpoint_id,
    namespaceId: row.namespace_id,
    eventId: row.event_id,
    eventType: row.event_type,
    payload: row.payload,
    status: row.status,
    attempts: row.attempts,
    nextAttemptAt: row.next_attempt_at,
    manual: row.manual,
    requestedBy: row.requested_by,
    lastStatus: row.last_status,
    lastError: row.last_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    finishedAt: row.finished_at,
  };
}

function toAttempt(row: Row): WebhookAttempt {
  return {
    id: row.id,
    deliveryId: row.delivery_id,
    attempt: row.attempt,
    startedAt: row.started_at,
    durationMs: row.duration_ms,
    url: row.url,
    requestHeaders: row.request_headers ?? {},
    responseStatus: row.response_status,
    responseHeaders: row.response_headers,
    responseBody: row.response_body,
    error: row.error,
  };
}

/**
 * Tenant webhooks in the control database (webhooks.sql.ts): endpoints, the
 * deliveries fanned out to them, and every try. Who may do what is decided by
 * the caller; this stores, claims and reports.
 */
@Injectable()
export class TenantWebhooksStore implements OnApplicationShutdown {
  private readonly pool = createPgPool('tenant-webhooks', {
    connectionString: publicConnectionString(),
    options: PUBLIC_SEARCH_PATH_OPTION,
    max: 4,
  });

  /**
   * After every onModuleDestroy, so the delivery worker has given back its
   * LISTEN connection: ending the pool waits for all of its clients.
   */
  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }

  /** A dedicated connection, for LISTEN. */
  connect(): Promise<PoolClient> {
    return this.pool.connect();
  }

  // ── Endpoints ───────────────────────────────────────────────────────────

  async listEndpoints(tenantId: string): Promise<WebhookEndpoint[]> {
    const { rows } = await this.pool.query(
      `SELECT ${ENDPOINT_COLUMNS} FROM iam_webhook_endpoints
        WHERE tenant_id = $1 AND deleted_at IS NULL
        ORDER BY lower(name), created_at`,
      [tenantId],
    );
    return rows.map(toEndpoint);
  }

  /** Endpoints that get new deliveries: active and paused, not disabled. */
  async receivingEndpoints(tenantId: string): Promise<WebhookEndpoint[]> {
    const { rows } = await this.pool.query(
      `SELECT ${ENDPOINT_COLUMNS} FROM iam_webhook_endpoints
        WHERE tenant_id = $1 AND deleted_at IS NULL
          AND status IN ('active', 'paused')`,
      [tenantId],
    );
    return rows.map(toEndpoint);
  }

  async getEndpoint(tenantId: string, id: string): Promise<WebhookEndpoint> {
    const { rows } = await this.pool.query(
      `SELECT ${ENDPOINT_COLUMNS} FROM iam_webhook_endpoints
        WHERE id::text = $1 AND tenant_id = $2 AND deleted_at IS NULL`,
      [id, tenantId],
    );
    if (!rows[0]) throw new NotFoundException(`Webhook ${id} not found`);
    return toEndpoint(rows[0]);
  }

  /** Any endpoint by id, deleted ones too, for the delivery worker. */
  async endpointById(id: string): Promise<WebhookEndpoint | null> {
    const { rows } = await this.pool.query(
      `SELECT ${ENDPOINT_COLUMNS}, deleted_at FROM iam_webhook_endpoints WHERE id = $1`,
      [id],
    );
    if (!rows[0] || rows[0].deleted_at) return null;
    return toEndpoint(rows[0]);
  }

  async createEndpoint(input: {
    tenantId: string;
    name: string;
    description: string | null;
    url: string;
    kind: string;
    settings: Record<string, string | boolean>;
    credentialsEnc: string | null;
    workspaceIds: string[] | null;
    eventTypes: string[];
    secretEnc: string;
    status: WebhookEndpointStatus;
    createdBy: string | null;
  }): Promise<WebhookEndpoint> {
    const { rows } = await this.pool.query(
      `INSERT INTO iam_webhook_endpoints
         (id, tenant_id, name, description, url, kind, settings, credentials_enc,
          workspace_ids, event_types, secret_enc, status, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9::uuid[], $10::text[], $11, $12,
               $13, $13)
       RETURNING ${ENDPOINT_COLUMNS}`,
      [
        crypto.randomUUID(),
        input.tenantId,
        input.name,
        input.description,
        input.url,
        input.kind,
        JSON.stringify(input.settings),
        input.credentialsEnc,
        input.workspaceIds,
        input.eventTypes,
        input.secretEnc,
        input.status,
        input.createdBy,
      ],
    );
    return toEndpoint(rows[0]);
  }

  async updateEndpoint(
    tenantId: string,
    id: string,
    change: {
      name?: string;
      description?: string | null;
      url?: string;
      settings?: Record<string, string | boolean>;
      credentialsEnc?: string | null;
      workspaceIds?: string[] | null;
      eventTypes?: string[];
      updatedBy: string | null;
    },
  ): Promise<WebhookEndpoint> {
    const current = await this.getEndpoint(tenantId, id);
    const { rows } = await this.pool.query(
      `UPDATE iam_webhook_endpoints
          SET name = $2, description = $3, url = $4, workspace_ids = $5::uuid[],
              event_types = $6::text[], updated_by = $7, settings = $8::jsonb,
              credentials_enc = $9, updated_at = now()
        WHERE id = $1
        RETURNING ${ENDPOINT_COLUMNS}`,
      [
        current.id,
        change.name ?? current.name,
        change.description === undefined
          ? current.description
          : change.description,
        change.url ?? current.url,
        change.workspaceIds === undefined
          ? current.workspaceIds
          : change.workspaceIds,
        change.eventTypes ?? current.eventTypes,
        change.updatedBy,
        JSON.stringify(change.settings ?? current.settings),
        change.credentialsEnc === undefined
          ? current.credentialsEnc
          : change.credentialsEnc,
      ],
    );
    return toEndpoint(rows[0]);
  }

  /**
   * Pause, resume or disable. Back to active clears the failure count, so a
   * re-enabled endpoint gets the full five days again.
   */
  async setStatus(
    tenantId: string,
    id: string,
    status: WebhookEndpointStatus,
    change: { reason?: string | null; updatedBy?: string | null } = {},
  ): Promise<WebhookEndpoint> {
    const { rows } = await this.pool.query(
      `UPDATE iam_webhook_endpoints
          SET status = $3,
              disabled_reason = CASE WHEN $3 = 'disabled' THEN $4 ELSE NULL END,
              consecutive_failures = CASE WHEN $3 = 'active' THEN 0 ELSE consecutive_failures END,
              failing_since = CASE WHEN $3 = 'active' THEN NULL ELSE failing_since END,
              updated_by = COALESCE($5, updated_by),
              updated_at = now()
        WHERE id::text = $1 AND tenant_id = $2 AND deleted_at IS NULL
        RETURNING ${ENDPOINT_COLUMNS}`,
      [id, tenantId, status, change.reason ?? null, change.updatedBy ?? null],
    );
    if (!rows[0]) throw new NotFoundException(`Webhook ${id} not found`);
    if (status === 'disabled') {
      // A disabled webhook takes nothing new, and what waited would arrive
      // stale if it were re-enabled: it gives up now, visibly in the log.
      await this.pool.query(
        `UPDATE iam_webhook_deliveries
            SET status = 'gave_up', last_error = 'The webhook was disabled.',
                finished_at = now(), updated_at = now(), locked_until = NULL
          WHERE endpoint_id = $1 AND tenant_id = $2 AND status = 'pending'`,
        [rows[0].id, tenantId],
      );
    }
    if (status === 'active') await this.notify();
    return toEndpoint(rows[0]);
  }

  async rotateSecret(
    tenantId: string,
    id: string,
    input: {
      secretEnc: string;
      previousSecretEnc: string | null;
      previousSecretExpiresAt: Date | null;
      updatedBy: string | null;
    },
  ): Promise<WebhookEndpoint> {
    const { rows } = await this.pool.query(
      `UPDATE iam_webhook_endpoints
          SET secret_enc = $3, previous_secret_enc = $4,
              previous_secret_expires_at = $5, updated_by = $6, updated_at = now()
        WHERE id::text = $1 AND tenant_id = $2 AND deleted_at IS NULL
        RETURNING ${ENDPOINT_COLUMNS}`,
      [
        id,
        tenantId,
        input.secretEnc,
        input.previousSecretEnc,
        input.previousSecretExpiresAt,
        input.updatedBy,
      ],
    );
    if (!rows[0]) throw new NotFoundException(`Webhook ${id} not found`);
    return toEndpoint(rows[0]);
  }

  /**
   * Deletes an endpoint: nothing more is sent to it, what was waiting gives
   * up, and the row stays (without its secrets, a chat kind's token too) so
   * its activity still names it.
   */
  async deleteEndpoint(tenantId: string, id: string): Promise<WebhookEndpoint> {
    const current = await this.getEndpoint(tenantId, id);
    await this.pool.query(
      `UPDATE iam_webhook_endpoints
          SET deleted_at = now(), secret_enc = '', previous_secret_enc = NULL,
              credentials_enc = NULL, updated_at = now()
        WHERE id = $1 AND tenant_id = $2`,
      [current.id, tenantId],
    );
    await this.pool.query(
      `UPDATE iam_webhook_deliveries
          SET status = 'gave_up', last_error = 'The webhook was deleted.',
              finished_at = now(), updated_at = now(), locked_until = NULL
        WHERE endpoint_id = $1 AND tenant_id = $2 AND status IN ('pending', 'sending')`,
      [current.id, tenantId],
    );
    return current;
  }

  /** A success: the failure count and the disable clock start over. */
  async recordSuccess(id: string): Promise<void> {
    await this.pool.query(
      `UPDATE iam_webhook_endpoints
          SET consecutive_failures = 0, failing_since = NULL, last_success_at = now()
        WHERE id = $1`,
      [id],
    );
  }

  /** A failure; returns since when the endpoint has been failing. */
  async recordFailure(id: string): Promise<Date | null> {
    const { rows } = await this.pool.query<{ failing_since: Date | null }>(
      `UPDATE iam_webhook_endpoints
          SET consecutive_failures = consecutive_failures + 1,
              failing_since = COALESCE(failing_since, now()),
              last_failure_at = now()
        WHERE id = $1
        RETURNING failing_since`,
      [id],
    );
    return rows[0]?.failing_since ?? null;
  }

  async health(
    tenantId: string,
    endpointIds: string[],
  ): Promise<Map<string, EndpointHealth>> {
    const out = new Map<string, EndpointHealth>();
    if (!endpointIds.length) return out;
    const { rows } = await this.pool.query(
      `SELECT endpoint_id,
              count(*) FILTER (WHERE status = 'succeeded' AND finished_at > now() - interval '24 hours') AS s24,
              count(*) FILTER (WHERE status IN ('failed', 'gave_up') AND finished_at > now() - interval '24 hours') AS f24,
              count(*) FILTER (WHERE status = 'succeeded' AND finished_at > now() - interval '7 days') AS s7,
              count(*) FILTER (WHERE status IN ('failed', 'gave_up') AND finished_at > now() - interval '7 days') AS f7,
              count(*) FILTER (WHERE status IN ('pending', 'sending')) AS pending,
              max(created_at) AS last_delivery_at
         FROM iam_webhook_deliveries
        WHERE tenant_id = $1 AND endpoint_id = ANY($2::uuid[])
          AND created_at > now() - interval '7 days'
        GROUP BY endpoint_id`,
      [tenantId, endpointIds],
    );
    for (const row of rows) {
      out.set(row.endpoint_id, {
        succeeded24h: Number(row.s24),
        failed24h: Number(row.f24),
        succeeded7d: Number(row.s7),
        failed7d: Number(row.f7),
        pending: Number(row.pending),
        lastDeliveryAt: row.last_delivery_at,
      });
    }
    return out;
  }

  // ── Deliveries ──────────────────────────────────────────────────────────

  /**
   * One delivery per event and endpoint; deliveries that exist already are
   * kept as they are, so fanning out twice adds nothing. Rows given together
   * are a microsecond apart, in the order given: they are sent in that order,
   * and the log shows it.
   */
  async addDeliveries(rows: NewDelivery[]): Promise<number> {
    if (!rows.length) return 0;
    const result = await this.pool.query(
      `INSERT INTO iam_webhook_deliveries
         (id, tenant_id, endpoint_id, namespace_id, event_id, event_type, payload, created_at)
       SELECT id, tenant_id, endpoint_id, namespace_id, event_id, event_type, payload,
              now() + nth * interval '1 microsecond'
         FROM unnest($1::uuid[], $2::uuid[], $3::uuid[], $4::uuid[], $5::text[], $6::text[], $7::jsonb[])
              WITH ORDINALITY AS given (id, tenant_id, endpoint_id, namespace_id, event_id, event_type, payload, nth)
       ON CONFLICT (endpoint_id, event_id) WHERE manual = false AND event_id IS NOT NULL
       DO NOTHING`,
      [
        rows.map(() => crypto.randomUUID()),
        rows.map((row) => row.tenantId),
        rows.map((row) => row.endpointId),
        rows.map((row) => row.namespaceId),
        rows.map((row) => row.eventId),
        rows.map((row) => row.eventType),
        rows.map((row) => JSON.stringify(row.payload)),
      ],
    );
    if (result.rowCount) await this.notify();
    return result.rowCount ?? 0;
  }

  /** A test or a resend someone asked for: a delivery of its own. */
  async addManualDelivery(
    row: NewDelivery & { requestedBy: string | null },
  ): Promise<WebhookDelivery> {
    const { rows } = await this.pool.query(
      `INSERT INTO iam_webhook_deliveries
         (id, tenant_id, endpoint_id, namespace_id, event_id, event_type, payload,
          manual, requested_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, true, $8)
       RETURNING ${DELIVERY_COLUMNS}`,
      [
        crypto.randomUUID(),
        row.tenantId,
        row.endpointId,
        row.namespaceId,
        row.eventId,
        row.eventType,
        JSON.stringify(row.payload),
        row.requestedBy,
      ],
    );
    await this.notify();
    return toDelivery(rows[0]);
  }

  /**
   * Resends, once each, every event an endpoint has not received since a
   * moment: the events whose latest delivery failed or gave up. Tests are
   * not events and are left out; an event that was resent and arrived, or is
   * still waiting, is not sent again, so replaying twice queues nothing new.
   * At most `REPLAY_CAP` deliveries; returns how many were queued.
   */
  async replay(
    tenantId: string,
    endpointId: string,
    since: Date,
    requestedBy: string | null,
  ): Promise<number> {
    const result = await this.pool.query(
      `INSERT INTO iam_webhook_deliveries
         (id, tenant_id, endpoint_id, namespace_id, event_id, event_type, payload,
          manual, requested_by)
       SELECT gen_random_uuid(), tenant_id, endpoint_id, namespace_id, event_id,
              event_type, payload, true, $4
         FROM (
           SELECT DISTINCT ON (event_id) *
             FROM iam_webhook_deliveries
            WHERE tenant_id = $1 AND endpoint_id::text = $2
              AND event_id IS NOT NULL AND created_at >= $3
            ORDER BY event_id, created_at DESC, id DESC
         ) latest
        WHERE latest.status IN ('failed', 'gave_up')
        ORDER BY latest.created_at
        LIMIT $5`,
      [tenantId, endpointId, since, requestedBy, REPLAY_CAP],
    );
    if (result.rowCount) await this.notify();
    return result.rowCount ?? 0;
  }

  /**
   * Claims deliveries that are due, at most one per endpoint and none for an
   * endpoint that already has one being sent: one slow or dead endpoint
   * holds only its own queue. A claim is a lease; a worker that dies leaves
   * the delivery to be claimed again when it runs out.
   */
  async claimDue(limit: number): Promise<WebhookDelivery[]> {
    if (limit <= 0) return [];
    const { rows } = await this.pool.query(
      `WITH candidates AS (
         SELECT DISTINCT ON (d.endpoint_id) d.id
           FROM iam_webhook_deliveries d
           JOIN iam_webhook_endpoints e ON e.id = d.endpoint_id
          WHERE (d.status = 'pending' OR (d.status = 'sending' AND d.locked_until < now()))
            AND d.next_attempt_at <= now()
            AND e.status = 'active' AND e.deleted_at IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM iam_webhook_deliveries s
               WHERE s.endpoint_id = d.endpoint_id AND s.status = 'sending'
                 AND s.locked_until >= now() AND s.id <> d.id)
          ORDER BY d.endpoint_id, d.next_attempt_at, d.created_at
       ), picked AS (
         SELECT id FROM candidates LIMIT $1
       )
       UPDATE iam_webhook_deliveries d
          SET status = 'sending', attempts = d.attempts + 1,
              locked_until = now() + make_interval(secs => $2), updated_at = now()
         FROM picked
        WHERE d.id = picked.id
          AND (d.status = 'pending' OR (d.status = 'sending' AND d.locked_until < now()))
        RETURNING ${DELIVERY_COLUMNS.split(',')
          .map((column) => `d.${column.trim()}`)
          .join(', ')}`,
      [limit, LEASE_SECONDS],
    );
    return rows.map(toDelivery);
  }

  /** Gives a claimed delivery back untried (its endpoint was paused meanwhile). */
  async release(id: string): Promise<void> {
    await this.pool.query(
      `UPDATE iam_webhook_deliveries
          SET status = 'pending', attempts = GREATEST(attempts - 1, 0),
              locked_until = NULL, updated_at = now()
        WHERE id = $1 AND status = 'sending'`,
      [id],
    );
  }

  async finishDelivery(
    id: string,
    outcome: {
      status: WebhookDeliveryStatus;
      nextAttemptAt?: Date;
      lastStatus: number | null;
      lastError: string | null;
    },
  ): Promise<void> {
    const done = outcome.status !== 'pending';
    await this.pool.query(
      `UPDATE iam_webhook_deliveries
          SET status = $2, next_attempt_at = COALESCE($3, next_attempt_at),
              last_status = $4, last_error = $5, locked_until = NULL,
              finished_at = CASE WHEN $6 THEN now() ELSE NULL END, updated_at = now()
        WHERE id = $1`,
      [
        id,
        outcome.status,
        outcome.nextAttemptAt ?? null,
        outcome.lastStatus,
        outcome.lastError,
        done,
      ],
    );
  }

  async addAttempt(input: Omit<WebhookAttempt, 'id'>): Promise<void> {
    await this.pool.query(
      `INSERT INTO iam_webhook_attempts
         (id, delivery_id, attempt, started_at, duration_ms, url, request_headers,
          response_status, response_headers, response_body, error)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9::jsonb, $10, $11)`,
      [
        crypto.randomUUID(),
        input.deliveryId,
        input.attempt,
        input.startedAt,
        input.durationMs,
        input.url,
        JSON.stringify(input.requestHeaders),
        input.responseStatus,
        input.responseHeaders ? JSON.stringify(input.responseHeaders) : null,
        // NUL bytes are not text to PostgreSQL.
        input.responseBody?.replaceAll(String.fromCharCode(0), '') ?? null,
        input.error,
      ],
    );
  }

  async listDeliveries(
    tenantId: string,
    endpointId: string,
    query: DeliveryQuery,
  ): Promise<{ deliveries: WebhookDelivery[]; nextCursor: string | null }> {
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
    const [scopeWs, scopeTypes] = scopeArrays(query.scope);
    // The cursor is a delivery of this endpoint and tenant: the page goes on
    // after it in (created_at, id) order, so equal timestamps are not lost
    // and an id from elsewhere finds nothing.
    const { rows } = await this.pool.query(
      `SELECT ${DELIVERY_COLUMNS} FROM iam_webhook_deliveries
        WHERE tenant_id = $1 AND endpoint_id::text = $2
          AND ($3::text IS NULL OR status = $3)
          AND ($4::text IS NULL OR event_type = $4)
          AND ($5::text IS NULL OR namespace_id::text = $5)
          AND ($6::text IS NULL OR (created_at, id) < (
                SELECT c.created_at, c.id FROM iam_webhook_deliveries c
                 WHERE c.id::text = $6 AND c.tenant_id = $1 AND c.endpoint_id::text = $2))
          AND ${SCOPE_SQL('$8', '$9')}
        ORDER BY created_at DESC, id DESC
        LIMIT $7`,
      [
        tenantId,
        endpointId,
        query.status ?? null,
        query.eventType ?? null,
        query.workspaceId ?? null,
        query.before ?? null,
        limit + 1,
        scopeWs,
        scopeTypes,
      ],
    );
    const deliveries = rows.slice(0, limit).map(toDelivery);
    return {
      deliveries,
      nextCursor:
        rows.length > limit ? deliveries[deliveries.length - 1].id : null,
    };
  }

  /** One delivery of an endpoint, with its tries; 404 outside the caller's scope. */
  async getDelivery(
    tenantId: string,
    endpointId: string,
    id: string,
    scope: DeliveryScope[] | null = null,
  ): Promise<{ delivery: WebhookDelivery; attempts: WebhookAttempt[] }> {
    const [scopeWs, scopeTypes] = scopeArrays(scope);
    const { rows } = await this.pool.query(
      `SELECT ${DELIVERY_COLUMNS} FROM iam_webhook_deliveries
        WHERE id::text = $1 AND tenant_id = $2 AND endpoint_id::text = $3
          AND ${SCOPE_SQL('$4', '$5')}`,
      [id, tenantId, endpointId, scopeWs, scopeTypes],
    );
    if (!rows[0]) throw new NotFoundException(`Delivery ${id} not found`);
    const attempts = await this.pool.query(
      `SELECT * FROM iam_webhook_attempts WHERE delivery_id = $1 ORDER BY attempt, started_at`,
      [rows[0].id],
    );
    return {
      delivery: toDelivery(rows[0]),
      attempts: attempts.rows.map(toAttempt),
    };
  }

  /**
   * Drops deliveries (and their tries) older than the retention: finished
   * ones, and ones still waiting for a paused webhook, which would be stale.
   * A delivery being sent right now is left to finish.
   */
  async prune(retentionDays: number): Promise<number> {
    const result = await this.pool.query(
      `DELETE FROM iam_webhook_deliveries
        WHERE status <> 'sending'
          AND created_at < now() - make_interval(days => $1)`,
      [retentionDays],
    );
    return result.rowCount ?? 0;
  }

  // ── Workspaces ──────────────────────────────────────────────────────────

  /** The tenant of a workspace, its slug and name. */
  async workspace(namespaceId: string): Promise<{
    tenantId: string;
    slug: string;
    name: string;
  } | null> {
    const { rows } = await this.pool.query(
      `SELECT tenant_id, slug, name FROM namespaces WHERE id = $1`,
      [namespaceId],
    );
    return rows[0]
      ? { tenantId: rows[0].tenant_id, slug: rows[0].slug, name: rows[0].name }
      : null;
  }

  /** Slugs and names of a tenant's live workspaces. */
  async workspaces(
    tenantId: string,
  ): Promise<Map<string, { slug: string; name: string }>> {
    const { rows } = await this.pool.query(
      `SELECT id, slug, name FROM namespaces
        WHERE tenant_id = $1 AND status <> 'deleted'`,
      [tenantId],
    );
    return new Map(
      rows.map((row) => [row.id, { slug: row.slug, name: row.name }]),
    );
  }

  private async notify(): Promise<void> {
    await this.pool
      .query(`SELECT pg_notify($1, '')`, [WEBHOOK_NOTIFY_CHANNEL])
      .catch(() => undefined);
  }
}

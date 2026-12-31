import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { createPgPool } from '../db/pg-pool';
import { DOMAIN_EVENTS_DISPATCH_QUEUE } from '../events/domain-events.constants';
import {
  publicConnectionString,
  PUBLIC_SEARCH_PATH_OPTION,
} from '../registry/namespace-registry.sql';

const WORKER_LOCK_SCOPE = 1_127_074_643;
const FIRST_WORKER_SLOT = 10_000;

/**
 * Queues with slots of their own. Handing out domain events takes
 * milliseconds, and webhooks, incidents and agents hear of a failed scan
 * through it: behind four long jobs (an agent run, embeddings) an alert would
 * wait for minutes.
 */
const EXPRESS_QUEUES = new Set([DOMAIN_EVENTS_DISPATCH_QUEUE]);
const FIRST_EXPRESS_SLOT = 20_000;
const EXPRESS_LIMIT = 2;

/** Slots one kind of work takes turns on, and the connections it waits with. */
interface Lane {
  pool: Pool;
  firstSlot: number;
  limit: number;
}

export interface NamespaceJobIdentity {
  namespaceId?: string;
  namespaceSlug?: string;
  queue: string;
}

/**
 * Thrown when a job batch gave up waiting for a concurrency slot.
 *
 * Nothing is lost: the batch never ran, so pg-boss marks the job failed and
 * retries it on its configured schedule. The point of the ceiling is that an
 * unbounded wait is indistinguishable from a hang — the handler never runs,
 * never fails and never reports — whereas this surfaces the starvation as a
 * failure an operator can see.
 */
export class NamespaceJobSlotTimeoutError extends Error {
  constructor(
    readonly identity: NamespaceJobIdentity,
    readonly waitedMs: number,
  ) {
    super(
      `Namespace '${identity.namespaceSlug ?? identity.namespaceId ?? 'unknown'}' gave up after ${Math.round(waitedMs / 1000)}s waiting for a worker slot for ${identity.queue}; pg-boss will retry this job`,
    );
    this.name = 'NamespaceJobSlotTimeoutError';
  }
}

/**
 * Database-backed semaphore shared by every worker replica and namespace.
 *
 * Worker registrations remain active for every tenant so no tenant starves.
 * Actual pg-boss handler batches wait here before executing. Session-scoped
 * advisory locks release automatically when a worker pod or DB connection
 * dies, providing cross-replica failover without a separate coordinator.
 */
@Injectable()
export class NamespaceJobConcurrencyService implements OnApplicationShutdown {
  private readonly logger = new Logger(NamespaceJobConcurrencyService.name);
  private readonly limit = parseLimit(
    process.env.MAX_CONCURRENT_NAMESPACE_JOBS,
  );
  private readonly retryDelayMs = parseRetryDelay(
    process.env.NAMESPACE_JOB_SLOT_RETRY_MS,
  );
  private readonly waitTimeoutMs = parseWaitTimeout(
    process.env.NAMESPACE_JOB_SLOT_TIMEOUT_MS,
  );
  private readonly pool =
    this.limit === 0
      ? null
      : createPgPool('namespace-job-concurrency', {
          connectionString: publicConnectionString(),
          options: PUBLIC_SEARCH_PATH_OPTION,
          // One holder plus one waiter per configured slot is enough locally;
          // additional handlers wait in pg.Pool without consuming DB sessions.
          max: Math.max(2, this.limit * 2),
        });
  private readonly expressPool =
    this.limit === 0
      ? null
      : createPgPool('namespace-job-express', {
          connectionString: publicConnectionString(),
          options: PUBLIC_SEARCH_PATH_OPTION,
          max: EXPRESS_LIMIT * 2,
        });
  private closing = false;
  private onWaiting?: (identity: NamespaceJobIdentity) => void;

  /**
   * Observe the moment a batch starts queueing for a slot. Used by the worker
   * queue registry to distinguish "running" from "waiting for a slot" — from
   * pg-boss's side both look like a handler that has not returned yet.
   */
  setWaitObserver(observer: (identity: NamespaceJobIdentity) => void): void {
    this.onWaiting = observer;
  }

  getLimit(): number {
    return this.limit;
  }

  getWaitTimeoutMs(): number {
    return this.waitTimeoutMs;
  }

  async withSlot<T>(
    identity: NamespaceJobIdentity,
    operation: () => Promise<T>,
  ): Promise<T> {
    const lane = this.laneOf(identity.queue);
    if (!lane) return operation();
    if (this.closing) {
      throw new Error('Namespace job concurrency service is shutting down');
    }

    const client = await lane.pool.connect();
    let acquiredSlot: number | undefined;
    try {
      acquiredSlot = await this.acquire(client, identity, lane);
      return await operation();
    } finally {
      if (acquiredSlot !== undefined) {
        await client
          .query(
            'SELECT pg_advisory_unlock($1::integer, $2::integer + $3::integer)',
            [WORKER_LOCK_SCOPE, lane.firstSlot, acquiredSlot],
          )
          .catch((error) =>
            this.logger.warn(
              `Failed to release namespace job slot ${acquiredSlot}: ${String(error)}`,
            ),
          );
      }
      client.release();
    }
  }

  async close(): Promise<void> {
    this.closing = true;
    await Promise.all([this.pool?.end(), this.expressPool?.end()]);
  }

  /** Null: nothing is rationed. */
  private laneOf(queue: string): Lane | null {
    if (EXPRESS_QUEUES.has(queue) && this.expressPool) {
      return {
        pool: this.expressPool,
        firstSlot: FIRST_EXPRESS_SLOT,
        limit: EXPRESS_LIMIT,
      };
    }
    return this.pool
      ? { pool: this.pool, firstSlot: FIRST_WORKER_SLOT, limit: this.limit }
      : null;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.close();
  }

  private async acquire(
    client: PoolClient,
    identity: NamespaceJobIdentity,
    lane: Lane,
  ): Promise<number> {
    let loggedWaiting = false;
    const startedAt = Date.now();
    while (!this.closing) {
      // Start at a stable tenant-specific offset to avoid every replica always
      // contending for slot zero when the configured limit is greater than one.
      const offset = stableOffset(identity.namespaceId, lane.limit);
      for (let attempt = 0; attempt < lane.limit; attempt += 1) {
        const slot = (offset + attempt) % lane.limit;
        const { rows } = await client.query<{ acquired: boolean }>(
          `SELECT pg_try_advisory_lock(
             $1::integer,
             $2::integer + $3::integer
           ) AS acquired`,
          [WORKER_LOCK_SCOPE, lane.firstSlot, slot],
        );
        if (rows[0]?.acquired) {
          if (loggedWaiting) {
            this.logger.log(
              `Namespace '${identity.namespaceSlug ?? identity.namespaceId ?? 'unknown'}' acquired worker slot ${slot + 1}/${lane.limit} for ${identity.queue}`,
            );
          }
          return slot;
        }
      }

      if (!loggedWaiting) {
        loggedWaiting = true;
        this.logger.log(
          `Namespace '${identity.namespaceSlug ?? identity.namespaceId ?? 'unknown'}' waiting for one of ${lane.limit} global worker slot(s) for ${identity.queue}`,
        );
        this.onWaiting?.(identity);
      }

      const waitedMs = Date.now() - startedAt;
      if (this.waitTimeoutMs > 0 && waitedMs >= this.waitTimeoutMs) {
        throw new NamespaceJobSlotTimeoutError(identity, waitedMs);
      }
      await delay(this.retryDelayMs);
    }
    throw new Error(
      'Namespace job concurrency service shut down while waiting',
    );
  }
}

/**
 * Default concurrent background jobs for the whole instance.
 *
 * This is a GLOBAL semaphore: every pg-boss handler in every namespace and
 * every queue waits on it. At 1 the instance processed exactly one background
 * job at a time, so a single slow handler stalled everything else — and a
 * single wedged one stopped the app dead. Seen on desktop: one agent run hung
 * on an unresponsive local model held the only slot for hours, so scheduler
 * ticks piled up and timed out at 900s, scan hand-offs never reached the
 * autopilot, and four namespaces did nothing at all.
 *
 * Four keeps the rationing that made the limit worth having — the point is to
 * stop N namespaces stampeding one machine — while leaving room for the
 * control-plane work (a one-minute scheduler tick, a scan hand-off) to get
 * through alongside one long job. Operators who need the old behaviour can
 * still set MAX_CONCURRENT_NAMESPACE_JOBS=1.
 */
const DEFAULT_LIMIT = 4;

function parseLimit(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return DEFAULT_LIMIT;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(
      `MAX_CONCURRENT_NAMESPACE_JOBS must be an integer >= 0 (got ${JSON.stringify(raw)})`,
    );
  }
  return value;
}

/**
 * Default ceiling on how long one batch may queue for a slot: 15 minutes.
 *
 * Long enough that a genuinely busy instance still drains its backlog rather
 * than churning retries, short enough that a wedged holder becomes visible
 * within one coffee break instead of never.
 */
const DEFAULT_WAIT_TIMEOUT_MS = 15 * 60 * 1000;

function parseWaitTimeout(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return DEFAULT_WAIT_TIMEOUT_MS;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(
      `NAMESPACE_JOB_SLOT_TIMEOUT_MS must be an integer >= 0 (got ${JSON.stringify(raw)})`,
    );
  }
  return value;
}

function parseRetryDelay(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return 250;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 10) {
    throw new Error(
      `NAMESPACE_JOB_SLOT_RETRY_MS must be an integer >= 10 (got ${JSON.stringify(raw)})`,
    );
  }
  return value;
}

function stableOffset(namespaceId: string | undefined, limit: number): number {
  if (!namespaceId || limit <= 1) return 0;
  let hash = 0;
  for (const char of namespaceId) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return hash % limit;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
}

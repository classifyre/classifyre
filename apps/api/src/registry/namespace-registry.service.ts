import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationShutdown,
  OnModuleInit,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { WorkspaceFilesService } from './workspace-files.service';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { createPgPool } from '../db/pg-pool';
import {
  deployForSchema,
  ensureNamespaceRegistry,
  withDatabaseMigrationLock,
} from '../database-migrations';
import {
  isReservedSlug,
  pgBossSchemaForId,
  SLUG_RE,
  schemaForId,
  slugifyName,
} from '../namespace/namespace.constants';
import {
  DEFAULT_CATEGORY_ID,
  publicConnectionString,
  PUBLIC_SEARCH_PATH_OPTION,
} from './namespace-registry.sql';
import {
  dropTenantDatabase,
  provisionTenantDatabase,
  rememberWorkspace,
  tenantDatabaseUrl,
  workspaceDatabaseUrl,
} from '../tenant-databases';
import { withDbRetry } from '../db/db-retry';
import { isTransientDbError } from '../db/transient-db-error';
import type {
  CreateNamespaceCategoryInput,
  CreateNamespaceInput,
  Namespace,
  NamespaceCategory,
  NamespaceExternalLink,
  NamespaceExternalLinkInput,
  NamespaceLifecycleEvent,
  NamespaceStats,
  UpdateNamespaceCategoryInput,
  UpdateNamespaceInput,
} from './namespace.types';
import { CONNECTED_SOURCES } from '../source-filters';
import type { StoredPlace } from '../storage/storage.service';

/** One source's contribution to the directory-card rollup, with its latest run. */
export interface NamespaceStatsSourceRow {
  runnerStatus: string;
  latestRunnerStatus: string | null;
}

/**
 * Directory-card bucket for one source — the same mapping the sources table
 * shows per row: a claimed source whose latest run still waits PENDING for a
 * free slot reads as pending, never as running. Terminal/quiet statuses
 * (COMPLETED, WARNING, STOPPED, …) land in no badge bucket.
 */
export function classifyStatsSource(
  row: NamespaceStatsSourceRow,
): 'failing' | 'running' | 'pending' | null {
  if (row.runnerStatus === 'ERROR') return 'failing';
  if (row.runnerStatus === 'RUNNING') {
    return row.latestRunnerStatus === 'PENDING' ? 'pending' : 'running';
  }
  return null;
}

interface NamespaceRow {
  id: string;
  name: string;
  slug: string;
  schema_name: string;
  tenant_id: string;
  description: string | null;
  has_thumbnail: boolean;
  paused: boolean;
  paused_at: Date | null;
  paused_reason: string | null;
  is_public: boolean;
  settings: Record<string, unknown>;
  external_links: NamespaceExternalLink[] | null;
  created_at: Date;
  updated_at: Date;
  last_opened_at: Date | null;
}

/**
 * Columns selected for a {@link Namespace} projection. Deliberately excludes the
 * potentially large `thumbnail_blob` (bytea) — its presence is surfaced as a
 * boolean and the bytes are streamed separately by the thumbnail endpoint.
 */
const NAMESPACE_COLUMNS = `
  id, name, slug, schema_name, tenant_id, description,
  (thumbnail_blob IS NOT NULL) AS has_thumbnail,
  paused, paused_at, paused_reason, is_public,
  settings, external_links, created_at, updated_at, last_opened_at
`;

/** Max accepted decoded thumbnail size (2 MB). */
const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024;

/** Caps on the per-workspace link list, so a card stays a card. */
const MAX_EXTERNAL_LINKS = 20;
const MAX_LINK_TITLE_LENGTH = 80;
const MAX_LINK_URL_LENGTH = 2048;
const MAX_CATEGORY_TITLE_LENGTH = 60;
/** Pause reason is a one-liner on a card and a banner, not an essay. */
const MAX_PAUSED_REASON_LENGTH = 280;

interface ResolveCacheEntry {
  context: NamespaceLifecycleEvent;
  expiresAt: number;
}

const RESOLVE_CACHE_TTL_MS = 5_000;

/** Canonical UUID (as used for the immutable, internal namespace address). */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One namespace's claim on the next runner slot. */
export interface QueuedRunnerHead {
  runnerId: string;
  triggeredAt: Date;
  /** 0 = someone is waiting at a screen (MANUAL/API, or a source's first run). */
  lane: number;
  /** When this namespace last had a slot. Null means never. */
  lastServedAt: Date | null;
}

/**
 * Whether `candidate` should take the next slot ahead of `incumbent`.
 *
 * Lane first, then the namespace served longest ago, then the older ticket.
 * Exported so the ordering can be tested without a database: it is the whole
 * of the fairness policy, and getting it wrong is invisible until a tenant is
 * starved for hours (field report P1).
 */
export function preferQueued(
  candidate: QueuedRunnerHead,
  incumbent: QueuedRunnerHead,
): boolean {
  if (candidate.lane !== incumbent.lane) return candidate.lane < incumbent.lane;

  const a = candidate.lastServedAt?.getTime() ?? null;
  const b = incumbent.lastServedAt?.getTime() ?? null;
  // A namespace that has never run is the one that has waited longest.
  if (a === null && b !== null) return true;
  if (b === null && a !== null) return false;
  if (a !== null && b !== null && a !== b) return a < b;

  return candidate.triggeredAt.getTime() < incumbent.triggeredAt.getTime();
}

/**
 * Source of truth for the list of namespaces (tenants).
 *
 * Owns a `public`-pinned pg pool, resolves slugs (cached) for the request
 * pipeline, and on create/delete provisions/tears down the tenant's Postgres
 * schema. Lifecycle events let the worker manager start/stop per-namespace
 * workers. This service never touches the CLS-scoped tenant Prisma client.
 */
@Injectable()
export class NamespaceRegistryService
  implements OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger(NamespaceRegistryService.name);
  private readonly pool = createPgPool('namespace-registry', {
    connectionString: publicConnectionString(),
    options: PUBLIC_SEARCH_PATH_OPTION,
    max: 4,
  });
  /**
   * Pools on tenant databases for the few queries that read workspace schemas
   * directly (stats, the runner queue) and for creating and dropping them.
   * Insertion-ordered LRU bounded by maxResidentTenantPools so connection
   * count stays capped as tenant count grows.
   */
  private readonly tenantPools = new Map<string, Pool>();
  private readonly maxResidentTenantPools = Math.max(
    2,
    Number.parseInt(process.env.REGISTRY_MAX_TENANT_POOLS ?? '8', 10) || 8,
  );
  private readonly resolveCache = new Map<string, ResolveCacheEntry>();
  private readonly createdListeners = new Set<
    (e: NamespaceLifecycleEvent) => void | Promise<void>
  >();
  private readonly deletingListeners = new Set<
    (e: NamespaceLifecycleEvent) => void | Promise<void>
  >();
  /**
   * Fired whenever a workspace's pause state flips (pause or resume), with the
   * new state. The worker manager stops/starts the namespace's workers from
   * this; the polling reconcile covers every other process.
   */
  private readonly pauseChangedListeners = new Set<
    (e: NamespaceLifecycleEvent & { paused: boolean }) => void | Promise<void>
  >();
  /**
   * Last observed pause flag per namespace id, so the per-request pause guard
   * is one indexed lookup every few seconds rather than on every mutation.
   */
  private readonly pauseCache = new Map<
    string,
    { paused: boolean; expiresAt: number }
  >();

  /** Ends when the last caller of {@link exclusively} is done. */
  private exclusive: Promise<void> = Promise.resolve();

  constructor(
    @Optional()
    private readonly workspaceFiles?: WorkspaceFilesService,
  ) {}

  async onModuleInit(): Promise<void> {
    // The pre-boot orchestrator normally created this already. The same
    // cross-process lock makes this fallback safe on fresh multi-replica boots.
    await ensureNamespaceRegistry();
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all(
      [this.pool, ...this.tenantPools.values()].map((pool) =>
        pool.end().catch(() => undefined),
      ),
    );
  }

  /**
   * Fast connectivity check for readiness probes (G-05). Runs `SELECT 1`
   * against the control database bounded by `timeoutMs`.
   */
  async pingDatabase(timeoutMs = 2000): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Database readiness check timed out')),
          timeoutMs,
        );
        timer.unref?.();
      });
      await Promise.race([this.pool.query('SELECT 1'), timeout]);
      return true;
    } catch {
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /** The pool on the database that holds this workspace schema. */
  private poolFor(schemaName: string): Pool {
    const url = workspaceDatabaseUrl(schemaName);
    let pool = this.tenantPools.get(url);
    if (pool) {
      // Refresh LRU position.
      this.tenantPools.delete(url);
      this.tenantPools.set(url, pool);
      return pool;
    }
    pool = createPgPool('namespace-registry-tenant', {
      connectionString: url,
      options: PUBLIC_SEARCH_PATH_OPTION,
      max: 2,
    });
    this.tenantPools.set(url, pool);
    // Only reclaim pools that are completely idle (no checked-out or waiting
    // clients). Calling pool.end() on an active pool while concurrent queries
    // are in flight across >maxResidentTenantPools tenants would fail those
    // queries mid-flight. Idle connections are already closed after 30s by
    // createPgPool's idleTimeoutMillis.
    if (this.tenantPools.size > this.maxResidentTenantPools) {
      for (const [candidateUrl, candidatePool] of this.tenantPools) {
        if (this.tenantPools.size <= this.maxResidentTenantPools) break;
        if (candidateUrl === url) continue;
        if (
          candidatePool.totalCount === 0 &&
          candidatePool.waitingCount === 0
        ) {
          this.tenantPools.delete(candidateUrl);
          void candidatePool.end().catch(() => undefined);
        }
      }
    }
    return pool;
  }

  onCreated(fn: (e: NamespaceLifecycleEvent) => void | Promise<void>): void {
    this.createdListeners.add(fn);
  }

  onDeleting(fn: (e: NamespaceLifecycleEvent) => void | Promise<void>): void {
    this.deletingListeners.add(fn);
  }

  onPauseChanged(
    fn: (
      e: NamespaceLifecycleEvent & { paused: boolean },
    ) => void | Promise<void>,
  ): void {
    this.pauseChangedListeners.add(fn);
  }

  /**
   * Whether the workspace is currently paused. Cached for
   * {@link RESOLVE_CACHE_TTL_MS} — a pause takes effect on the guard within
   * seconds, which is immediate enough for an operator toggle, while a resume
   * is picked up just as fast.
   */
  async isPaused(namespaceId: string): Promise<boolean> {
    const hit = this.pauseCache.get(namespaceId);
    if (hit && hit.expiresAt > Date.now()) return hit.paused;
    const { rows } = await this.pool.query<{ paused: boolean }>(
      `SELECT paused FROM namespaces WHERE id = $1`,
      [namespaceId],
    );
    // A namespace that no longer resolves is not "paused": it is gone, and the
    // request pipeline 404s it before any pause check matters.
    const paused = rows[0]?.paused ?? false;
    this.pauseCache.set(namespaceId, {
      paused,
      expiresAt: Date.now() + RESOLVE_CACHE_TTL_MS,
    });
    return paused;
  }

  /**
   * Cached resolution used by the request pipeline. The leading path segment is
   * either the immutable namespace UUID (internal service-to-service calls) or
   * the editable slug (web app); both resolve to the same tenant.
   */
  async resolve(segment: string): Promise<NamespaceLifecycleEvent | null> {
    const hit = this.resolveCache.get(segment);
    if (hit && hit.expiresAt > Date.now()) return hit.context;

    const byId = UUID_RE.test(segment);
    let rows: Array<
      Pick<NamespaceRow, 'id' | 'slug' | 'schema_name' | 'tenant_id'> & {
        migration_error: string | null;
      }
    >;
    try {
      // Every request on a page passes through here, so a momentary registry
      // hiccup would otherwise fail the whole view at once.
      ({ rows } = await withDbRetry(
        () =>
          this.pool.query(
            `SELECT id, slug, schema_name, tenant_id,
                    (SELECT t.migration_error FROM iam_tenants t
                      WHERE t.id = namespaces.tenant_id) AS migration_error
               FROM namespaces
               WHERE ${byId ? 'id = $1' : 'slug = $1'}
                 AND status = 'active'`,
            [segment],
          ),
        { label: `namespace resolve '${segment}'` },
      ));
    } catch (error) {
      // A stale entry is deliberately kept until a query replaces it: the
      // slug → schema mapping barely ever changes, so serving it beats failing
      // the request while the database is briefly unreachable. Invalidation on
      // rename/delete is explicit (`resolveCache.delete`), not TTL-driven.
      if (hit && isTransientDbError(error)) {
        this.logger.warn(
          `Registry unavailable while resolving '${segment}'; serving cached namespace: ${String(error)}`,
        );
        return hit.context;
      }
      this.resolveCache.delete(segment);
      throw error;
    }

    const row = rows[0];
    if (!row) {
      // Renamed or deleted: drop the entry the stale-serving path above keeps.
      this.resolveCache.delete(segment);
      return null;
    }
    if (row.migration_error) {
      // Its tenant's upgrade failed at boot; the other tenants keep working.
      throw new ServiceUnavailableException(
        'This workspace is unavailable: its upgrade failed. An operator sees the error on the Platform page.',
      );
    }
    rememberWorkspace(row.schema_name, row.tenant_id);
    const ctx: NamespaceLifecycleEvent = {
      namespaceId: row.id,
      slug: row.slug,
      schemaName: row.schema_name,
    };
    this.resolveCache.set(segment, {
      context: ctx,
      expiresAt: Date.now() + RESOLVE_CACHE_TTL_MS,
    });
    return ctx;
  }

  async list(): Promise<Namespace[]> {
    const { rows } = await this.pool.query<NamespaceRow>(
      `SELECT ${NAMESPACE_COLUMNS} FROM namespaces
         WHERE status = 'active' ORDER BY created_at ASC`,
    );
    // One extra round trip for every workspace's categories rather than N, and
    // no join — the projection above is already wide and a join would multiply
    // the (thumbnail-free but still chunky) namespace rows per category.
    const categories = await this.categoriesByNamespace(rows.map((r) => r.id));
    return rows.map((r) => this.toNamespace(r, categories.get(r.id) ?? []));
  }

  async get(id: string): Promise<Namespace> {
    const { rows } = await this.pool.query<NamespaceRow>(
      `SELECT ${NAMESPACE_COLUMNS} FROM namespaces
         WHERE id = $1 AND status = 'active'`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException(`Unknown namespace '${id}'`);
    return this.toNamespace(rows[0], await this.categoryIdsFor(id));
  }

  /** Category ids per namespace id, in stable (title) order. */
  private async categoriesByNamespace(
    ids: string[],
  ): Promise<Map<string, string[]>> {
    const byNamespace = new Map<string, string[]>();
    if (ids.length === 0) return byNamespace;
    const { rows } = await this.pool.query<{
      namespace_id: string;
      category_id: string;
    }>(
      `SELECT m.namespace_id, m.category_id
         FROM namespace_category_members m
         JOIN namespace_categories c ON c.id = m.category_id
        WHERE m.namespace_id = ANY($1::uuid[])
        ORDER BY lower(c.title) ASC`,
      [ids],
    );
    for (const row of rows) {
      const current = byNamespace.get(row.namespace_id);
      if (current) current.push(row.category_id);
      else byNamespace.set(row.namespace_id, [row.category_id]);
    }
    return byNamespace;
  }

  private async categoryIdsFor(id: string): Promise<string[]> {
    return (await this.categoriesByNamespace([id])).get(id) ?? [];
  }

  /**
   * Replace a workspace's categories.
   *
   * An empty (or unknown-only) set is not rejected: it resolves to the default
   * category, because "a workspace is always in a category" is the invariant the
   * grouped directory relies on — a workspace with none would simply vanish
   * from the listing.
   */
  private async setCategories(
    namespaceId: string,
    requested: string[],
  ): Promise<void> {
    const unique = [
      ...new Set(requested.map((id) => id.trim()).filter(Boolean)),
    ];
    let valid: string[] = [];
    if (unique.length > 0) {
      const { rows } = await this.pool.query<{ id: string }>(
        'SELECT id FROM namespace_categories WHERE id = ANY($1::uuid[])',
        [unique],
      );
      valid = rows.map((row) => row.id);
      const unknown = unique.filter((id) => !valid.includes(id));
      if (unknown.length > 0) {
        throw new BadRequestException(
          `Unknown workspace ${unknown.length === 1 ? 'category' : 'categories'}: ${unknown.join(', ')}`,
        );
      }
    }
    if (valid.length === 0) valid = [DEFAULT_CATEGORY_ID];

    await this.pool.query(
      `DELETE FROM namespace_category_members
        WHERE namespace_id = $1 AND category_id <> ALL($2::uuid[])`,
      [namespaceId, valid],
    );
    await this.pool.query(
      `INSERT INTO namespace_category_members (namespace_id, category_id)
       SELECT $1, unnest($2::uuid[])
       ON CONFLICT DO NOTHING`,
      [namespaceId, valid],
    );
  }

  /**
   * Per-namespace source rollups for the workspace directory cards. One
   * schema-qualified query per active local namespace (few namespaces on the
   * landing page); a provisioning/missing schema degrades to zeroes.
   *
   * Buckets mirror the per-row mapping the sources table shows (see
   * source.service): requesting a run claims the source as RUNNING while the
   * run itself still waits PENDING for a free slot, and that queued scan must
   * read as pending, never as running.
   */
  async stats(): Promise<NamespaceStats[]> {
    const namespaces = await this.list();
    return Promise.all(
      namespaces.map(async (ns) => {
        const zero = {
          id: ns.id,
          totalSources: 0,
          failingSources: 0,
          runningSources: 0,
          pendingSources: 0,
        };
        try {
          const { rows } = await this.poolFor(
            ns.schemaName,
          ).query<NamespaceStatsSourceRow>(
            `SELECT s.runner_status AS "runnerStatus",
                    (SELECT r.status FROM "${ns.schemaName}".runners r
                     WHERE r.source_id = s.id
                     ORDER BY r.triggered_at DESC LIMIT 1) AS "latestRunnerStatus"
             FROM "${ns.schemaName}".sources s
             WHERE s.type::text NOT IN (${CONNECTED_SOURCES.type.notIn.map((type) => `'${type}'`).join(', ')})`,
          );
          const counts = { ...zero };
          counts.totalSources = rows.length;
          for (const row of rows) {
            const bucket = classifyStatsSource(row);
            if (bucket === 'failing') counts.failingSources += 1;
            else if (bucket === 'running') counts.runningSources += 1;
            else if (bucket === 'pending') counts.pendingSources += 1;
          }
          return counts;
        } catch {
          return zero;
        }
      }),
    );
  }

  /**
   * Rows in `status` across every active local tenant, for deployment-wide caps.
   *
   * Anything counted through `PrismaService` is answered by a schema-scoped
   * client, so a "global" limit expressed that way is silently per-namespace and
   * the real ceiling is the limit times the number of workspaces. That is how
   * MAX_CONCURRENT_RUNNERS came to allow 8 concurrent scans on a box configured
   * for 2. Contention is for one machine's cores and memory, so the count has to
   * span schemas the way the contention does.
   *
   * One UNION ALL over a handful of schemas, on the shared public pool. A schema
   * that is mid-provision or mid-drop contributes nothing rather than failing the
   * query -- the caller is deciding whether to start more work, and a transient
   * registry hiccup should not read as "the deployment is idle".
   */
  async countRowsAcrossNamespaces(
    table: 'runners' | 'workflow_runs',
    where: string,
  ): Promise<number> {
    const namespaces = await this.list();
    if (namespaces.length === 0) return 0;
    const counts = await Promise.all(
      namespaces.map(async (ns) => {
        try {
          const { rows } = await this.poolFor(ns.schemaName).query<{
            count: number;
          }>(
            `SELECT count(*)::int AS count FROM "${ns.schemaName}"."${table}" WHERE ${where}`,
          );
          return rows[0]?.count ?? 0;
        } catch (error) {
          this.logger.warn(
            `Cross-namespace count on "${ns.schemaName}"."${table}" failed, treating as 0: ${String(error)}`,
          );
          return 0;
        }
      }),
    );
    return counts.reduce((sum, n) => sum + n, 0);
  }

  /**
   * Run `work` while no other process of the installation runs any under the
   * same name: to count something across workspaces and act on the answer. The
   * lock belongs to a transaction, so it also holds behind a pooler. Keep the
   * work short, and do not nest it.
   */
  async exclusively<T>(name: string, work: () => Promise<T>): Promise<T> {
    // One after the other in this process, before a connection is taken: the
    // pool is small, `work` needs one of its own, and everybody waiting for
    // the lock on the last connections would wait for ever.
    const before = this.exclusive;
    let done: () => void = () => undefined;
    this.exclusive = new Promise<void>((resolve) => (done = resolve));
    await before;
    try {
      return await this.locked(name, work);
    } finally {
      done();
    }
  }

  private async locked<T>(name: string, work: () => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [name]);
      return await work();
    } finally {
      // Nothing was written here: the end of the transaction is the unlock.
      const failed = await client.query('ROLLBACK').then(
        () => undefined,
        (error: Error) => error,
      );
      client.release(failed);
    }
  }

  /**
   * The next runner to promote, across every namespace.
   *
   * The concurrency cap spans namespaces (see countRowsAcrossNamespaces), so
   * the queue has to as well. Promoting only within the namespace whose run
   * just finished left every other namespace's queued runs stranded: nothing
   * in their own namespace ever finished to promote them. Observed on
   * 2026-09-14: two queued runs in two namespaces, an idle runner slot, and
   * nothing started for as long as anyone waited.
   *
   * Global FIFO fixed that and introduced a second unfairness: it is fair per
   * *run*, not per tenant. A busy namespace with frequent scheduled runs can
   * repeatedly hold the oldest ticket while long scans occupy the slot —
   * starving other namespaces of scans and connection tests (field report P1).
   *
   * So the choice is made in two steps:
   *
   * 1. **Lane.** A MANUAL run and a source's first run go ahead of scheduled
   *    sweeps. Both are someone waiting at a screen; a sweep is not.
   * 2. **Round robin.** Within the highest lane that has anyone queued, the
   *    namespace served longest ago goes first — never served at all counts as
   *    longest. A namespace that just had a slot goes to the back however
   *    quickly it re-enqueues, which is the property global FIFO lacked.
   *
   * Ties inside a namespace are still oldest-first, so no run can be starved
   * by a newer one from its own workspace.
   *
   * A namespace whose workspace is at its own scans-at-once cap (Settings) is
   * left out of the round: its queued run cannot start, and offering it would
   * stall every namespace behind it while slots sit free.
   */
  async findNextPendingRunner(): Promise<{
    namespace: Namespace;
    runnerId: string;
    triggeredAt: Date;
    lane: number;
    lastServedAt: Date | null;
  } | null> {
    const namespaces = await this.list();
    const heads = await Promise.all(
      namespaces.map(async (namespace) => {
        try {
          const schema = namespace.schemaName;
          const { rows } = await this.poolFor(schema).query<{
            id: string;
            triggered_at: Date;
            lane: number;
            last_served_at: Date | null;
          }>(
            // One round trip per namespace: the head of its queue, and when it
            // last had a slot. `last_served_at` is a MAX over an indexed
            // column, so it costs an index probe rather than a scan.
            `SELECT r.id,
                    r.triggered_at,
                    CASE
                      WHEN r.trigger_type IN ('MANUAL', 'API') THEN 0
                      WHEN NOT EXISTS (
                        SELECT 1 FROM "${schema}"."runners" c
                         WHERE c.source_id = r.source_id
                           AND c.status = 'COMPLETED'
                      ) THEN 0
                      ELSE 1
                    END AS lane,
                    (SELECT MAX(started_at) FROM "${schema}"."runners")
                      AS last_served_at
               FROM "${schema}"."runners" r
              WHERE r.status = 'PENDING' AND r.started_at IS NULL
                -- A workspace already at the scans-at-once cap it set in
                -- Settings cannot start this run, so it must not be offered:
                -- it would keep winning the round robin (its last_served_at
                -- never advances) and the claim would be refused every time,
                -- stalling the queue of every other namespace behind it.
                AND (
                  COALESCE((SELECT s.max_concurrent_runners
                              FROM "${schema}"."instance_settings" s
                             WHERE s.id = 1), 0) = 0
                  OR (SELECT count(*) FROM "${schema}"."runners" x
                       WHERE x.status = 'RUNNING')
                     < (SELECT s.max_concurrent_runners
                          FROM "${schema}"."instance_settings" s
                         WHERE s.id = 1)
                )
              ORDER BY lane ASC, r.triggered_at ASC
              LIMIT 1`,
          );
          const row = rows[0];
          return row
            ? {
                namespace,
                runnerId: row.id,
                triggeredAt: row.triggered_at,
                lane: Number(row.lane),
                lastServedAt: row.last_served_at,
              }
            : null;
        } catch (error) {
          this.logger.warn(
            `Pending-runner lookup on "${namespace.schemaName}" failed, skipping it: ${String(error)}`,
          );
          return null;
        }
      }),
    );
    return heads.reduce<(typeof heads)[number]>(
      (best, head) =>
        head && (!best || preferQueued(head, best)) ? head : best,
      null,
    );
  }

  /** Raw thumbnail bytes for the streaming endpoint, or null when unset. */
  async getThumbnail(
    id: string,
  ): Promise<{ blob: Buffer; mime: string } | null> {
    const { rows } = await this.pool.query<{
      thumbnail_blob: Buffer | null;
      thumbnail_mime: string | null;
    }>(
      `SELECT thumbnail_blob, thumbnail_mime FROM namespaces
        WHERE id = $1 AND status = 'active'`,
      [id],
    );
    const row = rows[0];
    if (!row?.thumbnail_blob) return null;
    return {
      blob: row.thumbnail_blob,
      mime: row.thumbnail_mime || 'application/octet-stream',
    };
  }

  /**
   * `tenancy` files the workspace under its tenant and owning group in the
   * same INSERT, so it never exists without them.
   */
  async create(
    input: CreateNamespaceInput,
    tenancy: { tenantId: string; ownerGroupId: string },
  ): Promise<Namespace> {
    const name = input.name?.trim();
    if (!name) throw new BadRequestException('Namespace name is required');

    const slug = (input.slug ?? slugifyName(name)).toLowerCase();
    if (!SLUG_RE.test(slug)) {
      throw new BadRequestException(
        `Invalid namespace slug '${slug}' (use lowercase letters, digits and dashes)`,
      );
    }
    if (isReservedSlug(slug)) {
      throw new BadRequestException(
        `Namespace slug '${slug}' is reserved by the application`,
      );
    }

    const id = randomUUID();
    // Schema names derive from the immutable UUID, never the slug, so a slug can
    // be edited later without renaming (or breaking access to) any schema.
    const schemaName = schemaForId(id);
    const thumbnail = parseThumbnailDataUri(input.thumbnail);
    const externalLinks = normalizeExternalLinks(input.externalLinks);

    try {
      const { rows } = await this.pool.query<NamespaceRow>(
        `INSERT INTO namespaces
           (id, name, slug, schema_name, description, status, thumbnail_blob, thumbnail_mime, external_links,
            tenant_id, owner_group_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING ${NAMESPACE_COLUMNS}`,
        [
          id,
          name,
          slug,
          schemaName,
          input.description ?? null,
          'provisioning',
          thumbnail?.blob ?? null,
          thumbnail?.mime ?? null,
          JSON.stringify(externalLinks),
          tenancy.tenantId,
          tenancy.ownerGroupId,
        ],
      );
      // Filed before anything else can fail: a workspace row that exists but is
      // in no category would be invisible in the grouped directory.
      await this.setCategories(id, input.categoryIds ?? []);
      const categoryIds = await this.categoryIdsFor(id);
      let namespace = this.toNamespace(rows[0], categoryIds);

      try {
        await withDatabaseMigrationLock(async () => {
          // Into the tenant's own database, made on its first workspace
          // (docs/prd/TEN §4.5).
          await provisionTenantDatabase(this.pool, tenancy.tenantId);
          await this.poolFor(schemaName).query(
            `CREATE SCHEMA IF NOT EXISTS "${schemaName}"`,
          );
          await deployForSchema(
            schemaName,
            tenantDatabaseUrl(tenancy.tenantId),
          );
          const activated = await this.pool.query<NamespaceRow>(
            `UPDATE namespaces SET status = 'active', updated_at = now()
               WHERE id = $1 RETURNING ${NAMESPACE_COLUMNS}`,
            [id],
          );
          namespace = this.toNamespace(activated.rows[0], categoryIds);
        });
      } catch (provisionError) {
        // Roll back a half-provisioned namespace so it never appears in the
        // list or gets workers started for an incomplete schema.
        this.logger.error(
          `Provisioning namespace '${slug}' failed; rolling back: ${String(
            provisionError,
          )}`,
        );
        await Promise.resolve()
          .then(() =>
            this.poolFor(schemaName).query(
              `DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`,
            ),
          )
          .catch(() => undefined);
        await this.pool
          .query('DELETE FROM namespaces WHERE id = $1', [id])
          .catch(() => undefined);
        throw provisionError;
      }

      const ctx: NamespaceLifecycleEvent = {
        namespaceId: id,
        slug,
        schemaName,
      };
      this.resolveCache.set(slug, {
        context: ctx,
        expiresAt: Date.now() + RESOLVE_CACHE_TTL_MS,
      });
      await this.notify(this.createdListeners, ctx, 'create');
      this.logger.log(`Created namespace '${slug}' (schema ${schemaName})`);
      return namespace;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          `The address '${slug}' is taken; choose another`,
        );
      }
      throw error;
    }
  }

  async update(id: string, patch: UpdateNamespaceInput): Promise<Namespace> {
    const sets: string[] = [];
    const values: unknown[] = [];
    const push = (col: string, val: unknown) => {
      values.push(val);
      sets.push(`${col} = $${values.length}`);
    };
    if (patch.name !== undefined) {
      const name = patch.name.trim();
      if (!name) throw new BadRequestException('Namespace name is required');
      push('name', name);
    }
    if (patch.slug !== undefined) {
      const slug = patch.slug.trim().toLowerCase();
      if (!SLUG_RE.test(slug)) {
        throw new BadRequestException(
          `Invalid namespace slug '${slug}' (use lowercase letters, digits and dashes)`,
        );
      }
      if (isReservedSlug(slug)) {
        throw new BadRequestException(
          `Namespace slug '${slug}' is reserved by the application`,
        );
      }
      push('slug', slug);
    }
    if (patch.description !== undefined) push('description', patch.description);
    if (patch.thumbnail !== undefined) {
      // `null`/empty clears the image; a data URI replaces it.
      const thumbnail = parseThumbnailDataUri(patch.thumbnail);
      push('thumbnail_blob', thumbnail?.blob ?? null);
      push('thumbnail_mime', thumbnail?.mime ?? null);
    }
    if (patch.externalLinks !== undefined) {
      push(
        'external_links',
        JSON.stringify(normalizeExternalLinks(patch.externalLinks)),
      );
    }
    if (patch.settings !== undefined)
      push('settings', JSON.stringify(patch.settings));
    if (patch.lastOpenedAt !== undefined)
      push('last_opened_at', patch.lastOpenedAt);
    // The pause flip is read before the write so the worker manager is only
    // notified when the state actually changed (a reason-only edit resaves
    // the same state and must not restart workers).
    const pauseTouched =
      patch.paused !== undefined || patch.pausedReason !== undefined;
    const previouslyPaused = pauseTouched
      ? (await this.get(id)).paused
      : undefined;
    if (patch.public !== undefined) {
      push('is_public', patch.public === true);
    }
    if (patch.paused !== undefined) {
      push('paused', patch.paused);
      push('paused_at', patch.paused ? new Date() : null);
    }
    if (patch.pausedReason !== undefined) {
      push('paused_reason', normalizePausedReason(patch.pausedReason));
    }

    if (patch.categoryIds !== undefined) {
      // Validated against the registry (404s on an unknown id) before the row
      // update, so a bad category never half-applies a rename.
      await this.get(id);
      await this.setCategories(id, patch.categoryIds);
    }
    if (sets.length === 0) return this.get(id);
    // Capture the current slug so its (now stale) resolve-cache entry is dropped
    // even when the slug itself is being changed.
    const previousSlug = (await this.get(id)).slug;
    sets.push('updated_at = now()');
    values.push(id);

    let rows: NamespaceRow[];
    try {
      ({ rows } = await this.pool.query<NamespaceRow>(
        `UPDATE namespaces SET ${sets.join(', ')}
           WHERE id = $${values.length}
           RETURNING ${NAMESPACE_COLUMNS}`,
        values,
      ));
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          `The address '${patch.slug}' is taken; choose another`,
        );
      }
      throw error;
    }
    if (!rows[0]) throw new NotFoundException(`Unknown namespace '${id}'`);
    const namespace = this.toNamespace(rows[0], await this.categoryIdsFor(id));
    this.resolveCache.delete(previousSlug);
    this.resolveCache.delete(namespace.slug);
    this.resolveCache.delete(namespace.id);
    this.pauseCache.set(namespace.id, {
      paused: namespace.paused,
      expiresAt: Date.now() + RESOLVE_CACHE_TTL_MS,
    });
    if (
      previouslyPaused !== undefined &&
      namespace.paused !== previouslyPaused
    ) {
      await this.notify(
        this.pauseChangedListeners,
        {
          namespaceId: namespace.id,
          slug: namespace.slug,
          schemaName: namespace.schemaName,
          paused: namespace.paused,
        },
        namespace.paused ? 'pause' : 'resume',
      );
    }
    return namespace;
  }

  /**
   * Update a namespace, reporting when its publish state actually flipped.
   * The registry owns the before/after comparison; the caller owns what the
   * flip means (the controller records a tenant activity event).
   */
  async updateWithPublishTransition(
    id: string,
    patch: UpdateNamespaceInput,
    onPublishChange: (
      published: boolean,
      updated: Namespace,
    ) => Promise<void> | void,
  ): Promise<Namespace> {
    const before = patch.public !== undefined ? await this.get(id) : null;
    const updated = await this.update(id, patch);
    if (before && before.public !== updated.public) {
      await onPublishChange(updated.public, updated);
    }
    return updated;
  }

  /**
   * Soft-delete a namespace: mark it `deleted` so it disappears from listings
   * and can no longer be resolved (any request to its URL 404s), then stop its
   * workers, pg-boss instance and scheduling. The tenant's Postgres schema and
   * all its data are intentionally RETAINED — nothing is dropped — and the slug
   * stays reserved so it cannot be silently reused.
   */
  async remove(id: string): Promise<void> {
    const namespace = await this.get(id);
    const ctx: NamespaceLifecycleEvent = {
      namespaceId: namespace.id,
      slug: namespace.slug,
      schemaName: namespace.schemaName,
    };
    // Flip to `deleted` first so `resolve()`/`list()` (which filter on
    // status = 'active') immediately stop serving it, then let workers tear
    // down (stop pg-boss polling + scheduling, unpin the Prisma client).
    this.resolveCache.delete(namespace.slug);
    this.resolveCache.delete(namespace.id);
    this.pauseCache.delete(namespace.id);
    await this.pool.query(
      `UPDATE namespaces
         SET status = 'deleted', updated_at = now(), deleted_at = now()
       WHERE id = $1`,
      [id],
    );
    await this.notify(this.deletingListeners, ctx, 'delete');
    this.logger.log(
      `Soft-deleted namespace '${namespace.slug}' (data retained)`,
    );
  }

  /**
   * Workspaces soft-deleted longer ago than `retentionMs` and therefore due to
   * be dropped for good.
   *
   * Remote namespaces are included: they own no schema, but their registry row
   * should not outlive the retention window either.
   */
  async listExpiredDeleted(retentionMs: number): Promise<
    Array<{
      id: string;
      slug: string;
      schemaName: string;
      deletedAt: Date;
    }>
  > {
    const cutoff = new Date(Date.now() - retentionMs);
    const { rows } = await this.pool.query<{
      id: string;
      slug: string;
      schema_name: string;
      deleted_at: Date;
    }>(
      `SELECT id, slug, schema_name, deleted_at
         FROM namespaces
        WHERE status = 'deleted'
          AND deleted_at IS NOT NULL
          AND deleted_at < $1
        ORDER BY deleted_at ASC`,
      [cutoff],
    );
    return rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      schemaName: row.schema_name,
      deletedAt: row.deleted_at,
    }));
  }

  /**
   * Irreversibly drop a soft-deleted workspace: its tenant schema, its pg-boss
   * job schema, and its registry row.
   *
   * Re-checks the `deleted` status inside the delete so a workspace that was
   * restored between listing and purging is never dropped — the read and the
   * write are separated by two schema drops, which is ample time for that to
   * happen.
   */
  async purgeDeleted(id: string): Promise<boolean> {
    const { rows } = await this.pool.query<{
      slug: string;
      schema_name: string;
      tenant_id: string;
    }>(
      `SELECT slug, schema_name, tenant_id FROM namespaces
        WHERE id = $1 AND status = 'deleted'`,
      [id],
    );
    const row = rows[0];
    if (!row) return false;
    rememberWorkspace(row.schema_name, row.tenant_id);
    const workspaceDb = this.poolFor(row.schema_name);

    // Files first: they are found through the workspace, so with it gone
    // nobody would. When one cannot be deleted this throws, and the next
    // sweep tries again.
    await this.workspaceFiles?.deleteAll({
      id,
      schemaName: row.schema_name,
      sourceIds: await this.sourceIdsOf(row.schema_name),
      places: await this.storagePlacesOf(row.schema_name),
    });

    // CASCADE because the schema owns its own tables and nothing outside it
    // references them; the registry row is the only external pointer and it
    // goes below.
    await workspaceDb.query(
      `DROP SCHEMA IF EXISTS "${row.schema_name}" CASCADE`,
    );
    await workspaceDb.query(
      `DROP SCHEMA IF EXISTS "${pgBossSchemaForId(id)}" CASCADE`,
    );

    const deleted = await this.pool.query(
      `DELETE FROM namespaces WHERE id = $1 AND status = 'deleted'`,
      [id],
    );
    if (deleted.rowCount === 0) return false;

    // A deleted tenant keeps its database for its soft-deleted workspaces;
    // it goes with the last of them.
    const left = await this.pool.query(
      `SELECT 1 FROM iam_tenants t
        WHERE t.id = $1 AND t.deleted_at IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM namespaces n WHERE n.tenant_id = t.id)`,
      [row.tenant_id],
    );
    if (left.rowCount) await dropTenantDatabase(this.pool, row.tenant_id);

    this.resolveCache.delete(row.slug);
    this.resolveCache.delete(id);
    this.logger.warn(
      `Purged soft-deleted workspace '${row.slug}' — schema "${row.schema_name}" and all its data are gone.`,
    );
    return true;
  }

  /** The sources of a workspace; none when its schema is gone already. */
  async sourceIdsOf(schemaName: string): Promise<string[]> {
    const rows = await this.rowsOfWorkspace<{ id: string }>(
      schemaName,
      `SELECT id FROM "${schemaName}"."sources"`,
    );
    return rows.map((row) => row.id);
  }

  /** Where a workspace keeps files, with what opens it; its keys are encrypted. */
  async storagePlacesOf(schemaName: string): Promise<StoredPlace[]> {
    return this.rowsOfWorkspace<StoredPlace>(
      schemaName,
      `SELECT p.id, p.container, s.type::text AS type, s.config
         FROM "${schemaName}"."storage_places" p
         JOIN "${schemaName}"."sources" s ON s.id = p.source_id`,
    );
  }

  /** Rows of a workspace's database; none when that is gone already. */
  private async rowsOfWorkspace<T extends object>(
    schemaName: string,
    sql: string,
  ): Promise<T[]> {
    try {
      const { rows } = await this.poolFor(schemaName).query<T>(sql);
      return rows;
    } catch (error) {
      // undefined_table, invalid_schema_name, invalid_catalog_name
      if (
        ['42P01', '3F000', '3D000'].includes((error as { code?: string }).code!)
      ) {
        return [];
      }
      throw error;
    }
  }

  // ---------------------------------------------------------------------
  // Categories
  // ---------------------------------------------------------------------

  /**
   * Every category, alphabetically, with the number of ACTIVE workspaces filed
   * under it (soft-deleted workspaces keep their memberships but must not be
   * counted — the directory does not show them either).
   */
  /**
   * Categories, with workspace counts: the tenant's own plus the shared
   * default, counting only its workspaces.
   */
  async listCategories(tenantId: string): Promise<NamespaceCategory[]> {
    const { rows } = await this.pool.query<{
      id: string;
      title: string;
      description: string | null;
      created_at: Date;
      updated_at: Date;
      workspace_count: number;
    }>(
      `SELECT c.id, c.title, c.description, c.created_at, c.updated_at,
              count(n.id)::int AS workspace_count
         FROM namespace_categories c
         LEFT JOIN namespace_category_members m ON m.category_id = c.id
         LEFT JOIN namespaces n
                ON n.id = m.namespace_id AND n.status = 'active'
               AND n.tenant_id = $1
        WHERE c.tenant_id = $1 OR c.tenant_id IS NULL
        GROUP BY c.id
        ORDER BY lower(c.title) ASC`,
      [tenantId],
    );
    return rows.map((row) => toCategory(row));
  }

  async getCategory(id: string, tenantId: string): Promise<NamespaceCategory> {
    const category = (await this.listCategories(tenantId)).find(
      (c) => c.id === id,
    );
    if (!category) throw new NotFoundException(`Unknown category '${id}'`);
    return category;
  }

  async createCategory(
    input: CreateNamespaceCategoryInput,
    tenantId: string,
  ): Promise<NamespaceCategory> {
    const title = normalizeCategoryTitle(input.title);
    try {
      const { rows } = await this.pool.query<{ id: string }>(
        `INSERT INTO namespace_categories (id, title, description, tenant_id)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [randomUUID(), title, input.description?.trim() || null, tenantId],
      );
      return this.getCategory(rows[0].id, tenantId);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          `A category named '${title}' already exists`,
        );
      }
      throw error;
    }
  }

  async updateCategory(
    id: string,
    patch: UpdateNamespaceCategoryInput,
    tenantId: string,
  ): Promise<NamespaceCategory> {
    const sets: string[] = [];
    const values: unknown[] = [];
    if (patch.title !== undefined) {
      values.push(normalizeCategoryTitle(patch.title));
      sets.push(`title = $${values.length}`);
    }
    if (patch.description !== undefined) {
      values.push(patch.description?.trim() || null);
      sets.push(`description = $${values.length}`);
    }
    if (sets.length === 0) return this.getCategory(id, tenantId);
    sets.push('updated_at = now()');
    values.push(id);
    const idParam = values.length;
    // A tenant changes only its own categories, never
    // the shared default.
    values.push(tenantId);

    let rowCount: number | null;
    try {
      ({ rowCount } = await this.pool.query(
        `UPDATE namespace_categories SET ${sets.join(', ')}
          WHERE id = $${idParam} AND tenant_id = $${values.length}`,
        values,
      ));
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          `A category named '${patch.title}' already exists`,
        );
      }
      throw error;
    }
    if (!rowCount) throw new NotFoundException(`Unknown category '${id}'`);
    return this.getCategory(id, tenantId);
  }

  /**
   * Delete a category. Workspaces are never deleted with it: any workspace left
   * with no category afterwards is re-filed under the default one, which is why
   * the default category itself cannot be deleted (it is the fallback).
   */
  async removeCategory(id: string, tenantId: string): Promise<void> {
    if (id === DEFAULT_CATEGORY_ID) {
      throw new BadRequestException(
        'The default category cannot be deleted; workspaces without a category fall back to it.',
      );
    }
    const { rowCount } = await this.pool.query(
      'DELETE FROM namespace_categories WHERE id = $1 AND tenant_id = $2',
      [id, tenantId],
    );
    if (!rowCount) throw new NotFoundException(`Unknown category '${id}'`);
    // The membership rows went with it (ON DELETE CASCADE); re-home whatever
    // that emptied out.
    await this.pool.query(
      `INSERT INTO namespace_category_members (namespace_id, category_id)
       SELECT n.id, $1 FROM namespaces n
        WHERE NOT EXISTS (
          SELECT 1 FROM namespace_category_members m WHERE m.namespace_id = n.id
        )
       ON CONFLICT DO NOTHING`,
      [DEFAULT_CATEGORY_ID],
    );
  }

  private async notify<E extends NamespaceLifecycleEvent>(
    listeners: Set<(e: E) => void | Promise<void>>,
    ctx: E,
    action: string,
  ): Promise<void> {
    const results = await Promise.allSettled(
      [...listeners].map((listener) =>
        Promise.resolve().then(() => listener(ctx)),
      ),
    );
    for (const result of results) {
      if (result.status === 'rejected') {
        this.logger.error(
          `Namespace ${action} lifecycle hook failed for '${ctx.slug}': ${String(result.reason)}`,
        );
      }
    }
  }

  private toNamespace(row: NamespaceRow, categoryIds: string[]): Namespace {
    rememberWorkspace(row.schema_name, row.tenant_id);
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      schemaName: row.schema_name,
      description: row.description,
      paused: row.paused ?? false,
      pausedAt: row.paused_at ? row.paused_at.toISOString() : null,
      pausedReason: row.paused_reason ?? null,
      public: row.is_public ?? false,
      // A relative path to the streaming endpoint (cache-busted by updated_at);
      // the web api-client resolves it to an absolute URL. Null when unset.
      thumbnail: row.has_thumbnail
        ? `/namespaces/${row.id}/thumbnail?v=${row.updated_at.getTime()}`
        : null,
      settings: row.settings ?? {},
      externalLinks: Array.isArray(row.external_links)
        ? row.external_links
        : [],
      categoryIds,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      lastOpenedAt: row.last_opened_at
        ? row.last_opened_at.toISOString()
        : null,
    };
  }
}

/**
 * Decode a `data:image/...;base64,...` thumbnail into its bytes + MIME type.
 * `undefined`/`null`/empty means "no image" (clear on update); anything else is
 * validated as an image data URI within {@link MAX_THUMBNAIL_BYTES}.
 */
function parseThumbnailDataUri(
  value: string | null | undefined,
): { blob: Buffer; mime: string } | null {
  if (value === undefined || value === null || value === '') return null;
  const match = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(value.trim());
  if (!match) {
    throw new BadRequestException(
      'Thumbnail must be a base64 image data URI (data:image/...;base64,...)',
    );
  }
  const [, mime, base64] = match;
  const blob = Buffer.from(base64, 'base64');
  if (blob.length === 0) {
    throw new BadRequestException('Thumbnail image is empty');
  }
  if (blob.length > MAX_THUMBNAIL_BYTES) {
    throw new BadRequestException('Thumbnail image must be 2 MB or smaller');
  }
  return { blob, mime: mime.toLowerCase() };
}

function toCategory(row: {
  id: string;
  title: string;
  description: string | null;
  created_at: Date;
  updated_at: Date;
  workspace_count: number;
}): NamespaceCategory {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    workspaceCount: row.workspace_count ?? 0,
    isDefault: row.id === DEFAULT_CATEGORY_ID,
  };
}

function normalizeCategoryTitle(value: string): string {
  const title = (value ?? '').trim();
  if (!title) throw new BadRequestException('Category title is required');
  if (title.length > MAX_CATEGORY_TITLE_LENGTH) {
    throw new BadRequestException(
      `Category title must be ${MAX_CATEGORY_TITLE_LENGTH} characters or fewer`,
    );
  }
  return title;
}

/**
 * Validate and normalise the external-link array stored on a workspace.
 *
 * Both fields are mandatory and the URL must be absolute HTTP(S): these links
 * are rendered as `target="_blank"` anchors on the workspace card, so a
 * `javascript:` or relative value would be a hole, not a convenience.
 */
function normalizeExternalLinks(
  links: NamespaceExternalLinkInput[] | undefined,
): NamespaceExternalLink[] {
  if (!links) return [];
  if (!Array.isArray(links)) {
    throw new BadRequestException('externalLinks must be an array');
  }
  if (links.length > MAX_EXTERNAL_LINKS) {
    throw new BadRequestException(
      `A workspace can have at most ${MAX_EXTERNAL_LINKS} links`,
    );
  }
  return links.map((link, index) => {
    const title = (link?.title ?? '').trim();
    const rawUrl = (link?.url ?? '').trim();
    if (!title) {
      throw new BadRequestException(`Link ${index + 1} is missing a name`);
    }
    if (title.length > MAX_LINK_TITLE_LENGTH) {
      throw new BadRequestException(
        `Link name must be ${MAX_LINK_TITLE_LENGTH} characters or fewer`,
      );
    }
    if (!rawUrl) {
      throw new BadRequestException(`Link '${title}' is missing a URL`);
    }
    if (rawUrl.length > MAX_LINK_URL_LENGTH) {
      throw new BadRequestException(`Link '${title}' has an over-long URL`);
    }
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new BadRequestException(
        `Link '${title}' must be an absolute URL (https://...)`,
      );
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new BadRequestException(
        `Link '${title}' must use http:// or https://`,
      );
    }
    return {
      id: UUID_RE.test(link.id ?? '') ? (link.id as string) : randomUUID(),
      title,
      url: url.toString(),
    };
  });
}

/**
 * Normalise the operator's pause note: trimmed, length-capped, null when
 * empty (clearing it). Stored as-is otherwise — it is rendered as plain text.
 */
function normalizePausedReason(
  value: string | null | undefined,
): string | null {
  if (value === undefined || value === null) return null;
  const reason = value.trim();
  if (!reason) return null;
  if (reason.length > MAX_PAUSED_REASON_LENGTH) {
    throw new BadRequestException(
      `Pause reason must be ${MAX_PAUSED_REASON_LENGTH} characters or fewer`,
    );
  }
  return reason;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: string }).code === '23505'
  );
}

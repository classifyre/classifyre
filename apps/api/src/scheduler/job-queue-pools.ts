import { Logger } from '@nestjs/common';
import { Pool } from 'pg';
import type { Db } from 'pg-boss';

/** Connections all job queues of one tenant share, in one process. */
export function jobQueuePoolMax(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env.JOB_QUEUE_POOL_MAX);
  return Number.isInteger(value) && value > 0 ? value : 8;
}

/** How long an idle job-queue Postgres connection waits before closing (ms). */
export function jobQueueIdleTimeoutMs(
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw = Number(env.JOB_QUEUE_IDLE_TIMEOUT_MS);
  return Number.isInteger(raw) && raw > 0 ? raw : 15_000;
}

interface SharedPool {
  pool: Pool;
  users: number;
}

/** pg-boss's database for one workspace; {@link release} it when it stops. */
export interface JobQueueDatabase extends Db {
  release(): Promise<void>;
}

/**
 * One connection pool per tenant database for the job queues of its
 * workspaces. A pool of its own for each workspace, as pg-boss opens unasked,
 * holds up to five connections per workspace for good: every queue asks for
 * work every few seconds, so none of them is ever idle long enough to close.
 * With forty workspaces that was all of a server's `max_connections`.
 *
 * Workspaces of a tenant share a database and a login, and pg-boss names the
 * schema in every statement, so the queues stay as separate as before.
 */
export class JobQueuePools {
  private readonly logger = new Logger(JobQueuePools.name);
  private readonly pools = new Map<string, SharedPool>();

  open(connectionString: string): JobQueueDatabase {
    const shared = this.pools.get(connectionString) ?? {
      pool: this.connect(connectionString),
      users: 0,
    };
    shared.users += 1;
    this.pools.set(connectionString, shared);
    let released = false;
    return {
      executeSql: (text, values) => shared.pool.query(text, values),
      poolCounts: () => ({
        max: shared.pool.options.max ?? jobQueuePoolMax(),
        total: shared.pool.totalCount,
        idle: shared.pool.idleCount,
        waiting: shared.pool.waitingCount,
      }),
      release: async () => {
        if (released) return;
        released = true;
        shared.users -= 1;
        if (shared.users > 0) return;
        this.pools.delete(connectionString);
        await shared.pool.end();
      },
    };
  }

  private connect(connectionString: string): Pool {
    const pool = new Pool({
      connectionString,
      max: jobQueuePoolMax(),
      application_name: 'classifyre-jobs',
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: jobQueueIdleTimeoutMs(),
      allowExitOnIdle: true,
      keepAlive: true,
    });
    // An idle connection that the server closed: the pool opens another.
    // Unheard, this event would end the process.
    pool.on('error', (error) =>
      this.logger.warn(`A job queue connection was lost: ${error.message}`),
    );
    return pool;
  }
}

import { Logger } from '@nestjs/common';
import { Pool, type PoolConfig } from 'pg';

const DEFAULT_IDLE_TIMEOUT_MS = 30_000;

/**
 * Constructs a `pg.Pool` with production durability defaults:
 *  - an `'error'` listener so idle backend disconnects never turn into an
 *    unhandled EventEmitter error that terminates the Node process,
 *  - TCP keep-alive enabled so dropped NAT/LB connections are detected,
 *  - bounded idle connection lifetime (`idleTimeoutMillis`).
 *
 * Intentionally does NOT force `connectionTimeoutMillis` by default: in `pg`,
 * that timeout also bounds waiting for an available slot in a busy pool, where
 * background job workers are designed to queue until a slot frees up. Callers
 * that want fast-fail acquisition can still pass `connectionTimeoutMillis`.
 */
export function createPgPool(label: string, config: PoolConfig): Pool {
  const logger = new Logger(`PgPool:${label}`);
  const pool = new Pool({
    keepAlive: true,
    idleTimeoutMillis: DEFAULT_IDLE_TIMEOUT_MS,
    ...config,
  });
  pool.on('error', (error: Error) => {
    logger.warn(`Idle pool client error: ${error.message}`);
  });
  return pool;
}

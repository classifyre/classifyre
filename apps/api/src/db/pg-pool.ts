import { Logger } from '@nestjs/common';
import { Pool, type PoolConfig } from 'pg';

const DEFAULT_CONNECTION_TIMEOUT_MS = 10_000;
const DEFAULT_IDLE_TIMEOUT_MS = 30_000;

/**
 * Constructs a `pg.Pool` with production durability defaults:
 *  - an `'error'` listener so idle backend disconnects never turn into an
 *    unhandled EventEmitter error that terminates the Node process,
 *  - TCP keep-alive enabled so dropped NAT/LB connections are detected,
 *  - bounded connection and idle timeouts.
 */
export function createPgPool(label: string, config: PoolConfig): Pool {
  const logger = new Logger(`PgPool:${label}`);
  const pool = new Pool({
    keepAlive: true,
    connectionTimeoutMillis: DEFAULT_CONNECTION_TIMEOUT_MS,
    idleTimeoutMillis: DEFAULT_IDLE_TIMEOUT_MS,
    ...config,
  });
  pool.on('error', (error: Error) => {
    logger.warn(`Idle pool client error: ${error.message}`);
  });
  return pool;
}

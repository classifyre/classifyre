import { createPgPool } from './pg-pool';

describe('createPgPool', () => {
  it('applies keepAlive and idleTimeoutMillis without forcing connectionTimeoutMillis', async () => {
    const pool = createPgPool('unit-test', {
      connectionString: 'postgresql://user:pass@127.0.0.1:5432/db',
      max: 2,
    });
    try {
      const opts = pool.options as unknown as Record<string, unknown>;
      expect(opts.keepAlive).toBe(true);
      expect(opts.idleTimeoutMillis).toBe(30_000);
      expect(opts.connectionTimeoutMillis).toBeUndefined();
      // Idle error listener must be attached so idle disconnects never crash Node.
      expect(pool.listenerCount('error')).toBeGreaterThanOrEqual(1);
      expect(() =>
        pool.emit('error', new Error('simulated idle backend disconnect')),
      ).not.toThrow();
    } finally {
      await pool.end();
    }
  });

  it('preserves caller-provided connectionTimeoutMillis when explicitly set', async () => {
    const pool = createPgPool('unit-test-explicit', {
      connectionString: 'postgresql://user:pass@127.0.0.1:5432/db',
      connectionTimeoutMillis: 2500,
    });
    try {
      const opts = pool.options as unknown as Record<string, unknown>;
      expect(opts.connectionTimeoutMillis).toBe(2500);
    } finally {
      await pool.end();
    }
  });
});

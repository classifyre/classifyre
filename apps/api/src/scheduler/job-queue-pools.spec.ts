import {
  JobQueuePools,
  jobQueueIdleTimeoutMs,
  jobQueuePoolMax,
} from './job-queue-pools';

const pools: { end: jest.Mock; query: jest.Mock; options: object }[] = [];

jest.mock('pg', () => ({
  Pool: jest.fn((options: object) => {
    const pool = {
      options,
      query: jest.fn(() => Promise.resolve({ rows: [] })),
      end: jest.fn(() => Promise.resolve()),
      on: jest.fn(),
    };
    pools.push(pool);
    return pool;
  }),
}));

describe('JobQueuePools', () => {
  beforeEach(() => pools.splice(0));

  it('gives the workspaces of one tenant the same pool', async () => {
    const shared = new JobQueuePools();
    const first = shared.open('postgres://tenant-a');
    const second = shared.open('postgres://tenant-a');
    await first.executeSql('SELECT 1');
    await second.executeSql('SELECT 2');
    expect(pools).toHaveLength(1);
    expect(pools[0].query).toHaveBeenCalledTimes(2);
  });

  it('keeps tenants apart', () => {
    const shared = new JobQueuePools();
    shared.open('postgres://tenant-a');
    shared.open('postgres://tenant-b');
    expect(pools).toHaveLength(2);
  });

  it('closes a pool with its last workspace, once', async () => {
    const shared = new JobQueuePools();
    const first = shared.open('postgres://tenant-a');
    const second = shared.open('postgres://tenant-a');
    await first.release();
    await first.release();
    expect(pools[0].end).not.toHaveBeenCalled();
    await second.release();
    expect(pools[0].end).toHaveBeenCalledTimes(1);
    shared.open('postgres://tenant-a');
    expect(pools).toHaveLength(2);
  });

  it('takes its size from the environment', () => {
    expect(jobQueuePoolMax({ JOB_QUEUE_POOL_MAX: '3' })).toBe(3);
    expect(jobQueuePoolMax({ JOB_QUEUE_POOL_MAX: 'no' })).toBe(8);
  });

  it('parses JOB_QUEUE_IDLE_TIMEOUT_MS with a 15s fallback and passes it to pg.Pool', () => {
    expect(jobQueueIdleTimeoutMs({})).toBe(15_000);
    expect(jobQueueIdleTimeoutMs({ JOB_QUEUE_IDLE_TIMEOUT_MS: '30000' })).toBe(
      30_000,
    );
    expect(jobQueueIdleTimeoutMs({ JOB_QUEUE_IDLE_TIMEOUT_MS: '0' })).toBe(
      15_000,
    );
    expect(jobQueueIdleTimeoutMs({ JOB_QUEUE_IDLE_TIMEOUT_MS: '-500' })).toBe(
      15_000,
    );
    expect(jobQueueIdleTimeoutMs({ JOB_QUEUE_IDLE_TIMEOUT_MS: '12.5' })).toBe(
      15_000,
    );
    expect(jobQueueIdleTimeoutMs({ JOB_QUEUE_IDLE_TIMEOUT_MS: 'abc' })).toBe(
      15_000,
    );

    const prev = process.env.JOB_QUEUE_IDLE_TIMEOUT_MS;
    process.env.JOB_QUEUE_IDLE_TIMEOUT_MS = '22000';
    try {
      const shared = new JobQueuePools();
      shared.open('postgres://tenant-idle');
      expect(pools[0].options).toMatchObject({
        idleTimeoutMillis: 22_000,
        allowExitOnIdle: true,
      });
    } finally {
      if (prev === undefined) delete process.env.JOB_QUEUE_IDLE_TIMEOUT_MS;
      else process.env.JOB_QUEUE_IDLE_TIMEOUT_MS = prev;
    }
  });
});

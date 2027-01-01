import type { QueueStats } from 'pg-boss';
import {
  PgBossService,
  QueuePausedError,
  buildPgBossOptions,
  currentQueueStats,
  defaultWorkPollingOptions,
  isConnectionGone,
  pendingJobCount,
} from './pg-boss.service';
import {
  CLS_NAMESPACE_ID,
  CLS_SCHEMA,
  CLS_SLUG,
} from '../namespace/namespace.constants';
import type { PausedQueuesSnapshot } from './worker-queue-registry.service';

const SCHEMA = 'ns_test';
const NAMESPACE_ID = 'nid-1';
const SLUG = 'test';
const QUEUE = 'reap-orphaned-cli-jobs';

type BatchHandler = (jobs: unknown[]) => Promise<unknown>;

function harness() {
  const store: Record<string, string> = {
    [CLS_SCHEMA]: SCHEMA,
    [CLS_NAMESPACE_ID]: NAMESPACE_ID,
    [CLS_SLUG]: SLUG,
  };
  const cls = {
    get: jest.fn((key: string) => store[key]),
    set: jest.fn(),
    run: jest.fn((fn: () => unknown) => fn()),
  };
  const concurrency = {
    setWaitObserver: jest.fn(),
    withSlot: jest.fn((_identity: unknown, operation: () => Promise<unknown>) =>
      operation(),
    ),
  };
  let paused = false;
  const registry = {
    register: jest.fn(),
    markWaiting: jest.fn(),
    markRunning: jest.fn(),
    markFinished: jest.fn(),
    isPaused: jest.fn(() => paused),
    setPaused: (value: boolean) => {
      paused = value;
    },
    onPausesRefreshed: jest.fn(
      (_observer: (paused: PausedQueuesSnapshot) => unknown): void => undefined,
    ),
    listPaused: jest.fn(() => Promise.resolve(new Set<string>())),
  };
  const handlers: BatchHandler[] = [];
  const boss = {
    work: jest.fn(
      (
        _queue: string,
        _options: Record<string, unknown>,
        handler: BatchHandler,
      ): Promise<string> => {
        handlers.push(handler);
        return Promise.resolve('worker-1');
      },
    ),
    offWork: jest.fn(() => Promise.resolve()),
    stop: jest.fn(() => Promise.resolve()),
    getDb: jest.fn(() => ({
      executeSql: jest.fn(() => Promise.resolve({ rows: [] })),
    })),
  };
  const service = new PgBossService(
    cls as any,
    concurrency as any,
    registry as any,
  );
  (service as any).bosses.set(SCHEMA, boss);
  const pauseObserver = registry.onPausesRefreshed.mock.calls[0]?.[0];
  const firePauseRefresh = (queues: string[]) =>
    pauseObserver(
      queues.map((queue) => ({ namespaceId: NAMESPACE_ID, queue })),
    );
  const wrapped = () => handlers[0];
  return {
    service,
    cls,
    concurrency,
    registry,
    boss,
    pauseObserver,
    firePauseRefresh,
    wrapped,
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('PgBossService pause holds work', () => {
  it('runs jobs normally while the queue is unpaused', async () => {
    const { service, boss, concurrency, registry, wrapped } = harness();
    const handler = jest.fn(() => Promise.resolve('done'));

    const workerId = await service.work(
      QUEUE,
      { localConcurrency: 1 },
      handler as any,
    );

    expect(workerId).toBe('worker-1');
    expect(boss.work).toHaveBeenCalledTimes(1);
    expect(boss.offWork).not.toHaveBeenCalled();

    const job = { id: 'job-1' };
    await wrapped()([job]);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith([job]);
    expect(concurrency.withSlot).toHaveBeenCalledTimes(1);
    expect(registry.markRunning).toHaveBeenCalledWith(
      { namespaceId: NAMESPACE_ID, queue: QUEUE },
      ['job-1'],
    );
    expect(registry.markFinished).toHaveBeenCalledWith({
      namespaceId: NAMESPACE_ID,
      queue: QUEUE,
    });
  });

  it('stops fetching on pause and re-subscribes on resume', async () => {
    const { service, boss, firePauseRefresh } = harness();
    const handler = jest.fn(() => Promise.resolve());

    await service.work(QUEUE, { localConcurrency: 1 }, handler as any);
    await firePauseRefresh([QUEUE]);

    expect(boss.offWork).toHaveBeenCalledTimes(1);
    expect(boss.offWork).toHaveBeenCalledWith(QUEUE);

    await firePauseRefresh([]);

    expect(boss.work).toHaveBeenCalledTimes(2);
    expect(boss.work).toHaveBeenNthCalledWith(
      2,
      QUEUE,
      expect.anything(),
      expect.any(Function),
    );
  });

  it('parks a fetched batch while paused and runs it after resume without failing', async () => {
    const { service, boss, concurrency, registry, firePauseRefresh, wrapped } =
      harness();
    const handler = jest.fn(() => Promise.resolve('done'));

    await service.work(QUEUE, { localConcurrency: 1 }, handler as any);
    await firePauseRefresh([QUEUE]);
    registry.setPaused(true);

    // Fetched in the race between the pause landing and the unsubscribe.
    const parked = wrapped()([{ id: 'job-1' }]);
    await sleep(600);

    // Held: no slot taken, no retry burned (nothing thrown), handler waiting.
    expect(handler).not.toHaveBeenCalled();
    expect(concurrency.withSlot).not.toHaveBeenCalled();

    registry.setPaused(false);
    await firePauseRefresh([]);
    await parked;

    expect(handler).toHaveBeenCalledTimes(1);
    expect(concurrency.withSlot).toHaveBeenCalledTimes(1);
    expect(boss.work).toHaveBeenCalledTimes(2);
  });

  it('gives up with a retryable error only past the hold cap', async () => {
    const { service, registry, wrapped } = harness();
    const handler = jest.fn(() => Promise.resolve());
    jest.useFakeTimers();
    try {
      await service.work(QUEUE, { localConcurrency: 1 }, handler as any);
      registry.setPaused(true);

      const parked = wrapped()([{ id: 'job-1' }]);
      const assertion = expect(parked).rejects.toBeInstanceOf(QueuePausedError);
      await jest.advanceTimersByTimeAsync(61_000);
      await assertion;

      expect(handler).not.toHaveBeenCalled();
      // The give-up throw happens before the slot wait, like the old
      // refuse-before-slot path: the batch never ran, so the registry keeps
      // whatever it showed rather than recording a failure.
      expect(registry.markFinished).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not fetch when the queue is already paused at registration', async () => {
    const { service, boss, registry, firePauseRefresh } = harness();
    registry.listPaused.mockResolvedValue(new Set([QUEUE]));
    const handler = jest.fn(() => Promise.resolve());

    await service.work(QUEUE, { localConcurrency: 1 }, handler as any);

    expect(boss.work).toHaveBeenCalledTimes(1);
    expect(boss.offWork).toHaveBeenCalledWith(QUEUE);

    await firePauseRefresh([]);

    expect(boss.work).toHaveBeenCalledTimes(2);
  });

  it('retries a failed unsubscribe on the next refresh', async () => {
    const { service, boss, firePauseRefresh } = harness();
    const handler = jest.fn(() => Promise.resolve());

    await service.work(QUEUE, { localConcurrency: 1 }, handler as any);
    boss.offWork.mockRejectedValueOnce(new Error('connection reset'));
    await firePauseRefresh([QUEUE]);
    expect(boss.offWork).toHaveBeenCalledTimes(1);

    await firePauseRefresh([QUEUE]);
    expect(boss.offWork).toHaveBeenCalledTimes(2);
  });

  it('forgets subscriptions when the namespace stops', async () => {
    const { service, boss, firePauseRefresh } = harness();
    const handler = jest.fn(() => Promise.resolve());

    await service.work(QUEUE, { localConcurrency: 1 }, handler as any);
    await service.stopForNamespace(SCHEMA);

    await firePauseRefresh([QUEUE]);

    expect(boss.offWork).not.toHaveBeenCalled();
  });
});

describe('isConnectionGone', () => {
  it('matches the pg-boss assertDb noise from dead instances', () => {
    // The exact error the field report saw repeating for idle namespaces.
    const assertDb = new Error('Database connection is not opened');
    assertDb.name = 'AssertionError [ERR_ASSERTION]';
    expect(isConnectionGone(assertDb)).toBe(true);
  });

  it.each([
    'Connection terminated unexpectedly',
    'Client has encountered a connection error and is not queryable',
    'read ECONNRESET',
    'connect ECONNREFUSED 127.0.0.1:5432',
  ])('treats %p as a gone connection', (message) => {
    expect(isConnectionGone(new Error(message))).toBe(true);
  });

  it.each([
    'remaining connection slots are reserved for superusers',
    'duplicate key value violates unique constraint',
    'timeout expired',
  ])('keeps the instance on %p', (message) => {
    // "too many clients" is a server-side ceiling, not a dead boss:
    // restarting the instance would not free a single connection.
    expect(isConnectionGone(new Error(message))).toBe(false);
  });
});

describe('currentQueueStats', () => {
  const snapshot = (capturedOn: string, queuedCount: number): QueueStats =>
    ({
      name: 'q',
      queuedCount,
      activeCount: 1,
      deferredCount: 2,
      capturedOn: new Date(capturedOn),
    }) as QueueStats;

  it('reads the newest snapshot of a recorded series, whatever its order', async () => {
    const boss = {
      getQueueStats: jest.fn(() =>
        Promise.resolve([
          snapshot('2026-12-12T10:00:00Z', 7),
          snapshot('2026-12-12T10:05:00Z', 3),
          snapshot('2026-12-12T09:55:00Z', 9),
        ]),
      ),
    };
    const stats = await currentQueueStats(boss, 'q');
    expect(stats?.queuedCount).toBe(3);
    expect(pendingJobCount(stats)).toBe(6);
    expect(boss.getQueueStats).toHaveBeenCalledWith('q');
  });

  it('counts nothing pending for an empty series', async () => {
    const boss = { getQueueStats: () => Promise.resolve([]) };
    const stats = await currentQueueStats(boss, 'q');
    expect(stats).toBeUndefined();
    expect(pendingJobCount(stats)).toBe(0);
  });

  it('lets a missing queue reject, as pg-boss does', async () => {
    const boss = {
      getQueueStats: () => Promise.reject(new Error('Queue q does not exist')),
    };
    await expect(currentQueueStats(boss, 'q')).rejects.toThrow(
      'does not exist',
    );
  });
});

describe('defaultWorkPollingOptions', () => {
  it('assigns tiered jittered idle polling intervals and enables burst mode', () => {
    const cron = defaultWorkPollingOptions('cleanup-old-runners', {});
    expect(cron.pollingIntervalSeconds).toBeGreaterThanOrEqual(25);
    expect(cron.pollingIntervalSeconds).toBeLessThanOrEqual(38);
    expect(cron.burstWhenBatchFull).toBe(true);

    const ingestCron = defaultWorkPollingOptions(
      'ingest-source-9b8d81cf-702d-4a22-bd85-98a3b479020d',
      {},
    );
    expect(ingestCron.pollingIntervalSeconds).toBeGreaterThanOrEqual(25);
    expect(ingestCron.pollingIntervalSeconds).toBeLessThanOrEqual(38);

    const recalibrate = defaultWorkPollingOptions(
      'semantic-recalibrate-a7443545-3114-4799-b905-9fc029377d1c',
      {},
    );
    expect(recalibrate.pollingIntervalSeconds).toBeGreaterThanOrEqual(25);

    const bg = defaultWorkPollingOptions('correlation.scan', {});
    expect(bg.pollingIntervalSeconds).toBeGreaterThanOrEqual(12);
    expect(bg.pollingIntervalSeconds).toBeLessThanOrEqual(19);
    expect(bg.burstWhenBatchFull).toBe(true);

    const embed = defaultWorkPollingOptions(
      'semantic-embeddings-a7443545-3114-4799-b905-9fc029377d1c',
      {},
    );
    expect(embed.pollingIntervalSeconds).toBeGreaterThanOrEqual(12);
    expect(embed.pollingIntervalSeconds).toBeLessThanOrEqual(19);

    const fast = defaultWorkPollingOptions('domain-events.dispatch', {});
    expect(fast.pollingIntervalSeconds).toBeGreaterThanOrEqual(4);
    expect(fast.pollingIntervalSeconds).toBeLessThanOrEqual(6.5);
    expect(fast.burstWhenBatchFull).toBe(true);
  });

  it('honours environment overrides for each tier', () => {
    const env = {
      PGBOSS_POLL_INTERVAL_FAST_SECONDS: '3',
      PGBOSS_POLL_INTERVAL_BACKGROUND_SECONDS: '20',
      PGBOSS_POLL_INTERVAL_CRON_SECONDS: '60',
    };
    expect(defaultWorkPollingOptions('agents.execute', env)).toEqual({
      pollingIntervalSeconds: 3,
      burstWhenBatchFull: true,
    });
    expect(defaultWorkPollingOptions('entities.resolve', env)).toEqual({
      pollingIntervalSeconds: 20,
      burstWhenBatchFull: true,
    });
    expect(defaultWorkPollingOptions('reap-orphaned-cli-jobs', env)).toEqual({
      pollingIntervalSeconds: 60,
      burstWhenBatchFull: true,
    });
  });

  it('lets explicit caller options override default polling interval', async () => {
    const { service, boss } = harness();
    await service.work(
      'cleanup-old-runners',
      { localConcurrency: 1, pollingIntervalSeconds: 4 },
      jest.fn(() => Promise.resolve()) as any,
    );
    expect(boss.work).toHaveBeenCalledWith(
      'cleanup-old-runners',
      expect.objectContaining({
        localConcurrency: 1,
        pollingIntervalSeconds: 4,
        burstWhenBatchFull: true,
      }),
      expect.any(Function),
    );
  });

  it('supports explicit pollingTier on work() and strips it before forwarding to pg-boss', async () => {
    const { service, boss } = harness();
    await service.work(
      'custom-new-queue',
      { localConcurrency: 1, pollingTier: 'cron' },
      jest.fn(() => Promise.resolve()) as any,
    );
    const passedOptions = boss.work.mock.calls[0][1];
    expect(passedOptions).not.toHaveProperty('pollingTier');
    expect(passedOptions.pollingIntervalSeconds).toBeGreaterThanOrEqual(25);
    expect(passedOptions.pollingIntervalSeconds).toBeLessThanOrEqual(38);
  });
});

describe('buildPgBossOptions', () => {
  const db = { executeSql: jest.fn(), release: jest.fn() } as any;

  it('disables supervision, scheduling and instance registration on send-only roles', () => {
    const opts = buildPgBossOptions(db, 'ns-uuid', false, {});
    expect(opts.supervise).toBe(false);
    expect(opts.schedule).toBe(false);
    expect(opts.registerInstance).toBe(false);
    expect(opts).not.toHaveProperty('monitorIntervalSeconds');
    expect(opts).not.toHaveProperty('cronMonitorIntervalSeconds');
  });

  it('enables supervision and applies default monitor intervals on worker roles', () => {
    const opts = buildPgBossOptions(db, 'ns-uuid', true, {});
    expect(opts.supervise).toBe(true);
    expect(opts.schedule).toBe(true);
    expect(opts.registerInstance).toBe(true);
    expect(opts.monitorIntervalSeconds).toBe(120);
    expect(opts.cronMonitorIntervalSeconds).toBe(30);
  });

  it('clamps monitorIntervalSeconds and cronMonitorIntervalSeconds to pg-boss bounds', () => {
    const low = buildPgBossOptions(db, 'ns-uuid', true, {
      PGBOSS_MONITOR_INTERVAL_SECONDS: '0.5',
      PGBOSS_CRON_MONITOR_INTERVAL_SECONDS: '0.5',
    });
    expect(low.monitorIntervalSeconds).toBe(1);
    expect(low.cronMonitorIntervalSeconds).toBe(1);

    const high = buildPgBossOptions(db, 'ns-uuid', true, {
      PGBOSS_MONITOR_INTERVAL_SECONDS: '200000',
      PGBOSS_CRON_MONITOR_INTERVAL_SECONDS: '90',
    });
    expect(high.monitorIntervalSeconds).toBe(86_400);
    expect(high.cronMonitorIntervalSeconds).toBe(45);

    const invalid = buildPgBossOptions(db, 'ns-uuid', true, {
      PGBOSS_MONITOR_INTERVAL_SECONDS: 'not-a-number',
      PGBOSS_CRON_MONITOR_INTERVAL_SECONDS: '-10',
    });
    expect(invalid.monitorIntervalSeconds).toBe(120);
    expect(invalid.cronMonitorIntervalSeconds).toBe(30);
  });
});

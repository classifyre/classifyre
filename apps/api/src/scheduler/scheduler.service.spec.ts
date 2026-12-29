import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { TriggerType } from '@prisma/client';
import { SchedulerService } from './scheduler.service';
import {
  generateDefaultNightlyCron,
  resolveCreateSchedule,
} from './schedule-input';
import { PgBossService } from './pg-boss.service';
import { PrismaService } from '../prisma.service';
import { CliRunnerService } from '../cli-runner/cli-runner.service';

const mockBoss = {
  createQueue: jest.fn().mockResolvedValue(undefined),
  work: jest.fn().mockResolvedValue(undefined),
  schedule: jest.fn().mockResolvedValue(undefined),
  unschedule: jest.fn().mockResolvedValue(undefined),
  getSchedules: jest.fn().mockResolvedValue([]),
};

const mockPgBossService = {
  getBoss: jest.fn().mockReturnValue(mockBoss),
  getBossAsync: jest.fn().mockResolvedValue(mockBoss),
  // Worker registration routes through PgBossService.work(); delegate so the
  // existing mockBoss.work assertions keep working.
  work: jest.fn((q, o, h) => mockBoss.work(q, o, h)),
};

// Fixed single-namespace CLS stub for the scheduler under test.
const mockCls = {
  get: () => 'ns_test',
  set: () => undefined,
  run: (fn: () => unknown) => fn(),
};

const mockPrisma = {
  source: {
    findMany: jest.fn().mockResolvedValue([]),
    findUnique: jest.fn().mockResolvedValue(null),
    update: jest.fn().mockResolvedValue({}),
  },
};

const mockCliRunnerService = {
  startRun: jest.fn().mockResolvedValue({}),
};

describe('SchedulerService', () => {
  let service: SchedulerService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SchedulerService,
        { provide: PgBossService, useValue: mockPgBossService },
        { provide: PrismaService, useValue: mockPrisma },
        { provide: CliRunnerService, useValue: mockCliRunnerService },
        { provide: ClsService, useValue: mockCls },
      ],
    }).compile();

    service = module.get<SchedulerService>(SchedulerService);
  });

  describe('onApplicationBootstrap', () => {
    it('registers a per-source worker for each enabled source on startup', async () => {
      const sourceId = 'source-1';
      mockPrisma.source.findMany.mockResolvedValueOnce([
        { id: sourceId, scheduleCron: '0 * * * *', scheduleTimezone: 'UTC' },
      ]);

      await service.registerForNamespace();

      expect(mockBoss.createQueue).toHaveBeenCalledWith(
        `ingest-source-${sourceId}`,
      );
      expect(mockBoss.work).toHaveBeenCalledWith(
        `ingest-source-${sourceId}`,
        { localConcurrency: 1 },
        expect.any(Function),
      );
    });

    it('registers no source worker when no sources are enabled', async () => {
      await service.registerForNamespace();
      // Only the missed-window sweep, which is per namespace and not per source.
      expect(mockBoss.work.mock.calls.map((c) => c[0])).toEqual([
        'cron-catchup',
      ]);
    });

    it('registers missing DB schedules on startup sync', async () => {
      const sourceId = 'source-1';
      mockPrisma.source.findMany.mockResolvedValueOnce([
        { id: sourceId, scheduleCron: '0 * * * *', scheduleTimezone: 'UTC' },
      ]);
      mockBoss.getSchedules.mockResolvedValueOnce([]);

      await service.registerForNamespace();

      expect(mockBoss.schedule).toHaveBeenCalledWith(
        `ingest-source-${sourceId}`,
        '0 * * * *',
        { sourceId },
        { tz: 'UTC' },
      );
    });

    it('skips already-registered pg-boss schedules', async () => {
      const sourceId = 'source-2';
      mockPrisma.source.findMany.mockResolvedValueOnce([
        { id: sourceId, scheduleCron: '0 * * * *', scheduleTimezone: 'UTC' },
      ]);
      mockBoss.getSchedules.mockResolvedValueOnce([
        { name: `ingest-source-${sourceId}` },
      ]);

      await service.registerForNamespace();

      expect(
        mockBoss.schedule.mock.calls.filter((c) =>
          String(c[0]).startsWith('ingest-source-'),
        ),
      ).toEqual([]);
    });

    it('removes stale pg-boss schedules for disabled/deleted sources', async () => {
      const staleSourceId = 'stale-source';
      mockPrisma.source.findMany.mockResolvedValueOnce([]);
      mockBoss.getSchedules.mockResolvedValueOnce([
        { name: `ingest-source-${staleSourceId}` },
      ]);

      await service.registerForNamespace();

      expect(mockBoss.unschedule).toHaveBeenCalledWith(
        `ingest-source-${staleSourceId}`,
      );
    });

    it('unschedules leftover legacy auto-schedule.tick jobs on startup sync', async () => {
      mockPrisma.source.findMany.mockResolvedValueOnce([]);
      mockBoss.getSchedules.mockResolvedValueOnce([
        { name: 'auto-schedule.tick' },
      ]);

      await service.registerForNamespace();

      expect(mockBoss.unschedule).toHaveBeenCalledWith('auto-schedule.tick');
    });

    it('does not register a duplicate worker on second bootstrap call', async () => {
      const sourceId = 'source-dedup';
      mockPrisma.source.findMany.mockResolvedValue([
        { id: sourceId, scheduleCron: '0 * * * *', scheduleTimezone: 'UTC' },
      ]);

      await service.registerForNamespace();
      await service.registerForNamespace();

      // worker should only be registered once despite two bootstrap calls
      expect(
        mockBoss.work.mock.calls.filter((c) =>
          String(c[0]).startsWith('ingest-source-'),
        ),
      ).toHaveLength(1);
    });
  });

  describe('resolveCreateSchedule', () => {
    it('generates a randomized nightly cron between 00:00 and 01:59 when omitted', () => {
      const cron = generateDefaultNightlyCron();
      expect(cron).toMatch(/^([0-9]|[1-5][0-9]) [01] \* \* \*$/);

      const resolved = resolveCreateSchedule({ type: 'POSTGRESQL' });
      expect(resolved).toEqual({
        cron: expect.stringMatching(/^([0-9]|[1-5][0-9]) [01] \* \* \*$/),
        timezone: 'UTC',
      });
    });

    it('returns null when scheduleEnabled is explicitly false', () => {
      expect(
        resolveCreateSchedule({ type: 'POSTGRESQL', scheduleEnabled: false }),
      ).toBeNull();
    });

    it('uses the supplied cron and timezone when provided', () => {
      expect(
        resolveCreateSchedule({
          type: 'POSTGRESQL',
          scheduleCron: '15 4 * * 1-5',
          scheduleTimezone: 'Europe/Berlin',
        }),
      ).toEqual({ cron: '15 4 * * 1-5', timezone: 'Europe/Berlin' });
    });
  });

  describe('upsertSchedule', () => {
    it('refuses a source that only runs code', async () => {
      mockPrisma.source.findUnique.mockResolvedValueOnce({
        type: 'SPARK_CONNECT',
      });
      await expect(
        service.upsertSchedule('spark-1', '0 6 * * *'),
      ).rejects.toThrow('nothing to schedule');
      expect(mockBoss.schedule).not.toHaveBeenCalled();
    });

    it('creates queue, registers worker, calls boss.schedule, and prisma.source.update', async () => {
      const sourceId = 'source-3';
      const cron = '*/5 * * * *';
      const timezone = 'America/New_York';

      await service.upsertSchedule(sourceId, cron, timezone);

      expect(mockBoss.createQueue).toHaveBeenCalledWith(
        `ingest-source-${sourceId}`,
      );
      expect(mockBoss.work).toHaveBeenCalledWith(
        `ingest-source-${sourceId}`,
        { localConcurrency: 1 },
        expect.any(Function),
      );
      expect(mockBoss.schedule).toHaveBeenCalledWith(
        `ingest-source-${sourceId}`,
        cron,
        { sourceId },
        { tz: timezone },
      );
      expect(mockPrisma.source.update).toHaveBeenCalledWith({
        where: { id: sourceId },
        data: {
          scheduleEnabled: true,
          scheduleCron: cron,
          scheduleTimezone: timezone,
        },
      });
    });
  });

  describe('removeSchedule', () => {
    it('calls boss.unschedule and clears DB fields', async () => {
      const sourceId = 'source-4';

      await service.removeSchedule(sourceId);

      expect(mockBoss.unschedule).toHaveBeenCalledWith(
        `ingest-source-${sourceId}`,
      );
      expect(mockPrisma.source.update).toHaveBeenCalledWith({
        where: { id: sourceId },
        data: {
          scheduleEnabled: false,
          scheduleCron: null,
        },
      });
    });
  });

  describe('handleIngestJob (via upsertSchedule worker registration)', () => {
    let capturedHandler: (jobs: any[]) => Promise<void>;

    beforeEach(async () => {
      mockBoss.work.mockImplementation(
        (
          _name: string,
          _opts: object,
          handler: (jobs: any[]) => Promise<void>,
        ) => {
          capturedHandler = handler;
          return Promise.resolve(undefined);
        },
      );
      // Register a worker by calling upsertSchedule
      await service.upsertSchedule('source-5', '0 * * * *', 'UTC');
    });

    it('calls startRun with TriggerType.SCHEDULED and "Scheduler"', async () => {
      const sourceId = 'source-5';
      await capturedHandler([{ id: 'job-1', data: { sourceId } }]);

      expect(mockCliRunnerService.startRun).toHaveBeenCalledWith(
        sourceId,
        TriggerType.SCHEDULED,
        'Scheduler',
      );
    });

    it('skips jobs with missing sourceId', async () => {
      await capturedHandler([{ id: 'job-2', data: {} }]);
      expect(mockCliRunnerService.startRun).not.toHaveBeenCalled();
    });

    it('re-throws errors so pg-boss marks job as failed', async () => {
      const sourceId = 'source-6';
      mockCliRunnerService.startRun.mockRejectedValueOnce(
        new Error('CLI failed'),
      );

      await expect(
        capturedHandler([{ id: 'job-3', data: { sourceId } }]),
      ).rejects.toThrow('CLI failed');
    });

    it('swallows duplicate scheduled deliveries when the source is already running', async () => {
      const sourceId = 'source-7';
      mockCliRunnerService.startRun.mockRejectedValueOnce(
        new ConflictException('already has a running scan'),
      );

      await expect(
        capturedHandler([{ id: 'job-4', data: { sourceId } }]),
      ).resolves.toBeUndefined();
    });
  });
});

/**
 * A cron window that passes while nothing is scheduling is lost: pg-boss only
 * fires while a listener is up, and no replay exists. On an instance that is
 * not up around the clock that silently turns a daily schedule into no runs at
 * all — the GENESIS namespaces went 25 hours stale with every schedule enabled.
 */
describe('SchedulerService cron catch-up', () => {
  let service: SchedulerService;

  const source = (over: Record<string, unknown> = {}) => ({
    id: 's1',
    name: 'Destatis Pressemitteilungen',
    scheduleCron: '15 6 * * *',
    scheduleTimezone: 'Europe/Berlin',
    // The window at 04:15 UTC on the 20th passed unserved.
    lastRunAt: new Date('2026-09-19T07:40:00Z'),
    runnerStatus: 'COMPLETED',
    updatedAt: new Date('2026-09-01T00:00:00Z'),
    ...over,
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    // clearAllMocks clears calls but keeps implementations, so a test that
    // makes startRun reject would otherwise leak into the next one.
    mockCliRunnerService.startRun.mockReset().mockResolvedValue(undefined);
    mockPrisma.source.findUnique.mockReset().mockResolvedValue(null);
    jest.useFakeTimers().setSystemTime(new Date('2026-09-20T09:00:00Z'));
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SchedulerService,
        { provide: PgBossService, useValue: mockPgBossService },
        { provide: PrismaService, useValue: mockPrisma },
        { provide: CliRunnerService, useValue: mockCliRunnerService },
        { provide: ClsService, useValue: mockCls },
      ],
    }).compile();
    service = module.get<SchedulerService>(SchedulerService);
  });

  afterEach(() => jest.useRealTimers());

  it('starts one run for a source whose window passed while nothing ran', async () => {
    mockPrisma.source.findMany.mockResolvedValue([source()]);

    await expect(service.catchUpMissedCronRuns()).resolves.toEqual({
      started: 1,
    });
    expect(mockCliRunnerService.startRun).toHaveBeenCalledWith(
      's1',
      TriggerType.SCHEDULED,
      'Scheduler (catch-up)',
    );
  });

  it('starts nothing when the last run is newer than the window', async () => {
    mockPrisma.source.findMany.mockResolvedValue([
      source({ lastRunAt: new Date('2026-09-20T05:00:00Z') }),
    ]);

    await expect(service.catchUpMissedCronRuns()).resolves.toEqual({
      started: 0,
    });
    expect(mockCliRunnerService.startRun).not.toHaveBeenCalled();
  });

  it('leaves a source that is already running or queued alone', async () => {
    // A queued run claims its source as RUNNING too.
    mockPrisma.source.findMany.mockResolvedValue([
      source({ runnerStatus: 'RUNNING' }),
    ]);

    await expect(service.catchUpMissedCronRuns()).resolves.toEqual({
      started: 0,
    });
  });

  it('catches up a source that never ran, once a window has passed since its setup', async () => {
    mockPrisma.source.findMany.mockResolvedValue([
      source({ runnerStatus: 'PENDING', lastRunAt: null }),
      // Set up after this morning's window: nothing was missed.
      source({
        id: 's2',
        runnerStatus: 'PENDING',
        lastRunAt: null,
        updatedAt: new Date('2026-09-20T08:00:00Z'),
      }),
    ]);

    await expect(service.catchUpMissedCronRuns()).resolves.toEqual({
      started: 1,
    });
    expect(mockCliRunnerService.startRun).toHaveBeenCalledWith(
      's1',
      TriggerType.SCHEDULED,
      'Scheduler (catch-up)',
    );
  });

  it('never starts a run for a window that has not come round yet', async () => {
    // Weekly on Tuesday; 2026-09-20 is a Sunday and the source ran on Saturday.
    mockPrisma.source.findMany.mockResolvedValue([
      source({ scheduleCron: '0 4 * * 2' }),
    ]);

    await expect(service.catchUpMissedCronRuns()).resolves.toEqual({
      started: 0,
    });
  });

  it('gives up on a source that will not start, instead of retrying forever', async () => {
    // A source whose credentials will not decrypt can never start, and
    // lastRunAt only advances when a run does start -- so it stays due. The
    // old sweep retried and warned every 10 minutes indefinitely: 8 warnings
    // in 70 minutes against one HIVE source.
    mockPrisma.source.findMany.mockResolvedValue([source()]);
    mockCliRunnerService.startRun.mockRejectedValue(
      new Error('Failed to decrypt source credentials'),
    );

    // Each pass is attempted only once its backoff has elapsed: 10, 20, 40
    // and 80 minutes after the preceding failure.
    for (const at of [
      '2026-09-20T09:00:00Z',
      '2026-09-20T09:11:00Z',
      '2026-09-20T09:35:00Z',
      '2026-09-20T10:20:00Z',
      '2026-09-20T11:45:00Z',
      '2026-09-20T20:00:00Z',
      '2026-09-21T09:00:00Z',
    ]) {
      jest.setSystemTime(new Date(at));
      await service.catchUpMissedCronRuns();
    }

    expect(mockCliRunnerService.startRun).toHaveBeenCalledTimes(5);
  });

  it('waits out the backoff rather than retrying on the very next pass', async () => {
    mockPrisma.source.findMany.mockResolvedValue([source()]);
    mockCliRunnerService.startRun.mockRejectedValue(new Error('nope'));

    await service.catchUpMissedCronRuns();
    expect(mockCliRunnerService.startRun).toHaveBeenCalledTimes(1);

    // The next sweep is 10 minutes later by cron, but only 5 have passed here.
    jest.setSystemTime(new Date('2026-09-20T09:05:00Z'));
    await service.catchUpMissedCronRuns();
    expect(mockCliRunnerService.startRun).toHaveBeenCalledTimes(1);

    jest.setSystemTime(new Date('2026-09-20T09:11:00Z'));
    await service.catchUpMissedCronRuns();
    expect(mockCliRunnerService.startRun).toHaveBeenCalledTimes(2);
  });

  it('retries at once when the source has been edited since it last failed', async () => {
    mockCliRunnerService.startRun.mockRejectedValue(new Error('bad creds'));
    mockPrisma.source.findMany.mockResolvedValue([source()]);

    // Fail all the way to the give-up state.
    for (const at of [
      '2026-09-20T09:00:00Z',
      '2026-09-20T09:11:00Z',
      '2026-09-20T09:35:00Z',
      '2026-09-20T10:20:00Z',
      '2026-09-20T11:45:00Z',
    ]) {
      jest.setSystemTime(new Date(at));
      await service.catchUpMissedCronRuns();
    }
    expect(mockCliRunnerService.startRun).toHaveBeenCalledTimes(5);

    // Someone fixes the credentials. The source row changes, so the record
    // describing the old failures is stale and the backoff does not apply.
    mockCliRunnerService.startRun.mockResolvedValue(undefined);
    mockPrisma.source.findMany.mockResolvedValue([
      source({ updatedAt: new Date('2026-09-20T11:50:00Z') }),
    ]);
    jest.setSystemTime(new Date('2026-09-20T11:51:00Z'));

    await expect(service.catchUpMissedCronRuns()).resolves.toEqual({
      started: 1,
    });
  });

  it('advances the attempt count although failing to start writes to the source row', async () => {
    // `startRun` claims the source with a `currentRunnerId` and then puts it
    // back on its way to failing, so Source.updatedAt is bumped by the failed
    // attempt itself. Comparing against the value read BEFORE the attempt
    // therefore found a difference every time and cleared the backoff on every
    // failure -- the live counter sat at "attempt 1/5" indefinitely.
    let updatedAt = new Date('2026-09-01T00:00:00Z');
    mockPrisma.source.findMany.mockImplementation(() =>
      Promise.resolve([source({ updatedAt })]),
    );
    mockPrisma.source.findUnique.mockImplementation(() =>
      Promise.resolve({ updatedAt }),
    );
    mockCliRunnerService.startRun.mockImplementation(() => {
      updatedAt = new Date(Date.now());
      return Promise.reject(
        new Error('Unsupported state or unable to authenticate data'),
      );
    });

    for (const at of [
      '2026-09-20T09:00:00Z',
      '2026-09-20T09:11:00Z',
      '2026-09-20T09:35:00Z',
      '2026-09-20T10:20:00Z',
      '2026-09-20T11:45:00Z',
      '2026-09-20T23:00:00Z',
    ]) {
      jest.setSystemTime(new Date(at));
      await service.catchUpMissedCronRuns();
    }

    expect(mockCliRunnerService.startRun).toHaveBeenCalledTimes(5);

    // And an edit by someone else still clears it: a different updatedAt that
    // no failed attempt produced.
    mockCliRunnerService.startRun.mockReset().mockResolvedValue(undefined);
    updatedAt = new Date('2026-09-20T23:30:00Z');
    jest.setSystemTime(new Date('2026-09-20T23:31:00Z'));
    await expect(service.catchUpMissedCronRuns()).resolves.toEqual({
      started: 1,
    });
  });

  it('keeps the backoff across a namespace worker teardown', async () => {
    // Namespace workers are torn down and re-registered routinely, and
    // clearForSchema runs each time. Clearing the failure record there made
    // the backoff meaningless: observed live, the same broken source logged
    // "attempt 1/5" five times in twenty minutes.
    mockPrisma.source.findMany.mockResolvedValue([source()]);
    mockCliRunnerService.startRun.mockRejectedValue(new Error('bad creds'));

    await service.catchUpMissedCronRuns();
    expect(mockCliRunnerService.startRun).toHaveBeenCalledTimes(1);

    service.clearForSchema('ns_test');

    jest.setSystemTime(new Date('2026-09-20T09:05:00Z'));
    await service.catchUpMissedCronRuns();
    expect(mockCliRunnerService.startRun).toHaveBeenCalledTimes(1);
  });

  it('does not let a failing source occupy a slot in the pass cap', async () => {
    // The held-back source is filtered before the cap, so five healthy
    // sources still start.
    const sources = Array.from({ length: 6 }, (_, i) =>
      source({
        id: `s${i}`,
        scheduleTimezone: 'UTC',
        scheduleCron: '0 4 * * *',
      }),
    );
    mockPrisma.source.findMany.mockResolvedValue(sources);
    mockCliRunnerService.startRun.mockImplementation((id: string) =>
      id === 's0'
        ? Promise.reject(new Error('bad creds'))
        : Promise.resolve(undefined),
    );

    await service.catchUpMissedCronRuns();
    mockCliRunnerService.startRun.mockClear();

    jest.setSystemTime(new Date('2026-09-20T09:05:00Z'));
    const { started } = await service.catchUpMissedCronRuns();

    expect(started).toBe(5);
    expect(
      mockCliRunnerService.startRun.mock.calls.map((c) => c[0]),
    ).not.toContain('s0');
  });

  it('caps one pass and takes the oldest miss first', async () => {
    // Daily windows at 07:00–13:00 UTC, with "now" at 09:00 on the 20th: for
    // s3..s6 today's window has not arrived, so their last one is yesterday's
    // — which makes them the oldest misses, ahead of this morning's 07:00.
    const missed = Array.from({ length: 7 }, (_, i) =>
      source({
        id: `s${i}`,
        scheduleCron: `0 ${7 + i} * * *`,
        scheduleTimezone: 'UTC',
        lastRunAt: new Date('2026-09-19T00:00:00Z'),
      }),
    );
    mockPrisma.source.findMany.mockResolvedValue(missed);

    await expect(service.catchUpMissedCronRuns()).resolves.toEqual({
      started: 5,
    });
    expect(mockCliRunnerService.startRun.mock.calls.map((c) => c[0])).toEqual([
      's3',
      's4',
      's5',
      's6',
      's0',
    ]);
  });

  it('keeps sweeping when one source refuses to start', async () => {
    mockPrisma.source.findMany.mockResolvedValue([
      source({ id: 'paused' }),
      source({ id: 'fine', scheduleCron: '0 7 * * *' }),
    ]);
    mockCliRunnerService.startRun
      .mockRejectedValueOnce(new ConflictException('workspace is paused'))
      .mockResolvedValueOnce({});

    await expect(service.catchUpMissedCronRuns()).resolves.toEqual({
      started: 1,
    });
  });

  it('registers the recurring sweep alongside the source schedules', async () => {
    mockPrisma.source.findMany.mockResolvedValue([]);
    await service.registerForNamespace();
    expect(mockBoss.schedule).toHaveBeenCalledWith(
      'cron-catchup',
      '*/10 * * * *',
      {},
      { tz: 'UTC' },
    );
  });
});

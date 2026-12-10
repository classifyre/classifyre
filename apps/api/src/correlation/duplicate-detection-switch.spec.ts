import { RunnerStatus } from '@prisma/client';
import { ConflictException } from '@nestjs/common';
import { CorrelationWorker } from './correlation.worker';
import { CorrelationJobScheduler } from './correlation-job-scheduler.service';
import { DuplicatesFinderAgentService } from './duplicates-finder-agent.service';
import {
  CorrelationSwitchService,
  DuplicateDetectionOffException,
} from './correlation-switch.service';
import { CORRELATION_QUEUE, VALUES_INDEX_QUEUE } from './correlation.constants';
import { CliRunnerService } from '../cli-runner/cli-runner.service';

jest.mock('@kubernetes/client-node', () => ({
  KubeConfig: class {
    loadFromFile() {}
    loadFromCluster() {}
    makeApiClient() {
      return {};
    }
  },
  BatchV1Api: class {},
  CoreV1Api: class {},
}));

/**
 * Duplicate detection's switch has one trap: its queue also carries the scan's
 * hand-off to the autopilot. Holding the queue must not stop the agents from
 * hearing about scans, so off routes scans to a hand-off-only queue, and a
 * duplicate job that slipped through before the hold gets the hand-off alone.
 */
describe('duplicate detection switch', () => {
  const switchOf = (enabled: boolean) =>
    ({
      isEnabled: jest.fn().mockResolvedValue(enabled),
      assertEnabled: jest.fn(() =>
        enabled
          ? Promise.resolve()
          : Promise.reject(new DuplicateDetectionOffException()),
      ),
      state: jest.fn().mockResolvedValue({ enabled }),
    }) as unknown as CorrelationSwitchService;

  describe('CorrelationWorker', () => {
    const build = (
      enabled: boolean,
      queued: any[] = [],
      entitiesOn = false,
    ) => {
      const sent: Array<{ queue: string; data: any; opts: any }> = [];
      const completed: string[] = [];
      let fetched = false;
      const boss = {
        createQueue: jest.fn().mockResolvedValue(undefined),
        send: (queue: string, data: any, opts: any) => {
          sent.push({ queue, data, opts });
          return Promise.resolve('job');
        },
        fetch: jest.fn(() => {
          if (fetched) return Promise.resolve([]);
          fetched = true;
          return Promise.resolve(queued);
        }),
        complete: jest.fn((_q: string, ids: string[]) => {
          completed.push(...ids);
          return Promise.resolve();
        }),
      };
      const prisma = {
        source: {
          update: jest.fn().mockResolvedValue({}),
          count: jest.fn().mockResolvedValue(0),
          findUnique: jest.fn().mockResolvedValue({
            name: 'src',
            consecutiveFailures: 0,
          }),
        },
      };
      const finder = {
        runForScan: jest.fn().mockResolvedValue(undefined),
        runForConfigChange: jest.fn().mockResolvedValue(undefined),
      };
      const correlation = {
        recomputeForAssets: jest.fn(),
        indexValuesForRunner: jest.fn().mockResolvedValue(undefined),
      };
      const entitySwitch = {
        isEnabled: jest.fn().mockResolvedValue(entitiesOn),
      };
      const worker = new CorrelationWorker(
        { getBossAsync: () => Promise.resolve(boss) } as any,
        prisma as any,
        finder as any,
        correlation as any,
        {} as any,
        undefined,
        switchOf(enabled),
        entitySwitch as any,
      );
      return { worker, sent, completed, finder, correlation };
    };

    it('runs the duplicates finder while on', async () => {
      const h = build(true);

      await (h.worker as any).handle([
        { id: 'j1', data: { sourceId: 's1', runnerId: 'r1' } },
      ]);

      expect(h.finder.runForScan).toHaveBeenCalled();
    });

    it('while off: runs no duplicate work', async () => {
      const h = build(false);

      await (h.worker as any).handle([
        { id: 'j1', data: { sourceId: 's1', runnerId: 'r1' } },
        { id: 'j2', data: { recomputeAll: true } },
        { id: 'j3', data: { assetIds: ['a1'] } },
      ]);

      expect(h.finder.runForScan).not.toHaveBeenCalled();
      expect(h.finder.runForConfigChange).not.toHaveBeenCalled();
      expect(h.correlation.recomputeForAssets).not.toHaveBeenCalled();
    });

    it('moves waiting scan jobs to the values index queue when entities are on, and drops recomputes', async () => {
      const h = build(
        false,
        [
          { id: 'j1', data: { sourceId: 's1', runnerId: 'r1' } },
          { id: 'j2', data: { recomputeAll: true } },
        ],
        true,
      );

      const out = await h.worker.drainToHandoff();

      expect(out).toEqual({ handedOff: 1, dropped: 1 });
      expect(h.sent).toEqual([
        expect.objectContaining({
          queue: VALUES_INDEX_QUEUE,
          data: { sourceId: 's1', runnerId: 'r1' },
        }),
      ]);
      expect(h.completed).toEqual(['j1', 'j2']);
    });

    it('drops waiting scan jobs when both duplicates and entities are off', async () => {
      const h = build(
        false,
        [
          { id: 'j1', data: { sourceId: 's1', runnerId: 'r1' } },
          { id: 'j2', data: { recomputeAll: true } },
        ],
        false,
      );

      const out = await h.worker.drainToHandoff();

      expect(out).toEqual({ handedOff: 0, dropped: 2 });
      expect(h.sent).toEqual([]);
      expect(h.completed).toEqual(['j1', 'j2']);
    });
  });

  describe('CorrelationJobScheduler', () => {
    it('queues nothing while off', async () => {
      const send = jest.fn();
      const scheduler = new CorrelationJobScheduler(
        { getBossAsync: () => Promise.resolve({ send }) } as any,
        switchOf(false),
      );

      await expect(scheduler.scheduleFull('test')).resolves.toBe(false);
      await expect(scheduler.scheduleAssets(['a'], 'test')).resolves.toBe(
        false,
      );
      expect(send).not.toHaveBeenCalled();
    });

    it('queues as before while on', async () => {
      const send = jest.fn().mockResolvedValue('job');
      const scheduler = new CorrelationJobScheduler(
        { getBossAsync: () => Promise.resolve({ send }) } as any,
        switchOf(true),
      );

      await expect(scheduler.scheduleFull('test')).resolves.toBe(true);
      expect(send).toHaveBeenCalledWith(
        CORRELATION_QUEUE,
        expect.objectContaining({ recomputeAll: true }),
        expect.anything(),
      );
    });
  });

  describe('DuplicatesFinderAgentService', () => {
    const build = (enabled: boolean, recompute: jest.Mock) => {
      const service = new DuplicatesFinderAgentService(
        { recomputeAll: recompute, recomputeForRunner: recompute } as any,
        {} as any,
        undefined,
        switchOf(enabled),
      );
      return { service };
    };

    it('does nothing while off', async () => {
      const recompute = jest.fn();
      const { service } = build(false, recompute);

      await service.runForScan({
        sourceId: 's1',
        runnerId: 'r1',
        cycleKey: 'k',
        sourceName: 'src',
      });
      await service.runForConfigChange();

      expect(recompute).not.toHaveBeenCalled();
    });

    it('ends a recompute stopped by the switch without throwing', async () => {
      const recompute = jest
        .fn()
        .mockRejectedValue(new DuplicateDetectionOffException());
      const { service } = build(true, recompute);

      await expect(service.runForConfigChange()).resolves.toBeUndefined();
    });
  });

  describe('CorrelationSwitchService', () => {
    const build = (row: Record<string, unknown> | null) => {
      const upserts: any[] = [];
      const prisma = {
        correlationConfig: {
          findUnique: jest.fn().mockResolvedValue(row),
          upsert: jest.fn((args: any) => {
            upserts.push(args);
            return Promise.resolve({});
          }),
        },
      };
      const service = new CorrelationSwitchService(
        prisma as any,
        { get: () => 'ns_test' } as any,
      );
      return { service, upserts, prisma };
    };

    it('reads a workspace with no config row as on', async () => {
      const { service } = build(null);
      await expect(service.isEnabled()).resolves.toBe(true);
    });

    it('answers 409 while off', async () => {
      const { service } = build({ enabled: false, disabledMode: 'kept' });
      await expect(service.assertEnabled()).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('writes the mode and when it changed', async () => {
      const { service, upserts } = build({ enabled: true });

      const state = await service.set(false, 'deleted');

      expect(state).toEqual(
        expect.objectContaining({ enabled: false, disabledMode: 'deleted' }),
      );
      expect(upserts[0].update).toEqual(
        expect.objectContaining({
          enabled: false,
          disabledMode: 'deleted',
          enabledChangedAt: expect.any(Date),
        }),
      );
      // The write is visible to this process at once, not after the cache.
      await expect(service.isEnabled()).resolves.toBe(false);
    });
  });

  describe('CliRunnerService scan completion', () => {
    const enqueue = async (
      enabled: boolean | 'unreadable',
      entitiesEnabled = false,
    ) => {
      const send = jest.fn().mockResolvedValue('job');
      const createQueue = jest.fn().mockResolvedValue(undefined);
      const prisma = {
        correlationConfig: {
          findUnique:
            enabled === 'unreadable'
              ? jest.fn().mockRejectedValue(new Error('no table'))
              : jest.fn().mockResolvedValue({ enabled }),
        },
        entityConfig: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ enabled: entitiesEnabled }),
        },
      };
      const service = new CliRunnerService(
        prisma as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        undefined,
        undefined,
        { getBossAsync: jest.fn().mockResolvedValue({ send, createQueue }) } as any,
        undefined,
      );
      await (service as any).enqueueQuestionMatching('source-1', 'runner-1');
      return send.mock.calls.map(([queue]) => queue as string);
    };

    it('sends the duplicate check while on', async () => {
      const queues = await enqueue(true);
      expect(queues).toContain(CORRELATION_QUEUE);
      expect(queues).not.toContain(VALUES_INDEX_QUEUE);
    });

    it('skips correlation when duplicates and entities are both off', async () => {
      const queues = await enqueue(false, false);
      expect(queues).not.toContain(CORRELATION_QUEUE);
      expect(queues).not.toContain(VALUES_INDEX_QUEUE);
    });

    it('sends values indexing when duplicates are off and entities are on', async () => {
      const queues = await enqueue(false, true);
      expect(queues).toContain(VALUES_INDEX_QUEUE);
      expect(queues).not.toContain(CORRELATION_QUEUE);
    });

    it('behaves as before the switch existed when it cannot be read', async () => {
      const queues = await enqueue('unreadable');
      expect(queues).toContain(CORRELATION_QUEUE);
    });
  });
});

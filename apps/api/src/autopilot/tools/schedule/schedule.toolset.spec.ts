import { ScheduleToolset } from './schedule.toolset';
import type { PrismaService } from '../../../prisma.service';
import type { CohortWeightsService } from '../../../cohort/cohort-weights.service';
import type { Tool, ToolContext } from '../tool.types';

describe('ScheduleToolset', () => {
  const prisma = { source: { findMany: jest.fn() } };
  const toolset = new ScheduleToolset(prisma as unknown as PrismaService);
  const list = toolset.list().find((t) => t.name === 'schedule.list') as Tool;
  const tc = { ctx: { run: { id: 'r1' } } } as unknown as ToolContext;

  beforeEach(() => jest.clearAllMocks());

  it('exposes only the read-only schedule.list tool', () => {
    expect(toolset.list().map((t) => t.name)).toEqual(['schedule.list']);
    expect(list.sideEffect).toBe('read');
  });

  it('reports cron schedule details only for sources with scheduling enabled', async () => {
    prisma.source.findMany.mockResolvedValue([
      {
        id: 'c',
        name: 'Cron',
        scheduleEnabled: true,
        scheduleCron: '0 2 * * *',
        scheduleTimezone: 'UTC',
        lastRunAt: new Date(),
        consecutiveFailures: 0,
      },
      {
        id: 'm',
        name: 'Manual',
        scheduleEnabled: false,
        scheduleCron: '0 3 * * *',
        scheduleTimezone: 'UTC',
        lastRunAt: null,
        consecutiveFailures: 1,
      },
    ]);

    const rows = (await list.handler({}, tc)) as Array<Record<string, unknown>>;

    expect(rows[0]).toMatchObject({
      id: 'c',
      scheduleEnabled: true,
      cron: '0 2 * * *',
      timezone: 'UTC',
    });
    expect(rows[1]).toMatchObject({
      id: 'm',
      scheduleEnabled: false,
      cron: null,
      timezone: null,
      consecutiveFailures: 1,
    });
  });

  it('adds cohort summaries only for sources that walked a cohort', async () => {
    const source = (id: string, scheduleEnabled: boolean) => ({
      id,
      name: id,
      scheduleEnabled,
      scheduleCron: scheduleEnabled ? '0 2 * * *' : null,
      scheduleTimezone: 'UTC',
      lastRunAt: null,
      consecutiveFailures: 0,
    });
    const cohortPrisma = {
      source: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            source('walks', true),
            source('plain', true),
            source('broken', false),
          ]),
      },
      runner: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ sourceId: 'walks' }, { sourceId: 'broken' }]),
      },
    };
    const lastRun = {
      newest: { visited: 204, hits: 69, exhausted: false },
      oldest: { visited: 198, hits: 2, exhausted: false },
    };
    const cohortWeights = {
      preview: jest.fn((sourceId: string) =>
        sourceId === 'broken'
          ? Promise.reject(new Error('boom'))
          : Promise.resolve([
              {
                name: 'register',
                mode: 'auto',
                weights: { newest: 64, oldest: 36 },
                reason: 'measured',
                derivation: {},
                runs: [
                  {
                    runnerId: 'run-2',
                    triggeredAt: new Date(),
                    bands: lastRun,
                    weightsUsed: { newest: 49, oldest: 51 },
                  },
                ],
              },
            ]),
      ),
    };
    const withCohorts = new ScheduleToolset(
      cohortPrisma as unknown as PrismaService,
      cohortWeights as unknown as CohortWeightsService,
    );
    const cohortList = withCohorts
      .list()
      .find((t) => t.name === 'schedule.list') as Tool;

    const rows = (await cohortList.handler({}, tc)) as Array<
      Record<string, unknown>
    >;

    expect(cohortPrisma.runner.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          sourceId: { in: ['walks', 'plain', 'broken'] },
        }),
      }),
    );
    expect(cohortWeights.preview).toHaveBeenCalledTimes(2);
    expect(rows.find((r) => r.id === 'walks')?.cohorts).toEqual([
      {
        name: 'register',
        mode: 'auto',
        nextWeights: { newest: 64, oldest: 36 },
        reason: 'measured',
        lastRun,
      },
    ]);
    expect(rows.find((r) => r.id === 'plain')).not.toHaveProperty('cohorts');
    expect(rows.find((r) => r.id === 'broken')?.cohorts).toEqual([]);
  });
});

import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma.service';
import { CohortWeightsService } from '../../../cohort/cohort-weights.service';
import { MAX_COVERAGE_SOURCE_ROWS } from '../../autopilot.constants';
import type { Tool } from '../tool.types';

/**
 * Read-only scheduling inspection tools for autopilot agents.
 *
 * Schedules are fixed cron expressions controlled by operators (`scheduleEnabled`
 * + `scheduleCron` + `scheduleTimezone`), so agents may observe cadence and
 * cohort yield summaries but never mutate schedules.
 */
@Injectable()
export class ScheduleToolset {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly cohortWeights?: CohortWeightsService,
  ) {}

  /** Band split and last yield per cohort, only for sources that walk one. */
  private async cohortSummaries(
    sourceIds: string[],
  ): Promise<Map<string, unknown[]>> {
    const summaries = new Map<string, unknown[]>();
    if (!this.cohortWeights || sourceIds.length === 0) return summaries;
    const walking = await this.prisma.runner.findMany({
      where: {
        sourceId: { in: sourceIds },
        cohortYield: { not: Prisma.DbNull },
      },
      distinct: ['sourceId'],
      select: { sourceId: true },
    });
    for (const { sourceId } of walking) {
      const previews = await this.cohortWeights
        .preview(sourceId)
        .catch(() => []);
      summaries.set(
        sourceId,
        previews.map((preview) => ({
          name: preview.name,
          mode: preview.mode,
          nextWeights: preview.weights,
          reason: preview.reason,
          lastRun: preview.runs[0]?.bands ?? null,
        })),
      );
    }
    return summaries;
  }

  list(): Tool[] {
    return [
      {
        name: 'schedule.list',
        description:
          'How often each source is scheduled to be scanned. `scheduleEnabled` is true when ' +
          'an operator-managed cron schedule (`cron`, `timezone`) is active, or false when the ' +
          'source is scanned manually only. For a source that walks a cohort (ctx.cohort), ' +
          '`cohorts` shows the band split its next run will use, why, and what each band ' +
          'yielded last run (visited keys, hits = keys with a new HIGH/CRITICAL finding). ' +
          'Change the split only through config.tune_source (optional.cohort_weights).',
        inputSchema: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        },
        sideEffect: 'read',
        handler: async () => {
          const rows = await this.prisma.source.findMany({
            select: {
              id: true,
              name: true,
              scheduleEnabled: true,
              scheduleCron: true,
              scheduleTimezone: true,
              lastRunAt: true,
              consecutiveFailures: true,
            },
            orderBy: { updatedAt: 'desc' },
            take: MAX_COVERAGE_SOURCE_ROWS,
          });
          const cohorts = await this.cohortSummaries(rows.map((r) => r.id));
          return rows.map((r) => ({
            id: r.id,
            name: r.name,
            scheduleEnabled: r.scheduleEnabled,
            cron: r.scheduleEnabled ? r.scheduleCron : null,
            timezone: r.scheduleEnabled ? r.scheduleTimezone : null,
            lastRunAt: r.lastRunAt,
            consecutiveFailures: r.consecutiveFailures,
            ...(cohorts.has(r.id) ? { cohorts: cohorts.get(r.id) } : {}),
          }));
        },
      },
    ];
  }
}

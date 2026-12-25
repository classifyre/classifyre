import { BadRequestException } from '@nestjs/common';
import { isEngineSourceType } from '@workspace/schemas/engine-sources';

export const DEFAULT_SCHEDULE_TIMEZONE = 'UTC';

export interface ScheduleInput {
  scheduleEnabled?: boolean;
  scheduleCron?: string;
  scheduleTimezone?: string;
}

/**
 * Generates a randomized nightly 5-field cron expression between 00:00 and
 * 01:59 (matching migrated AUTO sources so scans spread across the window).
 */
export function generateDefaultNightlyCron(): string {
  const minute = Math.floor(Math.random() * 60);
  const hour = Math.floor(Math.random() * 2);
  return `${minute} ${hour} * * *`;
}

export function assertValidCronExpression(cron: string): void {
  const cronPartPattern = /^[-\d*/,]+$/;
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) {
    throw new BadRequestException(
      'Invalid cron expression. Expected 5 fields.',
    );
  }

  for (const part of parts) {
    if (!cronPartPattern.test(part)) {
      throw new BadRequestException('Invalid cron expression.');
    }
  }
}

export function requireEnabledCron(
  cron: string | undefined,
  fieldName = 'scheduleCron',
): string {
  if (!cron || !cron.trim()) {
    throw new BadRequestException(
      `${fieldName} is required when ${fieldName === 'schedule.cron' ? 'schedule.enabled' : 'scheduleEnabled'} is true.`,
    );
  }
  const trimmed = cron.trim();
  assertValidCronExpression(trimmed);
  return trimmed;
}

/**
 * Resolves the schedule to apply when creating a new source.
 * New sources default to an enabled randomized nightly schedule unless
 * `scheduleEnabled: false` is explicitly passed. One that runs code has nothing
 * to scan, so it gets none by itself.
 */
export function resolveCreateSchedule(
  input: ScheduleInput & { type: string },
): { cron: string; timezone: string } | null {
  if (
    input.scheduleEnabled === false ||
    (!input.scheduleEnabled && isEngineSourceType(input.type))
  ) {
    return null;
  }
  const cron = input.scheduleCron?.trim() || generateDefaultNightlyCron();
  assertValidCronExpression(cron);
  return {
    cron,
    timezone: input.scheduleTimezone?.trim() || DEFAULT_SCHEDULE_TIMEZONE,
  };
}

/**
 * Creates a source and applies its initial schedule atomically:
 * validates the schedule up-front, creates the source, registers the schedule,
 * and deletes the newly created source if scheduling fails so no unscheduled
 * orphan is left behind.
 */
export async function createScheduledSource<TSource extends { id: string }>(
  deps: {
    createSource: () => Promise<TSource>;
    deleteSource: (id: string) => Promise<unknown>;
    fetchSource: (id: string) => Promise<TSource | null>;
    upsertSchedule: (
      sourceId: string,
      cron: string,
      timezone: string,
    ) => Promise<void>;
  },
  scheduleInput: ScheduleInput & { type: string },
): Promise<TSource> {
  const schedule = resolveCreateSchedule(scheduleInput);
  const source = await deps.createSource();

  if (!schedule) {
    return source;
  }

  try {
    await deps.upsertSchedule(source.id, schedule.cron, schedule.timezone);
  } catch (error) {
    try {
      await deps.deleteSource(source.id);
    } catch {
      // Best-effort cleanup; preserve the original scheduling error.
    }
    throw error;
  }

  const refreshed = await deps.fetchSource(source.id);
  return refreshed ?? source;
}

/**
 * When things end (design 2026-12-19): a deprecated Data Product retires on
 * its end date, an owner's approval stops on its own; both are announced a
 * week ahead. Free of the database so the worker and the service share them.
 */

/** The furthest an end date may be set ahead: two years. */
export const MAX_SUNSET_DAYS = 730;
/** How long ahead people are told that something ends. */
export const REMIND_DAYS = 7;

const DAY = 86_400_000;

/** Why an end date cannot be used, or null. */
export function sunsetProblem(
  sunsetAt: Date | null | undefined,
  now: Date,
): string | null {
  if (!sunsetAt || Number.isNaN(sunsetAt.getTime())) {
    return 'Deprecating a Data Product needs an end date: the day it retires and stops answering.';
  }
  const days = (sunsetAt.getTime() - now.getTime()) / DAY;
  if (days <= 0) return 'The end date has to be in the future.';
  if (days > MAX_SUNSET_DAYS) {
    return 'The end date can be at most two years ahead.';
  }
  return null;
}

/** A deprecated product whose end date has come: it retires now. */
export function sunsetDue(
  product: { lifecycleStatus: string; sunsetAt: Date | null },
  now: Date,
): boolean {
  return (
    product.lifecycleStatus === 'deprecated' &&
    product.sunsetAt !== null &&
    product.sunsetAt.getTime() <= now.getTime()
  );
}

/**
 * Something ending within a week that nobody was told about yet (or only
 * before the date was moved).
 */
export function endsSoon(
  endsAt: Date | null,
  remindedAt: Date | null,
  now: Date,
): boolean {
  if (!endsAt) return false;
  const left = endsAt.getTime() - now.getTime();
  if (left <= 0 || left > REMIND_DAYS * DAY) return false;
  // Told for an earlier date than this one (the date moved): tell again.
  return (
    !remindedAt || remindedAt.getTime() < endsAt.getTime() - REMIND_DAYS * DAY
  );
}

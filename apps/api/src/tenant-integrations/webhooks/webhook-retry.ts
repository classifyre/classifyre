/**
 * When a delivery is tried again (docs: Webhooks -> Delivery and retries).
 *
 * The first try is immediate; after a failure the next comes after these
 * delays, each moved by up to ±20 % so endpoints that failed together do not
 * all come back at the same moment. Eight tries over about a day and a half,
 * then the delivery gives up (and can still be resent by hand).
 */
export const RETRY_DELAYS_MS: readonly number[] = [
  5_000,
  5 * 60_000,
  30 * 60_000,
  2 * 60 * 60_000,
  5 * 60 * 60_000,
  10 * 60 * 60_000,
  10 * 60 * 60_000,
];

export const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;

const JITTER = 0.2;
const MAX_RETRY_AFTER_MS = 10 * 60 * 60_000;

/**
 * What a response means. Only 2xx is success. Timeouts, network errors
 * (`null`), 408, 429 and 5xx are worth another try; 410 Gone says the
 * endpoint is gone for good; any other status will not change by retrying.
 */
export type ResponseVerdict = 'success' | 'retry' | 'permanent' | 'gone';

export function verdictOf(status: number | null): ResponseVerdict {
  if (status === null) return 'retry';
  if (status >= 200 && status < 300) return 'success';
  if (status === 410) return 'gone';
  if (status === 408 || status === 429 || status >= 500) return 'retry';
  return 'permanent';
}

/** A `Retry-After` header (seconds or an HTTP date) in ms, if usable. */
export function retryAfterMs(
  header: string | null | undefined,
  now = Date.now(),
): number | null {
  const value = header?.trim();
  if (!value) return null;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

/**
 * The delay before the next try after `attemptsMade` tries, or null when
 * none is left. A `Retry-After` longer than the schedule is honoured, up to
 * ten hours.
 */
export function nextRetryDelay(
  attemptsMade: number,
  retryAfter: number | null = null,
  random: () => number = Math.random,
): number | null {
  const base = RETRY_DELAYS_MS[attemptsMade - 1];
  if (base === undefined) return null;
  const jittered = Math.round(base * (1 - JITTER + 2 * JITTER * random()));
  if (retryAfter !== null && retryAfter > jittered) {
    return Math.min(retryAfter, MAX_RETRY_AFTER_MS);
  }
  return jittered;
}

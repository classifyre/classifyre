import {
  MAX_ATTEMPTS,
  nextRetryDelay,
  RETRY_DELAYS_MS,
  retryAfterMs,
  verdictOf,
} from './webhook-retry';

describe('webhook retry policy', () => {
  it.each([
    [200, 'success'],
    [204, 'success'],
    [null, 'retry'],
    [408, 'retry'],
    [429, 'retry'],
    [500, 'retry'],
    [503, 'retry'],
    [301, 'permanent'],
    [400, 'permanent'],
    [401, 'permanent'],
    [404, 'permanent'],
    [410, 'gone'],
  ])('%s is %s', (status, verdict) => {
    expect(verdictOf(status)).toBe(verdict);
  });

  it('tries eight times over about a day and a half', () => {
    expect(MAX_ATTEMPTS).toBe(8);
    const total = RETRY_DELAYS_MS.reduce((sum, ms) => sum + ms, 0);
    expect(total / 3_600_000).toBeGreaterThan(27);
    expect(total / 3_600_000).toBeLessThan(28);
  });

  it('moves each delay by at most 20 percent', () => {
    for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt++) {
      const base = RETRY_DELAYS_MS[attempt - 1];
      expect(nextRetryDelay(attempt, null, () => 0)).toBe(
        Math.round(base * 0.8),
      );
      expect(nextRetryDelay(attempt, null, () => 1)).toBe(
        Math.round(base * 1.2),
      );
    }
  });

  it('gives up after the last try', () => {
    expect(nextRetryDelay(MAX_ATTEMPTS)).toBeNull();
  });

  it('honours a longer Retry-After, up to ten hours', () => {
    expect(nextRetryDelay(1, 60_000, () => 0.5)).toBe(60_000);
    expect(nextRetryDelay(1, 1_000, () => 0.5)).toBe(5_000);
    expect(nextRetryDelay(1, 48 * 3_600_000, () => 0.5)).toBe(10 * 3_600_000);
  });

  it('reads Retry-After as seconds or a date', () => {
    const now = Date.parse('2026-12-09T10:00:00Z');
    expect(retryAfterMs('120', now)).toBe(120_000);
    expect(retryAfterMs('Wed, 09 Dec 2026 10:05:00 GMT', now)).toBe(300_000);
    expect(retryAfterMs('soon', now)).toBeNull();
    expect(retryAfterMs(undefined, now)).toBeNull();
  });
});

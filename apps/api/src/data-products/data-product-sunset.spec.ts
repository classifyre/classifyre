import { endsSoon, sunsetDue, sunsetProblem } from './data-product-sunset';

const now = new Date('2026-12-19T12:00:00Z');
const inDays = (days: number) => new Date(now.getTime() + days * 86_400_000);

describe('when a Data Product ends', () => {
  it('needs an end date in the future, at most two years ahead', () => {
    expect(sunsetProblem(null, now)).toMatch(/needs an end date/);
    expect(sunsetProblem(inDays(-1), now)).toMatch(/future/);
    expect(sunsetProblem(inDays(800), now)).toMatch(/two years/);
    expect(sunsetProblem(inDays(90), now)).toBeNull();
  });

  it('retires a deprecated product once its end date has come', () => {
    expect(
      sunsetDue({ lifecycleStatus: 'deprecated', sunsetAt: inDays(-0.1) }, now),
    ).toBe(true);
    expect(
      sunsetDue({ lifecycleStatus: 'deprecated', sunsetAt: inDays(1) }, now),
    ).toBe(false);
    expect(
      sunsetDue({ lifecycleStatus: 'active', sunsetAt: inDays(-1) }, now),
    ).toBe(false);
  });

  it('tells people once, a week ahead, and again when the date moved', () => {
    expect(endsSoon(inDays(6), null, now)).toBe(true);
    expect(endsSoon(inDays(8), null, now)).toBe(false);
    expect(endsSoon(inDays(-1), null, now)).toBe(false);
    expect(endsSoon(inDays(6), inDays(-0.5), now)).toBe(false);
    // Told about a date that was then moved later: told again.
    expect(endsSoon(inDays(6), inDays(-30), now)).toBe(true);
  });
});

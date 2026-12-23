/** What Settings → Duplicates works out itself; the API stores only the numbers. */

export type Strictness = "strict" | "balanced" | "loose";

export interface Thresholds {
  /** From this score two assets are related (0–1). */
  relatedMin: number;
  /** From this score two assets are the same thing (0–1). */
  duplicateMin: number;
}

export const STRICTNESS: Record<Strictness, Thresholds> = {
  strict: { relatedMin: 0.5, duplicateMin: 0.8 },
  balanced: { relatedMin: 0.3, duplicateMin: 0.6 },
  loose: { relatedMin: 0.2, duplicateMin: 0.45 },
};

const same = (a: number, b: number) => Math.abs(a - b) < 0.005;

/** The preset these thresholds are, or null when someone set their own. */
export function presetOf(thresholds: Thresholds): Strictness | null {
  const found = (Object.keys(STRICTNESS) as Strictness[]).find(
    (key) =>
      same(STRICTNESS[key].relatedMin, thresholds.relatedMin) &&
      same(STRICTNESS[key].duplicateMin, thresholds.duplicateMin),
  );
  return found ?? null;
}

/** "Related" can never ask for more than "duplicate": the other one gives way. */
export const withRelatedMin = (t: Thresholds, relatedMin: number): Thresholds => ({
  relatedMin,
  duplicateMin: Math.max(relatedMin, t.duplicateMin),
});

export const withDuplicateMin = (t: Thresholds, duplicateMin: number): Thresholds => ({
  relatedMin: Math.min(t.relatedMin, duplicateMin),
  duplicateMin,
});

/** The range the API accepts for "too common". */
export const COMMON_VALUE_MIN = 2;
export const COMMON_VALUE_MAX = 2000;

const clamp = (min: number, max: number) => (value: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : min;

export const clampCount = clamp(COMMON_VALUE_MIN, COMMON_VALUE_MAX);
export const clampWeight = clamp(0, 100);

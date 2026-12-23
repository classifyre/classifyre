import type { StatusTone } from "@workspace/ui/components";

/**
 * How an asset's quality reads at a glance. A check that could not be
 * measured is neither good nor bad news: it keeps the whole from being green.
 */
export function qualityTone(quality: {
  failing: number;
  unmeasured: number;
  score?: number | null;
}): StatusTone {
  if (quality.failing > 0) return "error";
  if (quality.unmeasured > 0) return "progress";
  if (quality.score === null || quality.score === undefined) return "idle";
  return quality.score >= 100 ? "done" : "progress";
}

/**
 * A measured value, never shown as 0 when it is not. Its finding says it the
 * same way (`shownValue` in apps/api/src/governance/quality-rules.ts).
 */
export function shownMeasure(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  if (Number.isInteger(value)) return String(value);
  if (Math.abs(value) < 0.01) return value < 0 ? ">-0.01" : "<0.01";
  return String(Number(value.toFixed(2)));
}

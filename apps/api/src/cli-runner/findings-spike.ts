/**
 * What a scan saw: its total also counts the findings it resolved, so the scan
 * that notices a deleted table would look like the leak itself.
 */
export const stillThere = (scan: {
  totalFindings: number;
  findingsResolved: number;
}): number => Math.max(0, scan.totalFindings - scan.findingsResolved);

/**
 * What the last scans of a source usually found: the middle one, not the
 * average, so that one leak does not hide the next. Null before the second
 * scan, when there is nothing to compare with.
 */
export function usualFindings(lastScans: readonly number[]): number | null {
  if (!lastScans.length) return null;
  const sorted = [...lastScans].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

/** Far more than usual, and enough of them to be worth a look. */
export function isSpike(found: number, usual: number | null): usual is number {
  return usual !== null && found > usual * 3 && found - usual > 20;
}

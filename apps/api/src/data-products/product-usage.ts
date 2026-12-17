/** How much a Data Product is read: its ports together, people counted once. */
export interface ProductUsage {
  days: number;
  /** Reads and exports in the period. */
  reads: number;
  readers: number;
  /** Reads and exports in the period before it. */
  previous: number;
  /** One number a day, oldest first. */
  perDay: number[];
}

/** Reads of one asset by one person on one day. */
export interface ReadRow {
  assetId: string;
  day: Date;
  person: string | null;
  count: number;
}

const DAY = 86_400_000;

export function productUsage(
  assetIds: readonly string[],
  rows: readonly ReadRow[],
  days: number,
  now: Date,
): ProductUsage {
  const ids = new Set(assetIds);
  const today = Math.floor(now.getTime() / DAY);
  const perDay = new Array<number>(days).fill(0);
  const readers = new Set<string>();
  let reads = 0;
  let previous = 0;
  for (const row of rows) {
    if (!ids.has(row.assetId)) continue;
    const age = today - Math.floor(row.day.getTime() / DAY);
    if (age < 0 || age >= days * 2) continue;
    if (age >= days) {
      previous += row.count;
      continue;
    }
    reads += row.count;
    perDay[days - 1 - age] += row.count;
    if (row.person) readers.add(row.person);
  }
  return { days, reads, readers: readers.size, previous, perDay };
}

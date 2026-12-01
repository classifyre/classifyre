/**
 * What a query's live tables cost, for the line under the editor
 * (docs/prd/QC-query-connectors.md §5.9): a Meilisearch index or a Neo4j
 * label is read through its source's API on every query, so the person sees
 * how many requests and rows it took and which filters went to the source.
 */
import type { QueryRun } from "@/lib/data-query";

/** One table of a run's `scans`, as the API returns it. */
type ScanStatLike = Pick<
  QueryRun["scans"][number],
  "table" | "requests" | "rows" | "pushed" | "bytesProcessed" | "bytesBilled"
>;

export interface ScanSummary {
  tables: number;
  requests: number;
  rows: number;
  /** One per table: `movies: 1 request, 632 rows; sent genre = 'Drama'`. */
  details: {
    table: string;
    requests: number;
    rows: number;
    pushed: string;
    /** Only when the source says: unknown is not 0. */
    processed?: string;
    billed?: string;
  }[];
}

const UNITS = ["B", "KiB", "MiB", "GiB", "TiB"];

/** `10485760` as `10 MiB`: the units warehouses set their limits in. */
export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${Math.round(value * 10) / 10} ${UNITS[unit]}`;
}

export function scanSummary(
  scans: readonly ScanStatLike[] | null | undefined,
): ScanSummary | null {
  if (!scans?.length) return null;
  return {
    tables: scans.length,
    requests: scans.reduce((sum, s) => sum + s.requests, 0),
    rows: scans.reduce((sum, s) => sum + s.rows, 0),
    details: scans.map((s) => ({
      table: s.table,
      requests: s.requests,
      rows: s.rows,
      pushed: s.pushed.join(", "),
      ...(s.bytesProcessed === undefined
        ? {}
        : { processed: formatBytes(s.bytesProcessed) }),
      ...(s.bytesBilled === undefined
        ? {}
        : { billed: formatBytes(s.bytesBilled) }),
    })),
  };
}

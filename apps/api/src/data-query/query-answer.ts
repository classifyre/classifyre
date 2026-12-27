import { describeCondition } from './row-filters';
import type { QueryRunView } from './query-run.service';

/** What an agent gets back from a query: its rows, and what was held back. */
export function queryAnswer(
  {
    run,
    columns,
    rows,
  }: {
    run: QueryRunView;
    columns: { name: string; type: string }[];
    rows: Record<string, unknown>[];
  },
  toSeeMore = 'aggregate in SQL',
): Record<string, unknown> {
  return {
    runId: run.id,
    status: run.status,
    ...(run.error ? { error: run.error } : {}),
    columns,
    rows,
    rowCount: run.rowCount,
    returnedRows: rows.length,
    ...(run.rowCount !== null && run.rowCount > rows.length
      ? {
          note: `Showing ${rows.length} of ${run.rowCount} rows: ${toSeeMore}, or raise maxRows (at most 500).`,
        }
      : {}),
    ...(run.truncated
      ? { truncated: true, truncatedReason: run.truncatedReason }
      : {}),
    // What reading each live table cost (QC §5.9); none for others.
    ...(run.scans.length ? { scans: run.scans } : {}),
    ...(run.masks.length ? { masks: run.masks } : {}),
    ...(run.rowFilters.length
      ? {
          rowFilters: run.rowFilters.map((filter) => ({
            table: filter.table,
            rows: filter.anyOf.length
              ? filter.anyOf
                  .map((conditions) =>
                    conditions.map(describeCondition).join(' and '),
                  )
                  .join('; or ')
              : 'none',
          })),
        }
      : {}),
  };
}

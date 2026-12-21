import type { RowFilter } from '../data-query/row-filters';

/**
 * How many of an Input Port's rows a Data Product's owning group reads:
 * every row, filtered rows, or none (row filtering is on and no rule matches
 * the group — fail closed).
 */
export type GroupRows = 'all' | 'filtered' | 'none';

export function groupRowsOf(
  table: { rowFilter?: RowFilter } | undefined,
): GroupRows | null {
  if (!table) return null;
  const filter = table.rowFilter;
  if (!filter) return 'all';
  if (!filter.anyOf.length) return 'none';
  return filter.anyOf.some((conditions) => !conditions.length)
    ? 'all'
    : 'filtered';
}

/**
 * Input Ports the owning group reads zero rows of. Refused before publishing
 * so a Data Product never silently answers empty for its consumers.
 */
export function rowProblems(
  inputs: readonly { sqlName: string; groupRows: GroupRows | null }[],
): string[] {
  const none = inputs.filter((input) => input.groupRows === 'none');
  if (!none.length) return [];
  return [
    `The owning group reads no row of ${none.map((i) => i.sqlName).join(', ')}: row filtering is on there and no rule matches the group. Add one in the table's Rows step, or pick another owning group.`,
  ];
}

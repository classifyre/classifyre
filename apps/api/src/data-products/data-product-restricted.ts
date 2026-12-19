import type { DatasetColumn } from '../data-query/dataset-floor';

/**
 * A `restrict` column is seen by its table's owners and stewards only, also
 * by someone who reads the table unmasked. A Data Product shares what it
 * returns with its readers, so it may never return such a column: not when
 * the product's team owns the table (and reads it in clear), not through a
 * whole row whose columns cannot be told apart. Refused while the port is
 * designed, dry-run and published.
 */
export function restrictedProblems(input: {
  columns: readonly DatasetColumn[];
  inputIds: readonly string[];
  /** Per input asset, its restricted column names, lower case. */
  restricted: ReadonlyMap<string, ReadonlySet<string>>;
  sqlOf: ReadonlyMap<string, string>;
  /** Whether the person may see the table's restricted columns. */
  governs: (assetId: string) => boolean;
}): string[] {
  const { columns, inputIds, restricted, sqlOf, governs } = input;
  const nameOf = (assetId: string) => sqlOf.get(assetId) ?? assetId;
  const problems: string[] = [];
  const withRestricted = inputIds.filter(
    (id) => (restricted.get(id)?.size ?? 0) > 0,
  );
  for (const column of columns) {
    if (!column.traced) {
      if (withRestricted.length) {
        problems.push(
          `Where column "${column.name}" comes from cannot be traced, and ${withRestricted.map(nameOf).join(', ')} ${withRestricted.length === 1 ? 'has' : 'have'} restricted columns. Name the columns you need instead of a whole row.`,
        );
      }
      continue;
    }
    for (const upstream of column.upstreams) {
      const lower = upstream.column.toLowerCase();
      if (!restricted.get(upstream.assetId)?.has(lower)) continue;
      const table = nameOf(upstream.assetId);
      problems.push(
        governs(upstream.assetId)
          ? `Column "${column.name}" comes from ${table}.${lower}, which is restricted: only the owners and stewards of ${table} may see it, so a Data Product may not return it. Leave it out of the query.`
          : `Column "${column.name}" comes from a restricted column of ${table}: a Data Product may not return it. Leave it out of the query.`,
      );
      break;
    }
  }
  return problems;
}

import {
  declaredResultColumns,
  resultTypeFits,
  type VisualQueryContractColumn,
  type VisualQueryResultType,
} from '@workspace/schemas/visual-query';

/**
 * A column someone asked for on the result table of a port's canvas: what a
 * Data Product promises its readers. Only columns typed in or described
 * count; columns that are there only because a table column is kept do not.
 */
export type ResultContractColumn = VisualQueryContractColumn;

/** A column of the query's output, as `describe` returns it. */
export interface DescribedColumn {
  name: string;
  type: string;
}

const EXPECTED: Record<Exclude<VisualQueryResultType, 'any'>, string> = {
  text: 'text',
  integer: 'a whole number',
  decimal: 'a number',
  date: 'a date',
  timestamp: 'a date and time',
  boolean: 'yes/no',
};

/** The declared columns of a spec's result table, in its order. */
export const declaredColumnsOf = declaredResultColumns;

function byName(described: readonly DescribedColumn[]) {
  return new Map(described.map((c) => [c.name.toLowerCase(), c]));
}

/** Why the output does not keep the promise, one sentence per column. */
export function resultProblems(
  declared: readonly ResultContractColumn[],
  described: readonly DescribedColumn[],
  missing = 'has no source yet',
): string[] {
  const out = byName(described);
  const problems: string[] = [];
  for (const column of declared) {
    const actual = out.get(column.name.toLowerCase());
    if (!actual) {
      problems.push(`\`${column.name}\` ${missing}.`);
      continue;
    }
    if (
      column.type &&
      column.type !== 'any' &&
      !resultTypeFits(column.type, actual.type)
    ) {
      problems.push(
        `\`${column.name}\` should be ${EXPECTED[column.type]} but is ${actual.type}.`,
      );
    }
  }
  return problems;
}

/**
 * What to write to the port's column notes: the description and term of
 * each declared column the output has, under the name the output gives it.
 */
export function resultNotes(
  declared: readonly ResultContractColumn[],
  described: readonly DescribedColumn[],
): { columnName: string; description?: string; termId?: string }[] {
  const out = byName(described);
  return declared.flatMap((column) => {
    const actual = out.get(column.name.toLowerCase());
    if (!actual || (!column.description && !column.termId)) return [];
    return [
      {
        columnName: actual.name,
        ...(column.description ? { description: column.description } : {}),
        ...(column.termId ? { termId: column.termId } : {}),
      },
    ];
  });
}

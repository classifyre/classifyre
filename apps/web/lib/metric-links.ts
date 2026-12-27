import {
  EMPTY_TABLE,
  putTable,
  type SemanticLink,
  type Semantics,
} from "./product-metrics";
import { randomUuid } from "./random-uuid";

/**
 * Keys and links as people edit them. A link always leads to the key of the
 * table it arrives at, because only then a row is counted once; so when a key
 * changes, the links that lead to it change with it.
 */

const keyOf = (semantics: Semantics, table: string): string[] =>
  (semantics.tables[table] ?? EMPTY_TABLE).key;

/** The link again, with one column (or none yet) for each column of the key. */
function toKey(link: SemanticLink, key: readonly string[]): SemanticLink {
  return {
    ...link,
    toColumns: [...key],
    fromColumns: key.map(
      (column) => link.fromColumns[link.toColumns.indexOf(column)] ?? "",
    ),
  };
}

export function setKey(
  semantics: Semantics,
  table: string,
  key: string[],
): Semantics {
  const next = putTable(semantics, table, { key });
  return {
    ...next,
    links: next.links.map((link) =>
      link.to === table ? toKey(link, key) : link,
    ),
  };
}

export const putLink = (
  semantics: Semantics,
  link: SemanticLink,
): Semantics => ({
  ...semantics,
  links: semantics.links.some((one) => one.id === link.id)
    ? semantics.links.map((one) => (one.id === link.id ? link : one))
    : [...semantics.links, link],
});

export const dropLink = (semantics: Semantics, id: string): Semantics => ({
  ...semantics,
  links: semantics.links.filter((link) => link.id !== id),
});

/** A link between two tables, to the key of `to`; its columns are open. */
export function newLink(
  semantics: Semantics,
  from: string,
  to: string,
): SemanticLink {
  return toKey(
    {
      id: randomUuid(),
      name: "",
      from,
      to,
      fromColumns: [],
      toColumns: [],
      cardinality: "many_to_one",
    },
    keyOf(semantics, to),
  );
}

export interface ColumnEnd {
  table: string;
  column: string;
}

/**
 * What a line drawn between two columns means. It leads to the side whose
 * column is (part of) a key; when neither is, the column it was drawn to
 * becomes the key of its table.
 */
export function connect(
  semantics: Semantics,
  a: ColumnEnd,
  b: ColumnEnd,
): { semantics: Semantics; link: SemanticLink } | null {
  if (a.table === b.table) return null;
  const isKey = (end: ColumnEnd) =>
    keyOf(semantics, end.table).includes(end.column);
  const [from, to] = !isKey(b) && isKey(a) ? [b, a] : [a, b];
  const next = keyOf(semantics, to.table).length
    ? semantics
    : setKey(semantics, to.table, [to.column]);
  const fresh = newLink(next, from.table, to.table);
  const at = Math.max(0, fresh.toColumns.indexOf(to.column));
  const link = {
    ...fresh,
    fromColumns: fresh.fromColumns.map((column, index) =>
      index === at ? from.column : column,
    ),
  };
  return { semantics: putLink(next, link), link };
}

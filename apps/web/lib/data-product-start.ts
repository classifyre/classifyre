import type { VisualQuerySpec } from "@workspace/schemas/visual-query";
import { randomUuid } from "./random-uuid";

/** What a new Data Product starts from: Query data or the Assistant chat. */
export type DataProductStart =
  | { sql: string }
  | { spec: VisualQuerySpec }
  | {
      name?: string;
      description?: string;
      domains?: string[];
      glossaryTerms?: string[];
      sql?: string;
    };

const KEY = "classifyre:data-product-start:";
/** Also kept here: a browser may refuse session storage. */
const memory = new Map<string, string>();

/**
 * Hands SQL or a canvas to the page that creates the product, and gives its
 * path and the query that names what was handed over. Not in the URL: SQL is long, and may hold values nobody should find
 * in a log or a shared link.
 */
export function dataProductStartPath(start: DataProductStart): {
  path: string;
  query: string;
} {
  const id = randomUuid();
  const value = JSON.stringify(start);
  memory.set(id, value);
  try {
    window.sessionStorage.setItem(KEY + id, value);
  } catch {
    // The copy in memory is enough unless the page is reloaded.
  }
  const query = `from=${id}`;
  return { path: `/data-products/new?${query}`, query };
}

/** What was handed over; null for an unknown or no longer stored id. */
export function readDataProductStart(
  id: string | null,
): DataProductStart | null {
  if (!id) return null;
  let value = memory.get(id) ?? null;
  try {
    value = window.sessionStorage.getItem(KEY + id) ?? value;
  } catch {
    // As above.
  }
  if (!value) return null;
  try {
    return JSON.parse(value) as DataProductStart;
  } catch {
    return null;
  }
}

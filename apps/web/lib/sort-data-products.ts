import type { DataProductSummaryDto } from "@workspace/api-client";

export const PRODUCT_SORTS = ["used", "rising", "newest", "name"] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

type Sortable = Pick<DataProductSummaryDto, "name" | "createdAt"> & {
  usage?: DataProductSummaryDto["usage"];
};

export function asProductSort(value: string | null): ProductSort {
  return PRODUCT_SORTS.find((sort) => sort === value) ?? "used";
}

const reads = (product: Sortable) => product.usage?.reads ?? 0;
const gained = (product: Sortable) =>
  reads(product) - (product.usage?.previous ?? 0);
const created = (product: Sortable) =>
  new Date(product.createdAt ?? 0).getTime();

/** The list in the chosen order; what ties is in order of its name. */
export function sortDataProducts<T extends Sortable>(
  products: readonly T[],
  sort: ProductSort,
): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name);
  const compare: Record<ProductSort, (a: T, b: T) => number> = {
    used: (a, b) => reads(b) - reads(a),
    rising: (a, b) => gained(b) - gained(a),
    newest: (a, b) => created(b) - created(a),
    name: byName,
  };
  return [...products].sort((a, b) => compare[sort](a, b) || byName(a, b));
}

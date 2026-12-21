import type { DataProductSummaryDto } from "@workspace/api-client";

/** The orders the sort menu offers. */
export const PRODUCT_SORTS = ["used", "rising", "newest", "name"] as const;
/** Every order the list knows: the menu's, and each sortable column's. */
export const PRODUCT_SORT_KEYS = [
  ...PRODUCT_SORTS,
  "updated",
  "domain",
  "owner",
  "health",
  "version",
  "ports",
  "built",
] as const;
export type ProductSort = (typeof PRODUCT_SORT_KEYS)[number];
export type SortOrder = "asc" | "desc";

type Sortable = Pick<DataProductSummaryDto, "name" | "createdAt"> &
  Partial<
    Pick<
      DataProductSummaryDto,
      | "updatedAt"
      | "domains"
      | "owner"
      | "healthStatus"
      | "currentVersion"
      | "outputPortCount"
      | "inputPortCount"
      | "buildKind"
    >
  > & {
    usage?: DataProductSummaryDto["usage"];
  };

export function asProductSort(value: string | null): ProductSort {
  return PRODUCT_SORT_KEYS.find((sort) => sort === value) ?? "used";
}

/** Numbers and dates start with the most; words start at A. */
export function defaultSortOrder(sort: ProductSort): SortOrder {
  return sort === "name" ||
    sort === "domain" ||
    sort === "owner" ||
    sort === "health" ||
    sort === "built"
    ? "asc"
    : "desc";
}

export function asSortOrder(
  value: string | null,
  sort: ProductSort,
): SortOrder {
  return value === "asc" || value === "desc" ? value : defaultSortOrder(sort);
}

const reads = (product: Sortable) => product.usage?.reads ?? 0;
const gained = (product: Sortable) =>
  reads(product) - (product.usage?.previous ?? 0);
const time = (value: Date | string | undefined) =>
  new Date(value ?? 0).getTime();
/** Worst first when ascending: what needs looking at comes up. */
const HEALTH_RANK: Record<string, number> = {
  unavailable: 0,
  blocked: 1,
  degraded: 2,
  healthy: 3,
  retired: 4,
};
const versionParts = (version: string | undefined) =>
  (version ?? "").split(".").map((part) => Number.parseInt(part, 10) || 0);
function compareVersions(a: string | undefined, b: string | undefined) {
  const left = versionParts(a);
  const right = versionParts(b);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * The list in the chosen order; what ties is in order of its name. Each
 * comparison below is ascending; `order` (by default the sort's own, see
 * `defaultSortOrder`) turns it around.
 */
export function sortDataProducts<T extends Sortable>(
  products: readonly T[],
  sort: ProductSort,
  order: SortOrder = defaultSortOrder(sort),
): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name);
  const ascending: Record<ProductSort, (a: T, b: T) => number> = {
    used: (a, b) => reads(a) - reads(b),
    rising: (a, b) => gained(a) - gained(b),
    newest: (a, b) => time(a.createdAt) - time(b.createdAt),
    updated: (a, b) => time(a.updatedAt) - time(b.updatedAt),
    name: byName,
    domain: (a, b) =>
      (a.domains?.[0]?.term ?? "").localeCompare(b.domains?.[0]?.term ?? ""),
    owner: (a, b) => (a.owner?.name ?? "").localeCompare(b.owner?.name ?? ""),
    health: (a, b) =>
      (HEALTH_RANK[a.healthStatus ?? ""] ?? 5) -
      (HEALTH_RANK[b.healthStatus ?? ""] ?? 5),
    version: (a, b) => compareVersions(a.currentVersion, b.currentVersion),
    ports: (a, b) =>
      (a.outputPortCount ?? 0) +
      (a.inputPortCount ?? 0) -
      ((b.outputPortCount ?? 0) + (b.inputPortCount ?? 0)),
    built: (a, b) => (a.buildKind ?? "").localeCompare(b.buildKind ?? ""),
  };
  const sign = order === "asc" ? 1 : -1;
  return [...products].sort(
    (a, b) => sign * ascending[sort](a, b) || byName(a, b),
  );
}

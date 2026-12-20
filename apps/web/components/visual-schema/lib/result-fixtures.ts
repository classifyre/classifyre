import type {
  VisualQuerySpec,
  VisualQueryTable,
} from "@workspace/schemas/visual-query";
import type { CatalogLike } from "./spec-reducer";

/** Shared by the result table's tests: two shop tables and their catalog. */
export const ORDERS_ID = "asset-orders";
export const CUSTOMERS_ID = "asset-customers";

export const shopCatalog: CatalogLike = {
  sources: [
    {
      tables: [
        {
          assetId: ORDERS_ID,
          sqlName: "lake.shop.orders",
          columns: [
            { name: "id", type: "BIGINT" },
            { name: "customer_id", type: "BIGINT" },
            { name: "region", type: "VARCHAR" },
            { name: "total", type: "NUMERIC(12,2)" },
            { name: "ordered_at", type: "TIMESTAMP" },
          ],
        },
        {
          assetId: CUSTOMERS_ID,
          sqlName: "lake.shop.customers",
          columns: [
            { name: "id", type: "BIGINT" },
            { name: "name", type: "VARCHAR" },
            { name: "region", type: "VARCHAR" },
          ],
        },
      ],
    },
  ],
};

export function ordersTable(
  keep: string[],
  extra: Partial<VisualQueryTable> = {},
): VisualQueryTable {
  return {
    id: "o",
    assetId: ORDERS_ID,
    sqlName: "lake.shop.orders",
    alias: "o",
    x: 0,
    y: 0,
    keep,
    filters: [],
    ...extra,
  };
}

export function customersTable(
  keep: string[],
  extra: Partial<VisualQueryTable> = {},
): VisualQueryTable {
  return {
    id: "c",
    assetId: CUSTOMERS_ID,
    sqlName: "lake.shop.customers",
    alias: "c",
    x: 320,
    y: 0,
    keep,
    filters: [],
    ...extra,
  };
}

export function shopSpec(partial: Partial<VisualQuerySpec> = {}): VisualQuerySpec {
  return {
    tables: [ordersTable(["id", "region", "total"])],
    joins: [],
    groups: [],
    ...partial,
  };
}

export function joinedSpec(partial: Partial<VisualQuerySpec> = {}): VisualQuerySpec {
  return shopSpec({
    tables: [ordersTable(["id", "total"]), customersTable(["name"])],
    joins: [
      {
        id: "j1",
        left: { tableId: "o", column: "customer_id" },
        right: { tableId: "c", column: "id" },
        type: "INNER",
      },
    ],
    ...partial,
  });
}

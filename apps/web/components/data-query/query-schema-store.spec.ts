import { generateVisualQuerySql } from "@workspace/schemas/visual-query";
import type { QueryCatalog, QueryCatalogTable } from "@/lib/data-query";
import { buildCatalogLookup } from "@/components/visual-schema/lib/spec-reducer";
import { resultRows } from "@/components/visual-schema/lib/result-spec";
import { createQuerySchemaStore } from "./query-schema-store";

function table(
  assetId: string,
  sqlName: string,
  columns: [string, string][],
): QueryCatalogTable {
  return {
    assetId,
    sourceId: "src",
    name: sqlName,
    schema: "shop",
    table: sqlName.split(".").pop()!,
    sqlName,
    columns: columns.map(([name, type]) => ({ name, type })),
    queryable: true,
    canQuery: true,
  } as unknown as QueryCatalogTable;
}

const deals = table("asset-deals", "lake.shop.deals", [
  ["id", "BIGINT"],
  ["region", "VARCHAR"],
  ["stage", "VARCHAR"],
  ["amount_eur", "NUMERIC"],
  ["c1", "VARCHAR"],
  ["c2", "VARCHAR"],
  ["c3", "VARCHAR"],
  ["c4", "VARCHAR"],
  ["c5", "VARCHAR"],
]);
const deals2 = { ...deals, assetId: "asset-deals-2", sqlName: "lake.shop.deals_eu" };
const catalog = {
  canQueryAll: true,
  sources: [
    { id: "src", name: "lake", type: "x", sqlName: "lake", queryable: true, tables: [deals, deals2] },
  ],
  relations: [],
} as unknown as QueryCatalog;

const newStore = () =>
  createQuerySchemaStore({ initialCatalog: catalog, prune: false });
const rows = (store: ReturnType<typeof newStore>) =>
  resultRows(store.getState().spec, catalog);

describe("the query store's result table", () => {
  it("adding a table to a result with declared columns keeps no columns and links", () => {
    const store = newStore();
    expect(store.getState().addResultColumns(["region"])).toBeNull();
    store.getState().addTables([deals]);
    const spec = store.getState().spec;
    expect(spec.tables[0]!.keep).toEqual(["region"]);
    expect(store.getState().resultNotice).toMatchObject({ linked: 1, total: 1 });
    expect(rows(store).map((r) => [r.name, r.source.kind])).toEqual([
      ["region", "column"],
    ]);
  });

  it("adding a table to an empty result keeps columns as today", () => {
    const store = newStore();
    store.getState().addTables([deals]);
    expect(store.getState().spec.tables[0]!.keep).toHaveLength(8);
    expect(store.getState().spec.result).toBeUndefined();
  });

  it("offers a choice instead of guessing", () => {
    const store = newStore();
    store.getState().addResultColumns(["amount"]);
    store.getState().addTables([deals, deals2]);
    // Both copies of deals have amount_eur: a choice, nothing linked.
    expect(Object.keys(store.getState().resultChoices)).toEqual(["amount"]);
    expect(store.getState().resultChoices.amount).toHaveLength(2);
    const target = store.getState().resultChoices.amount![1]!;
    store.getState().linkResultColumn("amount", target);
    expect(store.getState().resultChoices).toEqual({});
  });

  it("a choice goes when its table does", () => {
    const store = newStore();
    store.getState().addResultColumns(["amount"]);
    store.getState().addTables([deals, deals2]);
    expect(store.getState().resultChoices.amount).toHaveLength(2);
    const [first, second] = store.getState().spec.tables;
    store.getState().removeTables([first!.id]);
    expect(store.getState().resultChoices.amount).toEqual([
      { tableId: second!.id, column: "amount_eur" },
    ]);
    store.getState().removeTables([second!.id]);
    expect(store.getState().resultChoices).toEqual({});
  });

  it("removing a table keeps declared rows as needing a source", () => {
    const store = newStore();
    store.getState().addTables([deals]);
    store.getState().updateResultColumn("region", { description: "Sales region" });
    const tableId = store.getState().spec.tables[0]!.id;
    store.getState().removeTables([tableId]);
    expect(rows(store)).toEqual([
      expect.objectContaining({
        name: "region",
        declared: true,
        description: "Sales region",
        source: { kind: "none" },
      }),
    ]);
  });

  it("undo after calculate restores grouping", () => {
    const store = newStore();
    store.getState().addTables([deals]);
    const tableId = store.getState().spec.tables[0]!.id;
    store.getState().setTableColumns(tableId, ["region"]);
    store.getState().addResultColumns(["deal_count"]);
    store.getState().calculateResultColumn("deal_count", { fn: "count" });
    expect(store.getState().sql).toContain("GROUP BY");
    store.getState().undo();
    expect(store.getState().sql).not.toContain("GROUP BY");
    expect(rows(store).find((r) => r.name === "deal_count")?.source.kind).toBe("none");
  });

  it("reconciles the result when columns are unchecked", () => {
    const store = newStore();
    store.getState().addTables([deals]);
    store.getState().moveResultColumn("stage", 0);
    const tableId = store.getState().spec.tables[0]!.id;
    store.getState().toggleColumn(tableId, "stage");
    expect(rows(store).map((r) => r.name)).not.toContain("stage");
    const sql = generateVisualQuerySql(
      store.getState().spec,
      buildCatalogLookup(catalog),
    ).sql;
    expect(sql).not.toContain("stage");
  });
});

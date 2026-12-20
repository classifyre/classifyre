import type { QueryCatalog, QueryCatalogTable } from "@/lib/data-query";
import { createQuerySchemaStore } from "@/components/data-query/query-schema-store";
import { resultRows } from "@/components/visual-schema/lib/result-spec";
import { applySetResult } from "./assistant-set-result";

const deals = {
  assetId: "asset-deals",
  sourceId: "src",
  name: "deals",
  schema: "shop",
  table: "deals",
  sqlName: "lake.shop.deals",
  columns: [
    { name: "id", type: "BIGINT" },
    { name: "region", type: "VARCHAR" },
  ],
  queryable: true,
  canQuery: true,
} as unknown as QueryCatalogTable;
const catalog = {
  canQueryAll: true,
  sources: [{ id: "src", name: "lake", type: "x", sqlName: "lake", queryable: true, tables: [deals] }],
  relations: [],
} as unknown as QueryCatalog;

describe("set_result from the assistant", () => {
  it("merges declared columns, links what it can and resolves terms", async () => {
    const store = createQuerySchemaStore({ initialCatalog: catalog, prune: false });
    store.getState().addTables([deals]);
    store.getState().addResultColumns(["stage"]);
    await applySetResult(
      store,
      {
        type: "set_result",
        columns: [
          { name: "region", description: "Sales region", term: "Region" },
          { name: "deal_count", type: "integer" },
        ],
        remove: ["stage"],
      },
      async (text) => (text === "Region" ? { id: "t1", key: "region", term: "Region" } : null),
    );
    const rows = resultRows(store.getState().spec, catalog);
    const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
    expect(byName.stage).toBeUndefined();
    expect(byName.region).toMatchObject({
      declared: true,
      description: "Sales region",
      term: { id: "t1", key: "region", term: "Region" },
      source: { kind: "column" },
    });
    expect(byName.deal_count).toMatchObject({ declared: true, type: "integer", source: { kind: "none" } });
  });

  it("an unknown term is left out, not invented", async () => {
    const store = createQuerySchemaStore({ initialCatalog: catalog, prune: false });
    await applySetResult(
      store,
      { type: "set_result", columns: [{ name: "region", term: "Nope" }] },
      async () => null,
    );
    expect(store.getState().spec.result?.columns[0]).toEqual({ name: "region", declared: true });
  });
});

import {
  generateVisualQuerySql,
  type VisualQuerySpec,
} from "@workspace/schemas/visual-query";
import { applyResultLinks, normaliseName, planResultLinks } from "./link-result";
import {
  CUSTOMERS_ID,
  ORDERS_ID,
  customersTable,
  joinedSpec,
  ordersTable,
  shopSpec,
} from "./result-fixtures";
import { addResultColumns, linkResultColumn, updateResultColumn } from "./result-spec";
import type { LinkCatalog } from "./link-result";

const catalog: LinkCatalog = {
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
            { name: "net_amt", type: "NUMERIC", term: { id: "term-revenue" } },
          ],
        },
        {
          assetId: CUSTOMERS_ID,
          sqlName: "lake.shop.customers",
          columns: [
            { name: "id", type: "BIGINT" },
            { name: "customer_name", type: "VARCHAR" },
            { name: "Region", type: "VARCHAR" },
          ],
        },
      ],
    },
  ],
};

const declare = (spec: VisualQuerySpec, ...names: string[]) => {
  const edit = addResultColumns(spec, names);
  if ("error" in edit) throw new Error(edit.error);
  return edit.spec;
};
const emptyTables = (spec: VisualQuerySpec) => ({
  ...spec,
  tables: spec.tables.map((t) => ({ ...t, keep: [] })),
});

describe("normaliseName", () => {
  it("ignores case and separators", () => {
    expect(normaliseName("Order_Total")).toBe(normaliseName("order total"));
    expect(normaliseName("order-total")).toBe("ordertotal");
  });
});

describe("planResultLinks", () => {
  it("links an exact name across tables", () => {
    const spec = declare(emptyTables(shopSpec()), "Total");
    expect(planResultLinks(spec, catalog)).toEqual({
      linked: [{ name: "Total", target: { tableId: "o", column: "total" } }],
      choices: [],
      unmatched: [],
    });
  });

  it("links by glossary term", () => {
    let spec = declare(emptyTables(shopSpec()), "revenue");
    const edit = updateResultColumn(spec, "revenue", {
      term: { id: "term-revenue", key: "revenue", term: "Revenue" },
    });
    if ("error" in edit) throw new Error(edit.error);
    spec = edit.spec;
    expect(planResultLinks(spec, catalog).linked).toEqual([
      { name: "revenue", target: { tableId: "o", column: "net_amt" } },
    ]);
  });

  it("offers a choice when two tables have the name", () => {
    const spec = declare(emptyTables(joinedSpec()), "region");
    const plan = planResultLinks(spec, catalog);
    expect(plan.linked).toEqual([]);
    expect(plan.choices).toEqual([
      {
        name: "region",
        options: [
          { tableId: "o", column: "region" },
          { tableId: "c", column: "Region" },
        ],
      },
    ]);
  });

  it("skips a column whose type cannot hold the expected type", () => {
    let spec = declare(emptyTables(shopSpec()), "region");
    const edit = updateResultColumn(spec, "region", { type: "integer" });
    if ("error" in edit) throw new Error(edit.error);
    spec = edit.spec;
    expect(planResultLinks(spec, catalog).unmatched).toEqual(["region"]);
  });

  it("links a near name when nothing stronger exists", () => {
    const spec = declare(shopSpec({ tables: [customersTable([])] }), "customer");
    expect(planResultLinks(spec, catalog).linked).toEqual([
      { name: "customer", target: { tableId: "c", column: "customer_name" } },
    ]);
  });

  it("asks between two near names", () => {
    const spec = declare(
      shopSpec({ tables: [ordersTable([]), customersTable([])] }),
      "customer",
    );
    expect(planResultLinks(spec, catalog).choices).toEqual([
      {
        name: "customer",
        options: [
          { tableId: "o", column: "customer_id" },
          { tableId: "c", column: "customer_name" },
        ],
      },
    ]);
  });

  it("never touches a linked row and skips columns feeding declared rows", () => {
    let spec = declare(emptyTables(shopSpec()), "area", "region");
    spec = linkResultColumn(spec, "area", { tableId: "o", column: "region" });
    const plan = planResultLinks(spec, catalog);
    expect(plan.linked).toEqual([]);
    expect(plan.unmatched).toEqual(["region"]);
  });
});

describe("applyResultLinks", () => {
  it("writes the SQL names", () => {
    const spec = declare(shopSpec({ tables: [customersTable([])] }), "customer");
    const linked = applyResultLinks(spec, planResultLinks(spec, catalog).linked);
    expect(generateVisualQuerySql(linked).sql).toContain(
      "c.customer_name AS customer",
    );
  });
});

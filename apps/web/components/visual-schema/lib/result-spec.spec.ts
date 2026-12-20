import {
  generateVisualQuerySql,
  type VisualQuerySpec,
} from "@workspace/schemas/visual-query";
import { buildCatalogLookup } from "./spec-reducer";
import {
  addResultColumns,
  calculateResultColumn,
  hasDeclaredColumns,
  linkResultColumn,
  mergeDeclaredColumns,
  moveResultColumn,
  reconcileResult,
  removeResultColumn,
  resultRows,
  setResultDistinct,
  setResultOrdering,
  unlinkResultColumn,
  updateResultColumn,
  type ResultEdit,
} from "./result-spec";
import {
  customersTable,
  joinedSpec,
  ordersTable,
  shopCatalog,
  shopSpec,
} from "./result-fixtures";

const sqlOf = (spec: VisualQuerySpec) =>
  generateVisualQuerySql(spec, buildCatalogLookup(shopCatalog)).sql;
const ok = (edit: ResultEdit): VisualQuerySpec => {
  if ("error" in edit) throw new Error(`refused: ${edit.error}`);
  return edit.spec;
};
const names = (spec: VisualQuerySpec) =>
  resultRows(spec, shopCatalog).map((r) => r.name);
const row = (spec: VisualQuerySpec, name: string) =>
  resultRows(spec, shopCatalog).find((r) => r.name === name)!;

describe("resultRows", () => {
  it("without a result shows every output as picked, in query order", () => {
    const rows = resultRows(shopSpec(), shopCatalog);
    expect(rows.map((r) => [r.name, r.declared, r.source.kind, r.actualType])).toEqual([
      ["id", false, "column", "BIGINT"],
      ["region", false, "column", "VARCHAR"],
      ["total", false, "column", "NUMERIC(12,2)"],
    ]);
  });

  it("reads calculations", () => {
    const spec = shopSpec({
      tables: [ordersTable(["region"])],
      extras: {
        select: ["count(*) AS n", "o.total * 2 AS double_total"],
        groupByKept: true,
      },
    });
    const rows = resultRows(spec, shopCatalog);
    expect(rows[1]!.source).toEqual({ kind: "aggregate", fn: "count", text: "count(*) AS n" });
    expect(rows[1]!.actualType).toBe("BIGINT");
    expect(rows[2]!.source).toEqual({ kind: "formula", text: "o.total * 2 AS double_total" });
  });

  it("shows typed SQL the canvas cannot draw from what it returns", () => {
    const spec = shopSpec({
      result: { columns: [{ name: "revenue", declared: true, description: "Net" }] },
    });
    const rows = resultRows(
      spec,
      shopCatalog,
      [
        { name: "region", type: "VARCHAR" },
        { name: "revenue", type: "DECIMAL(18,2)" },
      ],
      true,
    );
    expect(rows.map((r) => [r.name, r.source.kind, r.description])).toEqual([
      ["revenue", "sql", "Net"],
      ["region", "sql", undefined],
    ]);
  });
});

describe("adding columns", () => {
  it("keeps the picked ones first", () => {
    const spec = ok(addResultColumns(shopSpec(), ["margin_pct", "deal_count"]));
    expect(names(spec)).toEqual(["id", "region", "total", "margin_pct", "deal_count"]);
    expect(row(spec, "margin_pct")).toMatchObject({ declared: true, source: { kind: "none" } });
    expect(hasDeclaredColumns(spec)).toBe(true);
    expect(sqlOf(spec)).not.toContain("margin_pct");
  });

  it("refuses a duplicate name, any case", () => {
    expect(addResultColumns(shopSpec(), ["Region"])).toEqual({ error: "duplicate_name" });
    expect(addResultColumns(shopSpec(), ["a", "A"])).toEqual({ error: "duplicate_name" });
  });

  it("refuses a blank name", () => {
    expect(addResultColumns(shopSpec(), ["  "])).toEqual({ error: "invalid_name" });
  });

  it("refuses more than 200 columns", () => {
    const many = Array.from({ length: 198 }, (_, i) => `c${i}`);
    expect(addResultColumns(shopSpec(), many)).toEqual({ error: "too_many" });
  });
});

describe("linking", () => {
  it("names the kept column after the row", () => {
    let spec = ok(addResultColumns(joinedSpec(), ["customer"]));
    spec = linkResultColumn(spec, "customer", { tableId: "c", column: "name" });
    expect(sqlOf(spec)).toContain("c.name AS customer");
    expect(row(spec, "customer").source).toEqual({ kind: "column", tableId: "c", column: "name" });
    // The picked row the column fed before is gone.
    expect(names(spec)).toEqual(["id", "total", "customer"]);
  });

  it("keeps a new column under its own name without an alias", () => {
    let spec = ok(addResultColumns(shopSpec({ tables: [ordersTable(["id"])] }), ["region"]));
    spec = linkResultColumn(spec, "region", { tableId: "o", column: "region" });
    expect(sqlOf(spec)).toContain("  o.region\n");
    expect(spec.tables[0]!.names).toBeUndefined();
  });

  it("takes the column from another declared row, which then needs a source", () => {
    let spec = ok(addResultColumns(joinedSpec(), ["customer", "buyer"]));
    spec = linkResultColumn(spec, "customer", { tableId: "c", column: "name" });
    spec = linkResultColumn(spec, "buyer", { tableId: "c", column: "name" });
    expect(row(spec, "buyer").source.kind).toBe("column");
    expect(row(spec, "customer")).toMatchObject({ declared: true, source: { kind: "none" } });
  });

  it("unlink keeps a declared row and drops a picked one", () => {
    let spec = ok(addResultColumns(shopSpec(), ["area"]));
    spec = linkResultColumn(spec, "area", { tableId: "o", column: "region" });
    spec = unlinkResultColumn(spec, "area");
    expect(row(spec, "area").source.kind).toBe("none");
    spec = unlinkResultColumn(spec, "total");
    expect(names(spec)).toEqual(["id", "area"]);
    expect(spec.tables[0]!.keep).toEqual(["id"]);
  });
});

describe("renaming", () => {
  it("renames the source with the row", () => {
    const spec = ok(updateResultColumn(shopSpec(), "total", { name: "Order Total" }));
    expect(sqlOf(spec)).toContain('o.total AS "Order Total"');
    expect(row(spec, "Order Total").declared).toBe(true);
  });

  it("renames a calculated column's alias", () => {
    let spec = shopSpec({ tables: [ordersTable(["region"])] });
    spec = ok(addResultColumns(spec, ["revenue"]));
    spec = calculateResultColumn(spec, "revenue", { fn: "sum", tableId: "o", column: "total" });
    spec = ok(updateResultColumn(spec, "revenue", { name: "net_revenue" }));
    expect(sqlOf(spec)).toContain("sum(o.total) AS net_revenue");
    expect(names(spec)).toEqual(["region", "net_revenue"]);
  });

  it("refuses a name another row has, and a blank one", () => {
    expect(updateResultColumn(shopSpec(), "total", { name: "REGION" })).toEqual({
      error: "duplicate_name",
    });
    expect(updateResultColumn(shopSpec(), "total", { name: " " })).toEqual({
      error: "invalid_name",
    });
  });

  it("follows the sort when renamed", () => {
    let spec = setResultOrdering(shopSpec(), {
      sort: [{ name: "total", dir: "desc" }],
      limit: 10,
    });
    spec = ok(updateResultColumn(spec, "total", { name: "amount" }));
    expect(spec.extras?.tail).toBe("ORDER BY amount DESC LIMIT 10");
  });
});

describe("describing", () => {
  it("marks the row declared and clears what is set to null", () => {
    let spec = ok(
      updateResultColumn(shopSpec(), "total", {
        description: "Net, EUR",
        type: "integer",
        examples: ["12.50"],
      }),
    );
    expect(row(spec, "total")).toMatchObject({
      declared: true,
      description: "Net, EUR",
      type: "integer",
      examples: ["12.50"],
      typeMismatch: true,
    });
    spec = ok(updateResultColumn(spec, "total", { type: null, examples: [] }));
    expect(row(spec, "total").type).toBeUndefined();
    expect(row(spec, "total").examples).toBeUndefined();
    expect(row(spec, "total").typeMismatch).toBe(false);
  });
});

describe("calculating", () => {
  it("a count groups by the rest, and removing it stops grouping", () => {
    let spec = shopSpec({ tables: [ordersTable(["region"])] });
    spec = ok(addResultColumns(spec, ["deal_count"]));
    spec = calculateResultColumn(spec, "deal_count", { fn: "count" });
    expect(sqlOf(spec)).toContain("count(*) AS deal_count");
    expect(sqlOf(spec)).toContain("GROUP BY o.region");
    expect(row(spec, "deal_count").source).toMatchObject({ kind: "aggregate", fn: "count" });
    spec = removeResultColumn(spec, "deal_count");
    expect(sqlOf(spec)).not.toContain("GROUP BY");
    expect(names(spec)).toEqual(["region"]);
  });

  it("replaces a linked source", () => {
    const spec = calculateResultColumn(shopSpec(), "total", {
      fn: "max",
      tableId: "o",
      column: "total",
    });
    expect(spec.tables[0]!.keep).toEqual(["id", "region"]);
    expect(sqlOf(spec)).toContain("max(o.total) AS total");
    expect(names(spec)).toEqual(["id", "region", "total"]);
  });

  it("writes a formula without grouping", () => {
    const spec = calculateResultColumn(shopSpec(), "total", { formula: "o.total * 1.2" });
    expect(sqlOf(spec)).toContain("o.total * 1.2 AS total");
    expect(sqlOf(spec)).not.toContain("GROUP BY");
    expect(row(spec, "total").source.kind).toBe("formula");
  });
});

describe("order, sort and distinct", () => {
  it("moves a row", () => {
    const spec = moveResultColumn(shopSpec(), "total", 0);
    expect(names(spec)).toEqual(["total", "id", "region"]);
    expect(sqlOf(spec).split("\n")[1]).toBe("  o.total,");
  });

  it("sorts and limits through the tail", () => {
    const spec = setResultOrdering(shopSpec(), {
      sort: [{ name: "total", dir: "desc" }],
      limit: 100,
    });
    expect(sqlOf(spec)).toMatch(/ORDER BY total DESC LIMIT 100$/);
  });

  it("turns distinct on and off", () => {
    const on = setResultDistinct(shopSpec(), true);
    expect(sqlOf(on).startsWith("SELECT DISTINCT")).toBe(true);
    expect(setResultDistinct(on, false).extras).toBeUndefined();
  });
});

describe("reconcileResult", () => {
  it("drops picked rows without output and keeps declared ones", () => {
    const spec = reconcileResult(
      shopSpec({
        tables: [ordersTable(["id"])],
        result: {
          columns: [
            { name: "region" },
            { name: "margin", declared: true },
            { name: "id" },
          ],
        },
      }),
    );
    expect(spec.result?.columns).toEqual([
      { name: "margin", declared: true },
      { name: "id" },
    ]);
  });

  it("adds outputs the result does not name", () => {
    const spec = reconcileResult(
      shopSpec({ result: { columns: [{ name: "total", declared: true }] } }),
    );
    expect(spec.result?.columns.map((c) => c.name)).toEqual(["total", "id", "region"]);
  });

  it("leaves a canvas without a result alone", () => {
    const spec = shopSpec();
    expect(reconcileResult(spec)).toBe(spec);
  });
});

describe("mergeDeclaredColumns", () => {
  it("updates by name and removes only what it is told", () => {
    let spec = ok(addResultColumns(shopSpec(), ["margin"]));
    spec = mergeDeclaredColumns(
      spec,
      [
        { name: "REGION", description: "Sales region" },
        { name: "deal_count", type: "integer" },
      ],
      ["margin"],
    );
    expect(names(spec)).toEqual(["id", "region", "total", "deal_count"]);
    expect(row(spec, "region")).toMatchObject({ declared: true, description: "Sales region" });
    expect(row(spec, "deal_count")).toMatchObject({ declared: true, type: "integer" });
  });

  it("a customer table added later keeps its own rows", () => {
    const spec = shopSpec({
      tables: [ordersTable(["id"]), customersTable(["name"])],
    });
    expect(names(mergeDeclaredColumns(spec, []))).toEqual(["id", "name"]);
  });
});

describe("grouping follows the calculations", () => {
  it("groups by a column linked after a count", () => {
    let spec = ok(addResultColumns(shopSpec({ tables: [ordersTable([])] }), ["region", "n"]));
    spec = calculateResultColumn(spec, "n", { fn: "count" });
    spec = linkResultColumn(spec, "region", { tableId: "o", column: "region" });
    expect(sqlOf(spec)).toMatch(/GROUP BY o\.region/);
  });

  it("groups by a column ticked on the table after a count", () => {
    let spec = ok(addResultColumns(shopSpec({ tables: [ordersTable([])] }), ["n"]));
    spec = calculateResultColumn(spec, "n", { fn: "count" });
    spec = reconcileResult({
      ...spec,
      tables: spec.tables.map((t) => ({ ...t, keep: ["region"] })),
    });
    expect(sqlOf(spec)).toMatch(/GROUP BY o\.region/);
  });

  it("does not group a window function", () => {
    const spec = reconcileResult(
      shopSpec({
        tables: [ordersTable(["region"])],
        extras: { select: ["sum(o.total) OVER (PARTITION BY o.region) AS running"] },
      }),
    );
    expect(sqlOf(spec)).not.toMatch(/GROUP BY/);
  });

  it("leaves a GROUP BY written in SQL alone", () => {
    const spec = reconcileResult(
      shopSpec({
        tables: [ordersTable(["region", "total"])],
        extras: { select: ["count(*) AS n"], tail: "GROUP BY ALL" },
      }),
    );
    expect(spec.extras?.groupByKept).toBeUndefined();
  });
});

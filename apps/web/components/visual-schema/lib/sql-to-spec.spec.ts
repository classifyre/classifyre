import { generateVisualQuerySql, type VisualQuerySpec } from "@workspace/schemas/visual-query";
import { sqlToSpec } from "./sql-to-spec";
import { reconcileResult, resultRows } from "./result-spec";
import {
  buildCatalogLookup,
  removeTablesFromSpec,
  renameTableAliasInSpec,
} from "./spec-reducer";

const table = (assetId: string, sqlName: string, columns: string[]) => ({
  assetId,
  sqlName,
  columns: columns.map((c) => {
    const [name, type] = c.split(":");
    return { name: name!, type: type ?? "VARCHAR" };
  }),
});
const catalog = {
  sources: [
    {
      tables: [
        table("a-orders", "erp.public.orders", [
          "id:INTEGER",
          "customer_id:INTEGER",
          "status",
          "total:DECIMAL(10,2)",
          "ordered_at:DATE",
          "Ship To",
        ]),
        table("a-customers", "crm.public.customers", ["id:INTEGER", "name", "country", "region_id:INTEGER"]),
        table("a-regions", "crm.public.regions", ["id:INTEGER", "label"]),
        table("a-items", "erp.public.items", ["order_id:INTEGER", "sku", "qty:INTEGER"]),
      ],
    },
  ],
};
const EMPTY: VisualQuerySpec = { tables: [], joins: [], groups: [] };
const lookup = buildCatalogLookup(catalog)!;
const generate = (spec: VisualQuerySpec) => generateVisualQuerySql(spec, lookup);

function map(sql: string, previous: VisualQuerySpec = EMPTY) {
  const result = sqlToSpec(sql, previous, catalog);
  if (!result.ok) throw new Error(`${result.reason} ${result.detail ?? ""}`);
  return result.spec;
}
const back = (sql: string) => {
  const out = generate(map(sql));
  expect(out.diagnostics.filter((d) => d.level === "error")).toEqual([]);
  return out.sql.replace(/\s+/g, " ");
};
const refused = (sql: string) => {
  const result = sqlToSpec(sql, EMPTY, catalog);
  return result.ok ? "ok" : `${result.reason}${result.detail ? `:${result.detail}` : ""}`;
};

describe("sqlToSpec", () => {
  it("puts tables, links, columns and filters on the canvas", () => {
    const spec = map(`
      select o.id, o.total, c.name as customer
      from erp.public.orders as o
      left join crm.public.customers c on c.id = o.customer_id
      where o.status = 'open' and o.total >= 10.5 and c.country in ('AT', 'DE') and c.name is not null;
    `);
    expect(spec.tables.map((t) => [t.assetId, t.alias, t.keep, t.names])).toEqual([
      ["a-orders", "o", ["id", "total"], undefined],
      ["a-customers", "c", ["name"], { name: "customer" }],
    ]);
    expect(spec.joins).toHaveLength(1);
    expect(spec.joins[0]).toMatchObject({
      type: "LEFT",
      left: { column: "customer_id" },
      right: { column: "id" },
    });
    expect(spec.tables[0]!.filters).toMatchObject([
      { column: "status", op: "=", value: "open" },
      { column: "total", op: ">=", value: 10.5 },
    ]);
    expect(spec.tables[1]!.filters).toMatchObject([
      { column: "country", op: "IN", values: ["AT", "DE"] },
      { column: "name", op: "IS NOT NULL" },
    ]);
    expect(spec.extras).toBeUndefined();
  });

  it("keeps what the canvas does not draw", () => {
    expect(
      back(`
        SELECT status, count(*) AS orders, sum(total) revenue
        FROM erp.public.orders
        WHERE ordered_at >= DATE '2026-01-01' AND (status = 'a' OR total > 5)
        GROUP BY 1 HAVING count(*) > 3 ORDER BY 3 DESC, status LIMIT 10`),
    ).toBe(
      "SELECT orders.status, count(*) AS orders, sum(orders.total) AS revenue " +
        "FROM erp.public.orders orders " +
        "WHERE orders.ordered_at >= DATE '2026-01-01' AND (orders.status = 'a' OR orders.total > 5) " +
        "GROUP BY orders.status HAVING count(*) > 3 ORDER BY revenue DESC, orders.status LIMIT 10",
    );
  });

  it("a column ticked later is grouped by too", () => {
    const spec = map("SELECT status, sum(total) AS s FROM erp.public.orders GROUP BY status");
    const more = { ...spec, tables: [{ ...spec.tables[0]!, keep: ["status", "customer_id"] }] };
    expect(generate(more).sql).toContain("GROUP BY orders.status, orders.customer_id");
  });

  it.each([
    "SELECT DISTINCT c.country FROM crm.public.customers c",
    "SELECT c.name FROM crm.public.customers c WHERE c.country = 'AT' AND c.region_id BETWEEN 1 AND 5",
    "SELECT sum(o.total) AS \"Revenue\" FROM erp.public.orders o",
    "SELECT CASE WHEN o.total > 5 AND o.id > 1 THEN 'big' ELSE 'small' END AS size FROM erp.public.orders o",
    "SELECT o.id, extract(year FROM o.ordered_at) AS y, o.total::INTEGER AS t FROM erp.public.orders o",
    "SELECT o.id, o.ordered_at + INTERVAL 1 day AS next FROM erp.public.orders o",
    "SELECT o.\"Ship To\", o.id FROM erp.public.orders o WHERE o.\"Ship To\" LIKE 'A%'",
    "SELECT o.id, row_number() OVER (PARTITION BY o.customer_id ORDER BY o.ordered_at) AS n FROM erp.public.orders o",
    "SELECT o.id, left(o.status, 2) AS s FROM erp.public.orders o INNER JOIN crm.public.customers c ON o.customer_id = c.id",
    "SELECT o.id FROM erp.public.orders o WHERE o.status IS DISTINCT FROM 'x'",
  ])("gives back the same query: %s", (sql) => {
    expect(back(sql)).toBe(sql);
  });

  it("what the generator wrote reads back to the same query", () => {
    const first = map(`
      SELECT * FROM erp.public.orders o
      JOIN crm.public.customers c ON c.id = o.customer_id
      LEFT JOIN crm.public.regions r ON r.id = c.region_id
      WHERE o.total > 5`);
    const sql = generate(first).sql;
    expect(sql).toContain("o.id AS o_id");
    const second = map(sql, first);
    expect(generate(second).sql).toBe(sql);
    expect(second.tables.map((t) => t.id)).toEqual(first.tables.map((t) => t.id));
    expect(second.joins.map((j) => j.id)).toEqual(first.joins.map((j) => j.id));
  });

  it("the canvas keeps its cards, positions and marks", () => {
    const first = map("SELECT o.id FROM erp.public.orders o WHERE o.total > 5");
    const placed = {
      ...first,
      dismissedLinks: ["x"],
      tables: [{ ...first.tables[0]!, x: 400, y: 80, color: "blue" as const }],
    };
    const next = map(
      "SELECT ord.id, c.name FROM erp.public.orders ord JOIN crm.public.customers c USING (id) WHERE ord.total > 5",
      placed,
    );
    expect(next.tables[0]).toMatchObject({
      id: placed.tables[0]!.id,
      alias: "ord",
      x: 400,
      y: 80,
      color: "blue",
      filters: placed.tables[0]!.filters,
    });
    expect(next.tables[1]!.x).toBeGreaterThan(400);
    expect(next.dismissedLinks).toEqual(["x"]);
  });

  it("reads tables listed with commas, linked in the WHERE", () => {
    expect(
      back(
        "SELECT o.id FROM erp.public.orders o, crm.public.customers c WHERE o.customer_id = c.id AND c.country = 'AT'",
      ),
    ).toBe(
      "SELECT o.id FROM erp.public.orders o INNER JOIN crm.public.customers c ON o.customer_id = c.id WHERE c.country = 'AT'",
    );
  });

  it("an inner join's other conditions become filters; an outer one's cannot", () => {
    const on = "ON c.id = o.customer_id AND c.country = 'AT'";
    const from = "SELECT o.id FROM erp.public.orders o";
    expect(back(`${from} JOIN crm.public.customers c ${on}`)).toContain("WHERE c.country = 'AT'");
    expect(refused(`${from} LEFT JOIN crm.public.customers c ${on}`)).toBe("condition");
    expect(
      refused(
        `${from} JOIN crm.public.customers c ${on} FULL JOIN erp.public.items i ON i.order_id = o.id`,
      ),
    ).toBe("condition");
  });

  it("a value the canvas would write differently stays as written", () => {
    // status is text: 5 and '5' are not the same comparison.
    expect(map("SELECT o.id FROM erp.public.orders o WHERE o.status = 5").extras?.where).toEqual([
      "o.status = 5",
    ]);
  });

  it.each([
    ["", "empty"],
    ["WITH x AS (SELECT 1) SELECT * FROM x", "with"],
    ["SELECT id FROM erp.public.orders UNION SELECT id FROM crm.public.customers", "set"],
    ["SELECT id FROM (SELECT * FROM erp.public.orders) x", "subquery"],
    ["SELECT id FROM erp.public.orders WHERE id IN (SELECT id FROM crm.public.customers)", "subquery"],
    ["SELECT id FROM erp.public.orders WHERE id IN (FROM crm.public.customers)", "subquery"],
    ["SELECT id FROM erp.public.gone", "table:erp.public.gone"],
    ["SELECT o.nope FROM erp.public.orders o", "column:o.nope"],
    [
      "SELECT id FROM erp.public.orders o JOIN crm.public.customers c ON c.id = o.customer_id",
      "ambiguous:id",
    ],
    ["SELECT o.id FROM erp.public.orders o CROSS JOIN crm.public.customers c", "unlinked:crm.public.customers"],
    ["SELECT o.id FROM erp.public.orders o NATURAL JOIN crm.public.customers c", "join:NATURAL"],
    ["SELECT o.id FROM erp.public.orders o WHERE (o.id = 1", "syntax"],
    ["SELECT 'open", "syntax"],
    ["DELETE FROM erp.public.orders", "not_select"],
    ["SELECT 1", "from"],
    ["SELECT * FROM read_csv('x')", "from"],
  ])("refuses, and says why: %s", (sql, reason) => {
    expect(refused(sql)).toBe(reason);
  });

  it("an outer join whose conditions would move is refused", () => {
    // Breadth first, items would join before customers and lose its condition.
    expect(
      refused(`SELECT o.id FROM erp.public.orders o
        LEFT JOIN crm.public.customers c ON c.id = o.customer_id
        LEFT JOIN erp.public.items i ON i.order_id = o.id AND i.qty = c.id`),
    ).toBe("ok");
    expect(
      refused(`SELECT o.id FROM erp.public.orders o
        JOIN crm.public.customers c ON c.id = o.customer_id
        JOIN crm.public.regions r ON r.id = c.region_id
        FULL JOIN erp.public.items i ON i.order_id = o.id`),
    ).toBe("condition");
  });

  it("kept SQL follows its table: a new alias, and gone with it", () => {
    const spec = map(`
      SELECT o.id, upper(c.name) AS who, o.total * 2 AS twice
      FROM erp.public.orders o JOIN crm.public.customers c ON c.id = o.customer_id
      WHERE c.name || 'c.' <> 'x' ORDER BY c.name`);
    const renamed = renameTableAliasInSpec(spec, spec.tables[1]!.id, "cust")!;
    expect(renamed.extras).toEqual({
      select: ["upper(cust.name) AS who", "o.total * 2 AS twice"],
      where: ["cust.name || 'c.' <> 'x'"],
      tail: "ORDER BY cust.name",
    });
    expect(removeTablesFromSpec(renamed, [spec.tables[1]!.id])!.extras).toEqual({
      select: ["o.total * 2 AS twice"],
    });
  });

  it("says when comments would go", () => {
    const result = sqlToSpec("-- mine\nSELECT id FROM erp.public.orders", EMPTY, catalog);
    expect(result).toMatchObject({ ok: true, hasComments: true });
  });
});

describe("sqlToSpec and the result table", () => {
  it("a re-read keeps the result", () => {
    const previous = map("select o.id, o.total as revenue from erp.public.orders o");
    const described: VisualQuerySpec = {
      ...previous,
      result: {
        x: 640,
        y: 40,
        columns: [
          { name: "revenue", declared: true, description: "Net, EUR" },
          { name: "id" },
        ],
      },
    };
    const spec = reconcileResult(
      map("select o.id, o.total as amount from erp.public.orders o", described),
    );
    expect(spec.result?.x).toBe(640);
    expect(
      resultRows(spec, catalog).map((r) => [r.name, r.source.kind, r.description]),
    ).toEqual([
      ["id", "column", undefined],
      ["amount", "column", undefined],
      ["revenue", "none", "Net, EUR"],
    ]);
  });

  it("the result follows the order of the typed SELECT", () => {
    const previous = map("select o.id, o.status, o.total from erp.public.orders o");
    const described: VisualQuerySpec = {
      ...previous,
      result: {
        columns: [
          { name: "id" },
          { name: "status", declared: true, description: "Open or shipped" },
          { name: "total" },
        ],
      },
    };
    const spec = map(
      "select o.total, o.id, count(*) as n, o.status from erp.public.orders o group by o.total, o.id, o.status",
      described,
    );
    expect(spec.result?.columns.map((c) => c.name)).toEqual(["total", "id", "n", "status"]);
    expect(spec.result?.columns.find((c) => c.name === "status")?.description).toBe(
      "Open or shipped",
    );
  });
});

import {
  metricsForChat,
  proposedCalculation,
  suggestionsForChat,
} from "./product-metrics-chat";
import { newMetric, type Semantics } from "./product-metrics";

const tables = [
  {
    id: "p1",
    name: "orders",
    label: "Orders",
    sqlName: "products.shop.orders",
    columns: [{ name: "net", type: "DOUBLE" }],
  },
  {
    id: "p2",
    name: "customers",
    label: "Customers",
    sqlName: "products.shop.customers",
    columns: [{ name: "customer_id", type: "INTEGER" }],
  },
];

describe("metrics for the chat", () => {
  it("names tables as people do, never by the id of their port", () => {
    const semantics: Semantics = {
      tables: {
        p2: {
          key: ["customer_id"],
          timeColumn: null,
          columns: {},
          holds: null,
        },
      },
      links: [
        {
          id: "l",
          name: "",
          from: "p1",
          to: "p2",
          fromColumns: ["customer_id"],
          toColumns: ["customer_id"],
          cardinality: "many_to_one",
        },
      ],
      metrics: [
        {
          ...newMetric("p1"),
          name: "revenue",
          label: "Revenue",
          calculation: {
            kind: "simple",
            aggregation: "sum",
            column: "net",
            where: [],
          },
        },
        {
          ...newMetric(null),
          name: "share",
          calculation: { kind: "formula", sql: "AGG(orders.revenue)" },
        },
      ],
    };
    const seen = metricsForChat(tables, semantics);
    expect(seen.tables).toEqual([
      { table: "orders", columns: ["net DOUBLE"], key: [], timeColumn: null },
      {
        table: "customers",
        columns: ["customer_id INTEGER"],
        key: ["customer_id"],
        timeColumn: null,
      },
    ]);
    expect(seen.links[0]).toMatchObject({ from: "orders", to: "customers" });
    expect(seen.metrics[0]).toMatchObject({
      name: "revenue",
      table: "orders",
      aggregation: "sum",
      column: "net",
    });
    expect(seen.metrics[1]).toMatchObject({ formula: "AGG(orders.revenue)" });
    expect(seen.metrics[1]).not.toHaveProperty("table");
    expect(JSON.stringify(seen)).not.toMatch(/"p[12]"/);
  });

  it("names the tables of a suggestion too", () => {
    expect(
      suggestionsForChat(tables, {
        keys: [{ table: "p1", columns: ["order_id"] }],
        links: [],
        metrics: [],
      } as never),
    ).toEqual({ keys: [{ table: "orders", key: ["order_id"] }], links: [] });
  });
});

describe("proposedCalculation", () => {
  const metric = { name: "m", label: "M", description: "M" };
  it.each([
    [{ aggregation: "count_rows" as const }, "COUNT(*)"],
    [
      { aggregation: "count_distinct" as const, column: "order_id" },
      "COUNT(DISTINCT order_id)",
    ],
    [
      {
        aggregation: "sum" as const,
        column: "net",
        where: [
          { column: "status", op: "in" as const, values: ["paid", "sent"] },
          { column: "returned", op: "is_null" as const },
        ],
      },
      "SUM(net) WHERE status IN paid, sent AND returned IS NULL",
    ],
    [{ formula: "SUM(a) / COUNT(b)" }, "SUM(a) / COUNT(b)"],
  ])("writes %j as %s", (over, says) => {
    expect(proposedCalculation({ ...metric, ...over })).toBe(says);
  });
});

import type {
  ProductMetricDto,
  ProductMetricsDto,
  QueryRunDto,
  SemanticsDraftDto,
  SemanticsSuggestionsDto,
} from "@workspace/api-client";
import { connect, dropLink, newLink, setKey } from "./metric-links";
import {
  columnsToCalculate,
  filterMetrics,
  filterValue,
  firstQuestion,
  formatGroup,
  formatMetric,
  metricName,
  metricRows,
  newMetric,
  questionColumns,
  resultColumns,
  shapeOf,
  withMetrics,
  withSuggestions,
  type SemanticMetric,
  type Semantics,
} from "./product-metrics";

const metric = (patch: Partial<ProductMetricDto>): ProductMetricDto => ({
  id: "m1",
  reference: "orders.net_revenue",
  name: "net_revenue",
  label: "Net revenue",
  description: "Before returns",
  table: "orders",
  unit: "EUR",
  format: "currency",
  decimals: 2,
  betterWhen: "higher",
  termId: null,
  calculation: null,
  sql: null,
  readiness: { state: "ready" },
  splitBy: ["orders", "customers"],
  ...patch,
});
const column = (name: string, isDate = false) => ({
  name,
  type: isDate ? "DATE" : "VARCHAR",
  label: null,
  description: null,
  isDate,
  mask: null,
  canGroup: true,
});
const table = (id: string, columns: ReturnType<typeof column>[]) => ({
  id,
  name: id,
  label: id.toUpperCase(),
  sqlName: `products.shop.${id}`,
  assetId: id,
  access: "readable" as const,
  rowFiltered: false,
  key: [],
  timeColumn: null as string | null,
  columns,
  holds: null,
});
const published: ProductMetricsDto = {
  version: "1.0.0",
  isMain: true,
  mayEdit: true,
  links: [],
  tables: [
    table("customers", [column("region")]),
    { ...table("orders", [column("day", true)]), timeColumn: "day" },
    table("returns", [column("reason")]),
  ],
  metrics: [
    metric({
      id: "m0",
      reference: "orders.secret",
      name: "secret",
      label: "Secret",
      readiness: { state: "refused" },
    }),
    metric({}),
    metric({
      id: "m2",
      reference: "returns.returned",
      name: "returned",
      label: "Returned",
      table: "returns",
      splitBy: ["returns"],
    }),
  ],
};
const drafted = (patch: Partial<SemanticMetric> = {}): SemanticMetric => ({
  ...newMetric("orders"),
  ...patch,
});
const draft = (semantics: Partial<Semantics>): SemanticsDraftDto => ({
  draftVersion: 1,
  hasDraft: true,
  semantics: { tables: {}, links: [], metrics: [], ...semantics },
  tables: [],
  problems: [],
  next: null,
  check: null,
});

describe("the list of metrics", () => {
  it("shows readers what is published and nothing else", () => {
    expect(metricRows(published, null).map((row) => row.change)).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("marks what the draft adds, changes and removes", () => {
    const same = {
      ...metric({}),
      calculation: { kind: "formula" as const, sql: "SUM(orders.net)" },
    };
    const rows = metricRows(
      { ...published, metrics: [same, ...published.metrics.slice(2)] },
      draft({
        metrics: [
          // The same facts, with the keys in another order.
          drafted({
            ...same,
            calculation: { sql: "SUM(orders.net)", kind: "formula" },
          } as Partial<SemanticMetric>),
          drafted({ id: "new", name: "orders", label: "Orders" }),
        ],
      }),
    );
    expect(rows.map(({ name, change }) => [name, change])).toEqual([
      ["net_revenue", null],
      ["returned", "removed"],
      ["orders", "added"],
    ]);
    const changed = metricRows(
      { ...published, metrics: [same] },
      draft({
        metrics: [drafted({ ...same, unit: "USD" } as Partial<SemanticMetric>)],
      }),
    );
    expect(changed[0]).toMatchObject({ change: "changed", unit: "USD" });
  });

  it("knows a metric written again under its name as the same one", () => {
    const old = metric({ id: "m1", name: "orders" });
    const rows = metricRows(
      { ...published, metrics: [old] },
      draft({ metrics: [drafted({ id: "again", name: "orders" })] }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "again", published: old });
  });

  it("finds by words, table and what somebody gets", () => {
    const rows = metricRows(published, null);
    const none = { search: "", table: null, readyOnly: false };
    const names = (filters: Partial<typeof none>) =>
      filterMetrics(rows, { ...none, ...filters }).map((row) => row.name);
    expect(names({ search: "before NET" })).toEqual(["net_revenue"]);
    expect(names({ readyOnly: true })).toEqual(["net_revenue", "returned"]);
    expect(filterMetrics(rows, { ...none, table: "returns" })).toHaveLength(1);
  });
});

it("adds up numbers only, and never hides what is already chosen", () => {
  const columns = [
    { name: "region", type: "VARCHAR" },
    { name: "net", type: "DECIMAL(10, 2)" },
    { name: "odd", type: "SOMETHING" },
  ];
  const names = (aggregation: string, chosen?: string) =>
    columnsToCalculate(columns, aggregation, chosen).map(({ name }) => name);
  expect(names("sum")).toEqual(["net", "odd"]);
  expect(names("sum", "region")).toEqual(["region", "net", "odd"]);
  expect(names("max")).toEqual(["region", "net", "odd"]);
});

describe("a question", () => {
  it("starts with the first number somebody gets, by month", () => {
    expect(firstQuestion(published)).toEqual({
      metrics: ["orders.net_revenue"],
      groupBy: [{ column: "orders.day", grain: "month" }],
      filters: [],
    });
    expect(
      firstQuestion({ ...published, metrics: [published.metrics[0]!] }),
    ).toBeNull();
  });

  it("says which metric cannot reach a column, and lets go of it", () => {
    const [, revenue, returned] = published.metrics;
    const reach = questionColumns(published, [revenue!, returned!]);
    expect(
      reach.map(({ ref, unreachableFrom }) => [ref, unreachableFrom]),
    ).toEqual([
      ["customers.region", "Returned"],
      ["orders.day", "Returned"],
      ["returns.reason", "Net revenue"],
    ]);
    const question = {
      metrics: ["orders.net_revenue"],
      groupBy: [{ column: "orders.day" }],
      filters: [{ column: "customers.region", op: "in", values: ["DE"] }],
    } as Parameters<typeof withMetrics>[1];
    expect(
      withMetrics(published, question, [
        "orders.net_revenue",
        "returns.returned",
      ]),
    ).toMatchObject({ groupBy: [], filters: [] });
  });

  it("compares numbers with numbers and text with text", () => {
    expect(filterValue("BIGINT", " 12 ")).toBe(12);
    expect(filterValue("DECIMAL(18,2)", "1.5")).toBe(1.5);
    expect(filterValue("VARCHAR", "0012")).toBe("0012");
    expect(filterValue("INTERVAL", "3")).toBe("3");
    expect(filterValue("BOOLEAN", "TRUE")).toBe(true);
  });
});

describe("an answer", () => {
  const of = (reference: string) =>
    published.metrics.find((one) => one.reference === reference);
  const revenue = {
    name: "net_revenue",
    kind: "metric" as const,
    of: "orders.net_revenue",
  };
  const month = {
    name: "day",
    kind: "group" as const,
    of: "orders.day",
    grain: "month" as const,
  };
  const region = {
    name: "region",
    kind: "group" as const,
    of: "customers.region",
  };

  it("is a number, lines, bars or a table", () => {
    expect(shapeOf([revenue], 1, of)).toBe("number");
    expect(shapeOf([month, revenue], 12, of)).toBe("line");
    expect(shapeOf([region, revenue], 5, of)).toBe("bar");
    expect(shapeOf([region, revenue], 400, of)).toBe("table");
    expect(shapeOf([region, month, revenue], 12, of)).toBe("table");
    // Euros and a share do not go on one scale.
    expect(
      shapeOf([month, revenue, { ...revenue, of: "x.rate" }], 12, (ref) =>
        ref === "x.rate" ? metric({ format: "percent", unit: null }) : of(ref),
      ),
    ).toBe("table");
  });

  it("reads what the columns are from the run", () => {
    const run = { metricQuery: { columns: [month, revenue] } };
    expect(resultColumns(run as unknown as QueryRunDto)).toEqual([
      month,
      revenue,
    ]);
    expect(resultColumns({ metricQuery: null } as QueryRunDto)).toEqual([]);
  });

  it("shows values the way the metric says, in the reader's language", () => {
    const show = (value: unknown, patch: Partial<ProductMetricDto>) =>
      formatMetric(value, metric(patch), "en-US");
    expect(show("1284310.549", {})).toBe("€1,284,310.55");
    expect(show(0.1239, { format: "percent", decimals: 1 })).toBe("12.4%");
    expect(show(3, { format: "number", unit: "orders", decimals: 0 })).toBe(
      "3 orders",
    );
    expect(show(3725, { format: "duration" })).toBe("1:02:05");
    expect(show(5, { format: "currency", unit: "points", decimals: 0 })).toBe(
      "5 points",
    );
    expect(show(null, {})).toBe("–");
    expect(formatMetric(1234.5, metric({ format: "number" }), "de-DE")).toBe(
      "1.234,50 EUR",
    );
  });

  it("names a month as a month, whatever the time zone", () => {
    expect(formatGroup("2026-01-01", "month", "en-US", "none")).toBe(
      "Jan 2026",
    );
    expect(formatGroup("2026-04-01", "quarter", "en-US", "none")).toBe(
      "Q2 2026",
    );
    expect(formatGroup("2026-01-01", "year", "en-US", "none")).toBe("2026");
    expect(formatGroup(null, "month", "en-US", "none")).toBe("none");
    expect(formatGroup("DE", undefined, "en-US", "none")).toBe("DE");
  });
});

describe("editing", () => {
  it("makes a name for queries out of a label", () => {
    expect(metricName("Net revenue", [])).toBe("net_revenue");
    expect(metricName("Net revenue", ["net_revenue"])).toBe("net_revenue_2");
    expect(metricName("2nd orders", [])).toBe("m_2nd_orders");
    expect(metricName("", [])).toBe("");
  });

  const empty: Semantics = { tables: {}, links: [], metrics: [] };

  it("keeps links on the key of the table they lead to", () => {
    const keyed = setKey(empty, "customers", ["id"]);
    const made = connect(
      keyed,
      { table: "customers", column: "id" },
      { table: "orders", column: "customer_id" },
    )!;
    // Drawn from the key: it still leads to it.
    expect(made.link).toMatchObject({
      from: "orders",
      to: "customers",
      fromColumns: ["customer_id"],
      toColumns: ["id"],
    });
    const wider = setKey(made.semantics, "customers", ["id", "tenant"]);
    expect(wider.links[0]).toMatchObject({
      fromColumns: ["customer_id", ""],
      toColumns: ["id", "tenant"],
    });
    expect(dropLink(wider, made.link.id).links).toEqual([]);
    expect(newLink(keyed, "orders", "customers").fromColumns).toEqual([""]);
  });

  it("makes a key of the column a line was drawn to", () => {
    const made = connect(
      empty,
      { table: "orders", column: "customer_id" },
      { table: "customers", column: "id" },
    )!;
    expect(made.semantics.tables.customers!.key).toEqual(["id"]);
    expect(
      connect(empty, { table: "a", column: "x" }, { table: "a", column: "y" }),
    ).toBeNull();
  });

  it("takes suggestions once, and only what can be counted safely", () => {
    const suggestions: SemanticsSuggestionsDto = {
      keys: [{ table: "orders", columns: ["id"] }],
      holds: [],
      links: [
        {
          from: "returns",
          to: "orders",
          fromColumns: ["order_id"],
          toColumns: ["id"],
        },
        {
          from: "orders",
          to: "customers",
          fromColumns: ["customer_id"],
          toColumns: ["id"],
        },
      ],
      metrics: [
        {
          table: "orders",
          name: "orders",
          label: "Orders",
          aggregation: "count_rows",
          column: null,
        },
        {
          table: "returns",
          name: "returns",
          label: "Returns",
          aggregation: "count_rows",
          column: null,
        },
      ],
    };
    const first = withSuggestions(empty, suggestions);
    expect(first.metrics).toBe(1);
    expect(first.semantics.links).toHaveLength(1);
    expect(first.semantics.metrics[0]).toMatchObject({
      name: "orders",
      decimals: 0,
    });
    expect(withSuggestions(first.semantics, suggestions).metrics).toBe(0);
  });
});

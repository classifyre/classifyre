import {
  calcSql,
  isAggregateItem,
  readAggregate,
  readTail,
  writeTail,
} from "./result-calc";
import { joinedSpec } from "./result-fixtures";

describe("readAggregate", () => {
  const spec = joinedSpec();

  it("reads a row count", () => {
    expect(readAggregate("COUNT(*) AS n", spec)).toEqual({ fn: "count" });
  });

  it("reads a sum of one column, quoted or not", () => {
    expect(readAggregate('sum("o"."total") as revenue', spec)).toEqual({
      fn: "sum",
      tableId: "o",
      column: "total",
    });
    expect(readAggregate("avg(o.total) AS a", spec)).toEqual({
      fn: "avg",
      tableId: "o",
      column: "total",
    });
  });

  it("reads a distinct count", () => {
    expect(readAggregate("count(DISTINCT c.name) AS buyers", spec)).toEqual({
      fn: "count_distinct",
      tableId: "c",
      column: "name",
    });
  });

  it("does not read anything more", () => {
    expect(readAggregate("sum(o.total) * 2 AS x", spec)).toBeNull();
    expect(readAggregate("sum(x.total) AS x", spec)).toBeNull();
    expect(readAggregate("o.total AS x", spec)).toBeNull();
  });
});

describe("calcSql", () => {
  const spec = joinedSpec();

  it("writes aggregates with the output name", () => {
    expect(calcSql({ fn: "count" }, "deal_count", spec)).toBe(
      "count(*) AS deal_count",
    );
    expect(
      calcSql({ fn: "avg", tableId: "o", column: "total" }, "Avg Total", spec),
    ).toBe('avg(o.total) AS "Avg Total"');
    expect(
      calcSql({ fn: "count_distinct", tableId: "c", column: "name" }, "buyers", spec),
    ).toBe("count(DISTINCT c.name) AS buyers");
  });

  it("writes a formula", () => {
    expect(calcSql({ formula: " o.total * 0.2 " }, "vat", spec)).toBe(
      "o.total * 0.2 AS vat",
    );
  });
});

describe("isAggregateItem", () => {
  it("finds an aggregate call anywhere", () => {
    expect(isAggregateItem("round(SUM(o.total), 2) AS t")).toBe(true);
    expect(isAggregateItem("o.total * 2 AS t")).toBe(false);
    expect(isAggregateItem("o.counter AS t")).toBe(false);
  });
});

describe("readTail and writeTail", () => {
  it("reads sort and limit", () => {
    expect(readTail("ORDER BY revenue DESC LIMIT 100")).toEqual({
      sort: [{ name: "revenue", dir: "desc" }],
      limit: 100,
    });
    expect(readTail('ORDER BY "Order Total", region asc')).toEqual({
      sort: [
        { name: "Order Total", dir: "asc" },
        { name: "region", dir: "asc" },
      ],
      limit: null,
    });
    expect(readTail("LIMIT 5")).toEqual({ sort: [], limit: 5 });
    expect(readTail(undefined)).toEqual({ sort: [], limit: null });
  });

  it("does not read what it cannot write back", () => {
    expect(readTail("HAVING count(*) > 2")).toBeNull();
    expect(readTail("ORDER BY o.total DESC")).toBeNull();
    expect(readTail("ORDER BY 1")).toBeNull();
  });

  it("writes sort and limit", () => {
    expect(
      writeTail({ sort: [{ name: "Order Total", dir: "asc" }], limit: null }),
    ).toBe('ORDER BY "Order Total" ASC');
    expect(
      writeTail({ sort: [{ name: "revenue", dir: "desc" }], limit: 100 }),
    ).toBe("ORDER BY revenue DESC LIMIT 100");
    expect(writeTail({ sort: [], limit: null })).toBeUndefined();
  });
});

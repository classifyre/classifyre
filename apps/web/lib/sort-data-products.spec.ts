import { asProductSort, sortDataProducts } from "./sort-data-products";

const product = (
  name: string,
  reads: number,
  previous: number,
  createdAt: string,
) => ({
  name,
  createdAt: new Date(createdAt),
  usage: { days: 30, reads, previous, readers: 1, perDay: [] },
});

const list = [
  product("Churn", 5, 40, "2026-12-03"),
  product("Revenue", 90, 80, "2026-12-01"),
  product("Alerts", 30, 2, "2026-12-02"),
];
const names = (sort: Parameters<typeof sortDataProducts>[1]) =>
  sortDataProducts(list, sort).map((p) => p.name);

describe("sortDataProducts", () => {
  it("puts the most read first", () => {
    expect(names("used")).toEqual(["Revenue", "Alerts", "Churn"]);
  });

  it("rising counts what was gained, not the total", () => {
    expect(names("rising")).toEqual(["Alerts", "Revenue", "Churn"]);
  });

  it("sorts by age and by name", () => {
    expect(names("newest")).toEqual(["Churn", "Alerts", "Revenue"]);
    expect(names("name")).toEqual(["Alerts", "Churn", "Revenue"]);
  });

  it("orders ties by name, counts missing usage as none, keeps the input", () => {
    const bare = [
      { name: "Zeta", createdAt: new Date(0) },
      { name: "Beta", createdAt: new Date(0) },
      ...list,
    ];
    expect(sortDataProducts(bare, "used").map((p) => p.name)).toEqual([
      "Revenue",
      "Alerts",
      "Churn",
      "Beta",
      "Zeta",
    ]);
    expect(bare[0]!.name).toBe("Zeta");
  });

  it("falls back to most used for a sort it does not know", () => {
    expect(asProductSort("newest")).toBe("newest");
    expect(asProductSort("price")).toBe("used");
    expect(asProductSort(null)).toBe("used");
  });

  it("turns any order around, and knows the list's columns", () => {
    expect(sortDataProducts(list, "used", "asc").map((p) => p.name)).toEqual([
      "Churn",
      "Alerts",
      "Revenue",
    ]);
    expect(sortDataProducts(list, "name", "desc").map((p) => p.name)).toEqual([
      "Revenue",
      "Churn",
      "Alerts",
    ]);
    expect(asProductSort("owner")).toBe("owner");
  });

  it("sorts versions as numbers and the worst health first", () => {
    const versions = [
      {
        name: "A",
        createdAt: new Date(0),
        currentVersion: "1.10.0",
        healthStatus: "healthy" as const,
      },
      {
        name: "B",
        createdAt: new Date(0),
        currentVersion: "1.9.0",
        healthStatus: "blocked" as const,
      },
    ];
    expect(sortDataProducts(versions, "version").map((p) => p.name)).toEqual([
      "A",
      "B",
    ]);
    expect(sortDataProducts(versions, "health").map((p) => p.name)).toEqual([
      "B",
      "A",
    ]);
  });
});

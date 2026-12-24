import type { WorkflowSnapshotDto } from "@workspace/api-client";
import {
  afterRestoring,
  compareSnapshots,
  summarize,
} from "./workflow-versions";

const base = {
  name: "Totals",
  description: null,
  cells: [
    { id: "a", type: "code", source: "# Load\nx = 1" },
    { id: "b", type: "code", source: "y = 2" },
  ],
  inputs: [{ name: "orders", assetId: "t-1" }],
  outputs: [{ name: "totals" }],
  packages: ["humanize==4.9"],
  variables: { REGION: "EU" },
  secretNames: ["TOKEN"],
  schedule: null,
} as unknown as WorkflowSnapshotDto;
const next = (over: object) => ({ ...base, ...over }) as WorkflowSnapshotDto;

describe("compareSnapshots", () => {
  it("finds nothing between the same two", () => {
    expect(compareSnapshots(base, next({}))).toEqual({
      cells: [],
      reordered: false,
      parts: [],
    });
  });

  it("shows the lines of changed, added and removed cells", () => {
    const { cells, reordered } = compareSnapshots(
      base,
      next({
        cells: [
          { id: "a", type: "code", source: "# Load\nx = 3" },
          { id: "c", type: "markdown", source: "# New" },
        ],
      }),
    );
    expect(
      cells.map(({ id, title, change, added, removed }) => [
        id,
        title,
        change,
        added,
        removed,
      ]),
    ).toEqual([
      ["a", "Load", "changed", 1, 1],
      ["c", "New", "added", 1, 0],
      ["b", "y = 2", "removed", 0, 1],
    ]);
    expect(reordered).toBe(false);
  });

  it("names the Spark source it moved to", () => {
    expect(
      compareSnapshots(base, next({ engineSourceId: "s-1" }), (id) =>
        id === "s-1" ? "Analytics Spark" : id,
      ).parts,
    ).toEqual([
      expect.objectContaining({
        what: "engine",
        change: "added",
        after: "Analytics Spark",
      }),
    ]);
  });

  it("tells a new order from a new cell", () => {
    const [a, b] = base.cells;
    expect(compareSnapshots(base, next({ cells: [b, a] })).reordered).toBe(
      true,
    );
  });

  it("names tables, and says of a secret only that it is there", () => {
    const { parts } = compareSnapshots(
      base,
      next({
        inputs: [{ name: "orders", assetId: "t-2" }],
        packages: [],
        secretNames: ["TOKEN", "KEY"],
        schedule: { cron: "0 6 * * *", timezone: "UTC" },
      }),
      (id) => ({ "t-1": "shop.orders", "t-2": "shop.orders_v2" })[id] ?? id,
    );
    expect(parts).toEqual([
      {
        what: "input",
        name: "orders",
        change: "changed",
        before: "shop.orders",
        after: "shop.orders_v2",
      },
      {
        what: "package",
        name: "humanize",
        change: "removed",
        before: "humanize==4.9",
      },
      { what: "secret", name: "KEY", change: "added" },
      { what: "schedule", change: "added", after: "0 6 * * * (UTC)" },
    ]);
  });

  it("takes a package for the same one however it is written, as the API does", () => {
    expect(
      compareSnapshots(base, next({ packages: ["Humanize==5.0"] })).parts,
    ).toEqual([
      {
        what: "package",
        name: "humanize",
        change: "changed",
        before: "humanize==4.9",
        after: "Humanize==5.0",
      },
    ]);
  });

  it("shows what restoring changes: not the secrets, nor the schedule", () => {
    const now = next({
      variables: { REGION: "US" },
      secretNames: ["KEY"],
      schedule: { cron: "0 6 * * *", timezone: "UTC" },
    });
    expect(compareSnapshots(now, afterRestoring(base, now)).parts).toEqual([
      {
        what: "variable",
        name: "REGION",
        change: "changed",
        before: "US",
        after: "EU",
      },
    ]);
  });

  it("takes a first version as all new", () => {
    const { cells, parts } = compareSnapshots(null, base);
    expect(cells.every((cell) => cell.change === "added")).toBe(true);
    expect(parts.every((part) => part.change === "added")).toBe(true);
  });
});

it("counts cells and keeps the rest by name", () => {
  expect(
    summarize([
      { what: "cell", change: "changed", name: "a" },
      { what: "cell", change: "changed", name: "b" },
      { what: "input", change: "added", name: "orders" },
    ]),
  ).toEqual({
    cells: { changed: 2 },
    others: [{ what: "input", change: "added", name: "orders" }],
  });
});

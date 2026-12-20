import type { VisualQuerySpec } from "@workspace/schemas/visual-query";
import {
  addTablesToSpec,
  sanitizeSpecAgainstCatalog,
  VisualSchemaSpecSchema,
} from "./spec-reducer";

const result = {
  x: 600,
  y: 80,
  columns: [{ name: "revenue", declared: true, description: "Net, EUR" }],
};

describe("the result table survives", () => {
  it("parsing a stored canvas", () => {
    const parsed = VisualSchemaSpecSchema.parse({ tables: [], result });
    expect(parsed.result).toEqual(result);
  });

  it("dropping what this person cannot see", () => {
    const spec: VisualQuerySpec = {
      tables: [
        {
          id: "t1",
          assetId: "gone",
          sqlName: "lake.shop.orders",
          alias: "o",
          x: 0,
          y: 0,
          keep: ["total"],
          filters: [],
        },
      ],
      joins: [],
      groups: [],
      result,
    };
    const out = sanitizeSpecAgainstCatalog(spec, { sources: [] });
    expect(out.tables).toEqual([]);
    expect(out.result).toEqual(result);
  });
});

describe("a table added without a drop position", () => {
  const catalogTable = (name: string) => ({
    assetId: name,
    sqlName: `lake.shop.${name}`,
    columns: [{ name: "id" }],
  });
  const placed = (x: number, y: number) => ({
    id: `t-${x}-${y}`,
    assetId: "a",
    sqlName: "lake.shop.a",
    alias: "a",
    x,
    y,
    keep: [],
    filters: [],
  });

  it("does not land on a table that is already there", () => {
    // A dropped table sits in the second grid slot.
    const spec: VisualQuerySpec = { tables: [placed(360, 60)], joins: [], groups: [] };
    const out = addTablesToSpec(spec, [catalogTable("customers")], { maxTables: 12 });
    const added = out!.created[0]!;
    expect({ x: added.x, y: added.y }).not.toEqual({ x: 360, y: 60 });
    expect(Math.abs(added.x - 360) >= 300 || Math.abs(added.y - 60) >= 260).toBe(true);
  });

  it("does not land on a result table that was moved", () => {
    const spec: VisualQuerySpec = {
      tables: [],
      joins: [],
      groups: [],
      result: { x: 60, y: 60, columns: [] },
    };
    const out = addTablesToSpec(spec, [catalogTable("orders")], { maxTables: 12 });
    expect(out!.created[0]!.x).not.toBe(60);
  });
});

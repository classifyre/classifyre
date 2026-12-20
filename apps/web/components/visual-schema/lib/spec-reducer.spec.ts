import type { VisualQuerySpec } from "@workspace/schemas/visual-query";
import {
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

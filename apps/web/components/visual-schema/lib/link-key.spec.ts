import type { VisualQuerySpec } from "@workspace/schemas/visual-query";
import { VisualQuerySpecSchema } from "@workspace/schemas/visual-query";
import { linkKey, linkKeyTables } from "./link-key";
import {
  dismissLinksInSpec,
  removeTablesFromSpec,
  sanitizeSpecAgainstCatalog,
} from "./spec-reducer";

const a = { tableId: "t1", column: "Customer_ID" };
const b = { tableId: "t2", column: "id" };

const table = (id: string) => ({
  id,
  assetId: `asset-${id}`,
  sqlName: `shop.public.${id}`,
  alias: id,
  x: 0,
  y: 0,
  keep: [],
  filters: [],
});
const spec: VisualQuerySpec = {
  tables: [table("t1"), table("t2"), table("t3")],
  joins: [],
  groups: [],
};

describe("linkKey", () => {
  it("is the same from either side and in any case", () => {
    expect(linkKey({ left: a, right: b })).toBe(
      linkKey({ left: b, right: { ...a, column: "customer_id" } }),
    );
    expect(linkKeyTables(linkKey({ left: b, right: a }))).toEqual(["t1", "t2"]);
  });
});

describe("links that were turned down", () => {
  const key = linkKey({ left: a, right: b });

  it("are kept once, and survive being saved and read again", () => {
    const next = dismissLinksInSpec(spec, [key])!;
    expect(next.dismissedLinks).toEqual([key]);
    expect(dismissLinksInSpec(next, [key])).toBeNull();
    expect(
      VisualQuerySpecSchema.parse(JSON.parse(JSON.stringify(next)))
        .dismissedLinks,
    ).toEqual([key]);
  });

  it("go with their table, so adding it again asks again", () => {
    const next = dismissLinksInSpec(spec, [key])!;
    expect(removeTablesFromSpec(next, ["t3"])?.dismissedLinks).toEqual([key]);
    expect(removeTablesFromSpec(next, ["t2"])?.dismissedLinks).toEqual([]);
    const seen = sanitizeSpecAgainstCatalog(next, {
      sources: [{ tables: [{ assetId: "asset-t1", sqlName: "x", columns: [] }] }],
    });
    expect(seen.dismissedLinks).toEqual([]);
  });

  it("are optional: older canvases still open", () => {
    expect(VisualQuerySpecSchema.parse({}).dismissedLinks).toBeUndefined();
  });
});

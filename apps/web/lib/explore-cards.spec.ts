import { cardColumns, cardKind } from "@workspace/case-board/explore/column-paths";
import type { ExploreAsset } from "@workspace/case-board/explore/model";
import { squareAnchor } from "@workspace/case-board/lib/geometry";

const asset = (over: Partial<ExploreAsset>): ExploreAsset => ({
  id: "a",
  label: "shop.public.orders",
  side: "seed",
  depth: 0,
  kinds: [],
  ...over,
});
const cols = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `c${i}` }));

describe("what Explore draws as a card", () => {
  it("draws a table on the lineage band as a card with its columns, column lineage or not", () => {
    expect(cardKind(asset({ columns: cols(3) }), undefined)).toBe("columns");
    expect(cardKind(asset({ side: "down", depth: 2, columns: cols(3) }), undefined)).toBe("columns");
  });

  it("draws any other asset on the lineage band as a card of its own, its name alone", () => {
    expect(cardKind(asset({ assetType: "file", columns: [] }), undefined)).toBe("plain");
    expect(cardKind(asset({ side: "up", depth: 1 }), undefined)).toBe("plain");
  });

  it("keeps an upstream not scanned yet as a column card when column lines name it", () => {
    expect(cardKind(asset({ external: true, side: "up", depth: 1 }), new Set(["total"]))).toBe("columns");
  });

  it("leaves sideways assets and unscanned ones nothing names to the square node", () => {
    expect(cardKind(asset({ side: "side", columns: cols(3) }), undefined)).toBeNull();
    expect(cardKind(asset({ external: true, side: "up", depth: 1 }), undefined)).toBeNull();
  });

  it("shows a table's first columns, keys first, when no column lineage picks them", () => {
    const columns = [...cols(11), { name: "id", isPrimaryKey: true }];
    const card = cardColumns({ columns }, undefined, false);
    expect(card.shown.map((c) => c.name)).toEqual(["id", "c0", "c1", "c2", "c3", "c4", "c5", "c6"]);
    expect(card.folded).toBe(4);
  });
});

describe("where an edge meets a square node", () => {
  it("ends on the square's border, corners included", () => {
    expect(squareAnchor(0, 0, 10, { x: 100, y: 100 })).toMatchObject({ x: 10, y: 10 });
    expect(squareAnchor(0, 0, 10, { x: 100, y: 50 })).toMatchObject({ x: 10, y: 5, nx: 1, ny: 0 });
    expect(squareAnchor(0, 0, 10, { x: 0, y: -40 })).toMatchObject({ x: 0, y: -10, nx: 0, ny: -1 });
  });
});

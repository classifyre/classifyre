import type {
  ExploreOverviewEdgeDto,
  ExploreOverviewNodeDto,
  ExploreOverviewResponseDto,
} from "@workspace/api-client";
import { CHIP_W, bucketOf, layoutOverview, skyline, type OverviewLayout } from "./discover-layout";

const asset = (
  id: string,
  sourceId: string,
  schema: string | null,
  name = id,
  connected = 0,
): ExploreOverviewNodeDto => ({
  key: `a:${id}`,
  kind: "asset",
  label: name,
  sourceId,
  schema,
  bucket: null,
  assetId: id,
  assetType: "table",
  total: 1,
  connected,
  findings: 0,
});
const linked = (id: string, sourceId: string, schema: string | null) => asset(id, sourceId, schema, id, 1);
const cluster = (
  key: string,
  kind: "source" | "schema" | "bucket",
  sourceId: string,
  total: number,
  schema: string | null = null,
  connected = 0,
): ExploreOverviewNodeDto => ({
  key,
  kind,
  label: key,
  sourceId,
  schema,
  bucket: kind === "bucket" ? key.slice(-1) : null,
  assetId: null,
  assetType: null,
  total,
  connected,
  findings: 0,
});
const edge = (from: string, to: string, count = 1): ExploreOverviewEdgeDto => ({ from, to, count });
const response = (
  nodes: ExploreOverviewNodeDto[],
  edges: ExploreOverviewEdgeDto[],
  expanded: string[],
): ExploreOverviewResponseDto => ({ total: nodes.length, ranked: false, expanded, nodes, edges });

function overlaps(layout: OverviewLayout) {
  const found: string[] = [];
  const sorted = [...layout.items].sort((a, b) => a.x - b.x);
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]!;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]!;
      if (b.x >= a.x + a.w) break;
      if (a.y < b.y + b.h && b.y < a.y + a.h) found.push(`${a.node.key}~${b.node.key}`);
    }
  }
  return found;
}
const item = (layout: OverviewLayout, key: string) => layout.byKey.get(key)!;
const cy = (layout: OverviewLayout, key: string) => item(layout, key).y + item(layout, key).h / 2;
const inside = (r: { x: number; y: number; w: number; h: number }, o: { x: number; y: number; w: number; h: number }) =>
  r.x >= o.x && r.y >= o.y && r.x + r.w <= o.x + o.w && r.y + r.h <= o.y + o.h;

describe("bucketOf", () => {
  it("is the first character of the asset's own name, as the API buckets it", () => {
    expect(bucketOf("scale.raw_01.Orders_0001", "raw_01")).toBe("o");
    expect(bucketOf("docs/2024/report.pdf", null)).toBe("r");
    expect(bucketOf("scale.raw_01.0042_x", "raw_01")).toBe("0-9");
    expect(bucketOf("scale.raw_01._tmp", "raw_01")).toBe("#");
  });
});

describe("skyline", () => {
  it("stacks short blocks into the gap beside a tall one instead of starting a new row", () => {
    const packed = skyline([{ w: 100, h: 200 }, { w: 100, h: 50 }, { w: 100, h: 50 }], 216);
    // The two short ones stack beside the tall one: the whole is as tall as the tall one.
    expect(packed.h).toBe(200);
    expect(packed.spots[1]!.x).toBe(packed.spots[2]!.x);
  });
});

describe("layoutOverview", () => {
  it("draws every node exactly once", () => {
    const nodes = [
      cluster("s:s2", "source", "s2", 40),
      cluster("g:s1/a", "schema", "s1", 300, "a"),
      asset("x1", "s1", "b"),
      asset("x2", "s1", "b"),
    ];
    const layout = layoutOverview(response(nodes, [], ["s:s1", "g:s1/b"]));
    expect(layout.items.map((c) => c.node.key).sort()).toEqual(nodes.map((n) => n.key).sort());
  });

  it("never overlaps two nodes", () => {
    const nodes: ExploreOverviewNodeDto[] = [];
    for (let i = 0; i < 500; i++) nodes.push(asset(`a${i}`, `s${i % 3}`, `sc${i % 7}`, `a${i}`, i % 2));
    for (let i = 0; i < 30; i++) nodes.push(cluster(`g:s9/c${i}`, "schema", "s9", (i + 1) * 37, `c${i}`, i % 3 ? 5 : 0));
    const edges = Array.from({ length: 300 }, (_, i) => edge(`a:a${i}`, `a:a${(i * 7 + 3) % 500}`));
    for (let i = 0; i < 20; i++) edges.push(edge(`g:s9/c${i}`, `g:s9/c${(i * 3 + 1) % 30}`, i + 1));
    const expanded = ["s:s0", "s:s1", "s:s2", "s:s9"];
    for (let s = 0; s < 3; s++) for (let c = 0; c < 7; c++) expanded.push(`g:s${s}/sc${c}`);
    expect(overlaps(layoutOverview(response(nodes, edges, expanded)))).toEqual([]);
  });

  it("lays a lineage chain out in the direction it flows", () => {
    const nodes = ["a", "b", "c", "d"].map((id) => linked(id, "s1", "x"));
    const edges = [edge("a:a", "a:b"), edge("a:b", "a:c"), edge("a:c", "a:d")];
    const layout = layoutOverview(response(nodes, edges, ["s:s1", "g:s1/x"]));
    const x = (id: string) => item(layout, `a:${id}`).x;
    expect(x("a")).toBeLessThan(x("b"));
    expect(x("b")).toBeLessThan(x("c"));
    expect(x("c")).toBeLessThan(x("d"));
  });

  it("sets closed schemas in columns the way data flows: raw, then stage, then mart", () => {
    const nodes = [
      cluster("g:w/mart", "schema", "w", 600, "mart", 600),
      cluster("g:w/raw", "schema", "w", 800, "raw", 300),
      cluster("g:w/stage", "schema", "w", 600, "stage", 600),
    ];
    const edges = [edge("g:w/raw", "g:w/stage", 300), edge("g:w/stage", "g:w/mart", 500)];
    const layout = layoutOverview(response(nodes, edges, ["s:w"]));
    expect(item(layout, "g:w/raw").x).toBeLessThan(item(layout, "g:w/stage").x);
    expect(item(layout, "g:w/stage").x).toBeLessThan(item(layout, "g:w/mart").x);
  });

  it("orders a column inside one flow by where its inputs sit", () => {
    // One flow: x feeds a and b; a feeds d, b feeds c. d should sit level with a, c with b.
    const keys = ["x", "a", "b", "c", "d"];
    const nodes = keys.map((k) => cluster(`g:w/${k}`, "schema", "w", 50, k, 50));
    const edges = [edge("g:w/x", "g:w/a"), edge("g:w/x", "g:w/b"), edge("g:w/a", "g:w/d"), edge("g:w/b", "g:w/c")];
    const layout = layoutOverview(response(nodes, edges, ["s:w"]));
    expect(cy(layout, "g:w/a")).toBeLessThan(cy(layout, "g:w/b"));
    expect(cy(layout, "g:w/d")).toBeLessThan(cy(layout, "g:w/c"));
  });

  it("sets what has no flow on its plate apart in a mosaic: one cell per name, its tiles inside", () => {
    const nodes = [
      linked("p", "s1", "x"),
      linked("q", "s1", "x"),
      ...[1, 2, 3, 4].map((i) => asset(`o${i}`, "s1", "x", `orders_000${i}`)),
      ...[1, 2, 3].map((i) => asset(`c${i}`, "s1", "x", `clicks_000${i}`)),
    ];
    const layout = layoutOverview(response(nodes, [edge("a:p", "a:q")], ["s:s1", "g:s1/x"]));
    const cell = (label: string) => layout.groups.find((g) => g.label === label && g.region === "g:s1/x")!;
    expect(cell("orders").total).toBe(4);
    expect(cell("clicks").total).toBe(3);
    for (const i of [1, 2, 3, 4]) expect(inside(item(layout, `a:o${i}`), cell("orders"))).toBe(true);
    for (const i of [1, 2, 3]) expect(inside(item(layout, `a:c${i}`), cell("clicks"))).toBe(true);
    expect(item(layout, "a:o1").shape).toBe("tile");
    expect(inside(item(layout, "a:p"), cell("orders"))).toBe(false);
    expect(overlaps(layout)).toEqual([]);
  });

  it("names a mosaic cell by the second word when nearly every name starts with the same one", () => {
    const names = ["stg_orders_1", "stg_orders_2", "stg_orders_3", "stg_clicks_1", "stg_clicks_2", "stg_clicks_3"];
    const nodes = names.map((n) => asset(n, "s1", "x", n));
    const layout = layoutOverview(response(nodes, [], ["s:s1", "g:s1/x"]));
    expect(layout.groups.map((g) => g.label).sort()).toEqual(["clicks", "orders"]);
  });

  it("gives an asset in a flow a chip wide enough for its name, and joins chips side to side", () => {
    const nodes = [linked("p", "s1", "x"), linked("q", "s1", "x")];
    const layout = layoutOverview(response(nodes, [edge("a:p", "a:q")], ["s:s1", "g:s1/x"]));
    const p = item(layout, "a:p");
    expect(p.shape).toBe("chip");
    expect(p.w).toBe(CHIP_W);
    expect(item(layout, "a:q").x).toBeGreaterThanOrEqual(p.x + p.w + 24);
  });

  it("keeps each opened node's contents inside its plate", () => {
    const nodes = [asset("x1", "s1", "b"), asset("x2", "s1", "b"), cluster("g:s1/a", "schema", "s1", 50, "a")];
    const layout = layoutOverview(response(nodes, [], ["s:s1", "g:s1/b"]));
    const plate = layout.plates.find((r) => r.key === "g:s1/b")!;
    const outer = layout.plates.find((r) => r.key === "s:s1")!;
    for (const c of layout.items.filter((c) => c.node.kind === "asset")) expect(inside(c, plate)).toBe(true);
    expect(inside(plate, outer)).toBe(true);
  });

  it("puts an asset of an opened bucket inside that bucket's plate", () => {
    const nodes = [asset("o1", "s1", "big", "db.big.orders"), cluster("b:s1/big/p", "bucket", "s1", 900, "big")];
    const layout = layoutOverview(response(nodes, [], ["s:s1", "g:s1/big", "b:s1/big/o"]));
    expect(layout.plates.map((r) => r.key)).toEqual(expect.arrayContaining(["b:s1/big/o"]));
    expect(item(layout, "a:o1").region).toBe("b:s1/big/o");
  });

  it("fills a mosaic of closed groups with no flow by size: area for area", () => {
    const nodes = [400, 800, 1600, 3200].map((n, i) => cluster(`g:w/s${i}`, "schema", "w", n, `s${i}`));
    const layout = layoutOverview(response(nodes, [], ["s:w"]));
    const area = (key: string) => item(layout, key).w * item(layout, key).h;
    expect(item(layout, "g:w/s0").shape).toBe("flat");
    expect(area("g:w/s3") / area("g:w/s1")).toBeGreaterThan(3);
    expect(area("g:w/s3") / area("g:w/s1")).toBeLessThan(5.5);
    expect(overlaps(layout)).toEqual([]);
  });

  it("sizes a closed group in a flow by how much it holds", () => {
    const nodes = [cluster("g:w/a", "schema", "w", 100, "a", 100), cluster("g:w/b", "schema", "w", 10_000, "b", 10_000)];
    const layout = layoutOverview(response(nodes, [edge("g:w/a", "g:w/b", 50)], ["s:w"]));
    const area = (key: string) => item(layout, key).w * item(layout, key).h;
    expect(item(layout, "g:w/a").shape).toBe("card");
    expect(area("g:w/b")).toBeGreaterThan(area("g:w/a") * 4);
  });

  it("sets a big opened source and a small one side by side, not stacked", () => {
    const nodes: ExploreOverviewNodeDto[] = [];
    for (let i = 0; i < 14; i++) nodes.push(cluster(`g:s1/raw${i}`, "schema", "s1", i < 10 ? 800 : 600, `raw${i}`));
    for (let i = 0; i < 4; i++) nodes.push(cluster(`g:s2/c${i}`, "schema", "s2", 450, `c${i}`));
    const layout = layoutOverview(response(nodes, [], ["s:s1", "s:s2"]));
    expect(layout.width / layout.height).toBeGreaterThan(1.1);
  });

  it("lifts lineage between two opened plates into one ribbon between them; links inside a plate stay links", () => {
    const nodes = [linked("s1", "w", "stage"), linked("s2", "w", "stage"), linked("m1", "w", "mart"), linked("m2", "w", "mart")];
    const edges = [edge("a:s1", "a:m1"), edge("a:s2", "a:m1"), edge("a:s2", "a:m2"), edge("a:m1", "a:m2")];
    const layout = layoutOverview(response(nodes, edges, ["s:w", "g:w/stage", "g:w/mart"]));
    expect(layout.ribbons).toEqual([expect.objectContaining({ fromKey: "g:w/stage", toKey: "g:w/mart", count: 3, region: "s:w" })]);
    expect(layout.ribbons[0]!.touches.has("a:s2")).toBe(true);
    expect(layout.links.map((l) => `${l.from.node.key}>${l.to.node.key}`)).toEqual(["a:m1>a:m2"]);
    expect(layout.edgesOf.get("a:m1")).toHaveLength(3);
  });

  it("stacks the ribbons leaving one block so their ends never overlap, wider for more links", () => {
    const nodes = ["a", "b", "c"].map((k) => cluster(`g:w/${k}`, "schema", "w", 400, k, 400));
    const layout = layoutOverview(response(nodes, [edge("g:w/a", "g:w/b", 40), edge("g:w/a", "g:w/c", 60)], ["s:w"]));
    const [r1, r2] = [...layout.ribbons].sort((p, q) => p.y0 - q.y0);
    expect(r1!.y0 + r1!.width / 2).toBeLessThanOrEqual(r2!.y0 - r2!.width / 2 + 0.001);
    const byCount = Object.fromEntries(layout.ribbons.map((r) => [r.count, r.width]));
    expect(byCount[60]).toBeGreaterThan(byCount[40]!);
  });

  it("breaks a cycle at its lighter link: the heavier way sets the columns", () => {
    const nodes = ["a", "b"].map((k) => cluster(`g:w/${k}`, "schema", "w", 600, k, 600));
    const layout = layoutOverview(response(nodes, [edge("g:w/b", "g:w/a", 10), edge("g:w/a", "g:w/b", 268)], ["s:w"]));
    expect(item(layout, "g:w/a").x).toBeLessThan(item(layout, "g:w/b").x);
  });

  it("runs a flow against the columns back between the near sides, not across", () => {
    const nodes = ["a", "b"].map((k) => cluster(`g:w/${k}`, "schema", "w", 600, k, 600));
    const layout = layoutOverview(response(nodes, [edge("g:w/a", "g:w/b", 268), edge("g:w/b", "g:w/a", 10)], ["s:w"]));
    const a = item(layout, "g:w/a");
    const b = item(layout, "g:w/b");
    const back = layout.ribbons.find((r) => r.fromKey === "g:w/b")!;
    expect(back.dir).toBe(-1);
    expect(back.x0).toBe(b.x);
    expect(back.x1).toBe(a.x + a.w);
    const forth = layout.ribbons.find((r) => r.fromKey === "g:w/a")!;
    expect(forth.dir).toBe(1);
    expect(forth.x0).toBe(a.x + a.w);
  });

  it("routes a flow that skips a column through a lane of its own, around the block in between", () => {
    const nodes = ["a", "b", "c"].map((k) => cluster(`g:w/${k}`, "schema", "w", 600, k, 600));
    const edges = [edge("g:w/a", "g:w/b", 500), edge("g:w/b", "g:w/c", 300), edge("g:w/a", "g:w/c", 400)];
    const layout = layoutOverview(response(nodes, edges, ["s:w"]));
    const b = item(layout, "g:w/b");
    const skip = layout.ribbons.find((r) => r.fromKey === "g:w/a" && r.toKey === "g:w/c")!;
    expect(skip.via.length).toBeGreaterThan(0);
    for (const p of skip.via) {
      const clear = p.y + skip.width / 2 <= b.y || p.y - skip.width / 2 >= b.y + b.h;
      expect(clear).toBe(true);
    }
    expect(overlaps(layout)).toEqual([]);
  });

  it("lays out 20,000 assets quickly", () => {
    const nodes: ExploreOverviewNodeDto[] = [];
    const expanded = ["s:s1"];
    for (let s = 0; s < 20; s++) expanded.push(`g:s1/sc${s}`);
    for (let i = 0; i < 20_000; i++) nodes.push(asset(`a${i}`, "s1", `sc${i % 20}`, `a${i}`, i < 8020 ? 1 : 0));
    const edges = Array.from({ length: 8000 }, (_, i) => edge(`a:a${i}`, `a:a${i + 20}`));
    const data = response(nodes, edges, expanded);
    // Best of three after a warm-up: the layout's cost, not a busy test machine's.
    // About 60 ms alone; the budget leaves room for a loaded runner and still
    // catches a quadratic step, which would take seconds here.
    let layout = layoutOverview(data);
    let best = Infinity;
    for (let run = 0; run < 3; run++) {
      const started = performance.now();
      layout = layoutOverview(data);
      best = Math.min(best, performance.now() - started);
    }
    expect(best).toBeLessThan(500);
    expect(layout.items).toHaveLength(20_000);
  });
});

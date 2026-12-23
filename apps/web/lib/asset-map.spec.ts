import ELK from "elkjs/lib/elk.bundled.js";
import type { ElkNode } from "elkjs/lib/elk-api";
import type { ExploreOverviewNodeDto } from "@workspace/api-client";
import { CARD_H, CARD_W, MORE_KEY, layoutMap, ownName, pathOf, placeOf, type MapLayout, type RunElk } from "./asset-map";

const elk = new ELK();
const run: RunElk = (graph) => elk.layout(graph as never) as unknown as Promise<ElkNode>;

const node = (key: string, outside = false): ExploreOverviewNodeDto => ({
  key,
  kind: outside ? "source" : "asset",
  label: key,
  sourceId: "s1",
  sourceName: "S1",
  schema: null,
  assetId: outside ? null : key,
  assetType: null,
  total: 1,
  connected: 0,
  findings: 0,
  upstream: 0,
  downstream: 0,
  outside,
});
const edge = (from: string, to: string, count = 1) => ({ from, to, count });

function expectNoOverlap(layout: MapLayout) {
  const cards = [...layout.at.entries()];
  for (const [i, [a, p]] of cards.entries()) {
    for (const [b, q] of cards.slice(i + 1)) {
      const apart = p.x + CARD_W <= q.x || q.x + CARD_W <= p.x || p.y + CARD_H <= q.y || q.y + CARD_H <= p.y;
      if (!apart) throw new Error(`${a} and ${b} overlap`);
    }
  }
}

describe("layoutMap", () => {
  it("runs lineage left to right, and puts what has none under it", async () => {
    const layout = await layoutMap(
      { nodes: ["a", "b", "c", "x", "y"].map((k) => node(k)), edges: [edge("a", "b"), edge("b", "c")], more: 7 },
      run,
    );
    const x = (k: string) => layout.at.get(k)!.x;
    expect(x("a") + CARD_W).toBeLessThan(x("b"));
    expect(x("b") + CARD_W).toBeLessThan(x("c"));
    expect(layout.gridTop).toBeGreaterThan(layout.at.get("a")!.y + CARD_H);
    for (const k of ["x", "y", MORE_KEY]) expect(layout.at.get(k)!.y).toBeGreaterThanOrEqual(layout.gridTop!);
    expectNoOverlap(layout);
  });

  it("puts places outside at the edge their links run to", async () => {
    const layout = await layoutMap(
      {
        nodes: [node("a"), node("b"), node("s:in", true), node("s:out", true), node("s:both", true)],
        edges: [
          edge("a", "b"),
          edge("s:in", "b", 3),
          edge("a", "s:out", 2),
          edge("s:both", "a", 5),
          edge("b", "s:both", 1),
        ],
        more: 0,
      },
      run,
    );
    const xs = ["a", "b"].map((k) => layout.at.get(k)!.x);
    expect(layout.at.get("s:in")!.x).toBeLessThan(Math.min(...xs));
    expect(layout.at.get("s:both")!.x).toBeLessThan(Math.min(...xs));
    expect(layout.at.get("s:out")!.x).toBeGreaterThan(Math.min(...xs));
    expect(layout.at.size).toBe(5);
    expect(layout.edges).toHaveLength(5);
    expect(layout.edges.find((e) => e.from === "s:in")!.label).not.toBeNull();
    expect(layout.edges.find((e) => e.from === "a" && e.to === "b")!.label).toBeNull();
    expectNoOverlap(layout);
  });

  it("lays out a full level of tangled lineage without overlaps", async () => {
    const keys = Array.from({ length: 40 }, (_, i) => `t${i}`);
    const edges = keys.flatMap((k, i) => [1, 3, 7].map((d) => edge(k, keys[(i + d) % 40]!)));
    const layout = await layoutMap({ nodes: keys.map((k) => node(k)), edges, more: 560 }, run);
    expect(layout.at.size).toBe(41);
    expect(layout.edges).toHaveLength(120);
    expectNoOverlap(layout);
    // Half a second alone; the app gives it five in its worker, then draws it plainly.
  }, 30_000);

  it("puts cards with the same links in one frame, with one line for all of them", async () => {
    const keys = Array.from({ length: 40 }, (_, i) => `t${i}`);
    const layout = await layoutMap(
      { nodes: [node("hub"), ...keys.map((k) => node(k))], edges: keys.map((k) => edge("hub", k, 2)), more: 0 },
      run,
    );
    expect(layout.frames).toHaveLength(1);
    const [frame] = layout.frames;
    expect(frame).toMatchObject({ kind: "same" });
    expect(frame!.keys).toHaveLength(40);
    expect(layout.edges).toHaveLength(1);
    expect(layout.edges[0]).toMatchObject({ from: "hub", to: frame!.id, count: 80 });
    expect(layout.edges[0]!.links).toHaveLength(40);
    for (const key of keys) {
      const p = layout.at.get(key)!;
      expect(p.x).toBeGreaterThan(frame!.x);
      expect(p.x + CARD_W).toBeLessThan(frame!.x + frame!.width);
      expect(p.y + CARD_H).toBeLessThan(frame!.y + frame!.height);
    }
    expect(layout.height).toBeLessThan(1300);
    expectNoOverlap(layout);
  });

  it("frames what is linked only outside together, whichever places those are", async () => {
    const places = ["s:1", "s:2"];
    const keys = ["a", "b", "c", "d"];
    const layout = await layoutMap(
      {
        nodes: [...places.map((k) => node(k, true)), ...keys.map((k) => node(k))],
        edges: [edge("s:1", "a"), edge("s:1", "b"), edge("s:2", "b"), edge("s:2", "c"), edge("s:2", "d")],
        more: 0,
      },
      run,
    );
    expect(layout.frames).toMatchObject([{ kind: "outside", keys }]);
    expect(layout.edges.map((e) => e.count).sort()).toEqual([2, 3]);
  });

  it("deals a long column of cards that differ into several", async () => {
    const keys = Array.from({ length: 20 }, (_, i) => `t${i}`);
    const layout = await layoutMap(
      {
        nodes: [node("hub"), ...keys.flatMap((k) => [node(k), node(`${k}-out`)])],
        edges: keys.flatMap((k) => [edge("hub", k), edge(k, `${k}-out`)]),
        more: 0,
      },
      run,
    );
    expect(layout.frames).toHaveLength(0);
    expect(layout.height).toBeLessThan(1600);
    expect(layout.at.size).toBe(41);
    expectNoOverlap(layout);
  });

  it("still draws every card and link when the engine is unavailable", async () => {
    const layout = await layoutMap(
      { nodes: ["a", "b", "x"].map((k) => node(k)), edges: [edge("a", "b", 2)], more: 0 },
      () => Promise.resolve(null),
    );
    expect(layout.at.size).toBe(3);
    expect(layout.edges[0]!.points).toHaveLength(2);
    expectNoOverlap(layout);
  });

  it("is empty for an empty level", async () => {
    expect(await layoutMap({ nodes: [], edges: [], more: 0 }, run)).toMatchObject({ width: 0, height: 0, gridTop: null });
  });
});

describe("pathOf", () => {
  const edges = [edge("a", "b"), edge("b", "c"), edge("z", "b"), edge("a", "sibling")];

  it("takes what is upstream and downstream, not what shares a neighbour", () => {
    expect([...pathOf("b", edges)].sort()).toEqual(["a", "b", "c", "z"]);
    expect([...pathOf("c", edges)].sort()).toEqual(["a", "b", "c", "z"]);
    expect([...pathOf("sibling", edges)].sort()).toEqual(["a", "sibling"]);
  });

  it("ends on a cycle", () => {
    expect([...pathOf("a", [edge("a", "b"), edge("b", "a")])].sort()).toEqual(["a", "b"]);
  });
});

describe("ownName", () => {
  it("drops the schema of a table and the folder of a file", () => {
    expect(ownName("db.marts.orders", "marts")).toBe("orders");
    expect(ownName("2024/q1/report.pdf", null)).toBe("report.pdf");
    expect(ownName("folder/", null)).toBe("folder/");
  });
});

describe("placeOf", () => {
  it("reads a place back, a schema with slashes and no schema included", () => {
    expect(placeOf(null)).toEqual({});
    expect(placeOf("s:1")).toEqual({ sourceId: "1" });
    expect(placeOf("g:1/raw/01")).toEqual({ sourceId: "1", schema: "raw/01" });
    expect(placeOf("g:1/")).toEqual({ sourceId: "1", schema: null });
  });
});

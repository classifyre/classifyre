import type { GraphEdgeDto, GraphNodeDto } from "@workspace/api-client";
import { toUpstream, upstreamLayout } from "./upstream-lineage";

const node = (id: string, type = "asset") =>
  ({ id, type, label: id, depth: 1 }) as GraphNodeDto;
const edge = (fromId: string, toId: string, relationClass = "FLOW") =>
  ({ id: `${fromId}-${toId}`, fromId, toId, relationClass }) as GraphEdgeDto;

describe("upstreamLayout", () => {
  const graph = toUpstream(
    ["port", "orders", "customers", "raw", "twin"].map((id) => node(id)),
    [
      edge("orders", "port"),
      edge("customers", "port"),
      edge("raw", "orders"),
      edge("twin", "port", "IDENTITY"),
    ],
  );

  it("draws the whole path, one step back per column", () => {
    const { cards, edges } = upstreamLayout(
      graph,
      [{ assetId: "port", y: 100 }],
      0,
      new Set(["port"]),
    );
    const x = Object.fromEntries(cards.map((c) => [c.node.id, c.x]));
    expect(Object.keys(x).sort()).toEqual(["customers", "orders", "raw"]);
    expect(x.orders).toBe(x.customers);
    expect(x.orders!).toBeLessThan(0);
    expect(x.raw!).toBeLessThan(x.orders!);
    expect(edges.map((e) => e.id).sort()).toEqual([
      "customers-port",
      "orders-port",
      "raw-orders",
    ]);
  });

  it("draws no table twice and leaves links between placed tables alone", () => {
    const { cards, edges } = upstreamLayout(
      graph,
      [{ assetId: "port", y: 0 }],
      0,
      new Set(["port", "orders"]),
    );
    expect(cards.map((c) => c.node.id).sort()).toEqual(["customers", "raw"]);
    expect(edges.map((e) => e.id).sort()).toEqual([
      "customers-port",
      "raw-orders",
    ]);
  });

  it("ends on data that flows in a circle", () => {
    const circle = toUpstream(
      [node("port"), node("a"), node("b")],
      [edge("a", "port"), edge("b", "a"), edge("a", "b")],
    );
    expect(
      upstreamLayout(circle, [{ assetId: "port", y: 0 }], 0, new Set(["port"]))
        .cards,
    ).toHaveLength(2);
  });
});

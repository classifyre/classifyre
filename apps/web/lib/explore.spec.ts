import type { ExploreColumnsResponseDto, ExploreEdgeDto, ExploreNeighbourhoodResponseDto } from "@workspace/api-client";
import { cardColumns, columnPath, linkedColumns } from "@workspace/case-board/explore/column-paths";
import { layoutExplore, visibleGraph } from "@workspace/case-board/explore/layout";
import type { ExploreGraph, ExploreKind } from "@workspace/case-board/explore/model";
import {
  columnAssetIds,
  constantOf,
  EMPTY_VIEW,
  indirectOf,
  toColumnLinks,
  withColumns,
  exploreViewQuery,
  kindsOf,
  linkReason,
  pickView,
  rankSuggestions,
  readExploreView,
  sameNeighbours,
  sharedValues,
  toExploreGraph,
  VIEW_KINDS,
  viewCount,
} from "./explore";

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key}(${Object.values(values).join("|")})` : key;

const edge = (over: Partial<ExploreEdgeDto>): ExploreEdgeDto =>
  ({
    id: "e",
    fromType: "asset",
    fromId: "s",
    toType: "asset",
    toId: "b",
    kind: "links",
    relationType: "REFERENCES",
    relationClass: "REFERENCE",
    confidence: null,
    origin: "INFERRED",
    sharedByLabel: null,
    note: null,
    passage: null,
    ...over,
  }) as ExploreEdgeDto;

const node = (id: string, side: string, kinds: string[], depth = 1) => ({
  id,
  type: "asset",
  label: `${id}.txt`,
  assetType: "file",
  sourceType: "LOCAL_FOLDER",
  sourceName: "Shared drive",
  sourceId: "drive",
  foreign: false,
  depth,
  side,
  kinds,
  caseIds: [] as string[],
  inquiryIds: [] as string[],
});

describe("explore view in the address bar", () => {
  it("reads defaults from an empty address and writes nothing back", () => {
    const view = readExploreView(new URLSearchParams(""));
    expect(view).toMatchObject({ seeds: [], view: null, kinds: null, depth: 2, direction: "both", scope: "all", q: "", saved: null });
    expect(exploreViewQuery(view)).toBe("");
  });

  it("round-trips seeds, the view, the trace and the search", () => {
    const query = exploreViewQuery({
      seeds: ["a", "b"],
      view: "lineage",
      kinds: null,
      depth: 6,
      direction: "up",
      scope: "external",
      q: " water ",
      saved: null,
      columns: "auto",
    });
    expect(query).toBe("seeds=a%2Cb&view=lineage&depth=6&direction=up&scope=external&q=water");
    expect(readExploreView(new URLSearchParams(query))).toMatchObject({
      seeds: ["a", "b"],
      view: "lineage",
      depth: 6,
      direction: "up",
      scope: "external",
      q: "water",
    });
  });

  it("carries the saved view it is", () => {
    const view = readExploreView(new URLSearchParams("seeds=a&saved=v1"));
    expect(view.saved).toBe("v1");
    expect(exploreViewQuery(view)).toBe("seeds=a&saved=v1");
  });

  it("keeps kinds chosen by hand over the view's", () => {
    const view = readExploreView(new URLSearchParams("view=lineage&kinds=alike,lineage"));
    expect(kindsOf(view)).toEqual(["lineage", "alike"]);
    expect(kindsOf({ ...view, kinds: null })).toEqual(VIEW_KINDS.lineage);
  });

  it("drops unknown kinds, views and depths, and caps the seeds", () => {
    const many = Array.from({ length: 14 }, (_, i) => `a${i}`).join(",");
    const view = readExploreView(new URLSearchParams(`seeds=${many}&kinds=bogus&view=bogus&depth=9`));
    expect(view.seeds).toHaveLength(10);
    expect(view.kinds).toBeNull();
    expect(view.view).toBeNull();
    expect(view.depth).toBe(2);
  });
});

describe("the view Explore opens on", () => {
  it("prefers lineage, then sameness, then any link, then meaning", () => {
    expect(pickView({ lineage: 2, duplicates: 5 })).toBe("lineage");
    expect(pickView({ similar: 1, links: 3 })).toBe("duplicates");
    expect(pickView({ links: 3, alike: 8 })).toBe("connected");
    expect(pickView({ alike: 8 })).toBe("meaning");
    expect(pickView({})).toBe("meaning");
  });
});

describe("the reason on a link", () => {
  it("reads a lineage arrow in plain words", () => {
    expect(linkReason(edge({ kind: "lineage", relationType: "TRANSFORM" }), t)).toBe("derived");
    expect(linkReason(edge({ kind: "lineage", relationType: "VIEW" }), t)).toBe("view of");
  });

  it("names the values two assets share, most first", () => {
    expect(sharedValues({ email: 1, person: 2, iban_code: 0 })).toBe("person ×2, email ×1");
    expect(linkReason(edge({ kind: "similar", sharedByLabel: { person: 2 } }), t)).toBe(
      "explore.reason.shares(person ×2)",
    );
  });

  it("says exact duplicates are the same content", () => {
    expect(linkReason(edge({ kind: "duplicates", relationType: "identical_content" }), t)).toBe(
      "explore.reason.identical",
    );
  });

  it("names repeated text, and says when a reviewer confirmed it", () => {
    expect(linkReason(edge({ kind: "duplicates", relationType: "repeated_text", confidence: 0.973 }), t)).toBe(
      "explore.reason.repeatedText(97)",
    );
    expect(linkReason(edge({ kind: "duplicates", relationType: "repeated_text_confirmed" }), t)).toBe(
      "explore.reason.repeatedTextConfirmed",
    );
  });

  it("gives likeness as a percentage", () => {
    expect(linkReason(edge({ kind: "alike", confidence: 0.836 }), t)).toBe("explore.reason.alike(84)");
  });

  it("says what duplicate review decided before what the scorer says", () => {
    const shared = { kind: "similar" as const, relationType: "related", sharedByLabel: { person: 2 } };
    expect(linkReason(edge({ ...shared, review: "CONFIRMED" }), t)).toBe("explore.reason.confirmed");
    expect(linkReason(edge({ ...shared, review: "UNSURE" }), t)).toBe(
      "explore.reason.unsure(explore.reason.shares(person ×2))",
    );
    expect(linkReason(edge({ ...shared, review: null }), t)).toBe("explore.reason.shares(person ×2)");
  });

  it("shows what a person wrote on their own link", () => {
    expect(linkReason(edge({ origin: "MANUAL", relationType: "derived_from", note: "Copied by hand" }), t)).toBe(
      "Copied by hand",
    );
    expect(linkReason(edge({ origin: "MANUAL", relationType: "derived_from" }), t)).toBe("derived from");
  });
});

describe("from the API to the canvas", () => {
  const res = {
    seeds: ["s"],
    home: ["drive"],
    nodes: [
      node("s", "seed", [], 0),
      node("up1", "up", ["lineage"]),
      node("dup", "side", ["duplicates", "similar"]),
      node("near", "side", ["alike"]),
      node("m", "side", ["meaning"]),
    ],
    terms: [{ id: "damp", key: "damp", name: "Damp", kind: "CONCEPT" }],
    edges: [
      edge({ id: "l", fromId: "up1", toId: "s", kind: "lineage", relationType: "TRANSFORM" }),
      edge({ id: "d", toId: "dup", kind: "duplicates", relationType: "likely_duplicate", confidence: 0.9 }),
      edge({ id: "v", toId: "near", kind: "alike", confidence: 0.7 }),
      edge({ id: "t1", fromId: "s", toType: "term", toId: "damp", kind: "meaning" }),
      edge({ id: "t2", fromId: "m", toType: "term", toId: "damp", kind: "meaning" }),
    ],
    counts: {},
    alike: "ok",
    truncated: false,
    cases: [{ id: "c1", title: "Leak at 2C", status: "OPEN" }],
    inquiries: [],
  } as unknown as ExploreNeighbourhoodResponseDto;
  res.nodes[2]!.caseIds = ["c1"];

  it("carries the cases an asset is evidence in, by title", () => {
    const graph = toExploreGraph(res, t);
    expect(graph.assets.find((a) => a.id === "dup")?.cases).toEqual(["Leak at 2C"]);
    expect(graph.assets.find((a) => a.id === "s")?.cases).toEqual([]);
  });

  it("points term links at the term node", () => {
    const graph = toExploreGraph(res, t);
    expect(graph.links.find((l) => l.id === "t1")?.target).toBe("term:damp");
    expect(graph.links.find((l) => l.id === "l")?.directed).toBe(true);
  });

  it("leaves out what only a switched-off kind reaches", () => {
    const graph = toExploreGraph(res, t);
    const shown = visibleGraph(graph, new Set(["lineage"]));
    expect(shown.assets.map((a) => a.id).sort()).toEqual(["s", "up1"]);
    expect(shown.terms).toEqual([]);
  });

  it("hides an asset only a switched-off kind reached, even when another kind's line runs to it", () => {
    const graph = toExploreGraph(
      {
        ...res,
        // Lineage running from the seed to an asset only shared concepts reached.
        edges: [...res.edges, edge({ id: "across", fromId: "s", toId: "m", kind: "lineage" })],
      } as ExploreNeighbourhoodResponseDto,
      t,
    );
    const shown = visibleGraph(graph, new Set(["lineage"]));
    expect(shown.assets.map((a) => a.id).sort()).toEqual(["s", "up1"]);
    expect(shown.links.map((l) => l.id)).toEqual(["l"]);
  });

  it("lays lineage out left of the seed and lanes above and below", () => {
    const graph = toExploreGraph(res, t);
    const layout = layoutExplore(graph, new Set(["lineage", "duplicates", "meaning", "alike"]));
    const at = (id: string) => layout.positions.get(id)!;
    expect(at("up1").x).toBeLessThan(at("s").x);
    expect(at("dup").y).toBeLessThan(at("s").y);
    expect(at("term:damp").y).toBeGreaterThan(at("s").y);
    expect(at("m").y).toBeGreaterThan(at("term:damp").y);
    expect(layout.lanes.map((l) => l.lane)).toEqual(["duplicates", "terms", "meaning", "alike"]);
  });

  it("puts the same picture out for the same graph", () => {
    const graph = toExploreGraph(res, t);
    const kinds = new Set(["lineage", "duplicates", "alike"] as const);
    expect([...layoutExplore(graph, kinds).positions]).toEqual([...layoutExplore(graph, kinds).positions]);
  });

  it("ranks suggestions by how many kinds reach them, then by score", () => {
    const ranked = rankSuggestions(res, new Set(["duplicates", "similar", "alike", "lineage", "meaning"]));
    expect(ranked.map((s) => s.id)).toEqual(["dup", "near", "m", "up1"]);
    expect(ranked[0]?.best).toBe(0.9);
  });
});

describe("the guide's offers", () => {
  const res = (nodes: ReturnType<typeof node>[]) =>
    ({ seeds: ["s"], home: [], nodes, terms: [], edges: [], counts: {}, alike: "ok", truncated: false, cases: [], inquiries: [] }) as never;

  it("treats a view that draws the same neighbours as nothing new", () => {
    // Links alone: "Lineage" and "All connected" draw the same two.
    const links = res([node("s", "seed", [], 0), node("a", "side", ["links"]), node("b", "side", ["links"])]);
    expect(sameNeighbours("lineage", "connected", links)).toBe(true);
    expect(sameNeighbours("duplicates", "connected", links)).toBe(false);
  });

  it("offers lineage when it adds what links do not", () => {
    const mixed = res([node("s", "seed", [], 0), node("a", "up", ["lineage"]), node("d", "side", ["duplicates"])]);
    expect(sameNeighbours("lineage", "connected", mixed)).toBe(false);
  });
});

describe("a term the canvas is about", () => {
  const graph = {
    assets: [
      { id: "a", label: "a", side: "seed" as const, depth: 0, kinds: [] },
      { id: "b", label: "b", side: "seed" as const, depth: 0, kinds: [] },
      { id: "c", label: "c", side: "side" as const, depth: 1, kinds: ["meaning" as const] },
      { id: "d", label: "d", side: "up" as const, depth: 1, kinds: ["lineage" as const] },
    ],
    terms: [
      { id: "damp", name: "Damp", kind: "CONCEPT" },
      { id: "mould", name: "Mould", kind: "CONCEPT" },
    ],
    links: [
      { id: "1", source: "a", target: "term:damp", kind: "meaning" as const, label: "" },
      { id: "2", source: "b", target: "term:damp", kind: "meaning" as const, label: "" },
      { id: "3", source: "c", target: "term:damp", kind: "meaning" as const, label: "" },
      { id: "4", source: "a", target: "term:mould", kind: "meaning" as const, label: "" },
      { id: "5", source: "c", target: "term:mould", kind: "meaning" as const, label: "" },
      { id: "6", source: "d", target: "a", kind: "lineage" as const, label: "feeds" },
    ],
  };

  it("stays, with everything that carries it, when meaning is not shown", () => {
    const shown = visibleGraph({ ...graph, anchor: "damp" }, new Set(["lineage"]));
    expect(shown.terms.map((t) => t.id)).toEqual(["damp"]);
    expect(shown.assets.map((a) => a.id).sort()).toEqual(["a", "b", "c", "d"]);
    expect(shown.links.map((l) => l.id).sort()).toEqual(["1", "2", "3", "6"]);
  });

  it("is a term like any other without the anchor", () => {
    const shown = visibleGraph(graph, new Set(["lineage"]));
    expect(shown.terms).toEqual([]);
    expect(shown.assets.map((a) => a.id).sort()).toEqual(["a", "b", "d"]);
  });
});

describe("how many neighbours a view has", () => {
  const response = (nodes: ReturnType<typeof node>[], edges: ExploreEdgeDto[]) =>
    ({ nodes, edges, terms: [], seeds: [], counts: {} }) as unknown as ExploreNeighbourhoodResponseDto;

  it("counts a starting point another one is linked to", () => {
    // A small source: every asset is a starting point, so nothing is a "neighbour".
    const res = response(
      [node("a", "seed", ["links"], 0), node("b", "seed", ["links"], 0), node("c", "seed", [], 0)],
      [edge({ id: "e1", fromId: "a", toId: "b" })],
    );
    expect(viewCount("connected", res)).toBe(2);
    expect(viewCount("duplicates", res)).toBe(0);
  });

  it("still counts only the far end for a single starting point", () => {
    const res = response([node("s", "seed", [], 0), node("b", "side", ["links"])], [edge({ id: "e1", fromId: "s", toId: "b" })]);
    expect(viewCount("connected", res)).toBe(1);
  });
});

describe("column lineage", () => {
  // orders(id, total, customer_id) + customers(id, name) → large_orders(id, name, total) → vip(name, spend)
  const res: ExploreColumnsResponseDto = {
    assets: [
      {
        assetId: "orders",
        columns: [
          { name: "id", type: "integer", isPrimaryKey: true },
          { name: "total", type: "numeric" },
          { name: "customer_id", type: "integer" },
          { name: "placed_on", type: "date" },
        ],
      },
      { assetId: "large", columns: [{ name: "ID" }, { name: "name" }, { name: "total" }] },
      { assetId: "vip", columns: [{ name: "name" }, { name: "spend" }] },
    ],
    edges: [
      {
        id: "e1",
        fromId: "orders",
        fromType: "asset",
        fromLabel: "sales.orders",
        toId: "large",
        toLabel: "sales.large_orders",
        method: "SQL_PARSED",
        confidence: 0.8,
        sql: "SELECT …",
        mappings: [
          { downstream: "id", upstreams: ["id"], steps: [], type: "IDENTITY" },
          { downstream: "total", upstreams: ["total"], steps: [], type: "IDENTITY" },
          { downstream: null, upstreams: ["total", "customer_id"], steps: [], type: "INDIRECT" },
        ],
      },
      {
        id: "e2",
        fromId: "customers",
        fromType: "asset",
        fromLabel: "sales.customers",
        toId: "large",
        toLabel: "sales.large_orders",
        method: "SQL_PARSED",
        confidence: 0.8,
        mappings: [
          { downstream: "name", upstreams: ["name"], steps: [], type: "IDENTITY" },
          // 'gold' AS tier: set by the view itself.
          { downstream: "tier", upstreams: [], steps: ["UPPER"], type: "TRANSFORMED" },
          // COUNT(*) AS orders
          { downstream: "orders", upstreams: [], steps: [], type: "AGGREGATED" },
        ],
      },
      {
        id: "e3",
        fromId: "large",
        fromType: "asset",
        fromLabel: "sales.large_orders",
        toId: "vip",
        toLabel: "sales.vip",
        method: "SQL_PARSED",
        confidence: 0.8,
        mappings: [
          { downstream: "name", upstreams: ["name"], steps: [], type: "IDENTITY" },
          { downstream: "spend", upstreams: ["total"], steps: ["SUM"], type: "AGGREGATED" },
        ],
      },
    ],
    truncated: false,
  };
  const links = toColumnLinks(res);

  it("draws one line per upstream column, leaving indirect dependencies out", () => {
    expect(links.map((l) => `${l.source}.${l.sourceColumn}>${l.target}.${l.targetColumn}:${l.type}`)).toEqual([
      "orders.id>large.id:IDENTITY",
      "orders.total>large.total:IDENTITY",
      "customers.name>large.name:IDENTITY",
      "large.name>vip.name:IDENTITY",
      "large.total>vip.spend:AGGREGATED",
    ]);
    expect(indirectOf(res, "large")).toEqual([{ from: "sales.orders", columns: ["total", "customer_id"] }]);
  });

  it("says when the view sets a column itself", () => {
    expect(constantOf(res, "large", "TIER")).toEqual({ steps: ["UPPER"], aggregated: false });
    expect(constantOf(res, "large", "orders")).toEqual({ steps: [], aggregated: true });
    expect(constantOf(res, "large", "name")).toBeNull();
    expect(constantOf(res, "vip", "tier")).toBeNull();
  });

  it("walks a column's path both ways, case-folded, and stops at what is not on it", () => {
    const path = columnPath(links, "large", "TOTAL");
    expect(path.upstream.map((s) => [s.link.id, s.depth])).toEqual([["e1|total|total", 1]]);
    expect(path.downstream.map((s) => [s.link.id, s.depth])).toEqual([["e3|total|spend", 1]]);
    expect([...path.assets].sort()).toEqual(["large", "orders", "vip"]);
    // An upstream's other outputs are not on the path.
    expect(path.columns.has("large::name")).toBe(false);

    const far = columnPath(links, "vip", "spend");
    expect(far.upstream.map((s) => [s.link.id, s.depth])).toEqual([
      ["e3|total|spend", 1],
      ["e1|total|total", 2],
    ]);
  });

  it("survives a cycle", () => {
    const cyclic = [
      ...links,
      { ...links[0]!, id: "back", source: "large", sourceColumn: "id", target: "orders", targetColumn: "id" },
    ];
    const path = columnPath(cyclic, "orders", "id");
    expect(path.upstream.length + path.downstream.length).toBeGreaterThan(0);
    expect(path.links.size).toBe(2);
  });

  it("shows a card's lineage columns and keys, folding the rest until asked", () => {
    const graph = withColumns(
      { assets: [{ id: "orders", label: "sales.orders", side: "up", depth: 1, kinds: ["lineage"] }], terms: [], links: [] },
      res,
    );
    const orders = graph.assets[0]!;
    const linked = linkedColumns(links).get("orders");
    expect(cardColumns(orders, linked, false)).toMatchObject({
      shown: [{ name: "id" }, { name: "total" }],
      folded: 2,
    });
    expect(cardColumns(orders, linked, true).shown.map((c) => c.name)).toEqual(["id", "total", "customer_id", "placed_on"]);
    // A column a line names that the scan did not record still gets a row.
    expect(cardColumns({ columns: [] }, new Set(["x"]), false, ["X"]).shown.map((c) => c.name)).toEqual(["X"]);
  });

  it("asks for the lineage band's tables, the starting points first", () => {
    const graph: ExploreGraph = {
      assets: [
        { id: "far", label: "far", side: "up", depth: 2, kinds: ["lineage"] },
        { id: "near", label: "near", side: "down", depth: 1, kinds: ["lineage"] },
        { id: "dup", label: "dup", side: "side", depth: 1, kinds: ["duplicates"] },
        { id: "urn:x", label: "x", side: "up", depth: 1, kinds: ["lineage"], external: true },
        { id: "seed", label: "seed", side: "seed", depth: 0, kinds: [] },
      ],
      terms: [],
      links: [],
    };
    expect(columnAssetIds(graph)).toEqual(["seed", "near", "far"]);
  });

  it("keeps the columns mode in the address only when it is not the default", () => {
    expect(exploreViewQuery({ ...EMPTY_VIEW, columns: "auto" })).toBe("");
    expect(exploreViewQuery({ ...EMPTY_VIEW, columns: "only" })).toBe("cols=only");
    expect(readExploreView(new URLSearchParams("cols=off")).columns).toBe("off");
    expect(readExploreView(new URLSearchParams("cols=nonsense")).columns).toBe("auto");
  });

  it("stacks table cards by their heights and widens the lineage columns to fit them", () => {
    const graph: ExploreGraph = {
      assets: [
        { id: "large", label: "large", side: "seed", depth: 0, kinds: [] },
        { id: "orders", label: "orders", side: "up", depth: 1, kinds: ["lineage"] },
        { id: "customers", label: "customers", side: "up", depth: 1, kinds: ["lineage"] },
        { id: "vip", label: "vip", side: "down", depth: 1, kinds: ["lineage"] },
      ],
      terms: [],
      links: [
        { id: "a", source: "orders", target: "large", kind: "lineage", label: "", directed: true },
        { id: "b", source: "customers", target: "large", kind: "lineage", label: "", directed: true },
        { id: "c", source: "large", target: "vip", kind: "lineage", label: "", directed: true },
      ],
    };
    const heights: Record<string, number> = { large: 124, orders: 150, customers: 100, vip: 100 };
    const layout = layoutExplore(graph, new Set(["lineage"]), (id) => ({ width: 268, height: heights[id]! }));
    const at = (id: string) => layout.positions.get(id)!;
    // Upstream left, downstream right, far enough apart for two cards and the lines between.
    expect(at("orders").x + 268).toBeLessThan(at("large").x);
    expect(at("vip").x).toBeGreaterThan(at("large").x + 268);
    // Stacked without overlapping: one ends before the next starts.
    const [first, second] = [at("orders"), at("customers")].sort((p, q) => p.y - q.y);
    const firstHeight = first === at("orders") ? 150 : 100;
    expect(first!.y + firstHeight).toBeLessThan(second!.y);
    // Without sizes the bubbles' picture is unchanged.
    expect([...layoutExplore(graph, new Set(["lineage"])).positions]).toEqual([
      ...layoutExplore(graph, new Set(["lineage"]), () => null).positions,
    ]);
  });
});

describe("laying out starting points that feed each other", () => {
  // Every table a starting point (the Assets page's Explore): customers and
  // orders feed large, large feeds vip; raw sits upstream of orders.
  const graph: ExploreGraph = {
    assets: [
      { id: "large", label: "a large", side: "seed", depth: 0, kinds: [] },
      { id: "customers", label: "b customers", side: "seed", depth: 0, kinds: [] },
      { id: "orders", label: "c orders", side: "seed", depth: 0, kinds: [] },
      { id: "vip", label: "d vip", side: "seed", depth: 0, kinds: [] },
      { id: "raw", label: "raw", side: "up", depth: 1, kinds: ["lineage"] },
      { id: "copy", label: "copy", side: "side", depth: 1, kinds: ["duplicates"] },
    ],
    terms: [],
    links: [
      { id: "a", source: "orders", target: "large", kind: "lineage", label: "", directed: true },
      { id: "b", source: "customers", target: "large", kind: "lineage", label: "", directed: true },
      { id: "c", source: "large", target: "vip", kind: "lineage", label: "", directed: true },
      { id: "r", source: "raw", target: "orders", kind: "lineage", label: "", directed: true },
      { id: "d", source: "orders", target: "copy", kind: "duplicates", label: "", strength: 0.9 },
      // A foreign key: a reference, not a flow, so it does not set the columns.
      { id: "f", source: "orders", target: "customers", kind: "links", label: "references", directed: true },
    ],
  };
  const kinds = new Set<ExploreKind>(["lineage", "duplicates", "links"]);
  const centre = (layout: ReturnType<typeof layoutExplore>, id: string, width: number) =>
    layout.positions.get(id)!.x + width / 2;

  it.each([
    ["bubbles", undefined, 0],
    ["table cards", (id: string) => (id === "copy" ? null : { width: 268, height: id === "large" ? 124 : 100 }), 268],
  ] as const)("puts them in columns the way the data flows (%s)", (_name, sizeOf, width) => {
    const layout = layoutExplore(graph, kinds, sizeOf ?? undefined);
    const x = (id: string) => centre(layout, id, width);
    // raw → orders, customers → large → vip: one column each step, never a line through a node.
    expect(x("raw")).toBeLessThan(x("orders"));
    expect(x("orders")).toBe(x("customers"));
    expect(x("orders")).toBeLessThan(x("large"));
    expect(x("large")).toBeLessThan(x("vip"));
    // Each step one column: raw sits right before orders, not further out.
    expect(x("orders") - x("raw")).toBe(x("large") - x("orders"));
    // The two feeding large stack without overlapping.
    const top = (id: string) => layout.positions.get(id)!.y;
    const [first, second] = ["orders", "customers"].sort((p, q) => top(p) - top(q));
    expect(top(first!) + (width ? 100 : 60)).toBeLessThan(top(second!));
    // Sideways lanes are untouched: the duplicate still stands above.
    expect(top("copy")).toBeLessThan(Math.min(...["large", "orders", "customers", "vip"].map(top)));
  });

  it("keeps the row when nothing feeds anything", () => {
    const loose: ExploreGraph = { ...graph, links: [], assets: graph.assets.filter((a) => a.side === "seed") };
    const layout = layoutExplore(loose, kinds);
    const ys = new Set(["large", "customers", "orders", "vip"].map((id) => layout.positions.get(id)!.y));
    expect(ys.size).toBe(1);
  });

  it("lays out a loop without hanging", () => {
    const loop: ExploreGraph = {
      ...graph,
      links: [
        { id: "a", source: "orders", target: "large", kind: "lineage", label: "", directed: true },
        { id: "b", source: "large", target: "orders", kind: "lineage", label: "", directed: true },
      ],
    };
    const layout = layoutExplore(loop, kinds);
    for (const id of ["large", "customers", "orders", "vip"]) expect(layout.positions.has(id)).toBe(true);
  });
});

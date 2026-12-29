import type { CaseBoardResponseDto } from "@workspace/api-client";
import { TRACE_KINDS } from "@workspace/case-board/lib/kinds";
import { addSubject, deleteItems, removeSubject } from "./commands";
import { buildDomain, isAffectedLine } from "./domain";
import { drawnDirections, neighboursOf } from "./neighbours";
import { applyAll, type LocalContext } from "./ops";
import { projectEdges, projectNodes, type ProjectionView } from "./projection";
import { buildBoardSketch } from "./sketch";
import type { BoardState } from "./board-store";

const AT = "2026-12-01T10:00:00.000Z";
const ctx: LocalContext = { actor: "tester", previews: new Map(), now: AT };

const VIEW: ProjectionView = {
  lod: "full",
  readOnly: false,
  neighbourHops: 0,
  hiddenSuggestions: new Set(),
  showResolvedComments: false,
  showAllRows: new Set(),
  expandedUnattached: new Set(),
  kinds: new Set(TRACE_KINDS),
};

const boardItem = (id: string, kind: string, refId: string, x: number | null = 0) => ({
  id,
  kind,
  refId,
  x,
  y: x === null ? null : 0,
  width: null,
  height: null,
  z: 0,
  parentId: null,
  collapsed: false,
  style: null,
  content: null,
  updatedAt: AT,
});

const subject = (id: string, subjectType: string, state: string, signals: unknown[] = []) => ({
  id,
  subjectType,
  subjectId: `object-${id}`,
  name: `Object ${id}`,
  sourceType: null,
  missing: false,
  state,
  signals,
  createdAt: AT,
});

const response = (extra: Record<string, unknown> = {}): CaseBoardResponseDto =>
  ({
    items: [
      boardItem("SRC", "SUBJECT", "s1"),
      boardItem("PRODUCT", "SUBJECT", "s2", 400),
      boardItem("EV", "EVIDENCE", "ev1", 800),
    ],
    links: [],
    threads: [],
    supports: [],
    evidence: [{ id: "ev1", entityType: "asset", entityId: "asset-1", entity: { label: "orders" }, findings: [] }],
    graph: { nodes: [], edges: [], truncated: false },
    affected: [
      subject("s1", "source", "failing", [
        {
          id: "sig",
          kind: "scan_failed",
          severity: "HIGH",
          details: { failures: 4, reason: "timeout" },
          path: "/scans/1",
          firstSeenAt: AT,
          lastSeenAt: AT,
          recoveredAt: null,
        },
      ]),
      subject("s2", "data_product", "none"),
    ],
    affectedLines: [
      { sourceItemId: "SRC", targetItemId: "PRODUCT", kind: "feeds" },
      { sourceItemId: "SRC", targetItemId: "EV", kind: "holds" },
    ],
    ...extra,
  }) as unknown as CaseBoardResponseDto;

describe("what an incident affects, on its board", () => {
  it("draws each object as a card, with the lines between them and to the evidence", () => {
    const d = buildDomain(response());
    const nodes = projectNodes(d, VIEW);
    expect(nodes.filter((n) => n.type === "subject").map((n) => n.id)).toEqual(["SRC", "PRODUCT"]);
    expect(projectEdges(d, VIEW, nodes).map((e) => [e.source, e.target])).toEqual([
      ["SRC", "PRODUCT"],
      ["SRC", "EV"],
    ]);
    expect([...d.systemEdges.values()].every(isAffectedLine)).toBe(true);
    expect(d.affected.get("SRC")).toMatchObject({
      type: "source",
      id: "object-s1",
      state: "failing",
      signals: [{ kind: "scan_failed", details: { failures: 4, reason: "timeout" } }],
    });
  });

  it("opens a snapshot taken before incidents knew what they affect", () => {
    const d = buildDomain(response({ affected: undefined, affectedLines: undefined }));
    expect(d.affected.size).toBe(0);
    expect(projectEdges(d, VIEW, projectNodes(d, VIEW))).toEqual([]);
  });

  it("places a new object next to what it is connected to", () => {
    const d = buildDomain(response());
    expect(neighboursOf(d as unknown as BoardState, d.items.get("SRC")!).sort()).toEqual(["EV", "PRODUCT"]);
    expect(neighboursOf(d as unknown as BoardState, d.items.get("EV")!)).toEqual(["SRC"]);
  });

  it("knows which way its lines run, so a source stands left of what it feeds", () => {
    const d = buildDomain(response());
    expect([...drawnDirections(d as unknown as BoardState)].sort()).toEqual(["SRC|EV", "SRC|PRODUCT"]);
  });

  it("removes an object and puts it back where it was", () => {
    const d = buildDomain(response());
    const cmd = removeSubject(d.items.get("PRODUCT")!, d.affected.get("PRODUCT")!);
    const removed = applyAll(d, cmd.forward, ctx).domain;
    expect(removed.items.has("PRODUCT")).toBe(false);
    expect(projectEdges(removed, VIEW, projectNodes(removed, VIEW))).toHaveLength(1);
    const back = applyAll(removed, cmd.inverse, ctx).domain;
    expect(back.items.get("PRODUCT")).toMatchObject({ kind: "SUBJECT", x: 400, y: 0 });
    expect(back.affected.get("PRODUCT")?.name).toBe("Object s2");
  });

  it("shows an added object by its name until the server has answered", () => {
    const cmd = addSubject({ type: "workflow", id: "w1" }, { x: 10.4, y: 20 }, { label: "Nightly load" });
    const res = applyAll(buildDomain(response()), cmd.forward, {
      ...ctx,
      previews: new Map(Object.entries(cmd.previews ?? {})),
    });
    expect(res.exact).toBe(false);
    expect(res.domain.items.get(cmd.itemId)).toMatchObject({ kind: "SUBJECT", x: 10, y: 20, pending: true });
    expect(res.domain.affected.get(cmd.itemId)).toMatchObject({ type: "workflow", id: "w1", name: "Nightly load", state: "none" });
  });

  it("is never deleted like a note: it leaves the incident by its own operation", () => {
    const d = buildDomain(response());
    expect(deleteItems(d, [d.items.get("SRC")!]).forward).toEqual([]);
  });

  it("is drawn on the incident's card, marked while something is wrong", () => {
    const sketch = buildBoardSketch(buildDomain(response()));
    expect(sketch.nodes.filter((n) => n.t === "o")).toEqual([
      expect.objectContaining({ l: "Object s1", b: true }),
      expect.not.objectContaining({ b: true }),
    ]);
  });
});

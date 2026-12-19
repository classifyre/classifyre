import type { GraphEdgeDto, GraphNodeDto } from "@workspace/api-client";
import { SCHEMA_TABLE_WIDTH } from "@workspace/case-board/table/geometry";

export const UPSTREAM_CARD_HEIGHT = 52;
const CARD_GAP = 20;
const COLUMN_GAP = 100;

export interface UpstreamGraph {
  nodes: GraphNodeDto[];
  /** The way the data moves: from what is read to what reads it. */
  edges: Array<{ id: string; from: string; to: string }>;
}

export interface UpstreamRoot {
  assetId: string;
  y: number;
}

export const EMPTY_UPSTREAM: UpstreamGraph = { nodes: [], edges: [] };

/** Only data that moves is a path: links and look-alikes are not. */
export function toUpstream(
  nodes: readonly GraphNodeDto[],
  edges: readonly GraphEdgeDto[],
): UpstreamGraph {
  return {
    nodes: nodes.filter((node) => node.type !== "finding"),
    edges: edges
      .filter((edge) => edge.relationClass === "FLOW" && edge.fromId !== edge.toId)
      .map((edge) => ({ id: edge.id, from: edge.fromId, to: edge.toId })),
  };
}

export function mergeUpstream(graphs: readonly UpstreamGraph[]): UpstreamGraph {
  return {
    nodes: [
      ...new Map(graphs.flatMap((g) => g.nodes).map((n) => [n.id, n])).values(),
    ],
    edges: [
      ...new Map(
        graphs.flatMap((g) => g.edges).map((e) => [`${e.from}>${e.to}`, e]),
      ).values(),
    ],
  };
}

/** How many steps each node is away from the closest root. */
export function stepsUpstream(
  graph: UpstreamGraph,
  roots: readonly string[],
): Map<string, number> {
  const steps = new Map(roots.map((id) => [id, 0]));
  const queue = [...roots];
  for (let at = 0; at < queue.length; at += 1) {
    const id = queue[at]!;
    for (const edge of graph.edges) {
      if (edge.to !== id || steps.has(edge.from)) continue;
      steps.set(edge.from, steps.get(id)! + 1);
      queue.push(edge.from);
    }
  }
  return steps;
}

/**
 * What the roots were built from, in columns to the left of `left`: one step
 * back per column, each card near the ones that read it. Nothing that is
 * drawn already (`placed`) is drawn twice; lines run to it instead.
 */
export function upstreamLayout(
  graph: UpstreamGraph,
  roots: readonly UpstreamRoot[],
  left: number,
  placed: ReadonlySet<string>,
) {
  const steps = stepsUpstream(
    graph,
    roots.map((root) => root.assetId),
  );
  const at = new Map(roots.map((root) => [root.assetId, root.y]));
  const columns = new Map<number, GraphNodeDto[]>();
  for (const node of graph.nodes) {
    const step = steps.get(node.id);
    if (!step || placed.has(node.id)) continue;
    columns.set(step, [...(columns.get(step) ?? []), node]);
  }

  const cards: Array<{ node: GraphNodeDto; x: number; y: number }> = [];
  for (const [step, nodes] of [...columns].sort((a, b) => a[0] - b[0])) {
    const wanted = nodes.map((node) => {
      const readers = graph.edges
        .filter((edge) => edge.from === node.id)
        .flatMap((edge) => at.get(edge.to) ?? []);
      const y = readers.length
        ? readers.reduce((sum, one) => sum + one, 0) / readers.length
        : 0;
      return { node, y };
    });
    wanted.sort((a, b) => a.y - b.y || a.node.label.localeCompare(b.node.label));
    const pitch = UPSTREAM_CARD_HEIGHT + CARD_GAP;
    const middle = wanted.reduce((sum, one) => sum + one.y, 0) / wanted.length;
    let y = middle - ((wanted.length - 1) * pitch) / 2;
    for (const { node } of wanted) {
      const x = left - step * (SCHEMA_TABLE_WIDTH + COLUMN_GAP);
      cards.push({ node, x, y });
      at.set(node.id, y);
      y += pitch;
    }
  }

  const drawn = new Set(cards.map((card) => card.node.id));
  return {
    cards,
    // Between two placed tables the canvas has its own lines.
    edges: graph.edges.filter(
      (edge) =>
        (drawn.has(edge.from) || drawn.has(edge.to)) &&
        (drawn.has(edge.from) || placed.has(edge.from)) &&
        (drawn.has(edge.to) || placed.has(edge.to)),
    ),
  };
}

"use client";

import * as React from "react";
import {
  BaseEdge,
  Handle,
  MarkerType,
  Position,
  getBezierPath,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { ArrowUpRight, Package, Table2 } from "lucide-react";
import { api, type GraphNodeDto } from "@workspace/api-client";
import { SCHEMA_TABLE_WIDTH } from "@workspace/case-board/table/geometry";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import {
  EMPTY_UPSTREAM,
  UPSTREAM_CARD_HEIGHT,
  mergeUpstream,
  stepsUpstream,
  toUpstream,
  upstreamLayout,
  type UpstreamGraph,
  type UpstreamRoot,
} from "@/lib/upstream-lineage";

/**
 * What a Data Product was built from, drawn to the left of it: read only,
 * never part of the query. Shared by the design canvas and the product's own
 * overview.
 */

/** The API walks three steps at a time; a longer path is asked for again. */
const STEPS = 3;
const ROUNDS = 4;
const MAX_NODES = 60;

const UPSTREAM_PREFIX = "upstream:";
export const isUpstreamId = (id: string) => id.startsWith(UPSTREAM_PREFIX);
/** Where a lineage line meets a table card: at its name, not at a column. */
const IN = { left: "upstream-in", right: "upstream-in-right" };
const OUT = { left: "upstream-out-left", right: "upstream-out" };
const SIDES = [
  ["left", Position.Left],
  ["right", Position.Right],
] as const;
const HANDLE =
  "!pointer-events-none !size-1 !min-h-0 !min-w-0 !border-0 !bg-transparent !opacity-0";

export function UpstreamHandles() {
  return (
    <>
      {SIDES.map(([side, position]) => (
        <React.Fragment key={side}>
          <Handle
            type="target"
            id={IN[side]}
            position={position}
            isConnectable={false}
            className={HANDLE}
            style={{ top: 24 }}
          />
          <Handle
            type="source"
            id={OUT[side]}
            position={position}
            isConnectable={false}
            className={HANDLE}
            style={{ top: 24 }}
          />
        </React.Fragment>
      ))}
    </>
  );
}

async function pathTo(assetId: string): Promise<UpstreamGraph> {
  let graph = EMPTY_UPSTREAM;
  const asked = new Set<string>();
  let next = [assetId];
  for (let round = 0; round < ROUNDS && next.length > 0; round += 1) {
    const answers = await Promise.all(
      next.map((id) => {
        asked.add(id);
        return api.graph.graphControllerLineage({
          lineageGraphDto: { assetId: id, direction: "up", depth: STEPS },
        });
      }),
    );
    graph = mergeUpstream([
      graph,
      ...answers.map((a) => toUpstream(a.nodes ?? [], a.edges ?? [])),
    ]);
    if (graph.nodes.length >= MAX_NODES) break;
    const reached = stepsUpstream(graph, [assetId]);
    const read = new Set(graph.edges.map((edge) => edge.to));
    // Where this round stopped: the far end, not a table without a past.
    next = graph.nodes
      .filter(
        (node) =>
          node.type === "asset" &&
          reached.get(node.id) === STEPS * (round + 1) &&
          !read.has(node.id) &&
          !asked.has(node.id),
      )
      .map((node) => node.id);
  }
  return graph;
}

/** The paths into these Data Products, each read once. */
export function useUpstream(
  assetIds: readonly string[],
  enabled: boolean,
): UpstreamGraph {
  const [read, setRead] = React.useState<ReadonlyMap<string, UpstreamGraph>>(
    () => new Map(),
  );
  const asked = React.useRef(new Set<string>());
  const key = [...new Set(assetIds)].sort().join(",");
  React.useEffect(() => {
    if (!enabled || !key) return;
    for (const id of key.split(",")) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      pathTo(id)
        .then((graph) => setRead((all) => new Map(all).set(id, graph)))
        .catch(() => {
          // It explains the canvas; someone who may not see it keeps working.
        });
    }
  }, [enabled, key]);
  return React.useMemo(
    () =>
      enabled && key
        ? mergeUpstream(key.split(",").flatMap((id) => read.get(id) ?? []))
        : EMPTY_UPSTREAM,
    [enabled, key, read],
  );
}

type UpstreamFlowNode = Node<{ node: GraphNodeDto }, "upstream-asset">;

export function UpstreamAssetNode({ data }: NodeProps<UpstreamFlowNode>) {
  const { t } = useTranslation();
  const nsPath = useNsPath();
  const { node } = data;
  const isProduct = node.sourceType === "DATA_PRODUCT";
  const Icon = isProduct ? Package : Table2;
  return (
    <div
      className="flex items-center gap-2 rounded-[4px] border-2 border-dashed border-border bg-background px-2.5 text-muted-foreground"
      style={{ width: SCHEMA_TABLE_WIDTH, height: UPSTREAM_CARD_HEIGHT }}
      data-testid={`upstream-${node.id}`}
    >
      <UpstreamHandles />
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p
          className="truncate font-mono text-xs font-semibold text-foreground"
          title={node.label}
        >
          {node.label}
        </p>
        <p className="truncate text-[10px]">
          {isProduct
            ? t("visualSchema.upstream.product")
            : (node.sourceName ?? t("visualSchema.upstream.notScanned"))}
        </p>
      </div>
      {node.type === "asset" && (
        <a
          href={nsPath(`/assets/${node.id}`)}
          target="_blank"
          rel="noreferrer"
          className="nodrag nopan shrink-0 rounded-xs p-1 hover:bg-muted hover:text-foreground"
          aria-label={t("visualSchema.upstream.open", { name: node.label })}
          title={t("visualSchema.upstream.open", { name: node.label })}
          onClick={(event) => event.stopPropagation()}
        >
          <ArrowUpRight className="size-3.5" aria-hidden />
        </a>
      )}
    </div>
  );
}

export function UpstreamEdge(props: EdgeProps) {
  const [path] = getBezierPath(props);
  return (
    <BaseEdge
      id={props.id}
      path={path}
      markerEnd={props.markerEnd}
      style={{ stroke: "var(--cb-lineage)", strokeWidth: 1.5 }}
    />
  );
}

/** Nodes and lines to draw next to what is on the canvas already. */
export function upstreamFlow(
  graph: UpstreamGraph,
  roots: readonly UpstreamRoot[],
  left: number,
  /** The node id each drawn asset has on this canvas. */
  placed: ReadonlyMap<string, string>,
): { nodes: UpstreamFlowNode[]; edges: Edge[] } {
  const { cards, edges } = upstreamLayout(
    graph,
    roots,
    left,
    new Set(placed.keys()),
  );
  const nodeId = (assetId: string) =>
    placed.get(assetId) ?? `${UPSTREAM_PREFIX}${assetId}`;
  return {
    nodes: cards.map(({ node, x, y }) => ({
      id: nodeId(node.id),
      type: "upstream-asset",
      position: { x, y },
      width: SCHEMA_TABLE_WIDTH,
      height: UPSTREAM_CARD_HEIGHT,
      data: { node },
      draggable: false,
      selectable: false,
      connectable: false,
      deletable: false,
      focusable: false,
    })),
    edges: edges.map((edge) => ({
      id: `${UPSTREAM_PREFIX}${edge.id}`,
      type: "upstream",
      source: nodeId(edge.from),
      target: nodeId(edge.to),
      // A table on the canvas stands right of every card drawn here: what it
      // feeds lies to its left, and the line leaves on that side.
      sourceHandle: placed.has(edge.from) ? OUT.left : OUT.right,
      targetHandle: placed.has(edge.from) ? IN.right : IN.left,
      markerEnd: { type: MarkerType.ArrowClosed, color: "var(--cb-lineage)" },
      selectable: false,
      deletable: false,
      reconnectable: false,
      focusable: false,
      zIndex: 0,
    })),
  };
}

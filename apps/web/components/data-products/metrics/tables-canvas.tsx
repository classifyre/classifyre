"use client";

import { memo, useMemo } from "react";
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "@workspace/case-board/board.css";
import "@/components/visual-schema/visual-schema.css";
import { layeredLayout } from "@workspace/schemas/case-board";
import {
  SCHEMA_TABLE_WIDTH,
  TableCard,
  colHandleId,
  parseColHandleId,
  tableCardHeight,
} from "@workspace/case-board/table";
import { SchemaSuggestedEdge } from "@/components/visual-schema/edges/schema-suggested-edge";
import type { SchemaSuggestedFlowEdge } from "@/components/visual-schema/types";
import { useTranslation } from "@/hooks/use-translation";
import type { ColumnEnd } from "@/lib/metric-links";
import {
  EMPTY_TABLE,
  type SemanticPortDto,
  type Semantics,
  type SemanticsSuggestionsDto,
} from "@/lib/product-metrics";

type TableNode = Node<
  { table: SemanticPortDto; keys: readonly string[]; selected: boolean },
  "metric-table"
>;
type SuggestedLink = SemanticsSuggestionsDto["links"][number];

const TableNodeCard = memo(function TableNodeCard({
  data,
}: NodeProps<TableNode>) {
  const { table, keys, selected } = data;
  return (
    <TableCard
      title={table.name}
      fullName={table.sqlName}
      prefix={table.label}
      accentColor={keys.length ? "var(--cb-select)" : "var(--cb-amber)"}
      columns={table.columns.map((column) => ({
        ...column,
        isPrimaryKey: keys.includes(column.name),
      }))}
      connectable={() => true}
      selected={selected}
      fixedWidth
      testId={`metric-canvas-${table.name}`}
    />
  );
});

const NODE_TYPES = { "metric-table": TableNodeCard };
const EDGE_TYPES = { "schema-suggested": SchemaSuggestedEdge };

/**
 * The published tables, their keys and the links between them. Drawn with the
 * shared table card; there is no result, because nothing is built here.
 */
export function TablesCanvas({
  tables,
  semantics,
  suggested,
  selectedTable,
  selectedLink,
  onSelectTable,
  onSelectLink,
  onConnect,
  onUse,
  onDismiss,
}: {
  tables: readonly SemanticPortDto[];
  semantics: Semantics;
  suggested: readonly SuggestedLink[];
  selectedTable: string | null;
  selectedLink: string | null;
  onSelectTable: (id: string) => void;
  onSelectLink: (id: string) => void;
  onConnect: (from: ColumnEnd, to: ColumnEnd) => void;
  onUse: (link: SuggestedLink) => void;
  onDismiss: (link: SuggestedLink) => void;
}) {
  const { t } = useTranslation();
  // Placed once for a set of links: editing a key must not move the tables.
  const lines = [...semantics.links, ...suggested]
    .map((link) => `${link.from}>${link.to}`)
    .join();
  const places = useMemo(
    () =>
      layeredLayout(
        tables.map((table) => ({
          id: table.id,
          width: SCHEMA_TABLE_WIDTH,
          height: tableCardHeight(table.columns.length),
        })),
        lines
          .split(",")
          .filter(Boolean)
          .map((line, index) => {
            const [source = "", target = ""] = line.split(">");
            return { id: String(index), source, target };
          }),
        { x: 40, y: 40 },
      ),
    [tables, lines],
  );

  const nodes = tables.map((table): TableNode => ({
    id: table.id,
    type: "metric-table",
    position: places.get(table.id) ?? { x: 0, y: 0 },
    data: {
      table,
      keys: (semantics.tables[table.id] ?? EMPTY_TABLE).key,
      selected: table.id === selectedTable,
    },
  }));
  const known = new Set(tables.map((table) => table.id));
  /** Leaves and arrives on the sides that face each other. */
  const sides = (from: string, to: string): ["l" | "r", "l" | "r"] =>
    (places.get(from)?.x ?? 0) <= (places.get(to)?.x ?? 0)
      ? ["r", "l"]
      : ["l", "r"];

  const edges: Edge[] = [
    ...semantics.links
      .filter((link) => known.has(link.from) && known.has(link.to))
      .flatMap((link) => {
        const [out, into] = sides(link.from, link.to);
        return link.toColumns
          .map((column, index) => ({
            to: column,
            from: link.fromColumns[index],
          }))
          .filter((pair) => pair.from && pair.to)
          .map((pair, index) => ({
            id: `${link.id}:${index}`,
            type: "smoothstep",
            source: link.from,
            target: link.to,
            sourceHandle: colHandleId(out, pair.from!),
            targetHandle: colHandleId(into, pair.to),
            style: {
              stroke:
                link.id === selectedLink
                  ? "var(--cb-select)"
                  : "var(--foreground)",
              strokeWidth: link.id === selectedLink ? 3 : 1.75,
            },
            interactionWidth: 18,
          }));
      }),
    ...suggested
      .filter((link) => known.has(link.from) && known.has(link.to))
      .map((link, index): SchemaSuggestedFlowEdge => {
        const [out, into] = sides(link.from, link.to);
        const [from = "", to = ""] = [link.fromColumns[0], link.toColumns[0]];
        return {
          id: `suggested:${index}`,
          type: "schema-suggested",
          source: link.from,
          target: link.to,
          sourceHandle: colHandleId(out, from),
          targetHandle: colHandleId(into, to),
          data: {
            link: {
              left: { tableId: link.from, column: from },
              right: { tableId: link.to, column: to },
              cardinality: "N-1",
              origin: "inferred",
            },
            onAccept: () => onUse(link),
            onDismiss: () => onDismiss(link),
          },
        };
      }),
  ];

  return (
    <div
      className="visual-schema h-full min-h-0"
      role="group"
      aria-label={t("dataProducts.metrics.tablesView.canvas")}
      data-testid="metric-tables-canvas"
    >
      <ReactFlowProvider>
        <ReactFlow
          key={tables.map((table) => table.id).join("|")}
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          connectionMode={ConnectionMode.Loose}
          onNodeClick={(_event, node) => onSelectTable(node.id)}
          onEdgeClick={(_event, edge) => {
            if (edge.type === "smoothstep") {
              onSelectLink(edge.id.slice(0, edge.id.lastIndexOf(":")));
            }
          }}
          onConnect={({ source, sourceHandle, target, targetHandle }) => {
            const from = parseColHandleId(sourceHandle);
            const to = parseColHandleId(targetHandle);
            if (from && to) {
              onConnect(
                { table: source, column: from },
                { table: target, column: to },
              );
            }
          }}
          nodesDraggable={false}
          minZoom={0.3}
          maxZoom={1.5}
          fitView
          fitViewOptions={{ padding: 0.12, maxZoom: 1 }}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1} />
          <Controls showInteractive={false} position="bottom-right" />
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  );
}

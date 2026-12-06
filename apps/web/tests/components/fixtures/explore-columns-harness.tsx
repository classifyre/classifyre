import "@xyflow/react/dist/base.css";
import "@workspace/case-board/board.css";
import * as React from "react";
import {
  ExploreCanvas,
  type ExploreGraph,
  type ExploreKind,
  type ExploreSelection,
} from "@workspace/case-board/explore";

/**
 * orders(id, total, customer_id, placed_on) and customers(id, name) feed the
 * view large_orders(id, name, total), which feeds vip(name, spend); a
 * duplicate of orders sits sideways as a bubble.
 */
const GRAPH: ExploreGraph = {
  assets: [
    {
      id: "large",
      label: "sales.large_orders",
      side: "seed",
      depth: 0,
      kinds: [],
      columns: [{ name: "id", isPrimaryKey: true }, { name: "name" }, { name: "total", type: "numeric" }],
    },
    {
      id: "orders",
      label: "sales.orders",
      side: "up",
      depth: 1,
      kinds: ["lineage"],
      columns: [
        { name: "id", type: "integer", isPrimaryKey: true },
        { name: "total", type: "numeric" },
        { name: "customer_id", type: "integer" },
        { name: "placed_on", type: "date" },
      ],
    },
    {
      id: "customers",
      label: "sales.customers",
      side: "up",
      depth: 1,
      kinds: ["lineage"],
      columns: [{ name: "id", isPrimaryKey: true }, { name: "name", type: "text" }],
    },
    {
      id: "vip",
      label: "sales.vip",
      side: "down",
      depth: 1,
      kinds: ["lineage"],
      columns: [{ name: "name" }, { name: "spend", type: "numeric" }],
    },
    { id: "copy", label: "orders_copy.csv", side: "side", depth: 1, kinds: ["duplicates"], assetType: "csv" },
  ],
  terms: [],
  links: [
    { id: "e1", source: "orders", target: "large", kind: "lineage", label: "view of", directed: true },
    { id: "e2", source: "customers", target: "large", kind: "lineage", label: "view of", directed: true },
    { id: "e3", source: "large", target: "vip", kind: "lineage", label: "view of", directed: true },
    { id: "d1", source: "orders", target: "copy", kind: "duplicates", label: "likely the same", strength: 0.9 },
  ],
  columnLinks: [
    { id: "e1|id|id", edgeId: "e1", source: "orders", sourceColumn: "id", target: "large", targetColumn: "id", type: "IDENTITY", steps: [] },
    { id: "e1|total|total", edgeId: "e1", source: "orders", sourceColumn: "total", target: "large", targetColumn: "total", type: "IDENTITY", steps: [] },
    { id: "e2|name|name", edgeId: "e2", source: "customers", sourceColumn: "name", target: "large", targetColumn: "name", type: "IDENTITY", steps: [] },
    { id: "e3|name|name", edgeId: "e3", source: "large", sourceColumn: "name", target: "vip", targetColumn: "name", type: "IDENTITY", steps: [] },
    {
      id: "e3|total|spend",
      edgeId: "e3",
      source: "large",
      sourceColumn: "total",
      target: "vip",
      targetColumn: "spend",
      type: "AGGREGATED",
      steps: ["SUM"],
      method: "SQL_PARSED",
      confidence: 0.8,
    },
    // Feeds a table that is not on the canvas: marks the column instead of drawing a line.
    { id: "x|spend|score", edgeId: "x", source: "vip", sourceColumn: "spend", target: "elsewhere", targetColumn: "score", type: "TRANSFORMED", steps: [] },
  ],
};

const KINDS: ReadonlySet<ExploreKind> = new Set<ExploreKind>(["lineage", "links", "duplicates", "similar"]);

export function ExploreColumnsHarness() {
  const [selection, setSelection] = React.useState<ExploreSelection | null>(null);
  const [columns, setColumns] = React.useState(true);
  const [only, setOnly] = React.useState(false);
  const [isolate, setIsolate] = React.useState(false);
  return (
    <div style={{ width: 1400, height: 820, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" data-testid="h-columns" onClick={() => setColumns((v) => !v)}>
          columns {String(columns)}
        </button>
        <button type="button" data-testid="h-only" onClick={() => setOnly((v) => !v)}>
          only {String(only)}
        </button>
        <button type="button" data-testid="h-isolate" onClick={() => setIsolate((v) => !v)}>
          isolate {String(isolate)}
        </button>
        <span data-testid="h-selection">{selection ? JSON.stringify(selection) : "none"}</span>
      </div>
      <ExploreCanvas
        graph={GRAPH}
        kinds={KINDS}
        selection={selection}
        onSelect={setSelection}
        fitKey={`${columns}|${only}|${isolate}`}
        columns={columns}
        columnsOnly={only}
        isolate={isolate}
        className="flex-1"
        style={{ flex: 1 }}
      />
    </div>
  );
}

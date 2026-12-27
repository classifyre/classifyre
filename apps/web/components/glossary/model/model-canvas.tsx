"use client";

import * as React from "react";
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewportStore,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "@workspace/case-board/board.css";
import "@/components/visual-schema/visual-schema.css";
import { layeredLayout } from "@workspace/schemas/case-board";
import {
  LOD_ZOOM_THRESHOLD,
  SCHEMA_TABLE_WIDTH,
  TableCard,
  TableCardFooter,
  colHandleId,
  parseColHandleId,
  tableCardHeight,
} from "@workspace/case-board/table";
import { ToneBadge } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import {
  modelLines,
  type ModelLine,
  type ModelObjectDto,
} from "@/lib/glossary-model";
import { useBaseTypeName } from "./model-words";

/** Rows a box shows; the rest is counted under them and listed beside it. */
const SHOWN_PROPERTIES = 12;
const NO_SCHEME_COLOR = "var(--cb-violet)";
/** A type is a hint in the box; the whole name stands beside it. */
const TYPE_LENGTH = 18;

type ObjectNode = Node<
  { object: ModelObjectDto; selected: boolean; editable: boolean },
  "model-object"
>;

const short = (name: string) =>
  name.length > TYPE_LENGTH ? `${name.slice(0, TYPE_LENGTH - 1)}…` : name;

const own = (object: ModelObjectDto) =>
  object.properties.filter((property) => !property.from);
const shownOf = (object: ModelObjectDto) =>
  own(object).slice(0, SHOWN_PROPERTIES);
const heightOf = (object: ModelObjectDto) =>
  tableCardHeight(shownOf(object).length, {
    footer: own(object).length > SHOWN_PROPERTIES,
  });

const boxHandle = (side: "l" | "r") => `box:${side}`;
const HIDDEN =
  "!pointer-events-none !h-1 !w-1 !border-0 !bg-transparent !opacity-0";

const ObjectCard = React.memo(function ObjectCard({
  data,
}: NodeProps<ObjectNode>) {
  const { t } = useTranslation();
  const typeName = useBaseTypeName();
  const compact = useViewportStore(
    (state) => state.transform[2] < LOD_ZOOM_THRESHOLD,
  );
  const { object, selected, editable } = data;
  const properties = own(object);
  const proposed = new Set(
    properties.filter((one) => one.status === "DRAFT").map((one) => one.name),
  );
  return (
    <div style={{ height: heightOf(object) }}>
      <TableCard
        title={object.term}
        fullName={object.definition ?? object.term}
        prefix={object.scheme?.name}
        accentColor={object.scheme?.color ?? NO_SCHEME_COLOR}
        chip={
          object.status === "DRAFT" && !compact ? (
            <ToneBadge tone="changed">{t("glossary.statuses.DRAFT")}</ToneBadge>
          ) : undefined
        }
        columns={shownOf(object).map((property) => ({
          name: property.name,
          label: property.label,
          type: short(
            property.valueTerm?.term ??
              (property.baseType ? typeName(property.baseType) : ""),
          ),
          isPrimaryKey: property.identifies,
        }))}
        nameClassName={(column) =>
          proposed.has(column.name) ? "italic text-muted-foreground" : undefined
        }
        className={object.status === "DRAFT" ? "border-dashed" : undefined}
        connectable={() => editable}
        selected={selected}
        compact={compact}
        compactFill
        fixedWidth
        footer={
          properties.length > SHOWN_PROPERTIES ? (
            <TableCardFooter>
              {t("glossary.model.moreProperties", {
                count: String(properties.length - SHOWN_PROPERTIES),
              })}
            </TableCardFooter>
          ) : undefined
        }
        testId={`model-object-${object.key}`}
      />
      {(["l", "r"] as const).map((side) => (
        <Handle
          key={side}
          type="source"
          position={side === "l" ? Position.Left : Position.Right}
          id={boxHandle(side)}
          isConnectable={false}
          className={HIDDEN}
          style={{ top: 26 }}
        />
      ))}
    </div>
  );
});

const NODE_TYPES = { "model-object": ObjectCard };

export interface ModelCanvasProps {
  objects: readonly ModelObjectDto[];
  selectedId: string | null;
  editable: boolean;
  onSelect: (id: string | null) => void;
  onOpen: (object: ModelObjectDto) => void;
  /** Somebody drew a line from one object to another. */
  onConnect: (from: ModelObjectDto, to: ModelObjectDto) => void;
}

/**
 * Business objects as boxes with their properties, and what they have to do
 * with each other as lines (05 §3). The list says the same in words.
 */
export function ModelCanvas(props: ModelCanvasProps) {
  return (
    <ReactFlowProvider>
      <Drawing {...props} />
    </ReactFlowProvider>
  );
}

function Drawing({
  objects,
  selectedId,
  editable,
  onSelect,
  onOpen,
  onConnect,
}: ModelCanvasProps) {
  const { t } = useTranslation();
  const flow = useReactFlow();
  const [hoveredId, setHoveredId] = React.useState<string | null>(null);
  const lines = React.useMemo(() => modelLines(objects), [objects]);
  const byId = React.useMemo(
    () => new Map(objects.map((object) => [object.id, object])),
    [objects],
  );
  const places = React.useMemo(
    () =>
      layeredLayout(
        objects.map((object) => ({
          id: object.id,
          width: SCHEMA_TABLE_WIDTH,
          height: heightOf(object),
        })),
        lines.map((line) => ({
          id: line.id,
          source: line.from,
          target: line.to,
        })),
        { x: 40, y: 40 },
      ),
    [objects, lines],
  );

  const nodes = React.useMemo(
    () =>
      objects.map((object): ObjectNode => ({
        id: object.id,
        type: "model-object",
        position: places.get(object.id) ?? { x: 0, y: 0 },
        width: SCHEMA_TABLE_WIDTH,
        height: heightOf(object),
        ariaLabel: object.term,
        data: { object, selected: object.id === selectedId, editable },
      })),
    [objects, places, selectedId, editable],
  );

  const edges = React.useMemo(() => {
    const shown = new Map(
      objects.map((object) => [
        object.id,
        new Set(shownOf(object).map((property) => property.name)),
      ]),
    );
    /** Leaves and arrives on the sides that face each other. */
    const end = (id: string, property: string | null, side: "l" | "r") =>
      property && shown.get(id)?.has(property)
        ? colHandleId(side, property)
        : boxHandle(side);
    const focus = hoveredId ?? selectedId;
    return lines.map((line: ModelLine): Edge => {
      const [a, b] = [
        places.get(line.from)?.x ?? 0,
        places.get(line.to)?.x ?? 0,
      ];
      const lit = focus === line.from || focus === line.to;
      const colour = lit ? "var(--foreground)" : "var(--muted-foreground)";
      return {
        id: line.id,
        type: "smoothstep",
        source: line.from,
        target: line.to,
        sourceHandle: end(line.from, line.property, a < b ? "r" : "l"),
        targetHandle: end(line.to, line.toProperty, a <= b ? "l" : "r"),
        label: line.label ?? t("glossary.model.isA"),
        labelStyle: { fill: colour, fontSize: 11, fontWeight: lit ? 600 : 400 },
        labelBgStyle: { fill: "var(--background)" },
        labelBgPadding: [4, 2],
        markerEnd: {
          type:
            line.kind === "broader" ? MarkerType.ArrowClosed : MarkerType.Arrow,
          color: colour,
          width: 16,
          height: 16,
        },
        style: {
          stroke: colour,
          strokeWidth: lit ? 2.25 : 1.5,
          ...(line.proposed ? { strokeDasharray: "6 5" } : {}),
        },
        focusable: false,
      };
    });
  }, [objects, lines, places, hoveredId, selectedId, t]);

  // What the address or a search named is brought into view once it is there.
  const drawn = places.size > 0;
  React.useEffect(() => {
    const at = selectedId ? places.get(selectedId) : undefined;
    const frame = requestAnimationFrame(() => {
      if (at && selectedId) {
        const { x, y, zoom } = flow.getViewport();
        const box = document
          .querySelector('[data-testid="model-canvas"]')
          ?.getBoundingClientRect();
        const [left, top] = [at.x * zoom + x, at.y * zoom + y];
        const inside =
          box &&
          left > 0 &&
          top > 0 &&
          left + SCHEMA_TABLE_WIDTH * zoom < box.width &&
          top + 60 * zoom < box.height;
        if (inside) return;
        void flow.setCenter(at.x + SCHEMA_TABLE_WIDTH / 2, at.y + 80, {
          zoom: Math.max(zoom, 0.8),
          duration: 250,
        });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [flow, places, selectedId, drawn]);

  return (
    <div
      className="visual-schema h-full min-h-0"
      role="group"
      aria-label={t("glossary.model.canvas")}
      data-testid="model-canvas"
    >
      <ReactFlow
        // Another set of objects is another drawing, seen as a whole.
        key={objects.map((object) => object.id).join("|")}
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        connectionMode={ConnectionMode.Loose}
        onNodeClick={(_event, node) =>
          onSelect(node.id === selectedId ? null : node.id)
        }
        onNodeDoubleClick={(_event, node) => onOpen(node.data.object)}
        onNodeMouseEnter={(_event, node) => setHoveredId(node.id)}
        onNodeMouseLeave={() => setHoveredId(null)}
        onPaneClick={() => onSelect(null)}
        onConnectEnd={(event, state) => {
          // Dropped anywhere on a box, not only on one of its handles.
          const point =
            "changedTouches" in event ? event.changedTouches[0] : event;
          const target =
            state.toNode?.id ??
            (point &&
              document
                .elementFromPoint(point.clientX, point.clientY)
                ?.closest<HTMLElement>(".react-flow__node")?.dataset.id);
          const from = state.fromNode && byId.get(state.fromNode.id);
          const to = target ? byId.get(target) : undefined;
          if (from && to && parseColHandleId(state.fromHandle?.id)) {
            onConnect(from, to);
          }
        }}
        nodesDraggable={false}
        deleteKeyCode={null}
        onlyRenderVisibleElements
        minZoom={0.1}
        maxZoom={1.5}
        fitView
        fitViewOptions={{ padding: 0.12, maxZoom: 1 }}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} />
        <Controls showInteractive={false} position="bottom-left" />
      </ReactFlow>
    </div>
  );
}

"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  Handle,
  MarkerType,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getBezierPath,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "@workspace/case-board/board.css";
import "@/components/visual-schema/visual-schema.css";
import { ArrowUpRight, Package, PackageSearch, Table2 } from "lucide-react";
import {
  TableCard,
  TableCardFooter,
  type TableCardColumn,
} from "@workspace/case-board/table";
import { Button } from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import {
  UpstreamAssetNode,
  UpstreamEdge,
  UpstreamHandles,
  upstreamFlow,
  useUpstream,
} from "@/components/visual-schema/upstream-lineage";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import {
  CANVAS_PORT_COLUMNS,
  productCanvasLayout,
} from "@/lib/product-canvas-layout";
import type {
  DataProductDto,
  DataProductInputPortDto,
  DataProductOutputPortDto,
} from "@/lib/data-products";
import { DataProductHealthPill } from "./data-product-badges";
import { InputConsentBadge, inputKindKey } from "./input-consent";

type InputNode = Node<
  { input: DataProductInputPortDto; onOpen: () => void },
  "product-input"
>;
type FrameNode = Node<
  {
    name: string;
    slug: string;
    domains: readonly { id: string; key: string; term: string }[];
    glossaryTerms: readonly { id: string; key: string; term: string }[];
  },
  "product-frame"
>;
type PortNode = Node<
  { port: DataProductOutputPortDto; onOpen: () => void },
  "product-port"
>;

const HANDLE = "!size-1 !border-0 !bg-transparent";
/** Lines meet a card at its name: they join tables, not columns. */
const HANDLE_AT = { top: 24 };

function OpenButton({
  label,
  onOpen,
  testId,
}: {
  label: string;
  onOpen: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
      className="cursor-pointer rounded-xs p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
      aria-label={label}
      title={label}
      data-testid={testId}
    >
      <ArrowUpRight className="size-3.5" aria-hidden />
    </button>
  );
}

function ProductInputNode({ data }: NodeProps<InputNode>) {
  const { t } = useTranslation();
  const { input } = data;
  return (
    <div className="cursor-pointer">
      <UpstreamHandles />
      <Handle type="source" id="out" position={Position.Right} className={HANDLE} style={HANDLE_AT} />
      <TableCard
        title={input.sqlName.split(".").pop() ?? input.name}
        fullName={input.sqlName}
        prefix={input.sourceName}
        meta={t(inputKindKey(input.inputKind))}
        icon={
          input.inputKind === "upstream_output_port" ? (
            <Package className="size-3.5" aria-hidden />
          ) : (
            <Table2 className="size-3.5" aria-hidden />
          )
        }
        actions={
          <OpenButton
            label={t("dataProducts.canvas.openInput", { name: input.sqlName })}
            onOpen={data.onOpen}
            testId={`dp-canvas-input-${input.assetId}`}
          />
        }
        accentColor={input.blocked ? "var(--destructive)" : "var(--cb-lineage)"}
        columns={[]}
        fixedWidth
        toolbar={
          <div className="flex h-8 items-center px-2">
            <InputConsentBadge consent={input.consent} />
          </div>
        }
      />
    </div>
  );
}

/** The product itself: the frame its output ports sit in. */
function ProductFrameNode({ data, width, height }: NodeProps<FrameNode>) {
  const tags = [...data.domains, ...data.glossaryTerms];
  return (
    <div
      className="rounded-[4px] border-2 border-border bg-muted/40"
      style={{ width, height }}
    >
      <div className="flex h-9 items-center gap-2 border-b-2 border-border px-3">
        <Package className="size-4 shrink-0" aria-hidden />
        <span className="truncate text-sm font-semibold">{data.name}</span>
        {tags.length > 0 && (
          <span
            className="hidden items-center gap-1 sm:inline-flex"
            data-testid="dp-canvas-frame-terms"
          >
            {tags.slice(0, 3).map((tag) => (
              <span
                key={tag.id}
                className="max-w-[84px] truncate rounded-[3px] border border-border bg-background px-1.5 py-px text-[10px] font-medium"
                title={tag.term}
              >
                {tag.term}
              </span>
            ))}
            {tags.length > 3 && (
              <span className="font-mono text-[10px] text-muted-foreground">
                +{tags.length - 3}
              </span>
            )}
          </span>
        )}
        <code className="ml-auto truncate font-mono text-[10px] text-muted-foreground">
          {data.slug}
        </code>
      </div>
    </div>
  );
}

function ProductPortNode({ data }: NodeProps<PortNode>) {
  const { t } = useTranslation();
  const { port } = data;
  const columns: TableCardColumn[] = port.columns
    .slice(0, CANVAS_PORT_COLUMNS)
    .map((column) => ({ name: column.name, type: column.type }));
  const more = port.columns.length - columns.length;
  return (
    <div className="cursor-pointer">
      <Handle type="target" position={Position.Left} className={HANDLE} style={HANDLE_AT} />
      <TableCard
        title={port.portName}
        fullName={port.sqlName}
        prefix={port.displayName === port.portName ? undefined : port.displayName}
        marks={<DataProductHealthPill status={port.runtimeStatus} />}
        actions={
          <OpenButton
            label={t("dataProducts.canvas.openPort", { name: port.sqlName })}
            onOpen={data.onOpen}
            testId={`dp-canvas-port-${port.portName}`}
          />
        }
        accentColor={port.isPublished ? "var(--cb-select)" : "var(--cb-lineage)"}
        columns={columns}
        handleClassName={() => "!opacity-0"}
        fixedWidth
        className={cn(!port.isPublished && "border-dashed")}
        footer={
          <TableCardFooter>
            {!port.isPublished
              ? t("dataProducts.canvas.notPublished")
              : more > 0
                ? t("dataProducts.canvas.moreColumns", { count: more })
                : t("dataProducts.ports.columnCounts", {
                    count: port.columnCount,
                    masked: port.maskedColumnCount,
                  })}
          </TableCardFooter>
        }
      />
    </div>
  );
}

function ProductEdge(props: EdgeProps<Edge<{ blocked: boolean }>>) {
  const [path] = getBezierPath(props);
  const blocked = props.data?.blocked;
  return (
    <BaseEdge
      id={props.id}
      path={path}
      markerEnd={props.markerEnd}
      style={{
        stroke: blocked ? "var(--destructive)" : "var(--cb-lineage)",
        strokeWidth: 1.75,
        strokeDasharray: blocked ? "6 5" : undefined,
      }}
    />
  );
}

const NODE_TYPES = {
  "product-input": ProductInputNode,
  "product-frame": ProductFrameNode,
  "product-port": ProductPortNode,
  "upstream-asset": UpstreamAssetNode,
};
const EDGE_TYPES = { product: ProductEdge, upstream: UpstreamEdge };

/**
 * The product at a glance: the tables it reads on the left, its output ports
 * inside the product on the right. A port opens here, a table on its own page.
 */
export function ProductCanvas({
  product,
  onOpenPort,
}: {
  product: DataProductDto;
  onOpenPort: (port: DataProductOutputPortDto) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const href = useNsPath();
  const layout = React.useMemo(
    () => productCanvasLayout(product.outputPorts),
    [product.outputPorts],
  );

  // An input that is a Data Product has a past of its own.
  const [showUpstream, setShowUpstream] = React.useState(true);
  const products = layout.inputs.filter(
    (box) => box.input.inputKind === "upstream_output_port",
  );
  const graph = useUpstream(
    products.map((box) => box.input.assetId),
    showUpstream,
  );
  const upstream = React.useMemo(
    () =>
      upstreamFlow(
        graph,
        layout.inputs
          .filter((box) => box.input.inputKind === "upstream_output_port")
          .map((box) => ({ assetId: box.input.assetId, y: box.y })),
        0,
        new Map(layout.inputs.map((box) => [box.input.assetId, box.id])),
      ),
    [graph, layout.inputs],
  );

  const nodes = React.useMemo<Array<InputNode | FrameNode | PortNode>>(
    () => [
      {
        id: layout.frame.id,
        type: "product-frame",
        position: { x: layout.frame.x, y: layout.frame.y },
        width: layout.frame.width,
        height: layout.frame.height,
        data: {
          name: product.name,
          slug: `products.${product.slug}`,
          domains: product.domains,
          glossaryTerms: product.glossaryTerms,
        },
        focusable: false,
        zIndex: 0,
      },
      ...layout.inputs.map(
        (box): InputNode => ({
          id: box.id,
          type: "product-input",
          position: { x: box.x, y: box.y },
          width: box.width,
          height: box.height,
          data: {
            input: box.input,
            onOpen: () => router.push(href(`/assets/${box.input.assetId}`)),
          },
          focusable: false,
          zIndex: 2,
        }),
      ),
      ...layout.ports.map(
        (box): PortNode => ({
          id: box.id,
          type: "product-port",
          position: { x: box.x, y: box.y },
          width: box.width,
          height: box.height,
          data: { port: box.port, onOpen: () => onOpenPort(box.port) },
          focusable: false,
          zIndex: 2,
        }),
      ),
    ],
    [
      layout,
      product.name,
      product.slug,
      product.domains,
      product.glossaryTerms,
      router,
      href,
      onOpenPort,
    ],
  );

  const edges = React.useMemo<Edge<{ blocked: boolean }>[]>(
    () =>
      layout.edges.map((edge) => ({
        id: edge.id,
        type: "product",
        source: edge.source,
        sourceHandle: "out",
        target: edge.target,
        data: { blocked: edge.blocked },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: edge.blocked ? "var(--destructive)" : "var(--cb-lineage)",
        },
        focusable: false,
        zIndex: 1,
      })),
    [layout.edges],
  );

  return (
    <section
      aria-label={t("dataProducts.canvas.label", { name: product.name })}
      className="visual-schema overflow-hidden rounded-[4px] border-2 border-border bg-background"
      style={{ height: Math.min(560, Math.max(300, layout.height + 90)) }}
      data-testid="dp-canvas"
    >
      <ReactFlowProvider>
        <ReactFlow
          // Fits again when ports or inputs come or go.
          key={[...nodes, ...upstream.nodes].map((node) => node.id).join("|")}
          nodes={[...upstream.nodes, ...nodes]}
          edges={[...upstream.edges, ...edges]}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          onNodeClick={(_event, node) => {
            if (node.type === "product-input" || node.type === "product-port") {
              (node.data as { onOpen: () => void }).onOpen();
            }
          }}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          // The page scrolls; the canvas does not take the wheel from it.
          zoomOnScroll={false}
          preventScrolling={false}
          minZoom={0.3}
          maxZoom={1.5}
          fitView
          fitViewOptions={{ padding: 0.12, maxZoom: 1 }}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1} />
          {products.length > 0 && (
            <Panel position="bottom-left">
              <Button
                size="sm"
                variant={showUpstream ? "default" : "outline"}
                aria-pressed={showUpstream}
                onClick={() => setShowUpstream((on) => !on)}
                data-testid="dp-canvas-upstream"
              >
                <PackageSearch className="mr-1.5 size-3.5" aria-hidden />
                {t("visualSchema.upstream.toggle")}
              </Button>
            </Panel>
          )}
          <Controls showInteractive={false} position="bottom-right" />
        </ReactFlow>
      </ReactFlowProvider>
    </section>
  );
}

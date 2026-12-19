import {
  SCHEMA_TABLE_WIDTH,
  tableCardHeight,
} from "@workspace/case-board/table/geometry";
import type {
  DataProductInputPortDto,
  DataProductOutputPortDto,
} from "@workspace/api-client";

/** Columns a port shows before "+N more". */
export const CANVAS_PORT_COLUMNS = 6;
const INPUT_HEIGHT = 84;
const CARD_GAP = 20;
const COLUMN_GAP = 190;
const FRAME_PADDING = 22;
const FRAME_HEADER = 46;

export interface CanvasBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ProductCanvasLayout {
  inputs: Array<CanvasBox & { input: DataProductInputPortDto }>;
  frame: CanvasBox;
  ports: Array<CanvasBox & { port: DataProductOutputPortDto }>;
  /** Which port reads which input. */
  edges: Array<{ id: string; source: string; target: string; blocked: boolean }>;
  height: number;
}

/** What a port reads: a live one as published, a draft as last saved. */
export function inputsOfPort(
  port: Pick<DataProductOutputPortDto, "isPublished" | "inputs" | "draft">,
): DataProductInputPortDto[] {
  return port.isPublished ? port.inputs : (port.draft?.inputs ?? []);
}

/** Every table the product reads, once, in the order its ports name them. */
export function productInputs(
  ports: readonly DataProductOutputPortDto[],
): DataProductInputPortDto[] {
  const byAsset = new Map<string, DataProductInputPortDto>();
  for (const port of ports) {
    for (const input of inputsOfPort(port)) {
      const known = byAsset.get(input.assetId);
      // One blocked use is what people need to see.
      if (!known || (input.blocked && !known.blocked)) {
        byAsset.set(input.assetId, input);
      }
    }
  }
  return [...byAsset.values()];
}

/**
 * A product drawn left to right: the tables it reads, then the product as a
 * frame around its output ports, with a line from each table to the ports
 * that read it.
 */
export function productCanvasLayout(
  ports: readonly DataProductOutputPortDto[],
): ProductCanvasLayout {
  const inputs = productInputs(ports);
  const portHeights = ports.map((port) =>
    tableCardHeight(Math.min(port.columns.length, CANVAS_PORT_COLUMNS), {
      footer: true,
    }),
  );
  const stack = (heights: number[]) =>
    heights.reduce((sum, height) => sum + height, 0) +
    Math.max(0, heights.length - 1) * CARD_GAP;
  const portsHeight = stack(portHeights);
  const inputsHeight = stack(inputs.map(() => INPUT_HEIGHT));
  const frameHeight = FRAME_HEADER + portsHeight + FRAME_PADDING;
  const height = Math.max(inputsHeight, frameHeight);

  const frameX = inputs.length > 0 ? SCHEMA_TABLE_WIDTH + COLUMN_GAP : 0;
  const frameY = (height - frameHeight) / 2;

  let y = (height - inputsHeight) / 2;
  const inputBoxes = inputs.map((input) => {
    const box = {
      id: `input:${input.assetId}`,
      x: 0,
      y,
      width: SCHEMA_TABLE_WIDTH,
      height: INPUT_HEIGHT,
      input,
    };
    y += INPUT_HEIGHT + CARD_GAP;
    return box;
  });

  y = frameY + FRAME_HEADER;
  const portBoxes = ports.map((port, index) => {
    const box = {
      id: `port:${port.id}`,
      x: frameX + FRAME_PADDING,
      y,
      width: SCHEMA_TABLE_WIDTH,
      height: portHeights[index]!,
      port,
    };
    y += box.height + CARD_GAP;
    return box;
  });

  return {
    inputs: inputBoxes,
    frame: {
      id: "product",
      x: frameX,
      y: frameY,
      width: SCHEMA_TABLE_WIDTH + FRAME_PADDING * 2,
      height: frameHeight,
    },
    ports: portBoxes,
    edges: ports.flatMap((port) =>
      inputsOfPort(port).map((input) => ({
        id: `${input.assetId}->${port.id}`,
        source: `input:${input.assetId}`,
        target: `port:${port.id}`,
        blocked: input.blocked,
      })),
    ),
    height,
  };
}

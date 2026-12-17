import type {
  DataProductInputPortDto,
  DataProductOutputPortDto,
} from "@workspace/api-client";
import { productCanvasLayout, productInputs } from "./product-canvas-layout";

const input = (assetId: string, blocked = false) =>
  ({ assetId, blocked }) as DataProductInputPortDto;
const port = (
  id: string,
  inputs: DataProductInputPortDto[],
  published = true,
) =>
  ({
    id,
    isPublished: published,
    columns: published ? [{ name: "a" }, { name: "b" }] : [],
    inputs: published ? inputs : [],
    draft: published ? null : { inputs },
  }) as unknown as DataProductOutputPortDto;

describe("productCanvasLayout", () => {
  const ports = [
    port("main", [input("orders"), input("customers")]),
    port("draft", [input("orders", true)], false),
  ];

  it("draws a shared table once, blocked if any port may not read it", () => {
    expect(productInputs(ports).map((i) => [i.assetId, i.blocked])).toEqual([
      ["orders", true],
      ["customers", false],
    ]);
    const layout = productCanvasLayout(ports);
    expect(layout.inputs).toHaveLength(2);
    expect(layout.edges.map((edge) => edge.id)).toEqual([
      "orders->main",
      "customers->main",
      "orders->draft",
    ]);
  });

  it("keeps every port inside the frame and right of the inputs", () => {
    const { frame, ports: boxes, inputs } = productCanvasLayout(ports);
    for (const box of boxes) {
      expect(box.x).toBeGreaterThan(frame.x);
      expect(box.y).toBeGreaterThan(frame.y);
      expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height);
      expect(box.x).toBeGreaterThan(inputs[0]!.x + inputs[0]!.width);
    }
    expect(boxes[1]!.y).toBeGreaterThanOrEqual(boxes[0]!.y + boxes[0]!.height);
  });

  it("starts at the frame when nothing is read yet", () => {
    const layout = productCanvasLayout([port("main", [], false)]);
    expect(layout.inputs).toEqual([]);
    expect(layout.frame.x).toBe(0);
  });
});

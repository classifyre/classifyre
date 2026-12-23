import type { ExploreOverlayResponseDto, ExploreOverlayTermDto } from "@workspace/api-client";
import { cardStrips, legendColors, mapHref, overlayHighlight, readOverlay } from "./map-overlay";

const entry = (node: string, more: Partial<ExploreOverlayTermDto> = {}): ExploreOverlayTermDto => ({
  node,
  key: node,
  label: node,
  kind: "CONCEPT",
  entityType: null,
  scheme: null,
  color: "#A3A3A3",
  assets: 1,
  ...more,
});
const overlay = (more: Partial<ExploreOverlayResponseDto>): ExploreOverlayResponseDto => ({
  by: "glossary",
  legendOf: "term",
  assets: 0,
  legend: [],
  more: 0,
  marks: [],
  duplicates: [],
  pairs: [],
  ...more,
});

describe("legendColors", () => {
  it("leaves a scheme the colour chosen for it, shared or not", () => {
    const colors = legendColors([entry("a"), entry("b"), entry("c", { color: null })], "scheme");
    expect(colors.get("a")).toBe("#a3a3a3");
    expect(colors.get("b")).toBe("#a3a3a3");
    expect(colors.get("c")).toBe("#94a3b8");
  });

  it("tells the twelve terms of one scheme apart, the first in the scheme's colour", () => {
    const terms = Array.from({ length: 12 }, (_, i) => entry(`term-${i}`));
    const colors = legendColors(terms, "term");
    expect(colors.get("term-0")).toBe("#a3a3a3");
    expect(new Set(colors.values()).size).toBe(12);
  });

  it("does not leave two terms with greys that look the same", () => {
    const colors = legendColors([entry("a", { color: "#94a3b8" }), entry("b", { color: "#64748b" }), entry("c", { color: "#dc2626" })], "term");
    expect(colors.get("b")).not.toBe("#64748b");
    expect(colors.get("c")).toBe("#dc2626");
  });

  it("gives each Data Product a colour of its own, the same on every level", () => {
    const products = Array.from({ length: 12 }, (_, i) => entry(`p-${i}`, { kind: "PRODUCT", color: null }));
    const colors = legendColors(products, "product");
    expect(new Set(colors.values()).size).toBe(12);
    expect(legendColors([products[0]!], "product").get("p-0")).toBe(colors.get("p-0"));
  });

  it("gives entities a colour by type", () => {
    const colors = legendColors([entry("p", { kind: "ENTITY", entityType: "PERSON", color: null })], "scheme");
    expect(colors.get("p")).toBe("#db2777");
  });
});

describe("cardStrips", () => {
  const data = overlay({
    legend: [entry("x"), entry("y")],
    marks: [
      { card: "s:1", term: "x", count: 1 },
      { card: "s:1", term: "y", count: 3 },
    ],
  });
  const colors = new Map([
    ["x", "red"],
    ["y", "blue"],
  ]);

  it("shares the strip out by count, the most used first", () => {
    expect(cardStrips(data, colors, new Map([["s:1", 10]]), null).get("s:1")).toEqual({
      bands: [
        { color: "blue", share: 0.75 },
        { color: "red", share: 0.25 },
      ],
      terms: ["y", "x"],
      duplicates: 0,
    });
  });

  it("shows a lit entry's part of the whole card", () => {
    expect(cardStrips(data, colors, new Map([["s:1", 10]]), "y").get("s:1")!.bands).toEqual([{ color: "blue", share: 0.3 }]);
  });
});

describe("overlayHighlight", () => {
  it("lights the entry clicked before anything else", () => {
    const data = overlay({ marks: [{ card: "a:1", term: "x", count: 1 }] });
    expect(overlayHighlight(data, "x", "a:9")).toEqual(new Set(["a:1"]));
    expect(overlayHighlight(data, null, "a:1")).toBeNull();
    expect(overlayHighlight(null, "x", "a:1")).toBeNull();
  });

  it("lights both sides of a duplicate, and the lineage of a card without one", () => {
    const data = overlay({ by: "duplicates", pairs: [{ from: "a:1", to: "a:2", count: 1 }] });
    expect(overlayHighlight(data, null, "a:2")).toEqual(new Set(["a:1", "a:2"]));
    expect(overlayHighlight(data, null, "a:3")).toBeNull();
  });
});

it("reads and writes the address", () => {
  expect(readOverlay("glossary")).toBe("glossary");
  expect(readOverlay("lineage")).toBeNull();
  expect(mapHref({ term: "net sales" })).toBe("/assets?by=glossary&term=net+sales&narrower=1");
  expect(mapHref({ scheme: "size" })).toBe("/assets?by=glossary&scheme=size");
});

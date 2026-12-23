import "@xyflow/react/dist/base.css";
import * as React from "react";
import type { ExploreOverlayResponseDto, ExploreOverviewNodeDto, ExploreOverviewResponseDto } from "@workspace/api-client";
import { AssetMap } from "@/components/discover/asset-map";
import { MapLegend } from "@/components/discover/map-legend";
import { MapTrail } from "@/components/discover/map-trail";
import { cardStrips, legendColors, overlayHighlight, type MapOverlay } from "@/lib/map-overlay";

const node = (key: string, label: string, more: Partial<ExploreOverviewNodeDto> = {}): ExploreOverviewNodeDto => ({
  key,
  kind: "asset",
  label,
  sourceId: "s1",
  sourceName: "Commerce",
  schema: "marts",
  assetId: key,
  assetType: "TABLE",
  total: 1,
  connected: 1,
  findings: 0,
  upstream: 1,
  downstream: 1,
  outside: false,
  ...more,
});
const source = (key: string, label: string): ExploreOverviewNodeDto =>
  node(key, label, { kind: "source", schema: null, assetId: null, assetType: null, total: 9 });

const ROOT: ExploreOverviewResponseDto = {
  total: 18,
  ranked: false,
  at: null,
  shows: "source",
  trail: [],
  level: { total: 18, connected: 9, findings: 3 },
  nodes: [source("s:shop", "Shop"), source("s:reports", "Reports")],
  rest: [],
  more: 0,
  edges: [{ from: "s:shop", to: "s:reports", count: 1234 }],
};

const TWINS = ["a", "b", "c", "d"];
const SHOP: ExploreOverviewResponseDto = {
  ...ROOT,
  at: "s:shop",
  shows: "asset",
  trail: [{ key: "s:shop", kind: "source", label: "Shop" }],
  level: { total: 507, connected: 7, findings: 3 },
  nodes: [
    node("raw", "shop.marts.raw"),
    ...TWINS.map((k) => node(k, `shop.marts.twin_${k}`)),
    node("apart", "shop.marts.apart"),
    { ...source("s:reports", "Reports"), outside: true },
  ],
  more: 500,
  edges: [
    ...TWINS.map((k) => ({ from: "raw", to: k, count: 1 })),
    { from: "a", to: "s:reports", count: 1 },
    ...TWINS.slice(1).map((k) => ({ from: k, to: "s:reports", count: 1 })),
    { from: "apart", to: "s:reports", count: 3 },
  ],
};

const entry = (key: string, label: string, assets: number) => ({
  node: key,
  key,
  label,
  kind: "CONCEPT" as const,
  entityType: null,
  scheme: "Sales",
  color: "#a3a3a3",
  assets,
});
const OVERLAYS: Record<MapOverlay, ExploreOverlayResponseDto> = {
  glossary: {
    by: "glossary",
    legendOf: "term",
    assets: 3,
    legend: [entry("order", "Order", 2), entry("invoice", "Invoice", 1)],
    more: 0,
    marks: [
      { card: "raw", term: "order", count: 1 },
      { card: "a", term: "order", count: 1 },
      { card: "a", term: "invoice", count: 1 },
    ],
    duplicates: [],
    pairs: [],
  },
  products: {
    by: "products",
    legendOf: "product",
    assets: 2,
    legend: [
      { node: "p1", key: "daily-revenue", label: "Daily revenue", kind: "PRODUCT", entityType: null, scheme: null, color: null, assets: 2 },
    ],
    more: 0,
    marks: [
      { card: "raw", term: "p1", count: 1 },
      { card: "a", term: "p1", count: 1 },
    ],
    duplicates: [],
    pairs: [],
  },
  duplicates: {
    by: "duplicates",
    legendOf: null,
    assets: 2,
    legend: [],
    more: 0,
    marks: [],
    duplicates: [
      { card: "a", count: 1 },
      { card: "apart", count: 1 },
    ],
    pairs: [{ from: "a", to: "apart", count: 1 }],
  },
};

/** Component tests load no Tailwind: the few rules the map's size and stacking need. */
const LAYOUT = `
  .size-full { width: 100%; height: 100%; box-sizing: border-box; overflow: hidden; }
  .relative { position: relative; } .absolute { position: absolute; } .inset-0 { inset: 0; }
  .pointer-events-none { pointer-events: none; }
`;

/** One level with something laid over it, as the page puts them together. */
export function MapOverlayHarness({ by }: { by: MapOverlay }) {
  const overlay = OVERLAYS[by];
  const [selected, setSelected] = React.useState<string | null>(null);
  const [lit, setLit] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState("");
  const colors = React.useMemo(() => legendColors(overlay.legend, overlay.legendOf), [overlay]);
  const strips = React.useMemo(
    () => cardStrips(overlay, colors, new Map(SHOP.nodes.map((n) => [n.key, n.total])), lit),
    [colors, lit, overlay],
  );
  const highlight = React.useMemo(() => overlayHighlight(overlay, lit, selected), [lit, overlay, selected]);
  const says = React.useCallback((strip: { terms: string[] }) => strip.terms.join(" · "), []);
  return (
    <div style={{ width: 1100 }}>
      <style>{LAYOUT}</style>
      <MapLegend
        by={by}
        overlay={overlay}
        colors={colors}
        loading={false}
        failed={false}
        total={507}
        lit={lit}
        onLight={setLit}
        onFilter={(e) => setFilter(e.key)}
        onFindTerm={setFilter}
      />
      <div style={{ height: 620, display: "flex" }}>
        <AssetMap
          className="size-full"
          data={SHOP}
          lineageOnly={false}
          selected={selected}
          strips={strips}
          says={says}
          highlight={highlight}
          onSelect={setSelected}
          onEnter={() => undefined}
          onMore={() => undefined}
        />
      </div>
      <output data-testid="h-filter">{filter}</output>
    </div>
  );
}

/** The map between two levels, as the page drives it. */
export function AssetMapHarness({ lineageOnly = false }: { lineageOnly?: boolean }) {
  const [at, setAt] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [entered, setEntered] = React.useState<string[]>([]);
  const [mores, setMores] = React.useState(0);
  const data = at ? SHOP : ROOT;
  const go = (next: string | null) => {
    setSelected(null);
    setAt(next);
  };
  return (
    <div style={{ width: 1100 }}>
      <style>{LAYOUT}</style>
      <MapTrail steps={data.trail} onGo={go} />
      <div style={{ height: 620, display: "flex" }}>
        <AssetMap
          className="size-full"
          data={data}
          lineageOnly={lineageOnly}
          selected={selected}
          onSelect={setSelected}
          onEnter={(n) => {
            setEntered((e) => [...e, n.key]);
            if (n.key === "s:shop") go(n.key);
          }}
          onUp={at ? () => go(null) : undefined}
          onMore={() => setMores((m) => m + 1)}
        />
      </div>
      <output data-testid="h-entered">{entered.join(",")}</output>
      <output data-testid="h-more">{mores}</output>
    </div>
  );
}

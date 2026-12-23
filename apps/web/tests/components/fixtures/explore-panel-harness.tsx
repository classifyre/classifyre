import * as React from "react";
import type { ExploreNeighbourhoodResponseDto } from "@workspace/api-client";
import type { ExploreGraph, ExploreSelection } from "@workspace/case-board/explore";
import { ExploreLegend } from "@/components/explore/explore-chrome";
import { DetailsDrawer } from "@/components/explore/explore-drawers";
import { useExploreWords } from "@/components/explore/use-explore-words";

const GRAPH: ExploreGraph = {
  assets: [
    { id: "revenue", label: "marts.revenue", side: "seed", depth: 0, kinds: [] },
    { id: "orders", label: "shop.orders", side: "up", depth: 1, kinds: ["lineage"] },
  ],
  terms: [],
  links: [{ id: "e1", source: "orders", target: "revenue", kind: "lineage", label: "view of", directed: true }],
};
const DATA = {
  seeds: ["revenue"],
  nodes: [],
  terms: [],
  cases: [],
  inquiries: [],
  edges: [{ id: "e1", fromId: "orders", fromType: "asset", toId: "revenue", toType: "asset", kind: "lineage", origin: "SOURCE" }],
  counts: { lineage: 1, links: 0 },
  truncated: false,
} as unknown as ExploreNeighbourhoodResponseDto;

/** The legend band and the Details of a canvas that starts from one table. */
export function ExplorePanelHarness({ dive = false }: { dive?: boolean }) {
  const words = useExploreWords(!dive);
  const [selection, setSelection] = React.useState<ExploreSelection | null>(null);
  const [lit, setLit] = React.useState<string | null>(null);
  const [did, setDid] = React.useState("");
  return (
    <div style={{ width: 640 }}>
      <ExploreLegend
        text="Lineage"
        kinds={["lineage", "links"]}
        counts={DATA.counts}
        spotlight={lit as never}
        onSpotlight={setLit}
        words={words}
        open
        onPanel={() => setDid("panel")}
      />
      <DetailsDrawer
        data={DATA}
        graph={GRAPH}
        selection={selection}
        words={words}
        onSelect={setSelection}
        onAddSeed={(id) => setDid(`add ${id}`)}
        onStartFrom={(id) => setDid(`start ${id}`)}
        onToCase={(id) => setDid(`case ${id}`)}
        onChanged={() => undefined}
        onDiveIn={dive ? (id) => setDid(`dive ${id}`) : undefined}
      />
      <button type="button" onClick={() => setSelection({ type: "asset", id: "orders" })}>
        pick orders
      </button>
      <output data-testid="h-did">{did}</output>
      <output data-testid="h-lit">{lit ?? "none"}</output>
    </div>
  );
}

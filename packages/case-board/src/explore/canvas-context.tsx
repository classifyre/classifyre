"use client";

import * as React from "react";
import type { LucideIcon } from "lucide-react";
import type { ColumnPath } from "./column-paths";
import type { ColumnTransform, ExploreKind, ExploreLane } from "./model";

/** Every word the canvas shows, so the app can translate them and the docs can write them. */
export interface ExploreWords {
  kinds: Record<ExploreKind, string>;
  lanes: Record<ExploreLane, string>;
  /** "2 hops upstream", "1 hop downstream". */
  where: (side: "up" | "down", depth: number) => string;
  /** Hint on a neighbour: a double click dives into it. */
  walk: string;
  /** Lead of the badge on an asset from another source. */
  elsewhere: string;
  /** Badge on an asset a case holds as evidence, and its tooltip lead. */
  caseMark: string;
  inCase: string;
  /** Badge on an asset whose findings a watch answers, and its tooltip lead. */
  watchMark: string;
  watched: string;
  concept: string;
  entity: string;
  /** Hover card of a link someone drew. */
  yours: string;
  zoomIn: string;
  zoomOut: string;
  /** The percentage: back to 100 %. */
  /** Back to where this was opened from (`onZoomedOut`). */
  up: string;
  fit: string;
  zoomSelection: string;
  minimap: string;
  /** Footer of a table card with columns folded away: "+12 more columns". */
  moreColumns: (count: number) => string;
  /** Footer of an unfolded card: back to the lineage columns. */
  fewerColumns: string;
  /** Mark on a column whose lineage runs on past what the canvas shows. */
  continues: string;
  /** How a column came from its inputs, on the line's label. */
  transforms: Record<ColumnTransform, string>;
}

export const ENGLISH_WORDS: ExploreWords = {
  kinds: {
    lineage: "Lineage",
    links: "Links",
    duplicates: "Same as",
    similar: "Shared values",
    meaning: "Shared concepts",
    alike: "Alike by meaning",
  },
  lanes: {
    duplicates: "Same as",
    similar: "Shared values",
    terms: "Concepts and entities they share",
    meaning: "Also about them",
    alike: "Alike by meaning",
    links: "Referenced",
  },
  where: (side, depth) => `${depth} ${depth === 1 ? "hop" : "hops"} ${side === "up" ? "upstream" : "downstream"}`,
  walk: "Double-click to dive in",
  elsewhere: "From another source",
  caseMark: "CASE",
  inCase: "Evidence in",
  watchMark: "WATCH",
  watched: "Answers",
  concept: "Concept",
  entity: "Entity",
  yours: "Drawn by a person",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  up: "Up a level",
  fit: "Fit to view",
  zoomSelection: "Zoom to selection",
  minimap: "Mini-map",
  moreColumns: (count) => `+${count} more ${count === 1 ? "column" : "columns"}`,
  fewerColumns: "Show lineage columns only",
  continues: "Lineage continues past this canvas: double-click the table to follow it",
  transforms: {
    IDENTITY: "copied",
    TRANSFORMED: "transformed",
    AGGREGATED: "aggregated",
    MAPPED: "mapped",
  },
};

/** What the table cards need from the canvas while columns are on. */
export interface ExploreColumnsState {
  /** The selected column's path, when one is selected. */
  path: ColumnPath | null;
  /** Keys (`columnKey`) of columns whose lineage leaves the canvas. */
  continues: ReadonlySet<string>;
  /** Keys of every column a drawn line touches. */
  linked: ReadonlySet<string>;
  onColumn: (assetId: string, column: string) => void;
  onToggleExpanded: (assetId: string) => void;
}

export interface ExploreCanvasState {
  words: ExploreWords;
  iconFor: (assetType: string | null | undefined) => LucideIcon;
  hoveredLinkId: string | null;
  canLink: boolean;
  columns: ExploreColumnsState | null;
}

const Ctx = React.createContext<ExploreCanvasState | null>(null);

export const ExploreCanvasProvider = Ctx.Provider;

/** The canvas's state when inside one; null on another canvas (Visual Schema's lineage overlay). */
export function useExploreCanvasOptional(): ExploreCanvasState | null {
  return React.useContext(Ctx);
}

export function useExploreCanvas(): ExploreCanvasState {
  const state = React.useContext(Ctx);
  if (!state) throw new Error("Explore canvas nodes must render inside ExploreCanvas");
  return state;
}

import type * as React from "react";
import type { Edge, Node } from "@xyflow/react";
import {
  SCHEMA_TABLE_COLOR_HEX,
  SCHEMA_TABLE_COLORS,
  type VisualQueryCardinality,
  type VisualQueryFilter,
  type VisualQueryJoin,
  type VisualQueryJoinEndpoint,
  type VisualQueryJoinOrigin,
  type VisualQueryJoinType,
  type VisualQuerySpec,
  type VisualQueryTable,
  type VisualQuerySqlDiagnostic,
  type SchemaTableColor,
} from "@workspace/schemas/visual-query";
import type {
  QueryCatalog,
  QueryCatalogSource,
  QueryCatalogTable,
} from "@/lib/data-query";

import type { SuggestedLink } from "./lib/find-links";

// The table card's measures and handle ids are shared with Explore's column
// lineage; re-exported so existing imports keep working.
export {
  colHandleId,
  formatRowCount,
  LOD_ZOOM_THRESHOLD,
  parseColHandleId,
  SCHEMA_TABLE_WIDTH,
} from "@workspace/case-board/table/geometry";

export const SCHEMA_DRAG_MIME = "application/x-classifyre-schema-tables";

export const VISUAL_SCHEMA_GRID_SNAP = 20;

export type CanvasInteractionMode = "pan" | "select";

export interface VisualSchemaCapabilities {
  canEdit: boolean;
  showColumnSelection: boolean;
  showFilters: boolean;
  /** Maximum tables allowed on the canvas, or null for unlimited. */
  maxTables: number | null;
  /** Allow placing non-queryable or locked tables for schema inspection. */
  allowLockedTables?: boolean;
}

/** One named group of the catalog rail, e.g. "Governed assets". */
export interface SchemaRailSection {
  key: string;
  label: string;
  hint?: string;
  includes: (table: QueryCatalogTable, source: QueryCatalogSource) => boolean;
}

export interface VisualSchemaRightTab {
  value: string;
  label: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  testId?: string;
  content: React.ReactNode;
}

export interface JoinPatch {
  type?: VisualQueryJoinType;
  cardinality?: VisualQueryCardinality;
  constraintName?: string;
  origin?: VisualQueryJoinOrigin;
}

export interface VisualSchemaAdapter {
  capabilities: VisualSchemaCapabilities;
  spec: VisualQuerySpec;
  catalog: QueryCatalog | null;
  catalogLoading?: boolean;
  diagnostics: VisualQuerySqlDiagnostic[];
  saving?: boolean;
  dirty?: boolean;
  canUndo: boolean;
  canRedo: boolean;

  addTables: (
    tables: QueryCatalogTable[],
    positions?: Array<{ x: number; y: number }>,
  ) => VisualQueryTable[];
  removeTables: (tableIds: string[]) => void;
  moveTables: (updates: Record<string, { x: number; y: number }>) => void;
  resizeTable: (tableId: string, height: number) => void;
  setTableColor: (
    tableIds: string[],
    color: SchemaTableColor | undefined,
  ) => void;
  toggleTableCollapsed: (tableId: string) => void;
  setTablesCollapsed: (tableIds: string[], collapsed: boolean) => void;
  setTablesHidden: (tableIds: string[], hidden: boolean) => void;
  renameAlias: (tableId: string, alias: string) => boolean;
  toggleColumn: (tableId: string, column: string) => void;
  setTableColumns: (tableId: string, columns: string[]) => void;
  setTablesColumns: (updates: Record<string, string[]>) => void;
  addFilter: (tableId: string, filter: VisualQueryFilter) => void;
  removeFilter: (tableId: string, indexOrId: number | string) => void;
  addJoin: (
    left: VisualQueryJoinEndpoint,
    right: VisualQueryJoinEndpoint,
    options?: JoinPatch,
  ) => VisualQueryJoin | null;
  addJoins?: (
    joins: Array<{
      left: VisualQueryJoinEndpoint;
      right: VisualQueryJoinEndpoint;
      options?: JoinPatch;
    }>,
  ) => VisualQueryJoin[];
  /** Turn suggested links down (link keys); without it none are suggested. */
  dismissLinks?: (keys: string[]) => void;
  updateJoin: (joinId: string, patch: JoinPatch) => void;
  removeJoin: (joinId: string) => void;
  removeTableJoins: (tableIds: string[]) => void;
  applyLayout: (positions: Record<string, { x: number; y: number }>) => void;
  clearCanvas: () => void;
  importSpec: (spec: VisualQuerySpec) => VisualQuerySpec | null | void;
  undo: () => void;
  redo: () => void;
  onRefreshCatalog?: () => void;
}

export interface SchemaTableNodeData extends Record<string, unknown> {
  table: VisualQueryTable;
  catalogTable: QueryCatalogTable | null;
  joinedColumns: string[];
  fkColumns: string[];
  canEdit: boolean;
  showColumnSelection: boolean;
  showFilters: boolean;
  hasError: boolean;
  isHiddenRevealed: boolean;
  selectedTableIds: string[];
}

export type SchemaTableFlowNode = Node<SchemaTableNodeData, "schema-table">;

export interface SchemaRelationEdgeData extends Record<string, unknown> {
  join: VisualQueryJoin;
  canEdit: boolean;
  incidentToSelected: boolean;
  onToggleJoinType: (joinId: string) => void;
  onRemoveJoin: (joinId: string) => void;
}

export type SchemaRelationFlowEdge = Edge<
  SchemaRelationEdgeData,
  "schema-relation"
>;

/** A link the canvas found and asks about, drawn until it is answered. */
export interface SchemaSuggestedEdgeData extends Record<string, unknown> {
  link: SuggestedLink;
  onAccept: (link: SuggestedLink) => void;
  onDismiss: (link: SuggestedLink) => void;
}

export type SchemaSuggestedFlowEdge = Edge<
  SchemaSuggestedEdgeData,
  "schema-suggested"
>;

export interface VisualSchemaExtensions {
  topLeftSlot?: React.ReactNode;
  rightTabs?: VisualSchemaRightTab[];
  defaultRightTab?: string;
  /** Start with the inspector closed, where the canvas has little room. */
  inspectorClosed?: boolean;
  /** Fixed footer rendered below the inspector tabs, visible across all tabs. */
  inspectorFooter?: React.ReactNode;
  onInspectTableData?: (table: QueryCatalogTable) => void;
  /** Groups the catalog rail; without it the rail is one list of sources. */
  railSections?: SchemaRailSection[];
  /** A mark next to a table, in the rail and on its card. */
  renderTableBadge?: (assetId: string) => React.ReactNode;
  canvasTestId?: string;
  railTestId?: string;
}

export function snapSchemaCoord(value: number): number {
  return Math.round(value / VISUAL_SCHEMA_GRID_SNAP) * VISUAL_SCHEMA_GRID_SNAP;
}

export const SWATCH_CSS_VAR: Readonly<Record<SchemaTableColor, string>> = {
  gray: "var(--cb-gray)",
  green: "var(--cb-green)",
  amber: "var(--cb-amber)",
  blue: "var(--cb-blue)",
  violet: "var(--cb-violet)",
  pink: "var(--cb-pink)",
  yellow: "var(--cb-yellow)",
  red: "var(--cb-red)",
};

export const SWATCH_SOFT_CSS_VAR: Readonly<Record<SchemaTableColor, string>> = {
  gray: "var(--cb-gray-soft)",
  green: "var(--cb-green-soft)",
  amber: "var(--cb-amber-soft)",
  blue: "var(--cb-blue-soft)",
  violet: "var(--cb-violet-soft)",
  pink: "var(--cb-pink-soft)",
  yellow: "var(--cb-yellow-soft)",
  red: "var(--cb-red-soft)",
};

export function swatchCssColor(color?: SchemaTableColor): string {
  return color ? SWATCH_CSS_VAR[color] : "var(--foreground)";
}

export function swatchMinimapHex(color?: SchemaTableColor): string {
  return color ? SCHEMA_TABLE_COLOR_HEX[color] : "var(--foreground)";
}

export { SCHEMA_TABLE_COLORS };

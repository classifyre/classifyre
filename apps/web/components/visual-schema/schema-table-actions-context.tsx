"use client";

import * as React from "react";
import type {
  VisualQueryFilter,
  SchemaTableColor,
} from "@workspace/schemas/visual-query";
import type { QueryCatalogTable } from "@/lib/data-query";

/**
 * Column lineage drawn over the canvas (read-only): which columns have it,
 * how a column on the selected path is marked, and what clicking one does.
 */
export interface SchemaTableLineage {
  has: (assetId: string, column: string) => boolean;
  rowClassName: (assetId: string, column: string) => string | undefined;
  handleClassName: (assetId: string, column: string) => string | undefined;
  trail: (assetId: string, column: string) => React.ReactNode;
  onColumnClick: (assetId: string, column: string) => void;
}

export interface SchemaTableActions {
  onToggleCollapsed: (tableId: string) => void;
  onSetTablesCollapsed: (tableIds: string[], collapsed: boolean) => void;
  onToggleColumn: (tableId: string, column: string) => void;
  onSetTableColumns: (tableId: string, columns: string[]) => void;
  onSetTablesAllColumns: (tableIds: string[], selectAll: boolean) => void;
  onAddFilter: (tableId: string, filter: VisualQueryFilter) => void;
  onRemoveFilter: (tableId: string, indexOrId: number | string) => void;
  onResizeTable: (tableId: string, height: number) => void;
  onSetColor: (tableIds: string[], color: SchemaTableColor | undefined) => void;
  onFindLinks: (tableIds: string[]) => void;
  onRemoveLinks: (tableIds: string[]) => void;
  onSetHidden: (tableIds: string[], hidden: boolean) => void;
  onRemoveTables: (tableIds: string[]) => void;
  onInspectTableData?: (table: QueryCatalogTable) => void;
  /** The table's first rows in the preview dock under the canvas. */
  onPeekRows?: (tableId: string) => void;
  renderTableBadge?: (assetId: string) => React.ReactNode;
  /** Set while the Lineage overlay is on. */
  lineage?: SchemaTableLineage | null;
}

const SchemaTableActionsContext =
  React.createContext<SchemaTableActions | null>(null);

export const SchemaTableActionsProvider = SchemaTableActionsContext.Provider;

export function useSchemaTableActions(): SchemaTableActions {
  const ctx = React.useContext(SchemaTableActionsContext);
  if (!ctx) {
    throw new Error(
      "useSchemaTableActions must be used inside SchemaTableActionsProvider",
    );
  }
  return ctx;
}

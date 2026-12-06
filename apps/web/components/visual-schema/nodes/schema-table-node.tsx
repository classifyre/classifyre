"use client";

import * as React from "react";
import { useStore as useFlowStore, type NodeProps } from "@xyflow/react";
import { TableCard, TableCardFooter } from "@workspace/case-board/table";
import {
  AlertTriangle,
  ExternalLink,
  EyeOff,
  Lock,
  MessageSquarePlus,
  Shield,
  Sparkles,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import { Checkbox } from "@workspace/ui/components/checkbox";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@workspace/ui/components/context-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import { ColumnAccessChip } from "@/components/governance/column-access-chip";
import type { ColumnAction, MaskKind } from "@/lib/column-access";
import {
  formatRowCount,
  LOD_ZOOM_THRESHOLD,
  swatchCssColor,
  type SchemaTableFlowNode,
} from "../types";
import { SchemaFilterPopover } from "./schema-filter-popover";
import { TableColorSwatches } from "./table-color-swatches";
import { useSchemaTableActions } from "../schema-table-actions-context";

export const SchemaTableNode = React.memo(function SchemaTableNode({
  data,
  selected,
}: NodeProps<SchemaTableFlowNode>) {
  const { t } = useTranslation();
  // Boolean selector avoids re-rendering on every zoom tick
  const compact = useFlowStore((s) => s.transform[2] < LOD_ZOOM_THRESHOLD);

  const {
    table,
    catalogTable,
    joinedColumns,
    fkColumns,
    canEdit,
    showColumnSelection,
    showFilters,
    showComments,
    hasError,
    isHiddenRevealed,
    selectedTableIds,
  } = data;

  const {
    onToggleCollapsed,
    onSetTablesCollapsed,
    onToggleColumn,
    onSetTableColumns,
    onSetTablesAllColumns,
    onAddFilter,
    onRemoveFilter,
    onSetColor,
    onFindLinks,
    onRemoveLinks,
    onSetHidden,
    onRemoveTables,
    onInspectTableData,
    onPinComment,
    lineage,
  } = useSchemaTableActions();

  const isMissing = catalogTable === null;
  const isLocked = Boolean(catalogTable && !catalogTable.canQuery);
  const hasRowFilter = Boolean(catalogTable?.rowFilter);
  const hiddenColumns = catalogTable?.hiddenColumns ?? 0;
  const rowCountLabel = formatRowCount(catalogTable?.rowCount);

  const joinedSet = React.useMemo(() => new Set(joinedColumns), [joinedColumns]);
  const fkSet = React.useMemo(
    () => new Set(fkColumns.map((c) => c.toLowerCase())),
    [fkColumns],
  );
  const keepSet = React.useMemo(() => new Set(table.keep), [table.keep]);

  const columns = React.useMemo(() => {
    if (catalogTable) return catalogTable.columns;
    const names = [...new Set([...table.keep, ...joinedColumns])];
    return names.map((name) => ({
      name,
      type: "",
      isPrimaryKey: undefined,
      nullable: undefined,
      access: undefined,
      mask: undefined,
      inClear: undefined,
    }));
  }, [catalogTable, table.keep, joinedColumns]);

  const cardColumns = React.useMemo(
    () => columns.map((col) => ({ ...col, isFk: fkSet.has(col.name.toLowerCase()) })),
    [columns, fkSet],
  );

  const parts = table.sqlName.split(".");
  const leafName = parts[parts.length - 1] ?? table.sqlName;
  const prefix = parts.slice(0, -1).join(".");
  const accentColor = hasError
    ? "var(--destructive)"
    : swatchCssColor(table.color);

  const targetIds = React.useMemo(
    () =>
      selected && selectedTableIds.includes(table.id) && selectedTableIds.length > 1
        ? selectedTableIds
        : [table.id],
    [selected, selectedTableIds, table.id],
  );

  const allSelected =
    columns.length > 0 && columns.every((c) => keepSet.has(c.name));

  const fullCardMarks = (
    <>
      {isLocked && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Lock
              className="h-3 w-3 shrink-0 text-[var(--cb-amber)]"
              aria-label={t("dataRequest.rail.lockedHint")}
            />
          </TooltipTrigger>
          <TooltipContent>{t("dataRequest.rail.lockedHint")}</TooltipContent>
        </Tooltip>
      )}
      {hasRowFilter && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Shield
              className="h-3 w-3 shrink-0 text-[var(--cb-amber)]"
              aria-label={t("visualSchema.node.rowFilterActive")}
            />
          </TooltipTrigger>
          <TooltipContent>{t("visualSchema.node.rowFilterActive")}</TooltipContent>
        </Tooltip>
      )}
      {isMissing && (
        <AlertTriangle
          className="h-3 w-3 shrink-0 text-destructive"
          aria-label={t("dataRequest.canvas.tableMissing")}
        />
      )}
    </>
  );

  const compactMarks = (
    <>
      {isLocked && (
        <Lock
          className="h-3.5 w-3.5 shrink-0 text-[var(--cb-amber)]"
          aria-label={t("dataRequest.rail.lockedHint")}
        />
      )}
      {isMissing && (
        <AlertTriangle
          className="h-3.5 w-3.5 shrink-0 text-destructive"
          aria-label={t("dataRequest.canvas.tableMissing")}
        />
      )}
    </>
  );

  const actions = (
    <>
      {onInspectTableData && catalogTable && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onInspectTableData(catalogTable);
          }}
          className="rounded-xs p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          title={t("visualSchema.node.openData")}
          aria-label={t("visualSchema.node.openData")}
          data-testid={`vs-open-data-${table.alias}`}
        >
          <ExternalLink className="h-3 w-3" />
        </button>
      )}
      {showComments && onPinComment && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPinComment({ tableId: table.id }, { x: e.clientX, y: e.clientY });
          }}
          className="rounded-xs p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          title={t("dataRequest.canvas.pinComment")}
          aria-label={`Comment on ${table.sqlName}`}
          data-testid={`comment-table-${table.alias}`}
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
        </button>
      )}
      {showFilters && (
        <SchemaFilterPopover
          tableId={table.id}
          columns={columns}
          filters={table.filters}
          canEdit={canEdit}
          onAdd={(filter) => onAddFilter(table.id, filter)}
          onRemove={(idx) => onRemoveFilter(table.id, idx)}
        />
      )}
      {canEdit && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemoveTables([table.id]);
          }}
          className="rounded-xs p-0.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          title={t("common.remove")}
          aria-label={`Remove ${table.sqlName}`}
          data-testid={`remove-table-${table.alias}`}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </>
  );

  const toolbar =
    showColumnSelection && canEdit && columns.length > 0 ? (
      <div className="flex items-center justify-between border-b border-border/40 bg-muted/15 px-2.5 py-1 text-[10px] text-muted-foreground">
        <span className="font-mono tabular-nums">
          {keepSet.size}/{columns.length} {t("dataRequest.canvas.columnsKept")}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSetTableColumns(
              table.id,
              allSelected ? [] : columns.map((c) => c.name),
            );
          }}
          className="font-mono font-semibold text-[var(--accent-ink)] hover:underline"
        >
          {allSelected
            ? t("dataRequest.canvas.selectNone")
            : t("dataRequest.canvas.selectAll")}
        </button>
      </div>
    ) : null;

  type Column = (typeof cardColumns)[number];

  const cardBody = (
    <TableCard<Column>
      title={leafName}
      fullName={table.sqlName}
      prefix={prefix || undefined}
      meta={
        rowCountLabel ? (
          <span title={t("visualSchema.node.estimatedRows")}>{rowCountLabel}</span>
        ) : undefined
      }
      chip={
        <span
          className={cn(
            "shrink-0 rounded-xs border border-border/40 bg-muted font-mono text-[10px] font-semibold text-foreground",
            compact ? "px-1.5 py-0.5" : "px-1 py-0.2",
          )}
        >
          {table.alias}
        </span>
      }
      marks={compact ? compactMarks : fullCardMarks}
      actions={compact ? undefined : actions}
      accentColor={accentColor}
      columns={cardColumns}
      collapsed={Boolean(table.collapsed)}
      onToggleCollapsed={() => onToggleCollapsed(table.id)}
      collapseLabel={t("visualSchema.node.collapse")}
      expandLabel={t("visualSchema.node.expand")}
      collapseTestId={`vs-collapse-${table.alias}`}
      compact={compact}
      selected={selected}
      className={cn(
        hasError && "border-destructive",
        isMissing && "opacity-65 grayscale",
        isHiddenRevealed && "border-dashed opacity-50",
      )}
      testId={`request-table-node-${table.alias}`}
      dataAttributes={{ "data-table-id": table.id }}
      toolbar={toolbar}
      empty={
        isMissing
          ? t("dataRequest.canvas.tableMissing")
          : t("dataRequest.rail.noColumns")
      }
      footer={
        hiddenColumns > 0 ? (
          <TableCardFooter testId={`vs-hidden-cols-${table.alias}`}>
            <EyeOff className="h-3 w-3 text-[var(--cb-amber)]" />
            <span>{t("visualSchema.node.hiddenColumns", { count: hiddenColumns })}</span>
          </TableCardFooter>
        ) : undefined
      }
      rowTestId={(col) => `col-row-${table.alias}-${col.name}`}
      rowClassName={(col) =>
        cn(
          joinedSet.has(col.name) &&
            "bg-[color-mix(in_oklab,var(--cb-select)_12%,transparent)]",
          lineage?.rowClassName(table.assetId, col.name),
        )
      }
      nameClassName={(col) =>
        showColumnSelection && !keepSet.has(col.name)
          ? "text-muted-foreground"
          : undefined
      }
      columnLead={
        showColumnSelection
          ? (col) => (
              <Checkbox
                checked={keepSet.has(col.name)}
                disabled={!canEdit}
                onCheckedChange={() => onToggleColumn(table.id, col.name)}
                aria-label={`${table.alias}.${col.name}`}
                data-testid={`col-check-${table.alias}-${col.name}`}
              />
            )
          : undefined
      }
      columnBadges={(col) =>
        col.access ? (
          <ColumnAccessChip
            action={col.access as ColumnAction}
            mask={col.mask as MaskKind | undefined}
            inClear={col.inClear}
            compact
          />
        ) : null
      }
      columnTrail={(col) => (
        <>
          {lineage?.trail(table.assetId, col.name)}
          {showComments && onPinComment && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPinComment(
                  { tableId: table.id, column: col.name },
                  { x: e.clientX, y: e.clientY },
                );
              }}
              className="hidden shrink-0 rounded-xs p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground group-hover:inline-flex"
              title={`${table.alias}.${col.name}`}
              aria-label={`Comment on ${table.alias}.${col.name}`}
              data-testid={`comment-col-${table.alias}-${col.name}`}
            >
              <MessageSquarePlus className="h-3 w-3" />
            </button>
          )}
        </>
      )}
      connectable={() => canEdit && !isMissing}
      handleClassName={(col) =>
        cn(
          joinedSet.has(col.name) && "vs-col-handle-joined",
          lineage?.handleClassName(table.assetId, col.name),
          !canEdit && "!opacity-35",
        )
      }
      handleTestId={(col, side) => `handle-${side}-${table.alias}-${col.name}`}
      onColumnClick={
        lineage
          ? (col, e) => {
              if (!lineage.has(table.assetId, col.name)) return;
              e.stopPropagation();
              lineage.onColumnClick(table.assetId, col.name);
            }
          : undefined
      }
    />
  );

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        {/* The card does not forward props; the trigger needs an element that does. */}
        <div>{cardBody}</div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        {canEdit && (
          <>
            <ContextMenuSub>
              <ContextMenuSubTrigger>
                {t("visualSchema.context.color")}
              </ContextMenuSubTrigger>
              <ContextMenuSubContent className="p-2">
                <TableColorSwatches
                  value={table.color}
                  compact
                  onChange={(color) => onSetColor(targetIds, color)}
                />
              </ContextMenuSubContent>
            </ContextMenuSub>
            <ContextMenuItem onClick={() => onFindLinks(targetIds)}>
              <Sparkles className="mr-2 h-3.5 w-3.5" />
              {t("visualSchema.context.findLinks")}
            </ContextMenuItem>
            <ContextMenuItem onClick={() => onRemoveLinks(targetIds)}>
              <Unlink className="mr-2 h-3.5 w-3.5" />
              {t("visualSchema.context.removeLinks")}
            </ContextMenuItem>
            {showColumnSelection && columns.length > 0 && (
              <>
                <ContextMenuSeparator />
                <ContextMenuItem
                  onClick={() => onSetTablesAllColumns(targetIds, true)}
                >
                  {t("dataRequest.canvas.selectAll")}
                </ContextMenuItem>
                <ContextMenuItem
                  onClick={() => onSetTablesAllColumns(targetIds, false)}
                >
                  {t("dataRequest.canvas.selectNone")}
                </ContextMenuItem>
              </>
            )}
            <ContextMenuSeparator />
          </>
        )}

        <ContextMenuItem
          onClick={() => onSetTablesCollapsed(targetIds, !table.collapsed)}
        >
          {table.collapsed
            ? t("visualSchema.node.expand")
            : t("visualSchema.node.collapse")}
        </ContextMenuItem>

        {canEdit && (
          <ContextMenuItem
            onClick={() => onSetHidden(targetIds, !table.hidden)}
          >
            <EyeOff className="mr-2 h-3.5 w-3.5" />
            {table.hidden
              ? t("visualSchema.context.unhide")
              : t("visualSchema.context.hide")}
          </ContextMenuItem>
        )}

        {onInspectTableData && catalogTable && (
          <ContextMenuItem onClick={() => onInspectTableData(catalogTable)}>
            <ExternalLink className="mr-2 h-3.5 w-3.5" />
            {t("visualSchema.node.openData")}
          </ContextMenuItem>
        )}

        {showComments && onPinComment && (
          <ContextMenuItem
            onClick={() =>
              onPinComment({ tableId: table.id }, { x: 240, y: 200 })
            }
          >
            <MessageSquarePlus className="mr-2 h-3.5 w-3.5" />
            {t("dataRequest.canvas.pinComment")}
          </ContextMenuItem>
        )}

        {canEdit && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem
              variant="destructive"
              onClick={() => onRemoveTables(targetIds)}
            >
              <Trash2 className="mr-2 h-3.5 w-3.5" />
              {t("visualSchema.context.remove")}
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
});

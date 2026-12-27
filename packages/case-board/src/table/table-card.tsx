"use client";

import * as React from "react";
import { Handle, Position } from "@xyflow/react";
import { ChevronDown, ChevronRight, KeyRound, Link2 } from "lucide-react";
import { cn } from "@workspace/ui/lib/utils";
import { colHandleId, SCHEMA_TABLE_WIDTH } from "./geometry";

/** One column as a table card draws it. */
export interface TableCardColumn {
  name: string;
  /** Shown instead of the name, which stays as the hover text. */
  label?: string;
  /** The type the scan recorded; "" or absent when the format has none. */
  type?: string | null;
  isPrimaryKey?: boolean | null;
  /** Read as a foreign key (drawn with a link mark when not a key). */
  isFk?: boolean;
  nullable?: boolean | null;
}

export interface TableCardProps<C extends TableCardColumn = TableCardColumn> {
  /** The table's own name (the last part of its qualified name). */
  title: string;
  /** Hover text of the name: the qualified name. */
  fullName?: string;
  /** Schema or database the table sits in, under the name. */
  prefix?: string;
  /** Right of the prefix: a row count, a source name. */
  meta?: React.ReactNode;
  /** Right of the name: an alias chip. */
  chip?: React.ReactNode;
  /** Right of the chip: lock, row filter, missing, … */
  marks?: React.ReactNode;
  /** Before the name, when the card cannot collapse: an icon. */
  icon?: React.ReactNode;
  /** Buttons at the header's right end. */
  actions?: React.ReactNode;
  /** The stripe along the top (full) or left edge (compact). */
  accentColor: string;
  columns: readonly C[];
  /** Folded to its header; the handles stay so lines keep their ends. */
  collapsed?: boolean;
  /** Draws the fold chevron when given. */
  onToggleCollapsed?: () => void;
  collapseLabel?: string;
  expandLabel?: string;
  collapseTestId?: string;
  /** Far zoom: the name alone. */
  compact?: boolean;
  /** While compact, stay as high as the node: lines still meet the card, and the name has room to be read. */
  compactFill?: boolean;
  selected?: boolean;
  /** Width fixed to the card's width (the canvas laid it out), not a minimum. */
  fixedWidth?: boolean;
  className?: string;
  testId?: string;
  /** Extra data attributes on the card. */
  dataAttributes?: Record<string, string>;
  /** Between the header and the columns (a "3/12 kept" bar). */
  toolbar?: React.ReactNode;
  /** What an empty column list says. */
  empty?: React.ReactNode;
  /** Under the columns ("+12 more columns", "2 hidden columns"). */
  footer?: React.ReactNode;

  // Per column -------------------------------------------------------------
  rowTestId?: (column: C) => string | undefined;
  rowClassName?: (column: C) => string | undefined;
  nameClassName?: (column: C) => string | undefined;
  /** Before the key mark: a checkbox. */
  columnLead?: (column: C) => React.ReactNode;
  /** Between the name and the type: an access chip. */
  columnBadges?: (column: C) => React.ReactNode;
  /** After the type: a comment button, a "continues" mark. */
  columnTrail?: (column: C) => React.ReactNode;
  connectable?: (column: C) => boolean;
  handleClassName?: (column: C, side: "l" | "r") => string | undefined;
  handleTestId?: (column: C, side: "l" | "r") => string | undefined;
  onColumnClick?: (column: C, event: React.MouseEvent) => void;
  onColumnEnter?: (column: C) => void;
  onColumnLeave?: (column: C) => void;
}

const HIDDEN_HANDLE = "!pointer-events-none !h-1 !w-1 !border-0 !bg-transparent !opacity-0";

/** Both of a column's handles, mounted but invisible: lines keep their ends while folded or zoomed out. */
function HiddenHandles({ columns }: { columns: readonly TableCardColumn[] }) {
  return (
    <>
      {columns.map((col) => (
        <React.Fragment key={col.name}>
          <Handle
            type="source"
            position={Position.Left}
            id={colHandleId("l", col.name)}
            isConnectable={false}
            className={HIDDEN_HANDLE}
          />
          <Handle
            type="source"
            position={Position.Right}
            id={colHandleId("r", col.name)}
            isConnectable={false}
            className={HIDDEN_HANDLE}
          />
        </React.Fragment>
      ))}
    </>
  );
}

/** "varchar(255)" → "varchar", with "?" when the column may be empty. */
export function shortColumnType(column: TableCardColumn): string {
  const short = column.type ? column.type.split("(")[0] ?? "" : "";
  return short && column.nullable === true ? `${short}?` : short;
}

/**
 * A table and its columns, the way every canvas draws one: a header with its
 * name and where it lives, then one row per column with a handle on either
 * side, its key mark and its type. What a canvas adds (checkboxes, access
 * chips, lineage marks, buttons) goes in through the slots, so Visual Schema,
 * the Data Product builder and Explore draw the same card.
 */
function TableCardInner<C extends TableCardColumn>(props: TableCardProps<C>) {
  const {
    title,
    fullName,
    prefix,
    meta,
    chip,
    marks,
    icon,
    actions,
    accentColor,
    columns,
    collapsed,
    onToggleCollapsed,
    collapseLabel = "Collapse",
    expandLabel = "Expand",
    collapseTestId,
    compact,
    compactFill,
    selected,
    fixedWidth,
    className,
    testId,
    dataAttributes,
    toolbar,
    empty,
    footer,
    rowTestId,
    rowClassName,
    nameClassName,
    columnLead,
    columnBadges,
    columnTrail,
    connectable,
    handleClassName,
    handleTestId,
    onColumnClick,
    onColumnEnter,
    onColumnLeave,
  } = props;

  if (compact) {
    return (
      <div
        className={cn(
          "flex min-h-[52px] flex-col justify-center rounded-xs border border-border bg-card px-3 py-2 text-card-foreground",
          compactFill && "h-full",
          selected && "outline-2 outline-[var(--cb-select)] outline-offset-1",
          className,
        )}
        style={{ width: SCHEMA_TABLE_WIDTH, borderLeftWidth: 4, borderLeftColor: accentColor }}
        data-testid={testId}
        data-lod="compact"
        {...dataAttributes}
      >
        <div className={cn("flex items-center gap-1.5", compactFill && "flex-wrap")}>
          <span
            className={cn(
              "font-mono font-bold",
              compactFill ? "line-clamp-3 break-all text-[26px] leading-tight" : "truncate text-sm",
            )}
          >
            {title}
          </span>
          {chip}
          {marks}
        </div>
        {prefix && <div className={cn("mt-0.5 truncate font-mono text-muted-foreground", compactFill ? "text-lg" : "text-[10px]")}>{prefix}</div>}
        <HiddenHandles columns={columns} />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative overflow-visible rounded-xs border border-border bg-card text-card-foreground",
        selected && "outline-2 outline-[var(--cb-select)] outline-offset-1",
        className,
      )}
      style={{
        ...(fixedWidth ? { width: SCHEMA_TABLE_WIDTH } : { minWidth: SCHEMA_TABLE_WIDTH }),
        borderTopWidth: 3,
        borderTopColor: accentColor,
      }}
      data-testid={testId}
      data-lod="full"
      {...dataAttributes}
    >
      <div className="flex h-12 items-center gap-1 border-b border-border/50 bg-muted/30 px-2">
        {onToggleCollapsed ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCollapsed();
            }}
            className="shrink-0 self-start mt-1.5 rounded-xs p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label={collapsed ? expandLabel : collapseLabel}
            data-testid={collapseTestId}
          >
            {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        ) : (
          icon && <span className="shrink-0 self-start mt-1.5 text-muted-foreground">{icon}</span>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate font-mono text-xs font-semibold" title={fullName ?? title}>
              {title}
            </span>
            {chip}
            {marks}
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
            {prefix && <span className="truncate">{prefix}</span>}
            {meta && <span className="ml-auto shrink-0 tabular-nums">{meta}</span>}
          </div>
        </div>

        {actions && <div className="flex shrink-0 items-center gap-0.5 self-start mt-1">{actions}</div>}
      </div>

      {!collapsed && toolbar}

      {collapsed ? (
        <HiddenHandles columns={columns} />
      ) : (
        <div className="nodrag divide-y divide-border/30 overflow-visible">
          {columns.length === 0 ? (
            empty !== undefined && (
              <div className="px-2.5 py-3 text-center text-[11px] text-muted-foreground">{empty}</div>
            )
          ) : (
            columns.map((col) => {
              const typeDisplay = shortColumnType(col);
              const canConnect = connectable?.(col) ?? false;
              return (
                <div
                  key={col.name}
                  className={cn(
                    "group relative flex h-6 items-center gap-1.5 px-2.5 text-xs hover:bg-muted/40",
                    onColumnClick && "cursor-pointer",
                    rowClassName?.(col),
                  )}
                  data-testid={rowTestId?.(col)}
                  data-column={col.name}
                  onClick={onColumnClick ? (e) => onColumnClick(col, e) : undefined}
                  onMouseEnter={onColumnEnter ? () => onColumnEnter(col) : undefined}
                  onMouseLeave={onColumnLeave ? () => onColumnLeave(col) : undefined}
                >
                  <Handle
                    type="source"
                    position={Position.Left}
                    id={colHandleId("l", col.name)}
                    isConnectable={canConnect}
                    className={cn("vs-col-handle !-left-1.5", handleClassName?.(col, "l"))}
                    data-testid={handleTestId?.(col, "l")}
                  />
                  {columnLead?.(col)}
                  {col.isPrimaryKey ? (
                    <KeyRound className="h-3 w-3 shrink-0 text-[var(--cb-amber)]" aria-label="PK" />
                  ) : col.isFk ? (
                    <Link2 className="h-3 w-3 shrink-0 text-[var(--cb-violet)]" aria-label="FK" />
                  ) : null}
                  <span
                    className={cn(
                      "min-w-0 flex-1 whitespace-nowrap font-mono text-[11px]",
                      fixedWidth && "truncate",
                      nameClassName?.(col),
                    )}
                    title={col.name}
                  >
                    {col.label ?? col.name}
                  </span>
                  {columnBadges?.(col)}
                  {typeDisplay && (
                    <span className="shrink-0 font-mono text-[9px] uppercase text-muted-foreground">{typeDisplay}</span>
                  )}
                  {columnTrail?.(col)}
                  <Handle
                    type="source"
                    position={Position.Right}
                    id={colHandleId("r", col.name)}
                    isConnectable={canConnect}
                    className={cn("vs-col-handle !-right-1.5", handleClassName?.(col, "r"))}
                    data-testid={handleTestId?.(col, "r")}
                  />
                </div>
              );
            })
          )}
        </div>
      )}

      {!collapsed && footer}
    </div>
  );
}

export const TableCard = React.memo(TableCardInner) as typeof TableCardInner;

/** The "+N more" or "N hidden" line under a card's columns. */
export function TableCardFooter({
  children,
  onClick,
  testId,
  className,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  testId?: string;
  className?: string;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={
        onClick
          ? (e: React.MouseEvent) => {
              e.stopPropagation();
              onClick();
            }
          : undefined
      }
      className={cn(
        "nodrag flex h-[26px] w-full items-center gap-1 border-t border-border/40 bg-muted/20 px-2.5 font-mono text-[10px] text-muted-foreground",
        onClick && "hover:bg-muted/50 hover:text-foreground",
        className,
      )}
      data-testid={testId}
    >
      {children}
    </Tag>
  );
}

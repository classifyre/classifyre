"use client";

import * as React from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  AlertTriangle,
  ArrowLeft,
  Code2,
  GripVertical,
  Play,
  Sigma,
  Sparkles,
  SquareFunction,
  Table2,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { resultTypeFits } from "@workspace/schemas/visual-query";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@workspace/ui/components/context-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import type { AggregateFn } from "../lib/result-calc";
import type { ResultRow } from "../lib/result-spec";
import {
  RESULT_ADD_HANDLE,
  RESULT_NODE_WIDTH,
  resultRowHandleId,
  type ResultTableChoice,
  type SchemaResultFlowNode,
  type VisualSchemaResultApi,
} from "../types";
import { ResultAddColumn } from "./result-add-column";
import { ResultChips } from "./result-chips";

const ROW_MIME = "application/x-classifyre-result-row";
const HANDLE =
  "vs-col-handle !-left-1.5";

/**
 * The result table: what the query returns, one row per column, always on
 * the canvas. Columns can be asked for before anything feeds them, linked
 * from the tables, calculated, described and reordered.
 */
export const SchemaResultNode = React.memo(function SchemaResultNode({
  data,
}: NodeProps<SchemaResultFlowNode>) {
  const { t } = useTranslation();
  const {
    api,
    canEdit,
    tables,
    selectedName,
    onSelectColumn,
    onOpenPreview,
    connecting,
  } = data;
  const rows = api.rows;
  const waiting = rows.filter((r) => r.source.kind === "none").length;

  // Say what automatic linking did, once per run.
  const noticeAt = api.notice?.at;
  const lastNotice = React.useRef(noticeAt);
  React.useEffect(() => {
    if (!noticeAt || noticeAt === lastNotice.current) return;
    lastNotice.current = noticeAt;
    const { linked, total } = api.notice!;
    if (total === 0) toast.info(t("visualSchema.result.nothingToLink"));
    else toast.success(t("visualSchema.result.linkedToast", { linked, total }));
  }, [noticeAt, api.notice, t]);

  const aliasOf = React.useCallback(
    (tableId: string) => tables.find((tbl) => tbl.id === tableId)?.alias ?? "?",
    [tables],
  );

  return (
    <div
      className="relative overflow-visible rounded-xs border-2 border-foreground bg-card text-card-foreground"
      style={{ width: RESULT_NODE_WIDTH }}
      data-testid="vs-result"
      data-mode={api.mode}
    >
      <Handle
        type="source"
        position={Position.Left}
        id={RESULT_ADD_HANDLE}
        isConnectable={canEdit && !api.writtenInSql}
        className="!left-0 !top-6 !h-6 !w-1.5 !rounded-none !border-0 !bg-transparent"
      />
      <div className="vs-result-drag flex h-11 cursor-grab items-center gap-1.5 bg-foreground px-2.5 text-background active:cursor-grabbing">
        <Table2 className="size-3.5 shrink-0" aria-hidden />
        <span className="font-mono text-xs font-bold tracking-[0.14em] uppercase">
          {t("visualSchema.result.title")}
        </span>
        <span className="font-mono text-[10px] opacity-70">
          · {t("visualSchema.result.columns", { count: rows.length })}
        </span>
        <div className="nodrag ml-auto flex items-center gap-0.5">
          {canEdit && api.fillWithAi && waiting > 0 && (
            <HeaderButton
              label={t("visualSchema.result.fillWithAi")}
              onClick={api.fillWithAi}
              testId="vs-result-fill-ai"
            >
              <Sparkles className="size-3.5" aria-hidden />
            </HeaderButton>
          )}
          {canEdit && waiting > 0 && tables.length > 0 && (
            <HeaderButton
              label={t("visualSchema.result.linkColumns")}
              onClick={() => api.linkAll()}
              testId="vs-result-link-all"
            >
              <Wand2 className="size-3.5" aria-hidden />
            </HeaderButton>
          )}
          {onOpenPreview && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenPreview();
              }}
              disabled={!api.sql.trim()}
              className="ml-1 inline-flex h-7 items-center gap-1 rounded-xs bg-background px-2 font-mono text-[10px] font-semibold tracking-wide text-foreground uppercase hover:bg-muted disabled:opacity-50"
              data-testid="vs-result-preview"
            >
              <Play className="size-3" aria-hidden />
              {t("visualSchema.result.preview")}
            </button>
          )}
        </div>
      </div>

      {api.writtenInSql && (
        <div
          className="flex items-start gap-1.5 border-b border-border/60 bg-[var(--cb-amber-soft)]/40 px-2.5 py-1.5 text-[10px] leading-snug"
          data-testid="vs-result-written-in-sql"
        >
          <Code2 className="mt-px size-3 shrink-0" aria-hidden />
          {t("visualSchema.result.writtenInSql")}
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyResult api={api} canEdit={canEdit} />
      ) : (
        <div className="nodrag divide-y divide-border/40" role="list">
          {rows.map((row, index) => (
            <ResultRowView
              key={row.name}
              row={row}
              index={index}
              api={api}
              tables={tables}
              canEdit={canEdit}
              selected={selectedName === row.name}
              aliasOf={aliasOf}
              onSelect={() => onSelectColumn(row.name)}
              onOpenFormula={data.onOpenFormula}
            />
          ))}
        </div>
      )}

      {connecting && canEdit && !api.writtenInSql && (
        <div className="pointer-events-none border-t-2 border-dashed border-foreground/60 bg-muted/40 px-2.5 py-2 text-center text-[10px] text-muted-foreground">
          {t("visualSchema.result.dropHere")}
        </div>
      )}

      {canEdit && !api.writtenInSql && rows.length > 0 && (
        <div className="border-t border-border/60">
          <ResultAddColumn api={api} />
        </div>
      )}
      {!api.writtenInSql && (
        <ResultChips
          api={api}
          tables={tables}
          canEdit={canEdit}
          onAddFilter={data.onAddFilter}
          onRemoveFilter={data.onRemoveFilter}
        />
      )}
    </div>
  );
});

function HeaderButton({
  label,
  onClick,
  testId,
  children,
}: {
  label: string;
  onClick: () => void;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
          className="rounded-xs p-1 hover:bg-background/20"
          aria-label={label}
          data-testid={testId}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function EmptyResult({
  api,
  canEdit,
}: {
  api: VisualSchemaResultApi;
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="nodrag space-y-1 px-2.5 pt-3 pb-1" data-testid="vs-result-empty">
      <p className="text-sm font-semibold">{t("visualSchema.result.emptyTitle")}</p>
      {canEdit && (
        <>
          <p className="text-[11px] text-muted-foreground">
            {t("visualSchema.result.emptyAdd")}
          </p>
          <div className="-mx-2">
            <ResultAddColumn api={api} />
          </div>
          <p className="text-[11px] text-muted-foreground">
            {t("visualSchema.result.emptyOr")}
          </p>
          {api.fillWithAi && (
            <button
              type="button"
              onClick={api.fillWithAi}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-ink)] hover:underline"
            >
              <Sparkles className="size-3" aria-hidden />
              {t("visualSchema.result.emptyAi")}
            </button>
          )}
        </>
      )}
    </div>
  );
}

const SOURCE_KEYS: Record<AggregateFn, string> = {
  count: "visualSchema.result.source.count",
  count_distinct: "visualSchema.result.source.count_distinct",
  sum: "visualSchema.result.source.sum",
  avg: "visualSchema.result.source.avg",
  min: "visualSchema.result.source.min",
  max: "visualSchema.result.source.max",
};

/** "varchar(255)" → "VARCHAR". */
function shortType(type: string | null): string {
  return type ? (type.split("(")[0] ?? "").trim().toUpperCase() : "";
}

function ResultRowView({
  row,
  index,
  api,
  tables,
  canEdit,
  selected,
  aliasOf,
  onSelect,
  onOpenFormula,
}: {
  row: ResultRow;
  index: number;
  api: VisualSchemaResultApi;
  tables: ResultTableChoice[];
  canEdit: boolean;
  selected: boolean;
  aliasOf: (tableId: string) => string;
  onSelect: () => void;
  onOpenFormula?: (name: string) => void;
}) {
  const { t } = useTranslation();
  const [renaming, setRenaming] = React.useState(false);
  // Where a dragged row would land: above this row, or below it.
  const [dropAt, setDropAt] = React.useState<"before" | "after" | null>(null);
  const choices = api.choices[row.name];
  const editable = canEdit;
  const source = row.source;
  const typeLabel = shortType(row.actualType);

  const sourceLabel = (() => {
    switch (source.kind) {
      case "column":
        return (
          <span className="inline-flex min-w-0 items-center gap-0.5">
            <ArrowLeft className="size-3 shrink-0" aria-hidden />
            <span className="truncate">{`${aliasOf(source.tableId)}.${source.column}`}</span>
          </span>
        );
      case "aggregate":
        return (
          <span className="inline-flex min-w-0 items-center gap-0.5" title={source.text}>
            <Sigma className="size-3 shrink-0" aria-hidden />
            <span className="truncate">
              {t(SOURCE_KEYS[source.fn] as "visualSchema.result.source.count", {
                column: source.column ?? "",
              })}
            </span>
          </span>
        );
      case "formula":
        return (
          <span className="inline-flex min-w-0 items-center gap-0.5" title={source.text}>
            <SquareFunction className="size-3 shrink-0" aria-hidden />
            {t("visualSchema.result.source.formula")}
          </span>
        );
      case "sql":
        return t("visualSchema.result.source.fromSql");
      case "none":
        return choices?.length ? null : (
          <span className="inline-flex items-center gap-0.5 text-[var(--cb-amber)]">
            <AlertTriangle className="size-3 shrink-0" aria-hidden />
            {t("visualSchema.result.source.needsSource")}
          </span>
        );
    }
  })();

  const rowBody = (
    <div
      role="listitem"
      tabIndex={0}
      className={cn(
        "group relative flex min-h-7 cursor-pointer items-start gap-1 py-1 pr-2 pl-1.5 text-xs outline-none hover:bg-muted/40 focus-visible:bg-muted/60",
        source.kind === "none" &&
          "border-l-2 border-dashed border-l-[var(--cb-amber)] bg-[var(--cb-amber-soft)]/25",
        row.typeMismatch && "bg-[var(--cb-amber-soft)]/40",
        selected && "bg-[color-mix(in_oklab,var(--cb-select)_16%,transparent)]",
        dropAt === "before" && "shadow-[inset_0_2px_0_var(--foreground)]",
        dropAt === "after" && "shadow-[inset_0_-2px_0_var(--foreground)]",
      )}
      data-testid={`vs-result-row-${row.name}`}
      data-state={source.kind}
      data-mismatch={row.typeMismatch ? "true" : undefined}
      data-declared={row.declared ? "true" : undefined}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") onSelect();
        if (e.key === "F2" && editable && !api.writtenInSql) setRenaming(true);
      }}
      onDoubleClick={() => editable && !api.writtenInSql && setRenaming(true)}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(ROW_MIME)) return;
        e.preventDefault();
        const box = e.currentTarget.getBoundingClientRect();
        setDropAt(e.clientY > box.top + box.height / 2 ? "after" : "before");
      }}
      onDragLeave={() => setDropAt(null)}
      onDrop={(e) => {
        const name = e.dataTransfer.getData(ROW_MIME);
        const at = dropAt;
        setDropAt(null);
        if (!name || name === row.name) return;
        e.preventDefault();
        const from = api.rows.findIndex((r) => r.name === name);
        // Where it goes in the list once it has left its old place.
        const slot = at === "after" ? index + 1 : index;
        api.moveColumn(name, from < slot ? slot - 1 : slot);
      }}
    >
      <Handle
        type="source"
        position={Position.Left}
        id={resultRowHandleId(row.name)}
        isConnectable={editable && !api.writtenInSql}
        className={cn(HANDLE, "!top-3.5")}
      />
      {editable ? (
        <span
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(ROW_MIME, row.name);
            e.dataTransfer.effectAllowed = "move";
          }}
          className="mt-0.5 cursor-grab text-muted-foreground/50 opacity-0 group-hover:opacity-100 focus:opacity-100"
          aria-label={t("visualSchema.result.reorder", { name: row.name })}
        >
          <GripVertical className="size-3" aria-hidden />
        </span>
      ) : (
        <span className="w-3" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {renaming ? (
            <RenameInput
              name={row.name}
              onDone={(next) => {
                setRenaming(false);
                if (next === null || next === row.name) return;
                const error = api.updateColumn(row.name, { name: next });
                if (error) toast.error(t(`visualSchema.result.errors.${error}`, { name: next }));
              }}
            />
          ) : (
            <span
              className={cn(
                "truncate font-mono text-[11px] font-semibold",
                !row.declared && source.kind !== "none" && "font-normal",
              )}
              title={row.name}
            >
              {row.name}
            </span>
          )}
          {row.typeMismatch ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[9px] text-[var(--cb-amber)] uppercase">
                  <AlertTriangle className="size-2.5" aria-hidden />
                  {typeLabel}
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {t("visualSchema.result.mismatch", {
                  expected: t(`visualSchema.result.expect.${row.type!}`),
                  actual: typeLabel,
                })}
              </TooltipContent>
            </Tooltip>
          ) : typeLabel ? (
            <span className="shrink-0 font-mono text-[9px] text-muted-foreground uppercase">
              {typeLabel}
            </span>
          ) : row.type && row.type !== "any" ? (
            <span className="shrink-0 font-mono text-[9px] text-muted-foreground/70 uppercase">
              {t(`visualSchema.result.types.${row.type}`)}
            </span>
          ) : null}
        </div>
        {row.description && (
          <p className="truncate text-[10px] leading-tight text-muted-foreground" title={row.description}>
            {row.description}
          </p>
        )}
      </div>
      <div className="mt-px flex max-w-[48%] shrink-0 items-center font-mono text-[10px] text-muted-foreground">
        {sourceLabel}
        {source.kind === "none" && choices?.length ? (
          <WhichOne
            name={row.name}
            options={choices}
            aliasOf={aliasOf}
            onPick={(target) => api.link(row.name, target)}
            disabled={!editable}
          />
        ) : null}
      </div>
    </div>
  );

  if (!editable || api.writtenInSql) return rowBody;

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{rowBody}</ContextMenuTrigger>
      <RowMenu
        row={row}
        api={api}
        tables={tables}
        onDescribe={onSelect}
        onRename={() => setRenaming(true)}
        onOpenFormula={onOpenFormula}
      />
    </ContextMenu>
  );
}

function RenameInput({
  name,
  onDone,
}: {
  name: string;
  onDone: (next: string | null) => void;
}) {
  const [value, setValue] = React.useState(name);
  const done = React.useRef(false);
  const finish = (next: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(next);
  };
  return (
    <input
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(value.trim());
        if (e.key === "Escape") finish(null);
      }}
      onBlur={() => finish(value.trim())}
      className="h-5 min-w-0 flex-1 rounded-xs border border-foreground bg-background px-1 font-mono text-[11px] outline-none"
      data-testid="vs-result-rename"
    />
  );
}

function WhichOne({
  name,
  options,
  aliasOf,
  onPick,
  disabled,
}: {
  name: string;
  options: { tableId: string; column: string }[];
  aliasOf: (tableId: string) => string;
  onPick: (target: { tableId: string; column: string }) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-0.5 rounded-xs border border-[var(--cb-amber)] bg-background px-1 py-px font-sans text-[10px] font-semibold text-foreground hover:bg-muted"
          data-testid={`vs-result-which-${name}`}
        >
          {t("visualSchema.result.whichOne")}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 p-1.5">
        <p className="px-1.5 pb-1 text-[11px] text-muted-foreground">
          {t("visualSchema.result.whichOneHint", { name })}
        </p>
        {options.map((option) => (
          <button
            key={`${option.tableId}:${option.column}`}
            type="button"
            onClick={() => onPick(option)}
            className="block w-full rounded-xs px-1.5 py-1 text-left font-mono text-[11px] hover:bg-muted"
          >
            {`${aliasOf(option.tableId)}.${option.column}`}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

const NUMERIC_FNS: Exclude<AggregateFn, "count" | "count_distinct">[] = [
  "sum",
  "avg",
  "min",
  "max",
];

function RowMenu({
  row,
  api,
  tables,
  onDescribe,
  onRename,
  onOpenFormula,
}: {
  row: ResultRow;
  api: VisualSchemaResultApi;
  tables: ResultTableChoice[];
  onDescribe: () => void;
  onRename: () => void;
  onOpenFormula?: (name: string) => void;
}) {
  const { t } = useTranslation();
  const columnItems = (
    pick: (tableId: string, column: string) => void,
    filter: (type: string | null | undefined) => boolean = () => true,
  ) => {
    const items = tables.flatMap((table) =>
      table.columns
        .filter((c) => filter(c.type))
        .map((c) => (
          <ContextMenuItem
            key={`${table.id}:${c.name}`}
            onSelect={() => pick(table.id, c.name)}
            className="font-mono text-xs"
          >
            {`${table.alias}.${c.name}`}
          </ContextMenuItem>
        )),
    );
    return items.length ? (
      items
    ) : (
      <ContextMenuItem disabled className="text-xs">
        {t("visualSchema.result.menu.noColumns")}
      </ContextMenuItem>
    );
  };
  const numeric = (type: string | null | undefined) =>
    Boolean(type) && resultTypeFits("decimal", type) && !resultTypeFits("text", type);

  return (
    <ContextMenuContent className="w-56">
      <ContextMenuLabel className="truncate font-mono text-xs">{row.name}</ContextMenuLabel>
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={onDescribe}>
        {t("visualSchema.result.menu.describe")}
      </ContextMenuItem>
      <ContextMenuItem onSelect={onRename}>
        {t("visualSchema.result.menu.rename")}
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuSub>
        <ContextMenuSubTrigger>{t("visualSchema.result.menu.linkTo")}</ContextMenuSubTrigger>
        <ContextMenuSubContent className="max-h-72 w-56 overflow-y-auto">
          {columnItems((tableId, column) => api.link(row.name, { tableId, column }))}
        </ContextMenuSubContent>
      </ContextMenuSub>
      <ContextMenuSub>
        <ContextMenuSubTrigger>{t("visualSchema.result.menu.calculate")}</ContextMenuSubTrigger>
        <ContextMenuSubContent className="w-52">
          <ContextMenuItem onSelect={() => api.calculate(row.name, { fn: "count" })}>
            {t("visualSchema.result.menu.countRows")}
          </ContextMenuItem>
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              {t("visualSchema.result.menu.countDistinct")}
            </ContextMenuSubTrigger>
            <ContextMenuSubContent className="max-h-72 w-56 overflow-y-auto">
              {columnItems((tableId, column) =>
                api.calculate(row.name, { fn: "count_distinct", tableId, column }),
              )}
            </ContextMenuSubContent>
          </ContextMenuSub>
          {NUMERIC_FNS.map((fn) => (
            <ContextMenuSub key={fn}>
              <ContextMenuSubTrigger>{t(`visualSchema.result.menu.${fn}`)}</ContextMenuSubTrigger>
              <ContextMenuSubContent className="max-h-72 w-56 overflow-y-auto">
                {columnItems(
                  (tableId, column) => api.calculate(row.name, { fn, tableId, column }),
                  fn === "min" || fn === "max" ? undefined : numeric,
                )}
              </ContextMenuSubContent>
            </ContextMenuSub>
          ))}
          {onOpenFormula && (
            <>
              <ContextMenuSeparator />
              <ContextMenuItem onSelect={() => onOpenFormula(row.name)}>
                {t("visualSchema.result.menu.formula")}
              </ContextMenuItem>
            </>
          )}
        </ContextMenuSubContent>
      </ContextMenuSub>
      {row.source.kind !== "none" && (
        <ContextMenuItem onSelect={() => api.unlink(row.name)}>
          {t("visualSchema.result.menu.unlink")}
        </ContextMenuItem>
      )}
      <ContextMenuSeparator />
      <ContextMenuItem
        onSelect={() => api.removeColumn(row.name)}
        className="text-destructive focus:text-destructive"
      >
        {t("visualSchema.result.menu.remove")}
      </ContextMenuItem>
    </ContextMenuContent>
  );
}

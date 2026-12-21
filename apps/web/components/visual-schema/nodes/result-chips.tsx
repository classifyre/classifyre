"use client";

import * as React from "react";
import {
  ArrowDownNarrowWide,
  ArrowUpNarrowWide,
  Code2,
  CopyMinus,
  Filter,
  Layers,
  ListOrdered,
  Plus,
  X,
} from "lucide-react";
import type { VisualQueryFilter } from "@workspace/schemas/visual-query";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import type { ResultOrdering } from "../lib/result-calc";
import type { ResultTableChoice, VisualSchemaResultApi } from "../types";
import { SchemaFilterPopover } from "./schema-filter-popover";

const CHIP =
  "inline-flex h-6 items-center gap-1 rounded-xs border border-border bg-background px-1.5 font-mono text-[10px] text-foreground hover:bg-muted disabled:pointer-events-none";
const CHIP_ON = "border-foreground bg-muted font-semibold";

/**
 * What applies to the whole result: which rows (filters on the tables), in
 * which order, how many, without duplicates, and whether it is grouped.
 */
export function ResultChips({
  api,
  tables,
  canEdit,
  onAddFilter,
  onRemoveFilter,
}: {
  api: VisualSchemaResultApi;
  tables: ResultTableChoice[];
  canEdit: boolean;
  onAddFilter: (tableId: string, filter: VisualQueryFilter) => void;
  onRemoveFilter: (tableId: string, indexOrId: number | string) => void;
}) {
  const { t } = useTranslation();
  const filterCount = tables.reduce((n, table) => n + table.filters.length, 0);
  const ordering = api.ordering;

  return (
    <div
      className="nodrag flex flex-wrap items-center gap-1 border-t border-border/60 bg-muted/20 px-2 py-1.5"
      data-testid="vs-result-chips"
    >
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(CHIP, filterCount > 0 && CHIP_ON)}
            data-testid="vs-result-filter"
          >
            <Filter className="size-3" aria-hidden />
            {filterCount > 0
              ? t("visualSchema.result.chips.filterCount", { count: filterCount })
              : t("visualSchema.result.chips.filter")}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 space-y-1.5 p-2">
          <p className="text-[11px] text-muted-foreground">
            {tables.length
              ? t("visualSchema.result.chips.filterHint")
              : t("visualSchema.result.chips.noTables")}
          </p>
          {tables.map((table) => (
            <div
              key={table.id}
              className="flex items-center justify-between gap-2 rounded-xs border border-border px-2 py-1"
            >
              <span className="font-mono text-[11px]">{table.alias}</span>
              <SchemaFilterPopover
                tableId={table.id}
                columns={table.columns}
                filters={table.filters}
                canEdit={canEdit}
                onAdd={(filter) => onAddFilter(table.id, filter)}
                onRemove={(index) => onRemoveFilter(table.id, index)}
              />
            </div>
          ))}
        </PopoverContent>
      </Popover>

      {ordering ? (
        <>
          <SortChip api={api} ordering={ordering} canEdit={canEdit} />
          <LimitChip api={api} ordering={ordering} canEdit={canEdit} />
        </>
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className={cn(CHIP, "cursor-default")} data-testid="vs-result-tail">
              <Code2 className="size-3" aria-hidden />
              {t("visualSchema.result.chips.keptAsWritten")}
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs font-mono text-[11px]">
            {api.tail}
          </TooltipContent>
        </Tooltip>
      )}

      <button
        type="button"
        aria-pressed={api.distinct}
        disabled={!canEdit}
        onClick={() => api.setDistinct(!api.distinct)}
        className={cn(CHIP, api.distinct && CHIP_ON)}
        data-testid="vs-result-distinct"
      >
        <CopyMinus className="size-3" aria-hidden />
        {t("visualSchema.result.chips.distinct")}
      </button>

      {api.groupedBy.length > 0 || isGroupedWithoutColumns(api) ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              className={cn(CHIP, CHIP_ON, "max-w-full cursor-default")}
              data-testid="vs-result-grouped"
            >
              <Layers className="size-3 shrink-0" aria-hidden />
              <span className="truncate">
                {api.groupedBy.length
                  ? t("visualSchema.result.chips.grouped", {
                      names: api.groupedBy.join(", "),
                    })
                  : t("visualSchema.result.chips.groupedNone")}
              </span>
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            {t("visualSchema.result.chips.groupedHint")}
          </TooltipContent>
        </Tooltip>
      ) : null}
    </div>
  );
}

function isGroupedWithoutColumns(api: VisualSchemaResultApi): boolean {
  return (
    api.groupedBy.length === 0 &&
    api.rows.some((r) => r.source.kind === "aggregate") &&
    !api.rows.some((r) => r.source.kind === "column")
  );
}

function SortChip({
  api,
  ordering,
  canEdit,
}: {
  api: VisualSchemaResultApi;
  ordering: ResultOrdering;
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  const names = api.rows
    .filter((r) => r.source.kind !== "none")
    .map((r) => r.name);
  const unused = names.filter(
    (name) => !ordering.sort.some((s) => s.name.toLowerCase() === name.toLowerCase()),
  );
  const set = (sort: ResultOrdering["sort"]) => api.setOrdering({ ...ordering, sort });
  const label = ordering.sort.length
    ? t("visualSchema.result.chips.sortBy", {
        names: ordering.sort.map((s) => s.name).join(", "),
      })
    : t("visualSchema.result.chips.sort");

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(CHIP, ordering.sort.length > 0 && CHIP_ON, "max-w-[160px]")}
          data-testid="vs-result-sort"
        >
          <ListOrdered className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 space-y-1.5 p-2">
        {ordering.sort.map((term, index) => (
          <div key={term.name} className="flex items-center gap-1.5">
            <span className="min-w-0 flex-1 truncate font-mono text-[11px]">{term.name}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-6 gap-1 px-1.5 text-[10px]"
              disabled={!canEdit}
              onClick={() =>
                set(
                  ordering.sort.map((s, i) =>
                    i === index ? { ...s, dir: s.dir === "asc" ? "desc" : "asc" } : s,
                  ),
                )
              }
            >
              {term.dir === "asc" ? (
                <ArrowUpNarrowWide className="size-3" aria-hidden />
              ) : (
                <ArrowDownNarrowWide className="size-3" aria-hidden />
              )}
              {t(`visualSchema.result.chips.${term.dir}`)}
            </Button>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => set(ordering.sort.filter((_, i) => i !== index))}
              className="rounded-xs p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={t("visualSchema.result.chips.removeSort", { name: term.name })}
            >
              <X className="size-3" aria-hidden />
            </button>
          </div>
        ))}
        {canEdit && unused.length > 0 && (
          <Select
            value=""
            onValueChange={(name) => set([...ordering.sort, { name, dir: "asc" }])}
          >
            <SelectTrigger className="h-7 text-xs" data-testid="vs-result-sort-add">
              <Plus className="size-3" aria-hidden />
              <SelectValue placeholder={t("visualSchema.result.chips.addSort")} />
            </SelectTrigger>
            <SelectContent>
              {unused.map((name) => (
                <SelectItem key={name} value={name} className="font-mono text-xs">
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </PopoverContent>
    </Popover>
  );
}

function LimitChip({
  api,
  ordering,
  canEdit,
}: {
  api: VisualSchemaResultApi;
  ordering: ResultOrdering;
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);
  const [value, setValue] = React.useState(ordering.limit?.toString() ?? "");
  React.useEffect(() => {
    if (open) setValue(ordering.limit?.toString() ?? "");
  }, [open, ordering.limit]);
  const apply = (limit: number | null) => {
    api.setOrdering({ ...ordering, limit });
    setOpen(false);
  };
  const parsed = Number.parseInt(value, 10);
  const valid = Number.isFinite(parsed) && parsed > 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(CHIP, ordering.limit !== null && CHIP_ON)}
          data-testid="vs-result-limit"
        >
          {ordering.limit !== null
            ? t("visualSchema.result.chips.limitN", { count: ordering.limit })
            : t("visualSchema.result.chips.limit")}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-2">
        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) apply(parsed);
          }}
        >
          <Input
            type="number"
            min={1}
            value={value}
            disabled={!canEdit}
            onChange={(e) => setValue(e.target.value)}
            placeholder={t("visualSchema.result.chips.limitPlaceholder")}
            className="h-7 text-xs"
            data-testid="vs-result-limit-input"
          />
          <Button type="submit" size="sm" className="h-7" disabled={!canEdit || !valid}>
            {t("visualSchema.result.chips.apply")}
          </Button>
        </form>
        {ordering.limit !== null && canEdit && (
          <button
            type="button"
            onClick={() => apply(null)}
            className="mt-1.5 text-[11px] text-muted-foreground underline-offset-2 hover:underline"
          >
            {t("visualSchema.result.chips.noLimit")}
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}

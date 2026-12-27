"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown, Search } from "lucide-react";
import { Input } from "@workspace/ui/components/input";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@workspace/ui/components/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import { cn } from "@workspace/ui/lib/utils";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import type { ExportFormat } from "@/lib/data-query";
import { ExportMenu } from "@/components/export-menu";
import type { QueryRows } from "@/lib/data-query";

const PAGE_SIZE_OPTIONS = [50, 100, 200, 500];

function display(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

function getPageItems(current: number, total: number): number[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }
  const pages = new Set<number>([1, current, total]);
  if (current > 2) pages.add(current - 1);
  if (current < total - 1) pages.add(current + 1);
  return Array.from(pages).sort((a, b) => a - b);
}

/**
 * The rows of a result on the shared table, like assets: a filter bar with
 * the search and the export beside it, a count, sortable headers, plain
 * frontend pagination below. The result is already bounded by the workspace
 * row limit, so client-side paging keeps all ten thousand rows reachable
 * without virtualization.
 */
export function ResultsGrid({
  result,
  height = 420,
  canExport = false,
  onExport,
  defaultPageSize = PAGE_SIZE_OPTIONS[1],
  fill = false,
  descriptions,
  format,
}: {
  result: QueryRows;
  height?: number;
  /**
   * Fill the parent (a flex column) instead of a fixed `height`: the rows
   * scroll inside the grid and the search bar and pager stay put.
   */
  fill?: boolean;
  /** Export beside the search — only when there are rows to download. */
  canExport?: boolean;
  onExport?: (format: ExportFormat) => void;
  /** Initial rows-per-page value (must be in PAGE_SIZE_OPTIONS). */
  defaultPageSize?: number;
  /** What a column means, by name: shown with its type. */
  descriptions?: Readonly<Record<string, string>>;
  /** How a cell is written, by its column; it still sorts by its value. */
  format?: (value: unknown, column: number) => string;
}) {
  const { t } = useTranslation();
  const showExport = useCan("data.export");
  // A column is described under the name it was written about, case aside.
  const describe = React.useCallback(
    (name: string) => {
      if (!descriptions) return undefined;
      const key = Object.keys(descriptions).find(
        (k) => k.toLowerCase() === name.toLowerCase(),
      );
      return key ? descriptions[key] : undefined;
    },
    [descriptions],
  );
  const [query, setQuery] = React.useState("");
  const [column, setColumn] = React.useState<number | null>(null);
  const [descending, setDescending] = React.useState(false);
  const [pageSize, setPageSize] = React.useState(String(defaultPageSize));
  const [page, setPage] = React.useState(1);

  const needle = query.trim().toLowerCase();

  // Search across every column, or one column when the header's filter picked
  // it. Numbers, booleans and nulls match through their display text.
  const filtered = React.useMemo(() => {
    if (!needle) return result.rows;
    return result.rows.filter((row) =>
      row.some((value, index) => {
        if (column !== null && index !== column) return false;
        const text = format ? format(value, index) : display(value);
        return text.toLowerCase().includes(needle);
      }),
    );
  }, [result.rows, needle, column, format]);

  const sorted = React.useMemo(() => {
    if (column === null) return filtered;
    const copy = [...filtered];
    copy.sort((a, b) => {
      const x = a[column];
      const y = b[column];
      if (x === y) return 0;
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      if (typeof x === "number" && typeof y === "number") {
        return descending ? y - x : x - y;
      }
      const order = display(x).localeCompare(display(y), undefined, {
        numeric: true,
      });
      return descending ? -order : order;
    });
    return copy;
  }, [filtered, column, descending]);

  const resolvedPageSize = Number(pageSize);
  const totalPages = Math.max(
    1,
    Math.ceil(sorted.length / Math.max(1, resolvedPageSize)),
  );
  const clampedPage = Math.min(page, totalPages);
  const pageRows = sorted.slice(
    (clampedPage - 1) * resolvedPageSize,
    clampedPage * resolvedPageSize,
  );
  const pageItems = getPageItems(clampedPage, totalPages);

  // A new result, a new search or a new sort starts back on page one.
  React.useEffect(() => {
    setPage(1);
  }, [result, needle, column, descending, pageSize]);

  const toggleSort = (index: number) => {
    if (column !== index) {
      setColumn(index);
      setDescending(false);
    } else if (!descending) {
      setDescending(true);
    } else {
      setColumn(null);
      setDescending(false);
    }
  };

  return (
    <TooltipProvider delayDuration={300}>
      <div
        className={cn(
          fill ? "flex min-h-0 flex-1 flex-col gap-2" : "space-y-2",
        )}
      >
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <div className="relative min-w-[240px] flex-[1.6]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("dataQuery.results.search")}
              className="h-9 border-2 border-border rounded-[4px] pl-9"
            />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span
              className="text-xs text-muted-foreground"
              data-testid="query-row-count"
            >
              {t("dataQuery.results.count", {
                shown: pageRows.length,
                total: sorted.length,
              })}
            </span>
            <span className="text-xs text-muted-foreground">
              {t("dataQuery.columns", { count: result.columns.length })}
            </span>
            {canExport && showExport && onExport && (
              <ExportMenu
                formats={["xlsx", "csv", "parquet"]}
                onExport={onExport}
                testId="export-query"
              />
            )}
          </div>
        </div>

        <div
          className={cn(
            "overflow-auto rounded-[4px] bg-white dark:bg-card",
            fill && "min-h-40 flex-1",
          )}
          style={fill ? undefined : { maxHeight: height }}
          data-testid="query-results"
        >
          <Table className="font-mono text-xs">
            <TableHeader className="sticky top-0 z-10 bg-white/95 backdrop-blur dark:bg-card/95 supports-[backdrop-filter]:bg-white/80 dark:supports-[backdrop-filter]:bg-card/80">
              <TableRow>
                <TableHead className="w-12 text-right font-normal text-muted-foreground">
                  #
                </TableHead>
                {result.columns.map((col, index) => {
                  const active = column === index;
                  return (
                    <TableHead key={`${index}:${col.name}`} className="p-0">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            className="flex w-full items-center gap-1 px-2 py-1.5 text-left font-medium hover:text-foreground"
                            onClick={() => toggleSort(index)}
                            title={col.type || col.name}
                          >
                            <span className="min-w-0 truncate">{col.name}</span>
                            {active && !descending && (
                              <ArrowUp className="h-3 w-3 shrink-0" />
                            )}
                            {active && descending && (
                              <ArrowDown className="h-3 w-3 shrink-0" />
                            )}
                            {!active && (
                              <ChevronsUpDown className="h-3 w-3 shrink-0 text-muted-foreground" />
                            )}
                          </button>
                        </TooltipTrigger>
                        <TooltipContent
                          side="top"
                          className="max-w-xs font-mono text-xs"
                        >
                          {col.type
                            ? `${col.name} · ${col.type}`
                            : t("dataQuery.results.sortHint", {
                                name: col.name,
                              })}
                          {describe(col.name) && (
                            <span className="mt-1 block font-sans">
                              {describe(col.name)}
                            </span>
                          )}
                        </TooltipContent>
                      </Tooltip>
                      {col.type && (
                        <span className="block px-2 pb-1 text-[10px] font-normal text-muted-foreground">
                          {col.type}
                        </span>
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageRows.map((row, rowIndex) => {
                const absolute =
                  (clampedPage - 1) * resolvedPageSize + rowIndex;
                return (
                  <TableRow key={absolute}>
                    <TableCell className="w-12 text-right text-muted-foreground">
                      {absolute + 1}
                    </TableCell>
                    {row.map((value, colIndex) => {
                      const text = format
                        ? format(value, colIndex)
                        : display(value);
                      return (
                        <TableCell
                          key={colIndex}
                          className={cn(
                            "max-w-[28rem] truncate",
                            value === null &&
                              !format &&
                              "italic text-muted-foreground",
                            typeof value === "number" &&
                              "text-right tabular-nums",
                          )}
                          title={text.length > 40 ? text : undefined}
                        >
                          {value === null && !format ? "null" : text}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                );
              })}
              {!pageRows.length && (
                <TableRow>
                  <TableCell
                    colSpan={result.columns.length + 1}
                    className="py-6 text-center font-sans text-xs text-muted-foreground"
                  >
                    {t("dataQuery.results.noMatch")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        <div className="flex shrink-0 flex-col gap-2 border-t pt-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">
              {t("common.rowsPerPage")}
            </span>
            <Select value={pageSize} onValueChange={setPageSize}>
              <SelectTrigger className="h-8 w-[130px] border-2 border-border rounded-[4px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {totalPages > 1 && (
            <Pagination>
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious
                    label={t("common.pagination.previous")}
                    href="#"
                    onClick={(event) => {
                      event.preventDefault();
                      if (clampedPage > 1) setPage(clampedPage - 1);
                    }}
                    className={
                      clampedPage <= 1
                        ? "pointer-events-none opacity-50"
                        : undefined
                    }
                  />
                </PaginationItem>
                {pageItems.map((pageNumber, index) => {
                  const previous = pageItems[index - 1];
                  const showEllipsis =
                    previous !== undefined && pageNumber - previous > 1;
                  return (
                    <React.Fragment key={`page-${pageNumber}`}>
                      {showEllipsis && (
                        <PaginationItem>
                          <PaginationEllipsis
                            label={t("common.pagination.morePages")}
                          />
                        </PaginationItem>
                      )}
                      <PaginationItem>
                        <PaginationLink
                          href="#"
                          isActive={pageNumber === clampedPage}
                          onClick={(event) => {
                            event.preventDefault();
                            setPage(pageNumber);
                          }}
                        >
                          {pageNumber}
                        </PaginationLink>
                      </PaginationItem>
                    </React.Fragment>
                  );
                })}
                <PaginationItem>
                  <PaginationNext
                    label={t("common.pagination.next")}
                    href="#"
                    onClick={(event) => {
                      event.preventDefault();
                      if (clampedPage < totalPages) setPage(clampedPage + 1);
                    }}
                    className={
                      clampedPage >= totalPages
                        ? "pointer-events-none opacity-50"
                        : undefined
                    }
                  />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          )}
        </div>
      </div>
    </TooltipProvider>
  );
}

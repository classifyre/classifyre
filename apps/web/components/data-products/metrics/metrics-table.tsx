"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Ellipsis,
  Pencil,
  Play,
  Trash2,
} from "lucide-react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableRow,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components";
import {
  DataTableHead,
  DataTableHeader,
  DataTableScroll,
  HintHead,
  SortHeadButton,
} from "@/components/data-table-parts";
import { useTranslation } from "@/hooks/use-translation";
import { editMetricPath } from "@/lib/data-product-paths";
import type { DataProductDto } from "@/lib/data-products";
import { useNsPath } from "@/lib/ns-path";
import {
  isReady,
  type MetricRow,
  type MetricSort,
  type ProductMetricsDto,
} from "@/lib/product-metrics";
import { MetricDetails } from "./metric-details";
import { MetricChangeBadge, ReadinessBadge } from "./metric-words";

const COLUMNS = 7;

/**
 * The metrics of a product. A row says what a metric means and whether the
 * reader gets it, and opens below itself for how it is calculated. The fields
 * come in the same order everywhere (ia/objects.md, Metric).
 */
export function MetricsTable({
  product,
  published,
  rows,
  open,
  onOpen,
  sort,
  descending,
  onSort,
  mayEdit,
  onTry,
  onRemove,
  onRequestAccess,
}: {
  product: DataProductDto;
  published: ProductMetricsDto;
  rows: readonly MetricRow[];
  /** The metric whose details are shown, by its id. */
  open: string | null;
  onOpen: (row: MetricRow | null) => void;
  sort: MetricSort;
  descending: boolean;
  onSort: (sort: MetricSort) => void;
  mayEdit: boolean;
  onTry: (row: MetricRow) => void;
  onRemove: (row: MetricRow) => void;
  onRequestAccess?: () => void;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const head = (column: MetricSort) => (
    <SortHeadButton
      label={t(`dataProducts.metrics.columns.${column}`)}
      direction={sort === column ? (descending ? "desc" : "asc") : null}
      onClick={() => onSort(column)}
      testId={`metric-sort-${column}`}
    />
  );
  return (
    <DataTableScroll>
      <Table>
        <DataTableHeader>
          <TableRow>
            <DataTableHead className="w-8" />
            <DataTableHead>{head("metric")}</DataTableHead>
            <DataTableHead>
              <HintHead label={t("dataProducts.metrics.columns.meaning")} />
            </DataTableHead>
            <DataTableHead>{head("table")}</DataTableHead>
            <DataTableHead>{head("unit")}</DataTableHead>
            <DataTableHead>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span>{head("forYou")}</span>
                </TooltipTrigger>
                <TooltipContent>
                  {t("dataProducts.metrics.columns.forYouHint")}
                </TooltipContent>
              </Tooltip>
            </DataTableHead>
            <DataTableHead className="text-right">
              <HintHead label={t("common.actions")} />
            </DataTableHead>
          </TableRow>
        </DataTableHeader>
        <TableBody>
          {rows.map((row) => {
            const isOpen = row.id === open;
            const Chevron = isOpen ? ChevronDown : ChevronRight;
            const label = row.label || t("dataProducts.metrics.unnamed");
            const changeable = mayEdit && row.change !== "removed";
            return (
              <Fragment key={row.id}>
                <TableRow
                  className="cursor-pointer"
                  onClick={(event) => {
                    // A button, a link or a menu in the row does its own thing.
                    const at = event.target as HTMLElement;
                    if (at.closest("button, a, [role=menuitem]")) return;
                    onOpen(isOpen ? null : row);
                  }}
                  data-testid={`metric-row-${row.name}`}
                >
                  <TableCell className="w-8 py-2 align-top">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      aria-expanded={isOpen}
                      aria-label={t("dataProducts.metrics.detail.show", {
                        name: label,
                      })}
                      onClick={() => onOpen(isOpen ? null : row)}
                      data-testid={`metric-open-${row.name}`}
                    >
                      <Chevron className="size-3.5" aria-hidden />
                    </Button>
                  </TableCell>
                  <TableCell className="align-top">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold">{label}</span>
                      {row.change && <MetricChangeBadge change={row.change} />}
                    </div>
                    <code className="text-xs text-muted-foreground">
                      {row.name}
                    </code>
                  </TableCell>
                  <TableCell className="min-w-48 max-w-md whitespace-normal align-top text-sm">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="line-clamp-2">{row.description}</span>
                      </TooltipTrigger>
                      {row.description && (
                        <TooltipContent className="max-w-sm">
                          {row.description}
                        </TooltipContent>
                      )}
                    </Tooltip>
                  </TableCell>
                  <TableCell className="align-top text-sm">
                    {row.table ?? t("dataProducts.metrics.severalTables")}
                  </TableCell>
                  <TableCell className="align-top text-sm">
                    {row.unit ?? "–"}
                  </TableCell>
                  <TableCell className="align-top">
                    <ReadinessBadge
                      readiness={row.published?.readiness ?? null}
                    />
                  </TableCell>
                  <TableCell className="py-2 align-top">
                    <div className="flex items-center justify-end gap-1">
                      {isReady(row.published) && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7"
                          onClick={() => onTry(row)}
                          data-testid={`metric-try-${row.name}`}
                        >
                          <Play className="mr-1 size-3.5" aria-hidden />
                          {t("dataProducts.metrics.tryIt")}
                        </Button>
                      )}
                      {row.published?.readiness.state === "no_access" &&
                        onRequestAccess && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7"
                            onClick={onRequestAccess}
                          >
                            {t("dataProducts.metrics.try.requestAccess")}
                          </Button>
                        )}
                      {changeable && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-7"
                              aria-label={t(
                                "dataProducts.metrics.detail.actions",
                                { name: label },
                              )}
                              data-testid={`metric-more-${row.name}`}
                            >
                              <Ellipsis className="size-4" aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem asChild>
                              <Link
                                href={href(editMetricPath(product, row.id))}
                                data-testid="metric-edit"
                              >
                                <Pencil className="size-4" aria-hidden />
                                {t("dataProducts.metrics.edit")}
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => onRemove(row)}
                              data-testid="metric-remove"
                            >
                              <Trash2 className="size-4" aria-hidden />
                              {t("dataProducts.metrics.detail.remove")}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
                {isOpen && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell
                      colSpan={COLUMNS}
                      className="whitespace-normal bg-muted/15 p-0"
                    >
                      <MetricDetails
                        product={product}
                        published={published}
                        row={row}
                      />
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </DataTableScroll>
  );
}

/** The table while its rows are being read. */
export function MetricsTableSkeleton() {
  return (
    <div className="space-y-3" data-testid="metrics-loading">
      <Skeleton className="h-9 w-full rounded-[4px]" />
      <DataTableScroll>
        <Table>
          <TableBody>
            {[0, 1, 2, 3].map((row) => (
              <TableRow key={row}>
                {["w-5", "w-32", "w-64", "w-20", "w-10", "w-24", "w-16"].map(
                  (width, at) => (
                    <TableCell key={at}>
                      <Skeleton className={`h-5 ${width}`} />
                    </TableCell>
                  ),
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DataTableScroll>
    </div>
  );
}

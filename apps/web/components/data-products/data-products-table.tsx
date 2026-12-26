"use client";

import Link from "next/link";
import { Code2, Plug, NotebookPen, Workflow } from "lucide-react";
import {
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableRow,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import {
  DataTableHead,
  DataTableHeader,
  DataTableScroll,
  SortHeadButton,
} from "@/components/data-table-parts";
import { DayBars } from "@/components/governance/day-bars";
import { useTranslation } from "@/hooks/use-translation";
import { formatDate, formatRelative } from "@/lib/date";
import {
  isServedProduct,
  type DataProductSummaryDto,
} from "@/lib/data-products";
import { useNsPath } from "@/lib/ns-path";
import type { ProductSort, SortOrder } from "@/lib/sort-data-products";
import {
  DataProductBadgePill,
  DataProductHealthPill,
  DataProductLifecycleBadge,
  DataProductSunsetPill,
} from "./data-product-badges";

/** Who reads it: the count, the people, and the shape of the last 30 days. */
export function ProductUsage({
  product,
  compact = false,
}: {
  product: DataProductSummaryDto;
  /** In a table row: a shorter trend beside the number. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const { usage } = product;
  if (!usage || usage.reads === 0) {
    return (
      <p className="text-xs text-muted-foreground" data-testid="dp-usage">
        {t(
          isServedProduct(product)
            ? "dataProducts.usage.none"
            : "dataProducts.usage.notServed",
        )}
      </p>
    );
  }
  return (
    <div
      className={cn(
        "flex items-end justify-between",
        compact ? "gap-3" : "gap-4",
      )}
      data-testid="dp-usage"
    >
      <div className="min-w-0">
        <p className="font-serif text-2xl font-black leading-none tabular-nums">
          {usage.reads.toLocaleString()}
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          {t("dataProducts.usage.summary", {
            days: usage.days,
            readers: usage.readers,
          })}
        </p>
      </div>
      <DayBars
        className={cn("h-9 shrink-0", compact ? "w-16" : "w-28")}
        label={t("dataProducts.usage.trend", {
          reads: usage.reads,
          days: usage.days,
          previous: usage.previous,
        })}
        days={usage.perDay.map((value) => ({ value }))}
      />
    </div>
  );
}

/** How it is built, as a word and an icon. */
export function ProductBuildKind({ buildKind }: { buildKind: string }) {
  const { t } = useTranslation();
  const Icon =
    buildKind === "external"
      ? Workflow
      : buildKind === "workflow"
        ? NotebookPen
        : Code2;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs">
      <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      {t(
        buildKind === "external"
          ? "dataProducts.external.kindExternal"
          : buildKind === "workflow"
            ? "dataProducts.external.kindWorkflow"
            : "dataProducts.external.kindLive",
      )}
    </span>
  );
}

/**
 * The storefront as a list: every product a row, everything its card says
 * in a column, and each column sorts the list.
 */
export function DataProductsTable({
  products,
  sort,
  order,
  onSort,
}: {
  products: readonly DataProductSummaryDto[];
  sort: ProductSort;
  order: SortOrder;
  onSort: (sort: ProductSort) => void;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const head = (label: string, key: ProductSort) => (
    <SortHeadButton
      label={label}
      direction={sort === key ? order : null}
      onClick={() => onSort(key)}
      testId={`dp-sort-${key}`}
    />
  );

  return (
    <DataTableScroll>
      <Table data-testid="dp-table">
        <DataTableHeader>
          <TableRow>
            <DataTableHead>
              {head(t("dataProducts.list.product"), "name")}
            </DataTableHead>
            <DataTableHead>
              {head(t("dataProducts.list.reads"), "used")}
            </DataTableHead>
            <DataTableHead>
              {head(t("dataProducts.list.status"), "health")}
            </DataTableHead>
            <DataTableHead>
              {head(t("dataProducts.list.domains"), "domain")}
            </DataTableHead>
            <DataTableHead>
              {head(t("dataProducts.list.built"), "built")}
            </DataTableHead>
            <DataTableHead>
              {head(t("dataProducts.list.ports"), "ports")}
            </DataTableHead>
            <DataTableHead>
              {head(t("dataProducts.list.owner"), "owner")}
            </DataTableHead>
            <DataTableHead>
              {head(t("dataProducts.list.updated"), "updated")}
            </DataTableHead>
          </TableRow>
        </DataTableHeader>
        <TableBody>
          {products.map((p) => (
            <TableRow key={p.id} data-testid={`dp-row-${p.slug}`}>
              <TableCell className="max-w-[300px] py-3">
                <Link
                  href={href(`/data-products/${p.id}`)}
                  className="block truncate text-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:underline"
                >
                  {p.name}
                </Link>
                <div className="flex min-w-0 items-center gap-2 font-mono text-[11px] text-muted-foreground">
                  <code className="truncate">products.{p.slug}</code>
                  <span className="shrink-0">v{p.currentVersion}</span>
                </div>
                {p.description && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <p className="mt-1 max-w-[280px] cursor-default truncate text-xs text-muted-foreground">
                        {p.description}
                      </p>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="max-w-[360px]">
                      {p.description}
                    </TooltipContent>
                  </Tooltip>
                )}
              </TableCell>
              <TableCell className="w-52 min-w-44 whitespace-normal">
                <ProductUsage product={p} compact />
              </TableCell>
              <TableCell>
                <div className="flex flex-col items-start gap-1">
                  {isServedProduct(p) && (
                    <DataProductHealthPill status={p.healthStatus} />
                  )}
                  <DataProductBadgePill
                    badge={p.badge}
                    certification={p.certification}
                  />
                  {p.sunset ? (
                    <DataProductSunsetPill sunset={p.sunset} />
                  ) : (
                    p.lifecycleStatus !== "active" && (
                      <DataProductLifecycleBadge status={p.lifecycleStatus} />
                    )
                  )}
                </div>
              </TableCell>
              <TableCell className="max-w-[150px] whitespace-normal text-xs">
                {p.domains.map((d) => d.term).join(", ") || "—"}
              </TableCell>
              <TableCell>
                <ProductBuildKind buildKind={p.buildKind} />
              </TableCell>
              <TableCell className="font-mono text-xs">
                <span className="whitespace-nowrap">
                  {t("dataProducts.list.portsValue", {
                    out: p.outputPortCount,
                    in: p.inputPortCount,
                  })}
                </span>
                {p.sqlGatewayOpen && (
                  <span className="mt-1 flex items-center gap-1 font-sans text-[11px] text-muted-foreground">
                    <Plug className="size-3" aria-hidden />
                    {t("dataProducts.card.gatewayOpen")}
                  </span>
                )}
              </TableCell>
              <TableCell className="text-xs">
                <div className="whitespace-nowrap">{p.owner.name}</div>
                {p.owningGroup && (
                  <div className="text-[11px] text-muted-foreground">
                    {p.owningGroup.name}
                  </div>
                )}
              </TableCell>
              <TableCell>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="cursor-default text-xs">
                      {formatRelative(p.updatedAt)}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="left">
                    {formatDate(p.updatedAt)}
                  </TooltipContent>
                </Tooltip>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </DataTableScroll>
  );
}

/** The list's shape while it loads: the header and a few quiet rows. */
export function DataProductsTableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <DataTableScroll className="p-4">
      <div className="space-y-4" data-testid="dp-table-loading">
        <Skeleton className="h-5 w-full max-w-xl" />
        {Array.from({ length: rows }).map((_, index) => (
          <div key={index} className="flex items-center gap-6">
            <div className="w-[260px] space-y-1.5">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-28" />
            </div>
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-5 w-20" />
            <Skeleton className="hidden h-4 w-24 md:block" />
            <Skeleton className="hidden h-4 w-24 lg:block" />
            <Skeleton className="hidden h-4 w-16 xl:block" />
          </div>
        ))}
      </div>
    </DataTableScroll>
  );
}

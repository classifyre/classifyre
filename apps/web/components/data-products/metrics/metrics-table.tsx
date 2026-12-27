"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableRow,
} from "@workspace/ui/components";
import {
  DataTableHead,
  DataTableHeader,
  DataTableScroll,
  HintHead,
} from "@/components/data-table-parts";
import { useTranslation } from "@/hooks/use-translation";
import type { MetricRow } from "@/lib/product-metrics";
import { MetricChangeBadge, ReadinessBadge } from "./metric-words";

/**
 * The metrics of a product: a table on wide screens, cards on a phone. The
 * fields come in the same order everywhere (ia/objects.md, Metric).
 */
export function MetricsTable({
  rows,
  onOpen,
}: {
  rows: readonly MetricRow[];
  onOpen: (row: MetricRow) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <div className="hidden rounded-[4px] border-2 border-border md:block">
        <DataTableScroll>
          <Table>
            <DataTableHeader>
              <TableRow>
                {(["metric", "meaning", "table", "unit"] as const).map(
                  (column) => (
                    <DataTableHead key={column}>
                      <HintHead
                        label={t(`dataProducts.metrics.columns.${column}`)}
                      />
                    </DataTableHead>
                  ),
                )}
                <DataTableHead>
                  <HintHead
                    label={t("dataProducts.metrics.columns.forYou")}
                    hint={t("dataProducts.metrics.columns.forYouHint")}
                  />
                </DataTableHead>
              </TableRow>
            </DataTableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={() => onOpen(row)}
                  data-testid={`metric-row-${row.name}`}
                >
                  <TableCell className="align-top">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {/* The row opens by click, the name by keyboard. */}
                      <button
                        type="button"
                        className="cursor-pointer text-left font-semibold underline-offset-4 hover:underline"
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpen(row);
                        }}
                      >
                        {row.label || t("dataProducts.metrics.unnamed")}
                      </button>
                      {row.change && <MetricChangeBadge change={row.change} />}
                    </div>
                    <code className="text-xs text-muted-foreground">
                      {row.name}
                    </code>
                  </TableCell>
                  <TableCell className="max-w-md whitespace-normal align-top text-sm">
                    <span className="line-clamp-2">{row.description}</span>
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
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </DataTableScroll>
      </div>

      <ul className="space-y-2 md:hidden" data-testid="metric-cards">
        {rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              className="w-full cursor-pointer space-y-1.5 rounded-[4px] border-2 border-border bg-card p-3 text-left"
              onClick={() => onOpen(row)}
            >
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold">
                  {row.label || t("dataProducts.metrics.unnamed")}
                </span>
                {row.change && <MetricChangeBadge change={row.change} />}
              </span>
              <span className="line-clamp-2 block text-sm text-muted-foreground">
                {row.description}
              </span>
              <ReadinessBadge readiness={row.published?.readiness ?? null} />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

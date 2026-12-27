"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Pencil, Play, Trash2 } from "lucide-react";
import {
  Button,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components";
import { useTermHref } from "@/components/glossary/glossary-ui";
import { ConfirmDialog } from "@/components/data-products/confirm-dialog";
import { microLabelClass } from "@/components/panel-card";
import { useTranslation } from "@/hooks/use-translation";
import { formatRelative } from "@/lib/date";
import type { DataProductDto } from "@/lib/data-products";
import {
  isReady,
  type Calculation,
  type MetricRow,
  type ProductMetricsDto,
} from "@/lib/product-metrics";
import { getTerm, type Term } from "@/lib/semantic-api";
import {
  MetricChangeBadge,
  ReadinessBadge,
  useReadinessReason,
} from "./metric-words";

/** "Sum of net_amount in Order lines", then its conditions, or the formula. */
export function CalculationText({
  calculation,
  table,
}: {
  calculation: Calculation;
  table: string;
}) {
  const { t } = useTranslation();
  if (calculation.kind === "formula") {
    return (
      <pre className="overflow-x-auto whitespace-pre-wrap rounded-[4px] border border-border bg-muted/40 p-3 font-mono text-xs [overflow-wrap:anywhere]">
        {calculation.sql}
      </pre>
    );
  }
  return (
    <div className="space-y-1 text-sm">
      <p>
        {calculation.aggregation === "count_rows"
          ? t("dataProducts.metrics.calc.rows", { table })
          : t("dataProducts.metrics.calc.of", {
              aggregation: t(
                `dataProducts.metrics.aggregation.${calculation.aggregation}`,
              ),
              column: calculation.column ?? "–",
              table,
            })}
      </p>
      {calculation.where.length > 0 && (
        <>
          <p className="text-xs text-muted-foreground">
            {t("dataProducts.metrics.calc.where")}
          </p>
          <ul className="space-y-0.5 text-xs">
            {calculation.where.map((condition, index) => (
              <li key={index}>
                <code>{condition.column}</code>{" "}
                {t(`dataProducts.metrics.op.${condition.op}`)}{" "}
                <code>{condition.values.map(String).join(", ")}</code>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className={microLabelClass}>{label}</h3>
      {children}
    </section>
  );
}

function TermLink({ id }: { id: string }) {
  const termHref = useTermHref();
  const [term, setTerm] = useState<Term | null>(null);
  useEffect(() => {
    let alive = true;
    getTerm(id)
      .then((found) => alive && setTerm(found))
      // Without the glossary the metric still says everything else.
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id]);
  if (!term) return <span className="text-sm">–</span>;
  return (
    <Link
      href={termHref(term.key)}
      className="text-sm font-medium underline underline-offset-4"
    >
      {term.term}
    </Link>
  );
}

/** One metric, beside the list it was opened from. */
export function MetricSheet({
  product,
  published,
  row,
  missing,
  mayEdit,
  onClose,
  onTry,
  onEdit,
  onRemove,
}: {
  product: DataProductDto;
  published: ProductMetricsDto;
  row: MetricRow | null;
  /** A name from the address that no metric has. */
  missing: string | null;
  mayEdit: boolean;
  onClose: () => void;
  onTry: (row: MetricRow) => void;
  onEdit: (row: MetricRow) => void;
  onRemove: (row: MetricRow) => void;
}) {
  const { t } = useTranslation();
  const reasonOf = useReadinessReason();
  const [removing, setRemoving] = useState(false);
  const metric = row?.published ?? null;
  const tableLabel = (id: string | undefined) =>
    published.tables.find((table) => table.id === id)?.label ??
    t("dataProducts.metrics.aTable");
  const calculation =
    row?.draft?.calculation ??
    (metric?.calculation as unknown as Calculation | null | undefined);
  const reason = metric && reasonOf(metric.readiness, tableLabel);
  const reachable = published.tables.filter((table) =>
    metric?.splitBy.includes(table.id),
  );
  const changedIn = product.versions.find((version) =>
    version.metricChanges.some(
      (change) =>
        change.what === "metric" &&
        [metric?.name, metric?.label].includes(change.name),
    ),
  );

  return (
    <Sheet
      open={row !== null || missing !== null}
      onOpenChange={(open) => !open && onClose()}
    >
      <SheetContent
        className="w-full gap-0 sm:max-w-lg"
        data-testid="metric-sheet"
      >
        <SheetHeader className="border-b border-border p-5 pr-12">
          <SheetTitle className="flex flex-wrap items-center gap-2">
            {row?.label || missing || t("dataProducts.metrics.unnamed")}
            {row?.change && <MetricChangeBadge change={row.change} />}
          </SheetTitle>
          <SheetDescription>
            {row
              ? row.description
              : t("dataProducts.metrics.detail.notFound", {
                  name: missing ?? "",
                })}
          </SheetDescription>
        </SheetHeader>

        {row && (
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
            <Fact label={t("dataProducts.metrics.columns.forYou")}>
              <ReadinessBadge readiness={metric?.readiness ?? null} />
              {reason && (
                <p className="text-sm" data-testid="metric-reason">
                  {reason}
                </p>
              )}
              {metric?.readiness.state === "refused" && (
                <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
                  <li>{t("dataProducts.metrics.reason.wayOwner")}</li>
                  <li>{t("dataProducts.metrics.reason.wayTotals")}</li>
                </ul>
              )}
            </Fact>

            <Fact label={t("dataProducts.metrics.detail.calculation")}>
              {calculation ? (
                <CalculationText
                  calculation={calculation}
                  table={row.table ?? t("dataProducts.metrics.aTable")}
                />
              ) : (
                <p className="text-sm">
                  {t("dataProducts.metrics.detail.hidden")}
                </p>
              )}
            </Fact>

            {metric && (
              <Fact label={t("dataProducts.metrics.detail.groupBy")}>
                {reachable.length === 0 ? (
                  <p className="text-sm">
                    {t("dataProducts.metrics.detail.noGroupBy")}
                  </p>
                ) : (
                  <dl className="space-y-1.5 text-sm">
                    {reachable.map((table) => (
                      <div key={table.id}>
                        <dt className="font-medium">{table.label}</dt>
                        <dd className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                          {table.columns
                            .filter((column) => column.canGroup)
                            .map((column) => column.label ?? column.name)
                            .join(", ") || "–"}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </Fact>
            )}

            <Fact label={t("dataProducts.metrics.detail.name")}>
              <code className="text-sm">{metric?.reference ?? row.name}</code>
            </Fact>

            {(row.draft?.termId ?? metric?.termId) && (
              <Fact label={t("dataProducts.metrics.detail.term")}>
                <TermLink id={(row.draft?.termId ?? metric?.termId)!} />
              </Fact>
            )}

            {changedIn && (
              <p className="text-xs text-muted-foreground">
                {t("dataProducts.metrics.detail.changedIn", {
                  version: changedIn.version,
                  name: changedIn.publishedBy?.name ?? "–",
                  when: formatRelative(changedIn.publishedAt),
                })}
              </p>
            )}
          </div>
        )}

        {row && ((mayEdit && row.change !== "removed") || isReady(metric)) && (
          <SheetFooter className="flex-row flex-wrap justify-end gap-2 border-t border-border p-4">
            {mayEdit && row.change !== "removed" && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  className="mr-auto"
                  onClick={() => setRemoving(true)}
                  data-testid="metric-remove"
                >
                  <Trash2 className="mr-1.5 size-4" aria-hidden />
                  {t("dataProducts.metrics.detail.remove")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onEdit(row)}
                  data-testid="metric-edit"
                >
                  <Pencil className="mr-1.5 size-4" aria-hidden />
                  {t("dataProducts.metrics.edit")}
                </Button>
              </>
            )}
            {isReady(metric) && (
              <Button
                size="sm"
                onClick={() => onTry(row)}
                data-testid="metric-try"
              >
                <Play className="mr-1.5 size-4" aria-hidden />
                {t("dataProducts.metrics.tryIt")}
              </Button>
            )}
          </SheetFooter>
        )}
      </SheetContent>
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={t("dataProducts.metrics.detail.removeTitle", {
          name: row?.label ?? "",
        })}
        description={t("dataProducts.metrics.detail.removeDesc")}
        action={t("dataProducts.metrics.detail.remove")}
        onConfirm={() => row && onRemove(row)}
        testId="metric-remove-confirm"
      />
    </Sheet>
  );
}

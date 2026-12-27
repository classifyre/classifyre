"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useTermHref } from "@/components/glossary/glossary-ui";
import { microLabelClass } from "@/components/panel-card";
import { useTranslation } from "@/hooks/use-translation";
import { formatRelative } from "@/lib/date";
import type { DataProductDto } from "@/lib/data-products";
import type {
  Calculation,
  MetricRow,
  ProductMetricsDto,
} from "@/lib/product-metrics";
import { getTerm, type Term } from "@/lib/semantic-api";
import { useReadinessReason } from "./metric-words";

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

/** Everything about one metric that its row has no room for. */
export function MetricDetails({
  product,
  published,
  row,
}: {
  product: DataProductDto;
  published: ProductMetricsDto;
  row: MetricRow;
}) {
  const { t } = useTranslation();
  const reasonOf = useReadinessReason();
  const metric = row.published;
  const tableLabel = (id: string | undefined) =>
    published.tables.find((table) => table.id === id)?.label ??
    t("dataProducts.metrics.aTable");
  const calculation =
    row.draft?.calculation ??
    (metric?.calculation as unknown as Calculation | null | undefined);
  const reason = metric && reasonOf(metric.readiness, tableLabel);
  const reachable = published.tables.flatMap((table) => {
    const columns = metric?.splitBy.includes(table.id)
      ? table.columns.filter((column) => column.canGroup)
      : [];
    return columns.length > 0 ? [{ table, columns }] : [];
  });
  const termId = row.draft?.termId ?? metric?.termId;
  const better = row.draft?.betterWhen ?? metric?.betterWhen;
  const changedIn = product.versions.find((version) =>
    version.metricChanges.some(
      (change) =>
        change.what === "metric" &&
        [metric?.name, metric?.label].includes(change.name),
    ),
  );

  return (
    <div
      className="grid gap-x-8 gap-y-4 p-4 pl-12 md:grid-cols-2"
      data-testid="metric-details"
    >
      {reason && (
        <div className="space-y-1 text-sm md:col-span-2">
          <p data-testid="metric-reason">{reason}</p>
          {metric.readiness.state === "refused" && (
            <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
              <li>{t("dataProducts.metrics.reason.wayOwner")}</li>
              <li>{t("dataProducts.metrics.reason.wayTotals")}</li>
            </ul>
          )}
        </div>
      )}
      <Fact label={t("dataProducts.metrics.detail.calculation")}>
        {calculation ? (
          <CalculationText
            calculation={calculation}
            table={row.table ?? t("dataProducts.metrics.aTable")}
          />
        ) : (
          <p className="text-sm">{t("dataProducts.metrics.detail.hidden")}</p>
        )}
      </Fact>
      {metric && (
        <Fact label={t("dataProducts.metrics.detail.groupBy")}>
          {reachable.length === 0 ? (
            <p className="text-sm">
              {t("dataProducts.metrics.detail.noGroupBy")}
            </p>
          ) : (
            <dl className="space-y-1 text-sm">
              {reachable.map(({ table, columns }) => (
                <div key={table.id} className="[overflow-wrap:anywhere]">
                  <dt className="inline font-medium">{table.label}: </dt>
                  <dd className="inline text-muted-foreground">
                    {columns
                      .map((column) => column.label ?? column.name)
                      .join(", ")}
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
      {termId && (
        <Fact label={t("dataProducts.metrics.detail.term")}>
          <TermLink id={termId} />
        </Fact>
      )}
      {(better === "higher" || better === "lower") && (
        <Fact label={t("dataProducts.metrics.editor.better")}>
          <p className="text-sm">
            {t(`dataProducts.metrics.editor.${better}`)}
          </p>
        </Fact>
      )}
      {changedIn && (
        <p className="text-xs text-muted-foreground md:col-span-2">
          {t("dataProducts.metrics.detail.changedIn", {
            version: changedIn.version,
            name: changedIn.publishedBy?.name ?? "–",
            when: formatRelative(changedIn.publishedAt),
          })}
        </p>
      )}
    </div>
  );
}

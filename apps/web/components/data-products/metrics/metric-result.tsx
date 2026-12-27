"use client";

import { useCallback, useMemo } from "react";
import { Info } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@workspace/ui/components";
import { ResultsGrid } from "@/components/data-query/results-grid";
import { useTranslation } from "@/hooks/use-translation";
import type { QueryRows, QueryRun } from "@/lib/data-query";
import {
  formatGroup,
  formatMetric,
  questionColumns,
  resultColumns,
  shapeOf,
  type ProductMetricsDto,
} from "@/lib/product-metrics";
import { MetricChart } from "./metric-chart";
import { useNumberLanguage } from "./metric-words";

/** How somebody looks at an answer; kept from one answer to the next. */
export type ResultView = "chart" | "table" | "sql";

interface RunNote {
  code: string;
  tables?: string[];
  linkedOnly?: boolean;
  columns?: string[];
}

/** An answer: as numbers, a chart, the rows, or the SQL that was run. */
export function MetricResult({
  run,
  rows,
  published,
  view,
  onViewChange,
}: {
  run: QueryRun;
  rows: QueryRows;
  published: ProductMetricsDto;
  view: ResultView;
  onViewChange: (view: ResultView) => void;
}) {
  const { t } = useTranslation();
  const language = useNumberLanguage();
  const columns = useMemo(() => resultColumns(run), [run]);
  const metricOf = useCallback(
    (reference: string) =>
      published.metrics.find((metric) => metric.reference === reference),
    [published.metrics],
  );
  const shape = shapeOf(columns, rows.rows.length, metricOf);
  const drawn = shape !== "table";
  const shown = view === "chart" && !drawn ? "table" : view;

  const labels = useMemo(() => {
    const groups = questionColumns(published, []);
    return new Map(
      columns.map((column) => [
        column.name,
        (column.kind === "metric"
          ? metricOf(column.of)?.label
          : groups.find((one) => one.ref === column.of)?.label) ?? column.name,
      ]),
    );
  }, [columns, metricOf, published]);
  const grid = useMemo((): QueryRows => {
    const metrics = new Set(
      columns.filter((one) => one.kind === "metric").map((one) => one.name),
    );
    return {
      ...rows,
      columns: rows.columns.map((column) => ({
        ...column,
        name: labels.get(column.name) ?? column.name,
        type: "",
      })),
      // A decimal arrives as text; as a number it sorts like one.
      rows: rows.rows.map((row) =>
        row.map((value, at) => {
          if (!metrics.has(rows.columns[at]!.name)) return value;
          const number =
            value === null || value === "" ? Number.NaN : Number(value);
          return Number.isFinite(number) ? number : value;
        }),
      ),
    };
  }, [columns, labels, rows]);
  const empty = t("dataProducts.metrics.try.noValue");
  const format = (value: unknown, at: number): string => {
    const column = columns.find((one) => one.name === rows.columns[at]?.name);
    const metric = column?.kind === "metric" ? metricOf(column.of) : undefined;
    return metric
      ? formatMetric(value, metric, language)
      : formatGroup(value, column?.grain, language, empty);
  };

  const notes = ((run.metricQuery?.notes ?? []) as unknown as RunNote[]).map(
    (note) => {
      const tables = (note.tables ?? [])
        .map(
          (name) =>
            published.tables.find((table) => table.name === name)?.label ??
            name,
        )
        .join(", ");
      if (note.code === "hashed_groups") {
        return t("dataProducts.metrics.try.hashedGroups", {
          columns: (note.columns ?? []).join(", "),
        });
      }
      return note.linkedOnly
        ? t("dataProducts.metrics.try.rowFilteredLinked", { tables })
        : t("dataProducts.metrics.try.rowFiltered", { tables });
    },
  );

  return (
    <div className="space-y-3" data-testid="metric-answer" data-shape={shape}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          {notes.map((note) => (
            <p
              key={note}
              className="flex items-start gap-1.5 text-sm"
              data-testid="metric-note"
            >
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              {note}
            </p>
          ))}
          {view === "chart" && !drawn && rows.rows.length > 1 && (
            <p
              className="text-xs text-muted-foreground"
              data-testid="metric-no-chart"
            >
              {t("dataProducts.metrics.try.noChart")}
            </p>
          )}
        </div>
        <Tabs
          value={shown}
          onValueChange={(next) => onViewChange(next as ResultView)}
        >
          <TabsList className="h-8">
            <TabsTrigger value="chart" disabled={!drawn}>
              {shape === "number"
                ? t("dataProducts.metrics.try.number")
                : t("dataProducts.metrics.try.chart")}
            </TabsTrigger>
            <TabsTrigger value="table" data-testid="metric-as-table">
              {t("dataProducts.metrics.try.table")}
            </TabsTrigger>
            <TabsTrigger value="sql" data-testid="metric-as-sql">
              {t("dataQuery.schema.viewSql")}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {shown === "sql" ? (
        <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded-[4px] border border-border bg-muted/40 p-3 font-mono text-xs [overflow-wrap:anywhere]">
          {run.sql}
        </pre>
      ) : rows.rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {t("dataProducts.metrics.try.noRows")}
        </p>
      ) : shown === "table" ? (
        <ResultsGrid result={grid} format={format} />
      ) : shape === "number" ? (
        <dl className="flex flex-wrap gap-x-10 gap-y-4 py-2">
          {columns.map((column) => (
            <div key={column.name}>
              <dt className="text-sm text-muted-foreground">
                {labels.get(column.name)}
              </dt>
              <dd
                className="text-3xl font-semibold tabular-nums [overflow-wrap:anywhere]"
                data-testid={`metric-value-${column.name}`}
              >
                {format(
                  rows.rows[0]![
                    rows.columns.findIndex((one) => one.name === column.name)
                  ],
                  rows.columns.findIndex((one) => one.name === column.name),
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <MetricChart
          shape={shape as "line" | "bar"}
          columns={columns}
          result={rows}
          metricOf={metricOf}
        />
      )}
    </div>
  );
}

"use client";

import { useMemo } from "react";
import type * as echarts from "echarts";
import { EChartBox } from "@/components/echart-box";
import { useChartTheme } from "@/hooks/use-chart-theme";
import { useTranslation } from "@/hooks/use-translation";
import type { QueryRows } from "@/lib/data-query";
import {
  formatGroup,
  formatMetric,
  type ProductMetricDto,
  type ResultColumn,
} from "@/lib/product-metrics";
import { useNumberLanguage } from "./metric-words";

/**
 * Up to four series, told apart also with colour blindness and against both
 * surfaces (checked with the dataviz validator, 2026-12-27). A metric keeps
 * its colour by its place in the question.
 */
const SERIES = {
  light: ["#0284c7", "#d97706", "#7c3aed", "#0d9488"],
  dark: ["#0ea5e9", "#d97706", "#8b5cf6", "#0d9488"],
};
const BAR_ROW = 30;

/** Metrics over time as lines, over another column as bars, on one scale. */
export function MetricChart({
  shape,
  columns,
  result,
  metricOf,
}: {
  shape: "line" | "bar";
  columns: readonly ResultColumn[];
  result: QueryRows;
  metricOf: (reference: string) => ProductMetricDto | undefined;
}) {
  const { t } = useTranslation();
  const theme = useChartTheme();
  const language = useNumberLanguage();
  const empty = t("dataProducts.metrics.try.noValue");

  const option = useMemo<echarts.EChartsCoreOption>(() => {
    const at = (name: string) =>
      result.columns.findIndex((column) => column.name === name);
    const group = columns.find((column) => column.kind === "group")!;
    const metrics = columns.filter((column) => column.kind === "metric");
    const first = metricOf(metrics[0]!.of);
    const names = result.rows.map((row) =>
      formatGroup(row[at(group.name)], group.grain, language, empty),
    );
    const palette = theme.dark ? SERIES.dark : SERIES.light;
    const bars = shape === "bar";
    const axisText = { color: theme.mutedForeground, fontSize: 11 };
    const short = new Intl.NumberFormat(language, {
      notation: first?.format === "percent" ? "standard" : "compact",
      style: first?.format === "percent" ? "percent" : "decimal",
      maximumFractionDigits: 1,
    });
    const category = {
      type: "category",
      data: names,
      axisLabel: {
        ...axisText,
        ...(bars ? { width: 160, overflow: "truncate" } : {}),
      },
      axisLine: { lineStyle: { color: theme.border } },
      axisTick: { show: false },
      // The first row stands on top, as in the table.
      ...(bars ? { inverse: true } : { boundaryGap: false }),
    };
    const values = {
      type: "value",
      axisLabel: {
        ...axisText,
        formatter: (value: number) => short.format(value),
      },
      splitLine: { lineStyle: { color: theme.border, opacity: 0.2 } },
    };
    return {
      aria: { enabled: true },
      grid: {
        left: 8,
        right: 24,
        top: metrics.length > 1 ? 36 : 12,
        bottom: 8,
        containLabel: true,
      },
      legend: {
        show: metrics.length > 1,
        left: 0,
        top: 0,
        textStyle: { color: theme.foreground },
      },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: bars ? "shadow" : "line" },
      },
      [bars ? "yAxis" : "xAxis"]: category,
      [bars ? "xAxis" : "yAxis"]: values,
      series: metrics.map((column, index) => {
        const metric = metricOf(column.of);
        return {
          name: metric?.label ?? column.name,
          type: shape,
          color: palette[index],
          data: result.rows.map((row) => {
            const value = row[at(column.name)];
            return value === null ? null : Number(value);
          }),
          tooltip: {
            valueFormatter: (value: unknown) =>
              metric ? formatMetric(value, metric, language) : String(value),
          },
          ...(bars
            ? {
                barMaxWidth: 18,
                barGap: "12%",
                itemStyle: { borderRadius: [0, 4, 4, 0] },
              }
            : {
                lineStyle: { width: 2 },
                symbol: "circle",
                symbolSize: 8,
                showSymbol: result.rows.length <= 40,
              }),
        };
      }),
    };
  }, [columns, result, metricOf, shape, theme, language, empty]);

  const seriesCount = columns.filter((one) => one.kind === "metric").length;
  const height =
    shape === "bar"
      ? Math.max(
          160,
          result.rows.length * BAR_ROW * Math.max(1, seriesCount * 0.7) + 48,
        )
      : 300;
  return (
    // Another number of lines is another chart, not the old one with leftovers.
    <EChartBox
      key={`${shape}-${columns.map((column) => column.name).join()}`}
      option={option}
      style={{ height }}
    />
  );
}

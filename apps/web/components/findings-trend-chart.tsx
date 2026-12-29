"use client";

import { useMemo } from "react";
import * as echarts from "echarts/core";
import { format } from "date-fns";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import { useChartTheme } from "@/hooks/use-chart-theme";
import { EChartBox } from "@/components/echart-box";

type SeverityKey = "critical" | "high" | "medium" | "low" | "info";

type TimelineBucket = {
  date: string;
  total: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
  info: number;
};

const severityConfig: Array<{
  key: SeverityKey;
  labelKey: TranslationKey;
  color: string;
}> = [
  { key: "critical", labelKey: "findings.severityLabels.CRITICAL", color: "#DC2626" },
  { key: "high", labelKey: "findings.severityLabels.HIGH", color: "#EA580C" },
  { key: "medium", labelKey: "findings.severityLabels.MEDIUM", color: "#CA8A04" },
  { key: "low", labelKey: "findings.severityLabels.LOW", color: "#3B82F6" },
  { key: "info", labelKey: "findings.severityLabels.INFO", color: "#6B7280" },
];

function buildGradient(color: string) {
  return new echarts.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: `${color}55` },
    { offset: 1, color: `${color}05` },
  ]);
}

function formatLabel(dateKey: string) {
  const parsed = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateKey;
  return format(parsed, "MMM d");
}

export function FindingsTrendChart({
  timeline,
  className,
}: {
  timeline: TimelineBucket[];
  className?: string;
}) {
  const { t } = useTranslation();
  const theme = useChartTheme();

  const option = useMemo<echarts.EChartsCoreOption>(() => {
    const labels = timeline.map((bucket) => formatLabel(bucket.date));
    const series = severityConfig.map((severity) => ({
      name: t(severity.labelKey),
      type: "line" as const,
      smooth: true,
      showSymbol: false,
      stack: "total",
      lineStyle: { width: 2, color: severity.color },
      areaStyle: { color: buildGradient(severity.color) },
      emphasis: { focus: "series" as const },
      data: timeline.map((bucket) => bucket[severity.key]),
    }));

    return {
      grid: { left: 12, right: 12, top: 36, bottom: 12, containLabel: true },
      tooltip: { trigger: "axis" as const },
      legend: { top: 0, left: 0, textStyle: { color: theme.mutedForeground } },
      xAxis: {
        type: "category" as const,
        boundaryGap: false,
        data: labels,
        axisLine: { lineStyle: { color: theme.border } },
        axisLabel: { color: theme.mutedForeground, fontSize: 11 },
      },
      yAxis: {
        type: "value" as const,
        axisLabel: { color: theme.mutedForeground, fontSize: 11 },
        splitLine: { lineStyle: { color: theme.border } },
      },
      series,
    };
  }, [timeline, t, theme]);

  return <EChartBox option={option} className={className} />;
}

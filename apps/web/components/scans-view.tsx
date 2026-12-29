"use client";

import { nsPath } from "@/lib/ns-path";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type * as echarts from "echarts/core";
import { Loader2 } from "lucide-react";
import {
  api,
  type SearchRunnersChartsResponseDto,
  type SearchRunnersFiltersInputDto,
} from "@workspace/api-client";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import { EChartBox } from "@/components/echart-box";
import { LoadFailed } from "@/components/load-failed";
import { RunnersTable } from "@/components/runners-table";
import { useTranslation } from "@/hooks/use-translation";

const EMPTY_CHARTS: SearchRunnersChartsResponseDto = {
  totals: {
    totalRuns: 0,
    running: 0,
    queued: 0,
    completed: 0,
    warning: 0,
    failed: 0,
  },
  timeline: [],
  topSources: [],
};

type ThemeColors = {
  mutedForeground: string;
  border: string;
};

const DEFAULT_THEME: ThemeColors = {
  mutedForeground: "#64748B",
  border: "#CBD5F5",
};

function readCSSVar(styles: CSSStyleDeclaration, name: string, fallback: string) {
  return styles.getPropertyValue(name).trim() || fallback;
}

function resolveThemeColors(): ThemeColors {
  if (typeof window === "undefined") return DEFAULT_THEME;
  const styles = getComputedStyle(document.documentElement);
  return {
    mutedForeground: readCSSVar(styles, "--muted-foreground", DEFAULT_THEME.mutedForeground),
    border: readCSSVar(styles, "--border", DEFAULT_THEME.border),
  };
}

/**
 * Scans over time, and the list of them: the Scans tab of all sources, and of
 * one (`sourceId`), where the list is held to that source and there are no
 * other sources to compare it with. The charts follow the list's filters.
 */
export function ScansView({
  sourceId,
  scanHref,
}: {
  sourceId?: string;
  scanHref?: (scan: { id: string }) => string;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const [themeColors, setThemeColors] = useState<ThemeColors>(resolveThemeColors);

  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => setThemeColors(resolveThemeColors()));
    observer.observe(root, { attributes: true, attributeFilter: ["class", "style"] });
    return () => observer.disconnect();
  }, []);

  const [windowDays, setWindowDays] = useState<7 | 30 | 90>(30);
  // null until the table has read its filters from the address.
  const [tableFilters, setTableFilters] = useState<
    SearchRunnersFiltersInputDto | undefined | null
  >(null);
  const [charts, setCharts] =
    useState<SearchRunnersChartsResponseDto>(EMPTY_CHARTS);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (tableFilters === null) return;
    let active = true;

    const run = async () => {
      try {
        setIsLoading(true);
        setError(null);
        const response = await api.searchRunnersCharts({
          filters: tableFilters,
          windowDays,
          options: { topSourcesLimit: 10 },
        });
        if (active) setCharts(response ?? EMPTY_CHARTS);
      } catch (loadError) {
        if (!active) return;
        console.error("Failed to load scan charts:", loadError);
        setError(
          loadError instanceof Error
            ? loadError.message
            : t("scans.failedToLoadCharts"),
        );
        setCharts(EMPTY_CHARTS);
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void run();
    return () => {
      active = false;
    };
  }, [attempt, tableFilters, t, windowDays]);

  const textStyle = useMemo(
    () => ({ color: themeColors.mutedForeground, fontSize: 11 }),
    [themeColors.mutedForeground],
  );

  const trendOption = useMemo<echarts.EChartsCoreOption>(
    () => ({
      color: ["#f59e0b", "#3b82f6", "#22c55e", "#eab308", "#ef4444"],
      grid: { left: 8, right: 12, top: 24, bottom: 20, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
      },
      legend: { top: 0, textStyle },
      xAxis: {
        type: "category",
        data: charts.timeline.map((row) => row.date),
        axisLabel: { color: themeColors.mutedForeground, fontSize: 10 },
      },
      yAxis: {
        type: "value",
        axisLabel: { color: themeColors.mutedForeground, fontSize: 10 },
        splitLine: { lineStyle: { color: themeColors.border } },
      },
      series: [
        {
          name: t("scans.queued"),
          type: "bar",
          stack: "runs",
          data: charts.timeline.map((row) => row.queued),
        },
        {
          name: t("scans.running"),
          type: "bar",
          stack: "runs",
          data: charts.timeline.map((row) => row.running),
        },
        {
          name: t("scans.completed"),
          type: "bar",
          stack: "runs",
          data: charts.timeline.map((row) => row.completed),
        },
        {
          name: t("scans.warning"),
          type: "bar",
          stack: "runs",
          data: charts.timeline.map((row) => row.warning),
        },
        {
          name: t("scans.failed"),
          type: "bar",
          stack: "runs",
          data: charts.timeline.map((row) => row.failed),
        },
      ],
    }),
    [charts.timeline, t, textStyle, themeColors.border, themeColors.mutedForeground],
  );

  const topSourcesOption = useMemo<echarts.EChartsCoreOption>(
    () => ({
      color: ["#111827", "#ef4444"],
      grid: { left: 8, right: 20, top: 24, bottom: 16, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
      },
      legend: { top: 0, textStyle },
      xAxis: {
        type: "value",
        axisLabel: { color: themeColors.mutedForeground, fontSize: 10 },
        splitLine: { lineStyle: { color: themeColors.border } },
      },
      yAxis: {
        type: "category",
        inverse: true,
        triggerEvent: true,
        data: charts.topSources.map((row) => row.sourceName),
        axisLabel: {
          width: 220,
          overflow: "truncate",
          fontSize: 11,
          color: themeColors.mutedForeground,
          cursor: "pointer",
        },
      },
      series: [
        {
          name: t("scans.title"),
          type: "bar",
          data: charts.topSources.map((row) => row.runs),
          label: {
            show: true,
            position: "right",
            fontSize: 10,
            color: themeColors.mutedForeground,
          },
          itemStyle: { borderRadius: [0, 4, 4, 0] },
          cursor: "pointer",
        },
        {
          name: t("common.findings"),
          type: "bar",
          data: charts.topSources.map((row) => row.findings),
          label: {
            show: true,
            position: "right",
            fontSize: 10,
            color: themeColors.mutedForeground,
          },
          itemStyle: { borderRadius: [0, 4, 4, 0] },
          cursor: "pointer",
        },
      ],
    }),
    [charts.topSources, t, textStyle, themeColors.border, themeColors.mutedForeground],
  );

  const handleFiltersChange = useCallback(
    (filters: SearchRunnersFiltersInputDto | undefined) =>
      setTableFilters(filters),
    [],
  );

  return (
    <div className="space-y-6">
      {error && (
        <LoadFailed
          message={error}
          onRetry={() => setAttempt((count) => count + 1)}
        />
      )}

      {isLoading && charts === EMPTY_CHARTS && (
        <Skeleton className="h-[400px] w-full rounded-[6px]" />
      )}

      {/* Without a scan there is nothing to draw: the list says so. */}
      {charts.totals.totalRuns > 0 && (
        <div className="relative">
          <div className={cn("grid gap-4", !sourceId && "xl:grid-cols-2")}>
            <Card className="panel-card rounded-[6px]">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <CardTitle className="text-sm uppercase tracking-[0.08em]">
                    {t("scans.runTrend")}
                  </CardTitle>
                  <p className="text-sm text-muted-foreground">
                    {t("scans.runTrendDescription")}
                  </p>
                </div>
                <Select
                  value={String(windowDays)}
                  onValueChange={(days) =>
                    setWindowDays(Number(days) as 7 | 30 | 90)
                  }
                >
                  <SelectTrigger className="h-8 w-[104px] text-xs border-2 border-border rounded-[4px] font-mono">
                    <SelectValue placeholder={t("common.window")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7">{t("scans.windowDays.7days")}</SelectItem>
                    <SelectItem value="30">{t("scans.windowDays.30days")}</SelectItem>
                    <SelectItem value="90">{t("scans.windowDays.90days")}</SelectItem>
                  </SelectContent>
                </Select>
              </CardHeader>
              <CardContent>
                <EChartBox option={trendOption} className="h-[300px]" />
              </CardContent>
            </Card>

            {!sourceId && (
              <Card className="panel-card rounded-[6px]">
                <CardHeader>
                  <CardTitle className="text-sm uppercase tracking-[0.08em]">
                    {t("scans.topSourcesByVolume")}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <EChartBox
                    option={topSourcesOption}
                    className="h-[300px]"
                    onChartClick={(event) => {
                      const directIndex =
                        typeof event === "object" &&
                        event !== null &&
                        "dataIndex" in event &&
                        typeof (event as { dataIndex?: unknown })
                          .dataIndex === "number"
                          ? (event as { dataIndex: number }).dataIndex
                          : -1;
                      const axisValue =
                        typeof event === "object" &&
                        event !== null &&
                        "componentType" in event &&
                        (event as { componentType?: unknown })
                          .componentType === "yAxis" &&
                        "value" in event &&
                        typeof (event as { value?: unknown }).value ===
                          "string"
                          ? (event as { value: string }).value
                          : null;
                      const axisIndex =
                        axisValue === null
                          ? -1
                          : charts.topSources.findIndex(
                              (item) => item.sourceName === axisValue,
                            );
                      const target =
                        charts.topSources[
                          directIndex >= 0 ? directIndex : axisIndex
                        ];
                      if (target?.sourceId) {
                        router.push(nsPath(`/sources/${target.sourceId}`));
                      }
                    }}
                  />
                </CardContent>
              </Card>
            )}
          </div>

          {isLoading && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-[6px] bg-background/55 backdrop-blur-[1px]">
              <div className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t("scans.updatingCharts")}
              </div>
            </div>
          )}
        </div>
      )}

      <RunnersTable
        lockedSourceId={sourceId}
        onFiltersChange={handleFiltersChange}
        scanHref={scanHref}
      />
    </div>
  );
}

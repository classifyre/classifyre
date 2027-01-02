"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatDate, formatRelative } from "@/lib/date";
import { AlertCircle, Loader2, Square } from "lucide-react";
import {
  api,
  type RunnerAssetProgressDto,
  type RunnerDto,
  type RunnerLogEntryDto,
  type SearchAssetsChartsResponseDto,
  type SearchFindingsChartsResponseDto,
} from "@workspace/api-client";
import { toast } from "sonner";
import { ActorChip } from "@/components/actor-chip";
import { useTranslation } from "@/hooks/use-translation";
import {
  useDocumentView,
  useEntityDocumentTitle,
} from "@/components/document-title-updater";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useFormatDuration } from "@/hooks/use-format-duration";
import { RunnerAssetsTable } from "@/components/runner-assets-table";
import { ScanNeighbours } from "./scan-neighbours";
import { TagProblems } from "./tag-problems";
import { RunnerLogViewer } from "@/components/runner-log-viewer";
import { useServerConfig } from "@/components/dashboard-layout";
import { useRunnerWebSocket } from "@/hooks/use-runner-websocket";
import { RunnerStatusBadge } from "@/components/runner-status-badge";
import { isRunnerStatusRunning } from "@/lib/runner-status-badge";
import {
  degradedCauseKey,
  splitRunnerErrorDetails,
} from "@/lib/runner-degradation";
import { CohortYieldTable } from "@/components/cohort-yield";
import type { TranslationKey } from "@/i18n";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components";

const EMPTY_ASSETS_CHARTS: SearchAssetsChartsResponseDto = {
  totals: {
    totalAssets: 0,
    newAssets: 0,
    updatedAssets: 0,
    unchangedAssets: 0,
  },
  topAssetsByFindings: [],
  topSourcesByAssetVolume: [],
};

const EMPTY_FINDINGS_CHARTS: SearchFindingsChartsResponseDto = {
  totals: {
    total: 0,
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
    open: 0,
    resolved: 0,
  },
  timeline: [],
  topAssets: [],
};

/**
 * One scan, inside the page of what it scanned: when and how it went, the
 * assets it read and its log.
 */
export function ScanDetail({
  scanId: runnerId,
  hrefOf,
  onLoaded,
}: {
  scanId: string;
  /** The page of another scan, beside this one. */
  hrefOf: (scanId: string) => string;
  /** On loading, and whenever its status changes. */
  onLoaded?: (scan: RunnerDto) => void;
}) {
  const { t } = useTranslation();
  const formatDuration = useFormatDuration();
  const { logsPersisted } = useServerConfig();

  const [runner, setRunner] = useState<RunnerDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [assetsCharts, setAssetsCharts] =
    useState<SearchAssetsChartsResponseDto>(EMPTY_ASSETS_CHARTS);
  const [findingsCharts, setFindingsCharts] =
    useState<SearchFindingsChartsResponseDto>(EMPTY_FINDINGS_CHARTS);
  const [assetProgress, setAssetProgress] =
    useState<RunnerAssetProgressDto | null>(null);
  const [isOverviewRefreshing, setIsOverviewRefreshing] = useState(false);

  const [isStopping, setIsStopping] = useState(false);
  const [wsLogEntries, setWsLogEntries] = useState<RunnerLogEntryDto[]>([]);

  const fetchOverview = useCallback(async (currentRunner: RunnerDto) => {
    try {
      setIsOverviewRefreshing(true);
      setOverviewError(null);

      const [nextAssetsCharts, nextFindingsCharts, nextAssetProgress] =
        await Promise.all([
          api.searchAssetsCharts({
            assets: {
              sourceId: currentRunner.sourceId,
              runnerId: currentRunner.id,
            },
            findings: {
              runnerId: [currentRunner.id],
              includeResolved: true,
            },
          }),
          api.searchFindingsCharts({
            filters: {
              runnerId: [currentRunner.id],
              includeResolved: true,
            },
            windowDays: 30,
          }),
          api.runners.cliRunnerControllerGetRunnerAssetProgress({
            runnerId: currentRunner.id,
          }),
        ]);

      setAssetsCharts(nextAssetsCharts ?? EMPTY_ASSETS_CHARTS);
      setFindingsCharts(nextFindingsCharts ?? EMPTY_FINDINGS_CHARTS);
      setAssetProgress(nextAssetProgress ?? null);
    } catch (err) {
      console.error("Failed to refresh runner overview:", err);
      setOverviewError(
        err instanceof Error
          ? err.message
          : "Failed to refresh overview metrics",
      );
    } finally {
      setIsOverviewRefreshing(false);
    }
  }, []);

  const fetchRunner = useCallback(
    async (showLoading = false) => {
      try {
        if (showLoading) {
          setLoading(true);
        }
        setError(null);
        const nextRunner = await api.runners.cliRunnerControllerGetRunner({
          runnerId,
        });
        setRunner(nextRunner);
        return nextRunner;
      } catch (err) {
        console.error("Failed to fetch runner:", err);
        setError(await extractApiErrorMessage(err, t("scans.failedToLoad")));
        return null;
      } finally {
        if (showLoading) {
          setLoading(false);
        }
      }
    },
    [runnerId, t],
  );

  const fetchLogsFn = useCallback(
    (params: {
      cursor?: string;
      take?: number;
      search?: string;
      levels?: string[];
      sortOrder?: "asc" | "desc";
    }) =>
      api.runners.cliRunnerControllerSearchRunnerLogs({
        runnerId,
        searchRunnerLogsBodyDto: {
          cursor: params.cursor,
          take: params.take ?? 200,
          search: params.search,
          levels: params.levels as never[],
          sortOrder: params.sortOrder,
        },
      }),
    [runnerId],
  );

  useEffect(() => {
    const load = async () => {
      const currentRunner = await fetchRunner(true);
      if (!currentRunner) {
        return;
      }
      await fetchOverview(currentRunner);
    };

    if (runnerId) {
      void load();
    }
  }, [runnerId, fetchRunner, fetchOverview]);

  const refreshRunnerState = useCallback(async () => {
    const nextRunner = await fetchRunner(false);
    if (!nextRunner) {
      return;
    }
    await fetchOverview(nextRunner);
  }, [fetchOverview, fetchRunner]);

  const hasActiveRun =
    isRunnerStatusRunning(runner?.status) || runner?.status === "PENDING";

  // Use the stable fetchOverview ref so the WS callback doesn't close over stale state
  const fetchOverviewRef = useRef(fetchOverview);
  fetchOverviewRef.current = fetchOverview;

  const { subscribeToRunner, unsubscribeFromRunner, isConnected } =
    useRunnerWebSocket({
      enabled: true,
      trackRunnersList: false,
      onRunnerUpdate: (updatedRunner) => {
        if (updatedRunner.id !== runnerId) return;
        setRunner(updatedRunner);
        void fetchOverviewRef.current(updatedRunner);
      },
      onRunnerLog: (logRunnerId, entries) => {
        if (logRunnerId !== runnerId) return;
        setWsLogEntries(entries);
      },
    });

  // Subscribe to the specific runner room once connected
  useEffect(() => {
    if (!isConnected || !runnerId) return;
    subscribeToRunner(runnerId);
    return () => unsubscribeFromRunner(runnerId);
  }, [isConnected, runnerId, subscribeToRunner, unsubscribeFromRunner]);

  const handleStop = async () => {
    if (!runner) return;
    try {
      setIsStopping(true);
      await api.runners.cliRunnerControllerStopRunner({ runnerId: runner.id });
      toast.success(t("scans.stopSuccess"));
      await refreshRunnerState();
    } catch (err) {
      console.error("Failed to stop runner:", err);
      toast.error(err instanceof Error ? err.message : t("scans.failedToStop"));
    } finally {
      setIsStopping(false);
    }
  };

  const handleDownloadAllLogs = useCallback(async (): Promise<
    RunnerLogEntryDto[]
  > => {
    if (!runnerId) return [];

    const PAGE = 1000;
    const aggregated: RunnerLogEntryDto[] = [];
    let cursor: string | undefined = "0";
    let hasMore = true;

    while (hasMore) {
      const response = await fetchLogsFn({
        cursor,
        take: PAGE,
        sortOrder: "asc",
      });
      aggregated.push(...(response.entries ?? []));
      hasMore = Boolean(response.hasMore && response.nextCursor);
      cursor = response.nextCursor ?? undefined;
    }

    return aggregated;
  }, [fetchLogsFn, runnerId]);

  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;
  useEffect(() => {
    if (runner) onLoadedRef.current?.(runner);
    // Every progress message brings a new object: only its status counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runner?.id, runner?.status]);

  // The trail in the header already names the source; the browser tab needs both.
  const when = runner ? formatDate(runner.triggeredAt) : null;
  useEntityDocumentTitle(when);
  useDocumentView(
    runner && when
      ? {
          title: `${t("scans.sourceRun", { source: runner.source?.name ?? "" })} · ${when}`,
        }
      : null,
  );

  if (loading && !runner) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error && !runner) return <ScanNotFound message={error} />;

  if (!runner) {
    return null;
  }

  const textCoverage = runner.textCoverage;
  const hasStructuredTextCoverage = Boolean(
    textCoverage &&
    (textCoverage.empty > 0 ||
      textCoverage.engineUnavailable > 0 ||
      textCoverage.zeroFrames > 0 ||
      textCoverage.failed > 0),
  );
  const assetsTotal = assetsCharts.totals.totalAssets;
  const skippedCount = assetProgress?.skipped ?? 0;
  const progressTotal = assetProgress?.total ?? 0;
  const plannedTotal = Math.max(0, progressTotal - skippedCount);
  const progressFinished =
    (assetProgress?.processed ?? 0) + (assetProgress?.error ?? 0);
  const progressPercent =
    plannedTotal > 0
      ? Math.round((progressFinished / plannedTotal) * 100)
      : skippedCount > 0
        ? 100
        : 0;
  const progressSegments =
    plannedTotal > 0
      ? [
          {
            key: "processed",
            value: assetProgress?.processed ?? 0,
            className: "bg-accent",
          },
          {
            key: "error",
            value: assetProgress?.error ?? 0,
            className: "bg-destructive",
          },
          {
            key: "processing",
            value: assetProgress?.processing ?? 0,
            className: "bg-accent/40 animate-pulse",
          },
        ]
      : [];

  return (
    <section className="space-y-4" data-testid="scan-detail">
      <div className="flex flex-wrap items-center justify-between gap-3 border-y-2 border-border py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-lg font-semibold">{when}</h2>
          <RunnerStatusBadge
            status={runner.status}
            data-testid="scan-status-badge"
          />
          <span className="text-sm text-muted-foreground">
            {t(`triggerTypes.${runner.triggerType}`)}
            {runner.durationMs != null &&
              ` · ${formatDuration(runner.durationMs)}`}
            {` · ${formatRelative(runner.triggeredAt)}`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ScanNeighbours scan={runner} hrefOf={hrefOf} />
          {/* A queued scan has no process yet, but stopping it is the same
              operator decision: the API cancels it outright, releases the
              source and re-arms the scheduler. */}
          {hasActiveRun && (
            <Button
              variant="destructive"
              size="sm"
              className="rounded-[4px] border-2 border-border"
              onClick={() => void handleStop()}
              disabled={isStopping}
            >
              {isStopping ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Square className="h-4 w-4" />
              )}
              {isStopping ? t("scans.stopping") : t("scans.stop")}
            </Button>
          )}
        </div>
      </div>

      <Tabs defaultValue="overview" urlParam="tab" className="space-y-4">
        <TabsList variant="line">
          <TabsTrigger value="overview" data-testid="tab-overview">
            {t("scans.tabOverview")}
          </TabsTrigger>
          <TabsTrigger value="assets" data-testid="tab-assets">
            {t("scans.tabAssets")}
            {assetsTotal > 0 && (
              <span className="rounded-full bg-primary/20 px-2 py-0.5 text-xs font-semibold">
                {assetsTotal}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="logs" data-testid="tab-logs">
            {t("scans.tabLogs")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          {overviewError && (
            <Card className="border-destructive/40 bg-destructive/5 rounded-[6px]">
              <CardContent className="py-3 text-sm text-destructive">
                {overviewError}
              </CardContent>
            </Card>
          )}

          {(runner.status === "ERROR" || runner.status === "WARNING") &&
            runner.errorMessage && (
              <Card
                className={
                  runner.status === "ERROR"
                    ? "border-destructive/30 bg-destructive/5 rounded-[6px]"
                    : "border-amber-500/40 bg-amber-50 dark:bg-amber-950/20 rounded-[6px]"
                }
              >
                <CardHeader className="pb-2">
                  <CardTitle
                    className={
                      runner.status === "ERROR"
                        ? "text-destructive text-base"
                        : "text-amber-800 dark:text-amber-300 text-base"
                    }
                  >
                    {runner.status === "ERROR"
                      ? t("scans.runFailed")
                      : t("scans.runWarning")}
                  </CardTitle>
                  <CardDescription>{runner.errorMessage}</CardDescription>
                </CardHeader>
                {(() => {
                  const { degraded, rest } = splitRunnerErrorDetails(
                    runner.errorDetails,
                  );
                  return (
                    <>
                      {degraded.length > 0 && (
                        <CardContent className="space-y-2">
                          <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                            {t("scans.degraded.title")}
                          </p>
                          <ul className="space-y-1.5 text-sm">
                            {degraded.map((entry) => (
                              <li key={entry.detector}>
                                <span className="font-mono">
                                  {entry.detector}
                                </span>{" "}
                                {t("scans.degraded.item", {
                                  skipped: entry.assetsSkipped.toLocaleString(),
                                  cause: t(
                                    `scans.degraded.cause.${degradedCauseKey(entry.cause)}` as TranslationKey,
                                  ),
                                })}
                                {entry.reason && (
                                  <span className="block break-words text-xs text-muted-foreground">
                                    {entry.reason}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                          <p className="text-xs text-muted-foreground">
                            {t("scans.degraded.retryNote")}
                          </p>
                        </CardContent>
                      )}
                      {rest && (
                        <CardContent>
                          <pre className="text-xs text-destructive/80 bg-destructive/5 p-2 rounded max-h-64 overflow-auto break-all whitespace-pre-wrap">
                            {JSON.stringify(rest, null, 2)}
                          </pre>
                        </CardContent>
                      )}
                    </>
                  );
                })()}
              </Card>
            )}

          <TagProblems problems={runner.tagProblems} />

          <CohortYieldTable cohortYield={runner.cohortYield} />

          {(runner.assetsWithoutText > 0 ||
            runner.assetsOutOfScope > 0 ||
            (runner.relationshipsFailed ?? 0) > 0 ||
            (runner.relationshipsLost ?? 0) > 0) && (
            <div className="flex gap-3 border-l-4 border-amber-500 bg-amber-50 px-4 py-3 text-sm dark:bg-amber-950/20">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <div className="space-y-1">
                <p className="font-semibold text-amber-900 dark:text-amber-200">
                  {t("scans.coverage.title")}
                </p>
                {runner.assetsWithoutText > 0 && !hasStructuredTextCoverage && (
                  <p className="text-amber-900/80 dark:text-amber-200/80">
                    {t("scans.coverage.withoutText", {
                      count: runner.assetsWithoutText.toLocaleString(),
                    })}
                  </p>
                )}
                {(textCoverage?.empty ?? 0) > 0 && (
                  <p className="text-amber-900/80 dark:text-amber-200/80">
                    {t("scans.coverage.empty", {
                      count: (textCoverage?.empty ?? 0).toLocaleString(),
                    })}
                  </p>
                )}
                {(textCoverage?.engineUnavailable ?? 0) > 0 && (
                  <p className="text-amber-900/80 dark:text-amber-200/80">
                    {t("scans.coverage.engineUnavailable", {
                      count: (
                        textCoverage?.engineUnavailable ?? 0
                      ).toLocaleString(),
                    })}
                  </p>
                )}
                {(textCoverage?.zeroFrames ?? 0) > 0 && (
                  <p className="text-amber-900/80 dark:text-amber-200/80">
                    {t("scans.coverage.zeroFrames", {
                      count: (textCoverage?.zeroFrames ?? 0).toLocaleString(),
                    })}
                  </p>
                )}
                {(textCoverage?.failed ?? 0) > 0 && (
                  <p className="text-amber-900/80 dark:text-amber-200/80">
                    {t("scans.coverage.failed", {
                      count: (textCoverage?.failed ?? 0).toLocaleString(),
                    })}
                  </p>
                )}
                {runner.assetsOutOfScope > 0 && (
                  <p className="text-amber-900/80 dark:text-amber-200/80">
                    {t("scans.coverage.outOfScope", {
                      count: runner.assetsOutOfScope.toLocaleString(),
                    })}
                  </p>
                )}
                {(runner.relationshipsFailed ?? 0) > 0 && (
                  <p className="text-amber-900/80 dark:text-amber-200/80">
                    {t("scans.coverage.relationshipsFailed", {
                      count: (runner.relationshipsFailed ?? 0).toLocaleString(),
                    })}
                  </p>
                )}
                {(runner.relationshipsLost ?? 0) > 0 && (
                  <p className="text-amber-900/80 dark:text-amber-200/80">
                    {t("scans.coverage.relationshipsLost", {
                      count: (runner.relationshipsLost ?? 0).toLocaleString(),
                    })}
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {[
              {
                label: t("scans.stats.findings"),
                value: findingsCharts.totals.total,
              },
              {
                label: t("scans.stats.criticalHigh"),
                value:
                  findingsCharts.totals.critical + findingsCharts.totals.high,
              },
              {
                label: t("scans.stats.assets"),
                value: assetsCharts.totals.totalAssets,
              },
              {
                label: t("scans.stats.open"),
                value: findingsCharts.totals.open,
              },
              {
                label: t("scans.stats.resolved"),
                value: findingsCharts.totals.resolved,
              },
            ].map((item) => (
              <Card
                key={item.label}
                className="border-2 border-border rounded-[6px]"
                data-testid={`stats-card-${item.label.toLowerCase().replace(/ \+ /g, "-")}`}
              >
                <CardContent className="p-4">
                  <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-muted-foreground">
                    {item.label}
                  </p>
                  <p
                    className="mt-1 text-3xl font-black"
                    style={{ fontFamily: "var(--font-hero)" }}
                    data-testid="stats-value"
                  >
                    {item.value.toLocaleString()}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          {progressTotal > 0 && (
            <Card className="border-2 border-border rounded-[6px]">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  {t("scans.runProgress.title")}
                </CardTitle>
                <CardDescription>
                  {t("scans.runProgress.description")}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">
                    {t("scans.runProgress.finishedOf", {
                      finished: progressFinished.toLocaleString(),
                      total: plannedTotal.toLocaleString(),
                    })}
                    {skippedCount > 0
                      ? ` · ${t("scans.runProgress.skippedSummary", {
                          skipped: skippedCount.toLocaleString(),
                        })}`
                      : ""}
                  </span>
                  <span className="font-medium">
                    {t("scans.runProgress.complete", {
                      percent: progressPercent,
                    })}
                  </span>
                </div>
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
                  {progressSegments.map((segment) =>
                    segment.value > 0 && plannedTotal > 0 ? (
                      <div
                        key={segment.key}
                        className={`h-full ${segment.className} transition-all`}
                        style={{
                          width: `${(segment.value / plannedTotal) * 100}%`,
                        }}
                      />
                    ) : null,
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-accent" />
                    {t("scans.runProgress.processed")}:{" "}
                    {(assetProgress?.processed ?? 0).toLocaleString()}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-accent/40" />
                    {t("scans.runProgress.processing")}:{" "}
                    {(assetProgress?.processing ?? 0).toLocaleString()}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-muted-foreground/40" />
                    {t("scans.runProgress.pending")}:{" "}
                    {(assetProgress?.pending ?? 0).toLocaleString()}
                  </span>
                  {skippedCount > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-muted-foreground/60" />
                      {t("scans.runProgress.skipped")}:{" "}
                      {skippedCount.toLocaleString()}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-destructive" />
                    {t("scans.runProgress.errored")}:{" "}
                    {(assetProgress?.error ?? 0).toLocaleString()}
                  </span>
                </div>
                {runner.durationMs != null && (
                  <p className="text-xs text-muted-foreground">
                    {t("scans.runProgress.durationSoFar", {
                      duration: formatDuration(runner.durationMs),
                    })}
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="border-2 border-border rounded-[6px]">
              <CardHeader>
                <CardTitle>{t("scans.runTimeline.title")}</CardTitle>
                <CardDescription>
                  {t("scans.runTimeline.description")}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <span className="text-muted-foreground">
                    {t("scans.runTimeline.triggered")}
                  </span>
                  <span className="text-right">
                    {formatDate(runner.triggeredAt)}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span className="text-muted-foreground">
                    {t("scans.runTimeline.started")}
                  </span>
                  <span className="text-right">
                    {formatDate(runner.startedAt)}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span className="text-muted-foreground">
                    {t("scans.runTimeline.completed")}
                  </span>
                  <span className="text-right">
                    {formatDate(runner.completedAt)}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span className="text-muted-foreground">
                    {t("scans.runTimeline.duration")}
                  </span>
                  <span className="text-right">
                    {formatDuration(runner.durationMs)}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span className="text-muted-foreground">
                    {t("scans.runTimeline.triggeredBy")}
                  </span>
                  <span className="text-right">
                    {runner.triggeredBy === "pg-boss" ? (
                      t("runners.scheduler")
                    ) : /^[a-z]+:/.test(runner.triggeredBy ?? "") ? (
                      <ActorChip actorRef={runner.triggeredBy} />
                    ) : (
                      runner.triggeredBy || t("scans.runTimeline.na")
                    )}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card className="border-2 border-border rounded-[6px]">
              <CardHeader>
                <CardTitle>{t("scans.assetDelta.title")}</CardTitle>
                <CardDescription>
                  {t("scans.assetDelta.description")}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    {t("scans.assetDelta.created")}
                  </span>
                  <span className="font-semibold">
                    +{assetsCharts.totals.newAssets.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    {t("scans.assetDelta.updated")}
                  </span>
                  <span className="font-semibold">
                    ~{assetsCharts.totals.updatedAssets.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    {t("scans.assetDelta.unchanged")}
                  </span>
                  <span className="font-semibold">
                    {assetsCharts.totals.unchangedAssets.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    {t("scans.assetDelta.deleted")}
                  </span>
                  <span
                    className={
                      runner.assetsDeleted > 0
                        ? "font-semibold text-destructive"
                        : "font-semibold"
                    }
                  >
                    {runner.assetsDeleted.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    {t("scans.assetDelta.withoutText")}
                  </span>
                  <span
                    className={
                      runner.assetsWithoutText > 0
                        ? "font-semibold text-amber-700 dark:text-amber-400"
                        : "font-semibold"
                    }
                  >
                    {runner.assetsWithoutText.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    {t("scans.assetDelta.outOfScope")}
                  </span>
                  <span
                    className={
                      runner.assetsOutOfScope > 0
                        ? "font-semibold text-amber-700 dark:text-amber-400"
                        : "font-semibold"
                    }
                  >
                    {runner.assetsOutOfScope.toLocaleString()}
                  </span>
                </div>
                {runner.assetsSkippedCached > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">
                      {t("scans.assetDelta.cached")}
                    </span>
                    <span
                      className="font-semibold text-[#4a7c00]"
                      title={t("scans.assetDelta.cachedHint", {
                        detectorRuns:
                          runner.detectorRunsSkipped.toLocaleString(),
                      })}
                    >
                      {runner.assetsSkippedCached.toLocaleString()}
                    </span>
                  </div>
                )}
                <div className="pt-1 flex items-center justify-between border-t">
                  <span className="text-muted-foreground">
                    {t("scans.stats.assets")}
                  </span>
                  <span className="font-semibold">
                    {assetsCharts.totals.totalAssets.toLocaleString()}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>

          {isOverviewRefreshing && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {t("scans.updatingOverview")}
            </div>
          )}
        </TabsContent>

        <TabsContent value="assets" className="space-y-4">
          <RunnerAssetsTable
            runnerId={runner.id}
            runnerStatus={runner.status}
          />
        </TabsContent>

        <TabsContent value="logs" className="space-y-4">
          <RunnerLogViewer
            runnerId={runnerId}
            isRunning={hasActiveRun}
            logsPersisted={logsPersisted}
            isWsConnected={isConnected}
            fetchFn={fetchLogsFn}
            wsEntries={wsLogEntries}
            onDownloadAll={handleDownloadAllLogs}
          />
        </TabsContent>
      </Tabs>
    </section>
  );
}

/** For a scan that is gone, or was never there. */
export function ScanNotFound({ message }: { message: string }) {
  const { t } = useTranslation();
  return (
    <Card className="border-2 border-border rounded-[6px]">
      <CardContent className="py-12 text-center">
        <AlertCircle className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
        <h2 className="mb-2 text-lg font-semibold">{t("scans.runNotFound")}</h2>
        <p className="text-muted-foreground">{message}</p>
      </CardContent>
    </Card>
  );
}

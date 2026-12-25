"use client";

import { nsPath } from "@/lib/ns-path";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useRouteId } from "@/lib/use-route-id";
import { formatDate, formatRelative, formatShortUTC } from "@/lib/date";
import {
  CalendarClock,
  CalendarOff,
  Pencil,
  Play,
  RotateCcw,
  ArrowUpRight,
  TriangleAlert,
  MoreHorizontal,
  Eraser,
  Trash2,
} from "lucide-react";
import {
  api,
  SearchRunnersSortByEnum,
  SearchRunnersSortOrderEnum,
  type FindingResponseDto,
  type SearchRunnersResponseDto,
  type SourceResponseDto,
  type StartRunnerDto,
  type SearchAssetsChartsResponseDto,
  getNamespacedApiBaseUrl,
  resilientFetch,
} from "@workspace/api-client";
import { Button } from "@workspace/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card";
import { Badge } from "@workspace/ui/components/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import { Separator } from "@workspace/ui/components/separator";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs";
import { isIngestionSourceType } from "@workspace/ui/components/source-icon";
import { getSourceLabel } from "@workspace/schemas/source-labels";
import { AssetsTable } from "@/components/assets-table";
import { DetailBackButton } from "@/components/detail-back-button";
import { DeleteSourceAction } from "@/components/delete-source-action";
import { PurgeFindingsAction } from "@/components/purge-findings-action";
import { PurgeAssetsAction } from "@/components/purge-assets-action";
import { FindingsTable } from "@/components/findings-table";
import { ScansView } from "@/components/scans-view";
import type { FindingSelection } from "@/components/findings-table";
import { BulkUpdateDialog } from "@/components/bulk-update-dialog";
import { getSourceSchema } from "@/lib/schema-loader";
import { getSourceIcon } from "@/lib/source-type-icon";
import { RunnerStatusBadge } from "@/components/runner-status-badge";
import { isRunnerStatusRunning } from "@/lib/runner-status-badge";
import { useTranslation } from "@/hooks/use-translation";
import { useEntityDocumentTitle } from "@/components/document-title-updater";
import { useFormatDuration } from "@/hooks/use-format-duration";
import { summarizeTextCoverage } from "@/lib/text-coverage";
import { CohortSelectionCard } from "@/components/cohort-yield";
import { fetchCatalog, type QueryCatalog } from "@/lib/data-query";
import { useCan } from "@/hooks/use-me";
import { SourceGovernanceView } from "@/components/governance/source-ownership";
import { SourceGovernanceSummary } from "@/components/governance/governance-summary";
import { useSourceGovernance } from "@/lib/governance";
import {
  EngineSourceView,
  ResultsOfWorkflow,
  TestEngineButton,
} from "@/components/engine-source-view";
import { useDetectorLabel } from "@/components/finding-summary-badges";
import { PageHeading } from "@/components/page-title";
import { SourceStorage } from "@/components/storage/source-storage";
import { isEngineSourceType } from "@workspace/schemas/engine-sources";

const EMPTY_CHARTS: SearchAssetsChartsResponseDto = {
  totals: {
    totalAssets: 0,
    newAssets: 0,
    updatedAssets: 0,
    unchangedAssets: 0,
  },
  topAssetsByFindings: [],
  topSourcesByAssetVolume: [],
};

type DetectorType = FindingResponseDto["detectorType"];

const detectorDotClass: Partial<Record<DetectorType, string>> = {
  SECRETS: "bg-rose-500",
  PII: "bg-amber-500",
  YARA: "bg-emerald-500",
  BROKEN_LINKS: "bg-orange-500",
  CUSTOM: "bg-indigo-600",
};

const getApiBase = () => getNamespacedApiBaseUrl();

// Monaco and the results grid: client-only, loaded when the Data tab opens.
const SourceDataTab = dynamic(
  () =>
    import("@/components/data-query/source-data-tab").then(
      (m) => m.SourceDataTab,
    ),
  { ssr: false },
);

// The canvas measures the DOM: client-only, loaded when the tab opens.
const ExploreWorkspace = dynamic(
  () =>
    import("@/components/explore/explore-workspace").then(
      (m) => m.ExploreWorkspace,
    ),
  { ssr: false },
);

export default function SourceViewPage() {
  const { t } = useTranslation();
  const detectorLabel = useDetectorLabel();
  const formatDuration = useFormatDuration();
  const router = useRouter();
  const sourceId = useRouteId();
  // Governance (docs/prd/GOV-governed-data-assets.md): a summary on the
  // Overview, the whole of it in its own tab.
  const sourceGovernance = useSourceGovernance(sourceId);
  const [tab, setTab] = useState("overview");
  // How a source is set up is for the people who can change it: the API
  // sends others no configuration, and the page shows no place for it.
  const canManage = useCan("source.manage");
  const canPurge = useCan("source.purge");
  const canRun = useCan("source.run");
  const canUseAgent = useCan("agent.use");
  const hasActions = canManage || canPurge || canRun || canUseAgent;

  const [source, setSource] = useState<SourceResponseDto | null>(null);
  const isEngine = isEngineSourceType(source?.type);
  // The results of a workflow: changed and deleted with it, never here.
  const isResults = source?.type === "WORKFLOW";
  // Spark is never scanned, and a workflow's results from the workflow only.
  const canScan = canRun && !isEngine && !isResults;
  // SQL catalog for the Data tab (the Data tab is always visible so users see
  // why querying is unavailable and can enable/scan/grant access inline).
  const [queryCatalog, setQueryCatalog] = useState<QueryCatalog | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [assetCharts, setAssetCharts] =
    useState<SearchAssetsChartsResponseDto>(EMPTY_CHARTS);
  const [recentRunners, setRecentRunners] = useState<
    SearchRunnersResponseDto["items"]
  >([]);
  const [customDetectorsById, setCustomDetectorsById] = useState<
    Record<string, { name: string; key: string }>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isStartingScan, setIsStartingScan] = useState(false);
  const [purgeFindingsOpen, setPurgeFindingsOpen] = useState(false);
  const [purgeAssetsOpen, setPurgeAssetsOpen] = useState(false);
  const [deleteSourceOpen, setDeleteSourceOpen] = useState(false);

  // Findings tab bulk update
  const [findingsSelection, setFindingsSelection] =
    useState<FindingSelection | null>(null);
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false);
  const [findingsTableKey, setFindingsTableKey] = useState(0);

  const handleFindingsBulkSuccess = useCallback(() => {
    setFindingsSelection(null);
    setFindingsTableKey((k) => k + 1);
  }, []);

  const fetchSourceData = useCallback(
    async (showLoading = true) => {
      try {
        if (showLoading) {
          setIsLoading(true);
        }
        setError(null);

        const [sourceResponse, runnersResponse, chartsResponse] =
          await Promise.all([
            api.sources.sourcesControllerGetSource({ id: sourceId }),
            api.searchRunners({
              filters: { sourceId: [sourceId] },
              page: {
                skip: 0,
                limit: 3,
                sortBy: SearchRunnersSortByEnum.TriggeredAt,
                sortOrder: SearchRunnersSortOrderEnum.Desc,
              },
            }),
            api.searchAssetsCharts({ assets: { sourceId } }),
          ]);

        setSource(sourceResponse);
        setRecentRunners(runnersResponse.items ?? []);
        setAssetCharts(chartsResponse ?? EMPTY_CHARTS);
      } catch (err) {
        console.error("Failed to load source view:", err);
        setError(err instanceof Error ? err.message : "Failed to load source");
      } finally {
        if (showLoading) {
          setIsLoading(false);
        }
      }
    },
    [sourceId],
  );

  const reloadCatalog = useCallback(() => {
    setCatalogLoading(true);
    fetchCatalog()
      .then((catalog) => setQueryCatalog(catalog))
      .catch(() => undefined)
      .finally(() => setCatalogLoading(false));
  }, []);

  useEffect(() => {
    reloadCatalog();
  }, [reloadCatalog]);

  useEffect(() => {
    if (sourceId) {
      void fetchSourceData();
    }
  }, [fetchSourceData, sourceId]);

  useEffect(() => {
    const configured = (
      source?.config as { custom_detectors?: unknown } | undefined
    )?.custom_detectors;
    const customDetectorIds = Array.isArray(configured)
      ? configured
          .map((entry) => String(entry).trim())
          .filter((entry) => entry.length > 0)
      : [];
    if (customDetectorIds.length === 0) {
      setCustomDetectorsById({});
      return;
    }

    let cancelled = false;
    const idSet = new Set(customDetectorIds);

    async function loadCustomDetectors() {
      try {
        const base = getApiBase();
        const response = await resilientFetch(
          `${base}/custom-detectors?includeInactive=true`,
        );
        if (!response.ok) {
          throw new Error(
            `Failed to load custom detectors: ${response.status}`,
          );
        }
        const payload = (await response.json()) as Array<{
          id: string;
          name: string;
          key: string;
        }>;
        if (cancelled) return;
        const next: Record<string, { name: string; key: string }> = {};
        for (const detector of payload) {
          if (!idSet.has(detector.id)) {
            continue;
          }
          next[detector.id] = { name: detector.name, key: detector.key };
        }
        setCustomDetectorsById(next);
      } catch {
        if (!cancelled) {
          setCustomDetectorsById({});
        }
      }
    }

    void loadCustomDetectors();
    return () => {
      cancelled = true;
    };
  }, [source?.config]);

  const lastRunner = useMemo(() => {
    return recentRunners[0];
  }, [recentRunners]);

  const lastRunnerCoverage = useMemo(
    () => summarizeTextCoverage(lastRunner?.textCoverage),
    [lastRunner],
  );

  const SourceTypeIcon = getSourceIcon(source?.type);

  const requiredFields = useMemo(() => {
    if (!source?.type || !source?.config) return [];
    if (!isIngestionSourceType(source.type)) return [];

    // A CUSTOM source's only required field is the notebook itself. Rendering
    // it through the generic key/value list would print a serialized array of
    // cells; a cell count and the configured variable names are what actually
    // describes the source at a glance.
    if (source.type === "CUSTOM") {
      const config = source.config as Record<string, any>;
      // GET /sources/{id} no longer inlines the cells (they are the whole
      // connector program); it reports `cellCount` instead. The array branch
      // stays for `?include=notebook` reads and for anything cached.
      const notebook = config?.required?.notebook ?? {};
      const cellCount =
        typeof notebook.cellCount === "number"
          ? notebook.cellCount
          : (notebook.cells ?? []).length;
      const variables = Object.keys(config?.optional?.variables ?? {});
      const secrets = Object.keys(config?.masked?.secrets ?? {});
      return [
        {
          key: "notebook",
          label: "notebook",
          value: `${cellCount} cell(s), revision ${notebook.revision ?? 1}`,
        },
        ...(variables.length
          ? [
              {
                key: "variables",
                label: "variables",
                value: variables.join(", "),
              },
            ]
          : []),
        ...(secrets.length
          ? [{ key: "secrets", label: "secrets", value: secrets.join(", ") }]
          : []),
      ];
    }

    const schema = getSourceSchema(source.type);
    if (!schema?.properties) return [];

    const requiredSchema = schema.properties.required as
      | { required?: string[] }
      | undefined;
    if (!requiredSchema?.required) return [];

    const requiredConfig = (source.config as Record<string, unknown>)
      .required as Record<string, unknown> | undefined;
    if (!requiredConfig) return [];

    return requiredSchema.required.map((key) => ({
      key,
      label: key.replace(/_/g, " "),
      value: requiredConfig[key],
    }));
  }, [source?.type, source?.config]);

  const enabledDetectors = useMemo(() => {
    if (!source?.config) return [];
    const config = source.config as Record<string, unknown>;
    const builtInDetectors = Array.isArray(config.detectors)
      ? config.detectors
      : [];
    const selectedCustomDetectors = Array.isArray(config.custom_detectors)
      ? config.custom_detectors
          .map((entry) => String(entry).trim())
          .filter((entry) => entry.length > 0)
      : [];

    const builtIn = builtInDetectors
      .filter(
        (
          d,
        ): d is {
          type: DetectorType;
          enabled: boolean;
          config?: Record<string, unknown>;
        } =>
          typeof d === "object" &&
          d !== null &&
          "type" in d &&
          (d as { enabled?: unknown }).enabled !== false &&
          (d as { type?: unknown }).type !== "CUSTOM",
      )
      .map((d) => {
        return { id: d.type, type: d.type, label: detectorLabel(d.type) };
      });

    const custom = selectedCustomDetectors.map((id) => {
      const mapped = customDetectorsById[id];
      return {
        id: `CUSTOM:${id}`,
        type: "CUSTOM" as DetectorType,
        label: mapped?.name ?? t("findings.categories.custom"),
      };
    });

    return [...builtIn, ...custom];
  }, [customDetectorsById, detectorLabel, source?.config, t]);

  const formatFieldValue = (value: unknown): string => {
    if (value === null || value === undefined) return "—";
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (typeof value === "number") return value.toLocaleString();
    if (typeof value === "string")
      return value.length > 140 ? `${value.slice(0, 140)}…` : value;
    if (Array.isArray(value)) {
      if (value.length === 0) return "—";
      const preview = value
        .slice(0, 4)
        .map((e) => String(e))
        .join(", ");
      return value.length > 4
        ? `${preview} +${value.length - 4} more`
        : preview;
    }
    return "—";
  };

  const handleStartScan = async (forceFullRescan = false) => {
    if (!sourceId) return;
    setIsStartingScan(true);
    setActionError(null);
    try {
      const startRunnerDto: StartRunnerDto = {
        triggerType: "MANUAL",
        forceFullRescan,
      };
      const runner = await api.runners.cliRunnerControllerStartRunner({
        sourceId,
        startRunnerDto,
      });
      await fetchSourceData(false);
      if (runner?.id) {
        router.push(nsPath(`/scans/${runner.id}`));
      }
    } catch (err) {
      console.error("Failed to start scan:", err);
      setActionError(
        err instanceof Error ? err.message : "Failed to start scan",
      );
    } finally {
      setIsStartingScan(false);
    }
  };

  const isRunning = isRunnerStatusRunning(source?.runnerStatus);

  const { totals } = assetCharts;
  const assetPanels = [
    {
      key: "total",
      label: t("sources.totalAssets"),
      value: totals.totalAssets,
    },
    { key: "new", label: t("sources.assetNew"), value: totals.newAssets },
    {
      key: "updated",
      label: t("sources.assetUpdated"),
      value: totals.updatedAssets,
    },
    {
      key: "unchanged",
      label: t("sources.assetUnchanged"),
      value: totals.unchangedAssets,
    },
  ];

  useEntityDocumentTitle(source?.name);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <DetailBackButton fallbackHref="/sources" />
          <div>
            <PageHeading>
              {t("sources.loadingSource")}
            </PageHeading>
          </div>
        </div>
      </div>
    );
  }

  if (error || !source) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <DetailBackButton fallbackHref="/sources" />
          <div>
            <PageHeading>
              {t("sources.notAvailable")}
            </PageHeading>
            <p className="text-muted-foreground">
              {error || t("sources.couldntLoad")}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <DetailBackButton fallbackHref="/sources" />
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[4px] border border-border bg-background">
              <SourceTypeIcon className="h-5 w-5 text-muted-foreground" />
            </div>
            <div>
              <PageHeading record>
                {source.name}
              </PageHeading>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>
                  {isResults
                    ? t("sources.detail.workflowResults")
                    : t("sources.detail.kind", {
                        type: getSourceLabel(source.type),
                      })}
                </span>
              </div>
              {source.description && (
                <p className="mt-1 max-w-prose text-sm text-muted-foreground">
                  {source.description}
                </p>
              )}
              {isResults && <ResultsOfWorkflow sourceId={sourceId} />}
            </div>
          </div>
        </div>
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {(isEngine ? canManage : isResults ? canPurge : hasActions) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={t("common.moreActions")}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {canManage && !isResults && (
                    <DropdownMenuItem
                      data-testid="source-edit"
                      onClick={() =>
                        router.push(nsPath(`/sources/${sourceId}/edit`))
                      }
                    >
                      <Pencil className="h-4 w-4" />
                      {t("sources.editSource")}
                    </DropdownMenuItem>
                  )}
                  {canScan && (
                    <DropdownMenuItem
                      data-testid="source-full-rescan"
                      disabled={isStartingScan || isRunning}
                      onClick={() => void handleStartScan(true)}
                      className="max-w-[320px] items-start"
                    >
                      <RotateCcw className="mt-0.5 h-4 w-4" />
                      <span>
                        {t("sources.fullRescan")}
                        <span className="block text-xs text-muted-foreground">
                          {t("sources.fullRescanHint")}
                        </span>
                      </span>
                    </DropdownMenuItem>
                  )}
                  {canPurge && !isEngine && !isResults && (
                    <DropdownMenuSeparator />
                  )}
                  {canPurge && !isEngine && (
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => setPurgeFindingsOpen(true)}
                    >
                      <Eraser className="h-4 w-4" />
                      {t("sources.purgeFindings.button")}
                    </DropdownMenuItem>
                  )}
                  {canPurge && !isEngine && (
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => setPurgeAssetsOpen(true)}
                    >
                      <Eraser className="h-4 w-4" />
                      {t("sources.purgeAssets.button")}
                    </DropdownMenuItem>
                  )}
                  {canManage && !isResults && <DropdownMenuSeparator />}
                  {canManage && !isResults && (
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => setDeleteSourceOpen(true)}
                    >
                      <Trash2 className="h-4 w-4" />
                      {t("sources.deleteSource")}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {isEngine && canManage && <TestEngineButton sourceId={sourceId} />}
            {canScan && (
              <Button
                size="sm"
                onClick={() => void handleStartScan()}
                disabled={isStartingScan || isRunning}
              >
                <Play className="h-4 w-4" />
                {isStartingScan
                  ? t("common.starting")
                  : isRunning
                    ? t("common.runningLabel")
                    : t("sources.runScan")}
              </Button>
            )}
          </div>
          {actionError && (
            <p className="text-xs text-destructive">{actionError}</p>
          )}
        </div>
      </div>

      <PurgeFindingsAction
        sourceId={sourceId}
        hideTrigger
        open={purgeFindingsOpen}
        onOpenChange={setPurgeFindingsOpen}
        onPurged={() => void fetchSourceData(false)}
      />
      <PurgeAssetsAction
        sourceId={sourceId}
        hideTrigger
        open={purgeAssetsOpen}
        onOpenChange={setPurgeAssetsOpen}
        onPurged={() => void fetchSourceData(false)}
      />
      <DeleteSourceAction
        sourceId={sourceId}
        hideTrigger
        open={deleteSourceOpen}
        onOpenChange={setDeleteSourceOpen}
      />

      {isEngine ? (
        <EngineSourceView source={source} />
      ) : (
      <Tabs
        value={tab}
        onValueChange={setTab}
        urlParam="tab"
        className="space-y-4"
      >
        <TabsList className="h-auto rounded-[4px] border-2 border-border bg-background p-1">
          <TabsTrigger value="overview" className="rounded-[3px]">
            {t("sources.detail.tabOverview")}
          </TabsTrigger>
          <TabsTrigger
            value="scans"
            className="rounded-[3px]"
            data-testid="source-scans-tab"
          >
            {t("scans.title")}
          </TabsTrigger>
          <TabsTrigger value="findings" className="rounded-[3px]">
            {t("sources.detail.tabFindings")}
          </TabsTrigger>
          <TabsTrigger
            value="governance"
            className="rounded-[3px]"
            data-testid="source-governance-tab"
          >
            {t("governance.tab")}
          </TabsTrigger>
          <TabsTrigger value="assets" className="rounded-[3px]">
            {t("sources.detail.tabAssets")}
          </TabsTrigger>
          <TabsTrigger value="connections" className="rounded-[3px]">
            {t("sources.detail.tabConnections")}
          </TabsTrigger>
          <TabsTrigger
            value="data"
            className="rounded-[3px]"
            data-testid="source-data-tab-trigger"
          >
            {t("sources.detail.tabData")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <Separator />

          <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {assetPanels.map((panel) => (
              <Card
                key={panel.key}
                className="border-2 border-border rounded-[6px]"
              >
                <CardContent className="p-4">
                  <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-muted-foreground">
                    {panel.label}
                  </p>
                  <p
                    className="mt-1 text-3xl font-black"
                    style={{ fontFamily: "var(--font-hero)" }}
                  >
                    {panel.value.toLocaleString()}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          <CohortSelectionCard sourceId={sourceId} />

          {sourceGovernance.data && (
            <SourceGovernanceSummary
              governance={sourceGovernance.data}
              onOpen={() => setTab("governance")}
            />
          )}

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>{t("sources.detail.sourceDetails")}</CardTitle>
                <CardDescription>
                  {t("sources.detail.sourceDetailsDesc")}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1">
                    <p className="text-xs uppercase text-muted-foreground">
                      {t("common.type")}
                    </p>
                    <div className="inline-flex items-center gap-2">
                      <SourceTypeIcon className="h-4 w-4 text-muted-foreground" />
                      <Badge variant="outline" className="rounded-[4px]">
                        {source.type ? getSourceLabel(source.type) : "—"}
                      </Badge>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs uppercase text-muted-foreground">
                      {t("common.created")}
                    </p>
                    <p className="text-sm">{formatDate(source.createdAt)}</p>
                    {source.createdAt && (
                      <p className="text-xs text-muted-foreground">
                        {formatRelative(source.createdAt)}
                        {formatShortUTC(source.createdAt) && (
                          <span className="text-muted-foreground/50">
                            {" "}
                            · {formatShortUTC(source.createdAt)}
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs uppercase text-muted-foreground">
                      {t("sources.detail.lastUpdated")}
                    </p>
                    <p className="text-sm">{formatDate(source.updatedAt)}</p>
                    {source.updatedAt && (
                      <p className="text-xs text-muted-foreground">
                        {formatRelative(source.updatedAt)}
                        {formatShortUTC(source.updatedAt) && (
                          <span className="text-muted-foreground/50">
                            {" "}
                            · {formatShortUTC(source.updatedAt)}
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs uppercase text-muted-foreground">
                      {t("sources.detail.lastScan")}
                    </p>
                    <p className="text-sm">
                      {lastRunner
                        ? formatDate(lastRunner.triggeredAt)
                        : t("sources.detail.notScannedYet")}
                    </p>
                    {lastRunner && (
                      <p className="text-xs text-muted-foreground">
                        {formatRelative(lastRunner.triggeredAt)}
                        {formatShortUTC(lastRunner.triggeredAt) && (
                          <span className="text-muted-foreground/50">
                            {" "}
                            · {formatShortUTC(lastRunner.triggeredAt)}
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs uppercase text-muted-foreground">
                      {t("sources.detail.lastScanStatus")}
                    </p>
                    {lastRunner ? (
                      <button
                        type="button"
                        onClick={() =>
                          router.push(nsPath(`/scans/${lastRunner.id}`))
                        }
                        className="inline-flex cursor-pointer transition-opacity hover:opacity-80"
                      >
                        <RunnerStatusBadge status={lastRunner.status} />
                      </button>
                    ) : (
                      <p className="text-sm">—</p>
                    )}
                  </div>
                  {lastRunner && lastRunnerCoverage && (
                    <div className="space-y-1">
                      <p className="text-xs uppercase text-muted-foreground">
                        {t("sources.detail.textCoverage")}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          router.push(nsPath(`/scans/${lastRunner.id}`))
                        }
                        className="inline-flex flex-wrap items-center gap-1.5 cursor-pointer transition-opacity hover:opacity-80"
                      >
                        <span className="text-sm">
                          {t("sources.detail.textCoverageValue", {
                            pct: lastRunnerCoverage.percent,
                          })}
                        </span>
                        {lastRunnerCoverage.isLow && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Badge
                                variant="outline"
                                className="gap-1 rounded-[4px] border-amber-500/30 bg-amber-50 text-[11px] text-amber-700 dark:bg-amber-950/30 dark:text-amber-400"
                              >
                                <TriangleAlert className="h-3 w-3" />
                                {t("sources.detail.lowTextCoverageBadge", {
                                  pct: lastRunnerCoverage.percent,
                                })}
                              </Badge>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-[280px] break-words">
                              {t("sources.detail.lowTextCoverageTooltip")}
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </button>
                    </div>
                  )}
                  <div className="space-y-1">
                    <p className="text-xs uppercase text-muted-foreground">
                      {t("sources.detail.lastRunDuration")}
                    </p>
                    <p className="text-sm">
                      {lastRunner
                        ? formatDuration(lastRunner.durationMs)
                        : t("common.duration.empty")}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs uppercase text-muted-foreground">
                      {t("sources.detail.currentRun")}
                    </p>
                    {source.currentRunnerId ? (
                      <Button
                        variant="link"
                        size="sm"
                        className="px-0"
                        onClick={() =>
                          router.push(
                            nsPath(`/scans/${source.currentRunnerId}`),
                          )
                        }
                      >
                        {t("sources.detail.viewRun")}
                        <ArrowUpRight className="h-3 w-3" />
                      </Button>
                    ) : (
                      <p className="text-sm">{t("common.none")}</p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs uppercase text-muted-foreground">
                      {t("sources.detail.lastRunSummary")}
                    </p>
                    {lastRunner ? (
                      <p className="text-sm">
                        {t("sources.detail.runSummaryLine", {
                          findings: lastRunner.totalFindings.toLocaleString(),
                          assets: (
                            lastRunner.assetsCreated +
                            lastRunner.assetsUpdated +
                            lastRunner.assetsUnchanged
                          ).toLocaleString(),
                        })}
                      </p>
                    ) : (
                      <p className="text-sm">—</p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs uppercase text-muted-foreground">
                      {t("sources.detail.scheduleSection")}
                    </p>
                    {source.scheduleEnabled ? (
                      <div className="flex items-center gap-1.5 text-sm text-[#4a7c00] font-medium">
                        <CalendarClock className="h-4 w-4 shrink-0" />
                        <span className="font-mono text-xs">
                          {source.scheduleCron ?? "—"}
                        </span>
                        {source.scheduleTimezone && (
                          <span className="text-xs text-muted-foreground font-normal">
                            ({source.scheduleTimezone})
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <CalendarOff className="h-4 w-4 shrink-0" />
                        <span>{t("sources.detail.manualOnly")}</span>
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            <div className="space-y-4">
              {canManage && (
                <Card data-testid="source-configuration">
                  <CardHeader>
                    <CardTitle>{t("sources.detail.requiredDetails")}</CardTitle>
                    <CardDescription>
                      {t("sources.detail.requiredDetailsDesc")}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {requiredFields.length > 0 ? (
                      <div className="grid gap-3">
                        {requiredFields.map(({ key, label, value }) => (
                          <div
                            key={key}
                            className="flex items-start justify-between gap-4"
                          >
                            <p className="text-xs uppercase text-muted-foreground capitalize">
                              {label}
                            </p>
                            <p
                              className="text-sm text-right text-foreground/90 line-clamp-2 font-mono"
                              title={String(value)}
                            >
                              {formatFieldValue(value)}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {t("sources.detail.noRequiredDetails")}
                      </p>
                    )}

                    {enabledDetectors.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs uppercase text-muted-foreground">
                          {t("sources.detail.activeDetectors")}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {enabledDetectors.map((detector) => (
                            <Badge
                              key={detector.id}
                              variant="outline"
                              className="gap-1.5"
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${detectorDotClass[detector.type] ?? "bg-slate-400"}`}
                              />
                              {detector.label}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {source.type === "S3_COMPATIBLE_STORAGE" && (
                <SourceStorage sourceId={sourceId} />
              )}

              <Card>
                <CardHeader>
                  <CardTitle>{t("sources.detail.recentRunners")}</CardTitle>
                  <CardDescription>
                    {t("sources.detail.recentRunnersDesc")}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {recentRunners.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      {t("sources.detail.notScannedMessage")}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {recentRunners.map((runner) => (
                        <button
                          key={runner.id}
                          type="button"
                          onClick={() =>
                            router.push(nsPath(`/scans/${runner.id}`))
                          }
                          className="flex w-full items-center justify-between gap-3 rounded-[4px] border px-2.5 py-2 text-left transition-colors hover:bg-muted/40"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <RunnerStatusBadge status={runner.status} />
                              <span className="truncate text-xs text-muted-foreground">
                                {" "}
                                {formatRelative(runner.triggeredAt)}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {t("sources.detail.runSummaryLine", {
                                findings: runner.totalFindings.toLocaleString(),
                                assets: (
                                  runner.assetsCreated +
                                  runner.assetsUpdated +
                                  runner.assetsUnchanged
                                ).toLocaleString(),
                              })}
                              {runner.durationMs != null && (
                                <span className="text-muted-foreground/60">
                                  {" · "}
                                  {formatDuration(runner.durationMs)}
                                </span>
                              )}
                            </p>
                          </div>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        </button>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="scans">
          <Suspense>
            <ScansView sourceId={sourceId} />
          </Suspense>
        </TabsContent>

        <TabsContent value="findings" className="space-y-4">
          <Suspense>
            <FindingsTable
              key={findingsTableKey}
              lockedFilters={{
                sourceId: [sourceId],
                includeResolved: true,
              }}
              onSelectionChange={setFindingsSelection}
              onBulkUpdate={() => setBulkDialogOpen(true)}
            />
          </Suspense>
        </TabsContent>

        <TabsContent value="governance" className="space-y-4">
          {sourceId && sourceGovernance.data && (
            <SourceGovernanceView
              sourceId={sourceId}
              governance={sourceGovernance.data}
              onChange={sourceGovernance.setData}
            />
          )}
        </TabsContent>
        <TabsContent value="assets" className="space-y-4">
          <Suspense>
            <AssetsTable scope={{ sourceId }} />
          </Suspense>
        </TabsContent>

        <TabsContent value="connections" className="space-y-4">
          <ExploreWorkspace
            mode="source"
            sourceId={sourceId}
            sourceName={source.name}
          />
        </TabsContent>

        <TabsContent value="data" className="space-y-4">
          <SourceDataTab
            catalog={queryCatalog}
            catalogLoading={catalogLoading}
            sourceId={sourceId}
            sourceName={source.name}
            sourceType={source.type}
            hasScanned={recentRunners.length > 0}
            canRunScan={canRun}
            isScanning={isStartingScan || isRunning}
            onRunScan={() => void handleStartScan()}
            canGovernExposure={Boolean(sourceGovernance.data?.canGovern)}
            onReloadCatalog={reloadCatalog}
            onOpenGovernance={() => setTab("governance")}
          />
        </TabsContent>
      </Tabs>
      )}

      <BulkUpdateDialog
        open={bulkDialogOpen}
        onOpenChange={setBulkDialogOpen}
        selection={findingsSelection}
        onSuccess={handleFindingsBulkSuccess}
      />
    </div>
  );
}

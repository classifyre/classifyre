"use client";

import { copyText } from "@workspace/ui/lib/copy-text";
import * as React from "react";
import dynamic from "next/dynamic";
import {
  AlertCircle,
  CircleSlash,
  Code2,
  Columns3,
  Copy,
  FileCode2,
  GitFork,
  History,
  Info,
  KeyRound,
  Loader2,
  Lock,
  Pencil,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Table2,
} from "lucide-react";
import { toast } from "sonner";
import { api, type AssetListItemDto } from "@workspace/api-client";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card";
import { Separator } from "@workspace/ui/components/separator";
import { SourceIcon } from "@workspace/ui/components/source-icon";
import { Spinner } from "@workspace/ui/components/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table";
import { RequestAccess } from "@/components/access-requests/request-access";
import { ConnectToolButton } from "@/components/sql-connections/connect-tool-button";
import { InlineSqlExposureButton } from "@/components/sql-connections/exposure-switch";
import {
  endpointState,
  useDataConnections,
  useSqlEndpoint,
} from "@/lib/sql-connections";
import { AssetActivity } from "@/components/asset-activity";
import { AssetMetadataCard } from "@/components/asset-metadata-card";
import { FindingsTable } from "@/components/findings-table";
import { ReferencingFindingsPanel } from "@/components/referencing-findings-panel";
import { AssetGovernanceView } from "@/components/governance/asset-governance-view";
import { AssetGovernanceSummary } from "@/components/governance/governance-summary";
import { ColumnAccessChip } from "@/components/governance/column-access-chip";
import { ClassificationChip } from "@/components/governance/columns-card";
import { UsageCard } from "@/components/governance/usage-card";
import { portPath, versionPath } from "@/lib/data-product-paths";
import type {
  DataProductDto,
  DataProductOutputPortDto,
} from "@/lib/data-products";
import { VersionPortContents } from "@/components/data-products/version-parts";
import { RequestProductAccessDialog } from "@/components/data-products/request-product-access-dialog";
import { AccessOnProductNote } from "@/components/data-products/access-on-product-note";
import { PortBadges } from "@/components/data-products/port-badges";
import {
  OutputPortDefinitionCard,
  OutputPortInputsCard,
  OutputPortOverviewCard,
} from "@/components/data-products/output-port-cards";
import { useNamespace } from "@/components/namespace-provider";
import { useTranslation } from "@/hooks/use-translation";
import { useCan } from "@/hooks/use-me";
import { useSignedIn } from "@/hooks/use-tenant";
import { formatAssetKind } from "@/lib/asset-kind";
import {
  useAssetColumns,
  useAssetGovernance,
  useAssetQuality,
  useAssetUsage,
} from "@/lib/governance";
import { useDataProductByPortAsset } from "@/lib/data-products";
import {
  apiErrorMessage,
  cancelQuery,
  downloadExport,
  fetchRows,
  previewSql,
  runErrorMessage,
  startQuery,
  TABLE_PREVIEW_LIMIT,
  waitForRun,
  type ExportFormat,
  type QueryCatalogSource,
  type QueryCatalogTable,
  type QueryRows,
  type QueryRun,
} from "@/lib/data-query";
import { DataNotice } from "./data-tab";
import {
  DataAccessSection,
  GiveDataAccessButton,
  useDataAccessGrants,
  type DataScope,
} from "./data-access";
import { RunMasksNote, RunRowsNote } from "./query-workbench";
import { ResultsGrid } from "./results-grid";
import {
  WorkbenchObjectShell,
  type WorkbenchSubtabItem,
} from "./workbench-subtabs";

const ExploreWorkspace = dynamic(
  () =>
    import("@/components/explore/explore-workspace").then(
      (m) => m.ExploreWorkspace,
    ),
  { ssr: false },
);

/**
 * A table/asset tab inside the SQL workbench (DBeaver-style):
 * - Opens on Overview; the first 200 rows load when Data is opened, since
 *   reading them runs a query.
 * - Shows the preview SQL with one-click Copy and "Edit in SQL" (which
 *   switches to the fixed main SQL Query tab with that query loaded).
 * - Exposes Overview (columns, metadata, usage, governance summary),
 *   Governance, Findings, Connections, Activity and Access in subtabs by
 *   reusing the existing asset-detail components.
 */
export function QueryAssetTab({
  table,
  source,
  onEditInQuery,
  onOpenSource,
  onRunFinished,
  onReloadCatalog,
  view,
  onViewChange,
  inProduct,
}: {
  table: QueryCatalogTable;
  source: QueryCatalogSource;
  onEditInQuery: (sql: string) => void;
  onOpenSource: (source: QueryCatalogSource) => void;
  onRunFinished?: (run: QueryRun) => void;
  onReloadCatalog?: () => void;
  /** The open sub-tab, when the page keeps it (a product keeps it in the URL). */
  view?: string;
  onViewChange?: (view: string) => void;
  /** Shown on the Data Product's own page, which already loaded it. */
  inProduct?: {
    product: DataProductDto;
    port: DataProductOutputPortDto;
    /** Buttons that manage the port. */
    actions?: React.ReactNode;
    onChanged: () => void;
    onOpenAccess: () => void;
  };
}) {
  const { t } = useTranslation();
  const { nsHref } = useNamespace();
  const signedIn = useSignedIn();
  const canViewActivity = useCan("activity.view");
  const canViewAccess = useCan("access.view");
  const canManageAccess = useCan("access.manage");
  const canManageSql = useCan("data.connection.manage");

  const [ownSubtab, setOwnSubtab] = React.useState("overview");
  const subtab = view ?? ownSubtab;
  const setSubtab = onViewChange ?? setOwnSubtab;
  const [requestOpen, setRequestOpen] = React.useState(false);
  const [showSql, setShowSql] = React.useState(false);

  const querySql = React.useMemo(
    () => previewSql(table.sqlName, TABLE_PREVIEW_LIMIT),
    [table.sqlName],
  );

  // 200-row query state — owned here so switching subtabs never
  // discards the fetched rows or triggers redundant queries.
  const [run, setRun] = React.useState<QueryRun | null>(null);
  const [rows, setRows] = React.useState<QueryRows | null>(null);
  const [queryError, setQueryError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [elapsed, setElapsed] = React.useState(0);
  const abortRef = React.useRef<AbortController | null>(null);
  const startedRef = React.useRef(0);
  const onRunFinishedRef = React.useRef(onRunFinished);
  onRunFinishedRef.current = onRunFinished;

  React.useEffect(() => {
    if (!busy) return;
    const timer = setInterval(
      () => setElapsed(Date.now() - startedRef.current),
      200,
    );
    return () => clearInterval(timer);
  }, [busy]);

  const loadPreview = React.useCallback(async () => {
    if (!table.canQuery) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setQueryError(null);
    startedRef.current = Date.now();
    setElapsed(0);
    try {
      const created = await startQuery(querySql);
      if (controller.signal.aborted) return;
      setRun(created);
      const finished = await waitForRun(created.id, setRun, controller.signal);
      if (controller.signal.aborted) return;
      if (finished.status === "SUCCESS") {
        const fetched = await fetchRows(finished);
        if (!controller.signal.aborted) setRows(fetched);
      } else {
        setQueryError(runErrorMessage(finished));
      }
      onRunFinishedRef.current?.(finished);
    } catch (caught) {
      if ((caught as Error)?.name !== "AbortError") {
        setQueryError(await apiErrorMessage(caught));
      }
    } finally {
      if (!controller.signal.aborted) {
        setElapsed(Date.now() - startedRef.current);
        setBusy(false);
      }
    }
  }, [querySql, table.canQuery]);

  // Once per table, the first time Data is opened.
  const [wantsRows, setWantsRows] = React.useState(false);
  React.useEffect(() => {
    if (subtab === "data") setWantsRows(true);
  }, [subtab]);
  React.useEffect(() => {
    if (!wantsRows) return;
    void loadPreview();
    return () => {
      abortRef.current?.abort();
    };
  }, [wantsRows, loadPreview]);

  const stopPreview = React.useCallback(async () => {
    if (!run) return;
    abortRef.current?.abort();
    try {
      setRun(await cancelQuery(run.id));
    } finally {
      setBusy(false);
    }
  }, [run]);

  const exportAs = React.useCallback(
    async (fileFormat: ExportFormat) => {
      if (!table.canQuery) return;
      try {
        const created = await startQuery(querySql, fileFormat);
        const finished = await waitForRun(created.id, () => undefined);
        if (finished.status !== "SUCCESS") {
          toast.error(
            runErrorMessage(finished) ?? t("dataQuery.export.failed"),
          );
          return;
        }
        await downloadExport(finished);
        toast.success(
          finished.truncated
            ? t("dataQuery.export.truncated", {
                count: finished.rowCount ?? 0,
              })
            : t("dataQuery.export.done", { count: finished.rowCount ?? 0 }),
        );
      } catch (caught) {
        toast.error(await apiErrorMessage(caught));
      }
    },
    [querySql, t, table.canQuery],
  );

  // Asset details & governance hooks (same APIs as /assets/[id]).
  const [assetDetails, setAssetDetails] =
    React.useState<AssetListItemDto | null>(null);
  const [assetLoading, setAssetLoading] = React.useState(true);

  React.useEffect(() => {
    let active = true;
    setAssetLoading(true);
    api.assets
      .assetsControllerGetAsset({ id: table.assetId })
      .then((res) => {
        if (active) setAssetDetails(res);
      })
      .catch(() => {
        if (active) setAssetDetails(null);
      })
      .finally(() => {
        if (active) setAssetLoading(false);
      });
    return () => {
      active = false;
    };
  }, [table.assetId]);

  const governance = useAssetGovernance(table.assetId);
  const columnsMeta = useAssetColumns(table.assetId);
  const quality = useAssetQuality(table.assetId);
  const usage = useAssetUsage(table.assetId, canViewActivity);

  const isOutputPort =
    assetDetails?.sourceType === "DATA_PRODUCT" ||
    source.type === "DATA_PRODUCT";
  const loadedPort = useDataProductByPortAsset(
    isOutputPort && !inProduct ? table.assetId : null,
  );
  const outputPort = inProduct ?? loadedPort;
  const product = outputPort.product;
  /** The table serves an older version of a port, at its own address. */
  const version = inProduct ? null : loadedPort.version;
  const ofVersion =
    version?.ports.find((port) => port.assetId === table.assetId) ?? null;
  // People get a port through its Data Product, so nothing here gives, asks
  // for or opens access to the port alone. Someone who may not see the
  // product keeps the plain table controls.
  const accessOnProduct =
    isOutputPort &&
    (Boolean(product) || (!inProduct && loadedPort.loading));

  const scope = React.useMemo<DataScope>(
    () => ({
      kind: "asset",
      assetId: table.assetId,
      sourceId: table.sourceId,
      name: table.name,
    }),
    [table.assetId, table.name, table.sourceId],
  );
  const access = useDataAccessGrants(scope);
  const endpoint = useSqlEndpoint();
  const gatewayAvailable = endpointState(endpoint) !== "off";
  const canGovernExposure = Boolean(governance.data?.canGovern);
  const connections = useDataConnections(
    gatewayAvailable && (canGovernExposure || canManageSql)
      ? { kind: "asset", id: table.assetId }
      : null,
  );
  const exposure = connections.data?.exposure;
  const canChangeExposure = Boolean(
    connections.data?.canGovern || connections.data?.canManage,
  );

  const masked =
    (table.hiddenColumns ?? 0) > 0 ||
    table.columns.some((column) => column.access && !column.inClear);

  const handleCopySql = React.useCallback(() => {
    void copyText(querySql).then((ok) => {
      if (ok) toast.success(t("dataQuery.objectView.copiedSql"));
    });
  }, [querySql, t]);

  const columnsByName = React.useMemo(() => {
    const map = new Map(
      (columnsMeta.data?.columns ?? []).map((col) => [col.name, col] as const),
    );
    return map;
  }, [columnsMeta.data]);

  const dataContent = !table.queryable ? (
    <DataNotice title={t("dataQuery.notQueryable")}>
      {table.reason ?? t("dataQuery.notQueryable")}
    </DataNotice>
  ) : !table.canQuery ? (
    <div className="space-y-3">
      <DataNotice
        title={t("dataQuery.assetLockedTitle")}
        locked
        actions={
          accessOnProduct ? (
            product &&
            signedIn && (
              <Button
                size="sm"
                onClick={() => setRequestOpen(true)}
                data-testid="port-request-product-access"
              >
                <KeyRound className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                {t("dataProducts.actions.requestAccess")}
              </Button>
            )
          ) : canManageAccess ? (
            <GiveDataAccessButton
              scope={scope}
              access={access}
              onChanged={onReloadCatalog}
            />
          ) : undefined
        }
      >
        {accessOnProduct
          ? t(
              signedIn
                ? "dataProducts.access.lockedPort"
                : "dataProducts.access.lockedVisitor",
            )
          : (table.reason ?? t("dataQuery.assetLocked"))}
      </DataNotice>
      {!accessOnProduct && (
        <RequestAccess
          target={{ scopeType: "asset", scopeId: table.assetId }}
        />
      )}
    </div>
  ) : (
    <div
      className="flex min-h-0 flex-1 flex-col gap-2.5"
      data-testid={`asset-tab-data-${table.assetId}`}
    >
      {/* DBeaver-style toolbar: Show SQL, Refresh, Copy SQL, Edit in SQL */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-md border bg-muted/40 px-2 py-1.5">
        <Button
          size="sm"
          variant={showSql ? "secondary" : "ghost"}
          className="h-7 px-2 text-xs"
          onClick={() => setShowSql((open) => !open)}
          data-testid="asset-toggle-sql"
        >
          <Code2 className="mr-1.5 h-3.5 w-3.5" />
          {showSql
            ? t("dataQuery.objectView.hideSql")
            : t("dataQuery.objectView.showSql")}
        </Button>

        {busy ? (
          <Button
            size="sm"
            variant="secondary"
            className="h-7 px-2 text-xs"
            onClick={() => void stopPreview()}
            data-testid="asset-cancel-preview"
          >
            <Square className="mr-1.5 h-3 w-3" />
            {t("dataQuery.cancel")}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => void loadPreview()}
            data-testid="asset-refresh-preview"
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            {t("dataQuery.objectView.refresh")}
          </Button>
        )}

        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-xs"
          onClick={handleCopySql}
          data-testid="asset-copy-sql"
        >
          <Copy className="mr-1.5 h-3.5 w-3.5" />
          {t("dataQuery.objectView.copySql")}
        </Button>

        <Button
          size="sm"
          variant="default"
          className="h-7 px-2.5 text-xs"
          onClick={() => onEditInQuery(querySql)}
          title={t("dataQuery.objectView.editInQueryHint")}
          data-testid="asset-edit-in-query"
        >
          <Pencil className="mr-1.5 h-3.5 w-3.5" />
          {t("dataQuery.objectView.editInQuery")}
        </Button>

        <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          {busy && (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span className="tabular-nums">
                {t("dataQuery.elapsed", {
                  seconds: (elapsed / 1000).toFixed(elapsed < 10_000 ? 2 : 1),
                })}
              </span>
            </span>
          )}
          {!busy && run && (
            <span className="hidden text-[11px] text-muted-foreground md:inline">
              {t("dataQuery.objectView.previewLimitNote", {
                count: TABLE_PREVIEW_LIMIT,
              })}
            </span>
          )}
        </div>
      </div>

      {/* Read-only SQL preview; Copy SQL and Edit in SQL live in the toolbar. */}
      {showSql && (
        <div
          className="flex shrink-0 items-start rounded-md border bg-muted/25 px-3 py-2"
          data-testid="asset-sql-preview"
        >
          <pre className="min-w-0 flex-1 overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-foreground">
            {querySql}
          </pre>
        </div>
      )}

      {queryError && (
        <div
          className="flex max-h-48 shrink-0 items-start gap-2 overflow-auto rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm"
          data-testid="asset-preview-error"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div className="space-y-1">
            {run?.error?.code && (
              <div className="font-mono text-xs text-muted-foreground">
                {run.error.code}
              </div>
            )}
            <div className="whitespace-pre-wrap font-mono text-xs">
              {queryError}
            </div>
          </div>
        </div>
      )}

      {busy && !rows && (
        <div className="flex flex-1 items-center justify-center rounded-md border border-dashed py-14">
          <Spinner
            label={t("dataQuery.objectView.loadingPreview", {
              count: TABLE_PREVIEW_LIMIT,
            })}
          />
        </div>
      )}

      {rows && (
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <RunMasksNote masks={run?.masks} />
          <RunRowsNote filters={run?.rowFilters} />
          {run?.truncated && (
            <p className="shrink-0 text-xs text-amber-600 dark:text-amber-400">
              {run.truncatedReason === "bytes"
                ? t("dataQuery.truncatedBytes", { count: rows.rows.length })
                : t("dataQuery.truncatedRows", { count: rows.rows.length })}
            </p>
          )}
          {rows.rows.length ? (
            <ResultsGrid
              result={rows}
              fill
              defaultPageSize={TABLE_PREVIEW_LIMIT}
              canExport
              onExport={(fileFormat) => void exportAs(fileFormat)}
            />
          ) : (
            <div className="shrink-0 rounded-md border p-6 text-center text-sm text-muted-foreground">
              {t("dataQuery.emptyResult")}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const overviewContent = (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {governance.data && (
            <AssetGovernanceSummary
              governance={governance.data}
              quality={quality.data}
              onOpen={() => setSubtab("governance")}
            />
          )}

          {!inProduct && outputPort.product && outputPort.port && (
            <OutputPortOverviewCard
              product={outputPort.product}
              port={outputPort.port}
            />
          )}

          {/* Table schema / columns card */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Columns3 className="h-4 w-4" aria-hidden />
                {t("dataQuery.objectView.schemaTitle")}
                <Badge variant="outline" className="font-mono text-[10px]">
                  {table.columns.length}
                </Badge>
              </CardTitle>
              <CardDescription>
                {t("dataQuery.objectView.schemaDescription")}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {table.columns.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t("dataQuery.explorer.noColumns")}
                </p>
              ) : (
                <div className="overflow-auto rounded-md border">
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow>
                        <TableHead>
                          {t("dataQuery.objectView.columnName")}
                        </TableHead>
                        <TableHead className="w-40">
                          {t("dataQuery.objectView.columnType")}
                        </TableHead>
                        <TableHead>
                          {t("dataQuery.objectView.columnPolicy")}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {table.columns.map((column) => {
                        const govCol = columnsByName.get(column.name);
                        return (
                          <TableRow key={column.name}>
                            <TableCell className="font-mono font-medium">
                              {column.name}
                            </TableCell>
                            <TableCell className="font-mono text-muted-foreground">
                              {column.type}
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {column.access && (
                                  <ColumnAccessChip
                                    action={column.access}
                                    mask={column.mask}
                                    inClear={column.inClear}
                                    compact
                                  />
                                )}
                                {govCol && (
                                  <ClassificationChip column={govCol} />
                                )}
                                {!column.access && !govCol?.effectiveClassification && (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          {!isOutputPort && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  {t("assets.detail.metadata")}
                </CardTitle>
                <CardDescription>
                  {t("assets.detail.metadataDesc")}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center gap-3">
                  <SourceIcon source={source.type} size="md" />
                  <div>
                    <div className="text-xs text-muted-foreground">
                      {t("common.source")}
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenSource(source)}
                      className="text-sm font-semibold underline-offset-4 hover:underline"
                    >
                      {source.name}
                    </button>
                  </div>
                </div>
                <Separator />
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="text-xs text-muted-foreground">
                      {t("assets.detail.assetName")}
                    </div>
                    <div className="break-words text-sm font-semibold">
                      {assetDetails?.name || table.name}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">
                      {t("assets.detail.assetType")}
                    </div>
                    <div className="text-sm font-semibold">
                      {assetDetails
                        ? formatAssetKind(assetDetails.assetType)
                        : "Table"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">
                      {t("dataQuery.objectView.sqlNameLabel")}
                    </div>
                    <div className="break-all font-mono text-xs">
                      {table.sqlName}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">
                      {t("assets.detail.externalUrl")}
                    </div>
                    <div className="break-all font-mono text-xs">
                      {assetDetails?.externalUrl || "—"}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          {(usage.data || usage.loading) && (
            <UsageCard usage={usage.data} loading={usage.loading} />
          )}
        </div>
      </div>

      {!isOutputPort &&
        !assetLoading &&
        assetDetails?.metadata &&
        Object.keys(assetDetails.metadata).length > 0 && (
          <AssetMetadataCard metadata={assetDetails.metadata} />
        )}
    </div>
  );

  const tabs: WorkbenchSubtabItem[] = [
    {
      value: "overview",
      label: t("dataQuery.objectView.subtabs.overview"),
      icon: <Info className="h-3.5 w-3.5" />,
      testId: `asset-subtab-overview-${table.assetId}`,
      content: overviewContent,
    },
    ...(isOutputPort
      ? [
          {
            value: "definition",
            label: t("dataQuery.objectView.subtabs.definition"),
            icon: <FileCode2 className="h-3.5 w-3.5" />,
            testId: `asset-subtab-definition-${table.assetId}`,
            content:
              outputPort.product && outputPort.port ? (
                <OutputPortDefinitionCard
                  product={outputPort.product}
                  port={outputPort.port}
                />
              ) : ofVersion ? (
                <VersionPortContents port={ofVersion} />
              ) : loadedPort.loading ? (
                <div className="flex justify-center py-10">
                  <Spinner />
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {t("dataProducts.definition.noSql")}
                </p>
              ),
          } satisfies WorkbenchSubtabItem,
        ]
      : []),
    {
      value: "governance",
      label: t("dataQuery.objectView.subtabs.governance"),
      icon: <ShieldCheck className="h-3.5 w-3.5" />,
      testId: `asset-subtab-governance-${table.assetId}`,
      content: (
        <AssetGovernanceView
          accessElsewhere={
            accessOnProduct && product ? (
              <AccessOnProductNote
                product={product}
                onOpenAccess={inProduct?.onOpenAccess}
              />
            ) : undefined
          }
          extraSteps={
            isOutputPort && outputPort.port
              ? [
                  {
                    id: "inputs",
                    title: t("dataProducts.inputs.step"),
                    description: t("dataProducts.inputs.stepDesc"),
                    complete: !outputPort.port.inputs.some((i) => i.blocked),
                    content: (
                      <OutputPortInputsCard inputs={outputPort.port.inputs} />
                    ),
                  },
                ]
              : []
          }
          governance={governance.data}
          loading={governance.loading}
          onChange={governance.setData}
          reload={() => void governance.reload()}
          columns={columnsMeta.data}
          onColumnsChange={columnsMeta.setData}
          quality={quality.data}
          onQualityChange={quality.setData}
          isTable
          reloadAll={() => {
            void governance.reload();
            void columnsMeta.reload();
            void quality.reload();
          }}
          sourceHref={nsHref(`/sources/${source.id}`)}
        />
      ),
    },
    ...(!isOutputPort
      ? [
          {
            value: "findings",
            label: t("dataQuery.objectView.subtabs.findings"),
            icon: <ShieldAlert className="h-3.5 w-3.5" />,
            testId: `asset-subtab-findings-${table.assetId}`,
            content: (
              <div className="space-y-4">
                <React.Suspense
                  fallback={
                    <div className="flex justify-center py-10">
                      <Spinner />
                    </div>
                  }
                >
                  <FindingsTable
                    lockedFilters={{
                      assetId: [table.assetId],
                      includeResolved: true,
                    }}
                  />
                </React.Suspense>
                <ReferencingFindingsPanel assetId={table.assetId} />
              </div>
            ),
          } satisfies WorkbenchSubtabItem,
        ]
      : []),
    {
      value: "connections",
      label: t("dataQuery.objectView.subtabs.connections"),
      icon: <GitFork className="h-3.5 w-3.5" />,
      testId: `asset-subtab-connections-${table.assetId}`,
      content: (
        // Column lineage is drawn on the canvas itself: the table and what
        // feeds or reads it as cards, column to column.
        <ExploreWorkspace mode="asset" assetId={table.assetId} />
      ),
    },
    ...(canViewActivity
      ? [
          {
            value: "activity",
            label: t("dataQuery.objectView.subtabs.activity"),
            icon: <History className="h-3.5 w-3.5" />,
            testId: `asset-subtab-activity-${table.assetId}`,
            content: <AssetActivity assetIds={[table.assetId]} />,
          } satisfies WorkbenchSubtabItem,
        ]
      : []),
    ...(canViewAccess && !accessOnProduct
      ? [
          {
            value: "access",
            label: t("dataQuery.objectView.subtabs.access"),
            icon: <KeyRound className="h-3.5 w-3.5" />,
            testId: `asset-subtab-access-${table.assetId}`,
            content: (
              <div className="space-y-3">
                {canManageAccess && (
                  <div className="flex justify-end">
                    <GiveDataAccessButton
                      scope={scope}
                      access={access}
                      onChanged={onReloadCatalog}
                    />
                  </div>
                )}
                <DataAccessSection scope={scope} access={access} />
              </div>
            ),
          } satisfies WorkbenchSubtabItem,
        ]
      : []),
    // Last: opening it runs a query.
    {
      value: "data",
      label: t("dataQuery.objectView.subtabs.data"),
      icon: <Table2 className="h-3.5 w-3.5" />,
      badge:
        rows && !busy ? (
          <span className="rounded bg-muted px-1 py-0.2 text-[10px] tabular-nums text-muted-foreground">
            {rows.rows.length}
          </span>
        ) : undefined,
      testId: `asset-subtab-data-${table.assetId}`,
      content: dataContent,
    },
  ];

  const headerIcon = !table.queryable ? (
    <CircleSlash className="h-4 w-4 text-muted-foreground" />
  ) : !table.canQuery ? (
    <Lock className="h-4 w-4 text-muted-foreground" />
  ) : (
    <Table2 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
  );

  const shell = (
    <WorkbenchObjectShell
      testId={`query-asset-tab-${table.assetId}`}
      icon={headerIcon}
      title={inProduct ? inProduct.port.displayName : table.table}
      titleHref={
        inProduct
          ? undefined
          : nsHref(
              product && outputPort.port
                ? portPath(product, outputPort.port)
                : product && version
                  ? versionPath(product, version.version)
                  : `/assets/${table.assetId}`,
            )
      }
      titleHint={
        product
          ? t("dataProducts.portCard.openProduct")
          : t("dataQuery.objectView.openFullAsset")
      }
      sqlName={table.sqlName}
      badges={
        inProduct ? (
          <PortBadges port={inProduct.port} />
        ) : (
        <button
          type="button"
          onClick={() => onOpenSource(source)}
          className="inline-flex cursor-pointer items-center gap-1 rounded border bg-background px-1.5 py-0.5 text-[11px] font-medium transition-colors hover:bg-muted"
          title={t("dataQuery.explorer.openSourceTabHint", {
            name: source.name,
          })}
          data-testid="asset-source-badge"
        >
          <SourceIcon source={source.type} size="sm" />
          <span className="max-w-[10rem] truncate">{source.name}</span>
        </button>
        )
      }
      actions={
        <div className="flex flex-wrap items-center gap-1.5">
          {inProduct?.actions}
          {!accessOnProduct && table.canQuery && masked && (
            <RequestAccess
              target={{ scopeType: "asset", scopeId: table.assetId }}
              unmasked
              compact
            />
          )}
          {!accessOnProduct &&
            table.queryable &&
            gatewayAvailable &&
            canChangeExposure &&
            exposure &&
            !exposure.open && (
              <InlineSqlExposureButton
                target={{ type: "asset", id: table.assetId }}
                exposure={exposure}
                canChange={canChangeExposure}
                onChange={() => void connections.reload()}
              />
            )}
          {table.canQuery && (
            <ConnectToolButton
              scope={
                product
                  ? {
                      kind: "product",
                      productId: product.id,
                      name: product.name,
                      open: product.sqlGatewayOpen,
                    }
                  : scope
              }
              canGovernExposure={canGovernExposure}
              onExposureChanged={() => void connections.reload()}
            />
          )}
        </div>
      }
      tabs={tabs}
      activeTab={tabs.some((tab) => tab.value === subtab) ? subtab : "overview"}
      onTabChange={setSubtab}
    />
  );

  return (
    <>
      {shell}
      {accessOnProduct && product && (
        <RequestProductAccessDialog
          product={product}
          open={requestOpen}
          onOpenChange={setRequestOpen}
          onRequested={() => {
            if (inProduct) inProduct.onChanged();
            else loadedPort.reload();
          }}
        />
      )}
    </>
  );
}

"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { Network, Play, ShieldCheck, TerminalSquare } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Spinner } from "@workspace/ui/components/spinner";
import { useTranslation } from "@/hooks/use-translation";
import { useCan } from "@/hooks/use-me";
import { isQueryableSourceType } from "@workspace/schemas/queryable-sources";
import {
  catalogOfSource,
  previewSql,
  type QueryCatalog,
} from "@/lib/data-query";
import {
  endpointState,
  useDataConnections,
  useSqlEndpoint,
} from "@/lib/sql-connections";
import { ExposureSwitch } from "@/components/sql-connections/exposure-switch";
import {
  DataAccessSection,
  GiveDataAccessButton,
  useDataAccessGrants,
  type DataScope,
} from "./data-access";
import { DataNotice, DataTab } from "./data-tab";
import { RequestAccess } from "@/components/access-requests/request-access";

const QuerySchemaTab = dynamic(
  () => import("./query-schema-tab").then((m) => m.QuerySchemaTab),
  { ssr: false },
);

/**
 * A source's tables, queried in place: always rendered on a source's Data tab
 * so users see clearly what is missing (unsupported type, not scanned yet,
 * locked for lack of Data reader access, or closed to SQL connections) with
 * prominent inline actions to fix it right here.
 */
export function SourceDataTab({
  catalog,
  catalogLoading = false,
  sourceId,
  sourceName,
  sourceType,
  hasScanned = false,
  canRunScan = false,
  isScanning = false,
  onRunScan,
  canGovernExposure = false,
  onReloadCatalog,
  onOpenGovernance,
}: {
  catalog: QueryCatalog | null;
  catalogLoading?: boolean;
  sourceId: string;
  sourceName: string;
  sourceType?: string | null;
  hasScanned?: boolean;
  canRunScan?: boolean;
  isScanning?: boolean;
  onRunScan?: () => void;
  canGovernExposure?: boolean;
  onReloadCatalog?: () => void;
  onOpenGovernance?: () => void;
}) {
  const { t } = useTranslation();
  const canManageAccess = useCan("access.manage");
  const canManageSql = useCan("data.connection.manage");
  const [view, setView] = React.useState<"sql" | "schema">("sql");
  const [seedSql, setSeedSql] = React.useState<string | null>(null);

  const scope = React.useMemo<DataScope>(
    () => ({ kind: "source", sourceId, name: sourceName }),
    [sourceId, sourceName],
  );
  const access = useDataAccessGrants(scope);

  const endpoint = useSqlEndpoint();
  const gatewayAvailable = endpointState(endpoint) !== "off";
  const canCheckExposure = gatewayAvailable && (canGovernExposure || canManageSql);
  const connections = useDataConnections(
    canCheckExposure ? { kind: "source", id: sourceId } : null,
  );
  const exposure = connections.data?.exposure;
  const canChangeExposure = Boolean(
    connections.data?.canGovern || connections.data?.canManage,
  );

  // Only this source, for the explorer and the editor's completions alike.
  const own = React.useMemo(
    () => (catalog ? catalogOfSource(catalog, sourceId) : null),
    [catalog, sourceId],
  );
  const source = own?.sources[0];
  const queryable = (source?.tables ?? []).filter((table) => table.canQuery);

  if (catalogLoading && !catalog) {
    return (
      <div className="flex justify-center py-12" data-testid="source-data-loading">
        <Spinner />
      </div>
    );
  }

  const supported = source
    ? source.queryable
    : sourceType
      ? isQueryableSourceType(sourceType)
      : true;

  if (!source || !source.tables.some((table) => table.queryable)) {
    const firstReason = source?.tables[0]?.reason;
    const message = !supported
      ? firstReason ?? t("dataQuery.sourceTypeUnsupported")
      : !source
        ? hasScanned
          ? t("dataQuery.noTablesAfterScan")
          : t("dataQuery.notScannedYet")
        : firstReason ?? t("dataQuery.noTables");

    const showScanAction = Boolean(supported && canRunScan && onRunScan);

    return (
      <div className="space-y-4" data-testid="source-data-tab">
        <DataNotice
          title={t("dataQuery.notQueryable")}
          actions={
            <>
              {showScanAction && (
                <Button
                  size="sm"
                  onClick={onRunScan}
                  disabled={isScanning}
                  data-testid="data-tab-run-scan"
                >
                  <Play className="mr-1.5 h-3.5 w-3.5" />
                  {isScanning ? t("common.runningLabel") : t("sources.runScan")}
                </Button>
              )}
              {onOpenGovernance && (
                <Button size="sm" variant="outline" onClick={onOpenGovernance}>
                  <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
                  {t("governance.summary.open")}
                </Button>
              )}
            </>
          }
        >
          {message}
        </DataNotice>
        {supported && exposure && canChangeExposure && (
          <ExposureSwitch
            target={{ type: "source", id: sourceId }}
            exposure={exposure}
            canChange={canChangeExposure}
            onChange={() => void connections.reload()}
          />
        )}
      </div>
    );
  }

  const viewToggle = (
    <div
      className="inline-flex items-center rounded-xs border border-border bg-card p-0.5"
      role="tablist"
      data-testid="source-data-view-toggle"
    >
      <Button
        type="button"
        size="sm"
        variant={view === "sql" ? "default" : "ghost"}
        className="h-7 gap-1.5 rounded-xs px-2.5 text-xs"
        onClick={() => setView("sql")}
        data-testid="source-data-view-sql"
      >
        <TerminalSquare className="h-3.5 w-3.5" />
        {t("dataQuery.schema.viewSql")}
      </Button>
      <Button
        type="button"
        size="sm"
        variant={view === "schema" ? "default" : "ghost"}
        className="h-7 gap-1.5 rounded-xs px-2.5 text-xs"
        onClick={() => setView("schema")}
        data-testid="source-data-view-schema"
      >
        <Network className="h-3.5 w-3.5" />
        {t("dataQuery.objectView.subtabs.visualSchema")}
      </Button>
    </div>
  );

  if (view === "schema" && own) {
    return (
      <div className="space-y-3" data-testid="source-data-tab">
        <div className="flex items-center justify-between gap-2">
          <code className="rounded bg-muted px-1.5 py-0.5 text-xs">
            {source.sqlName}
          </code>
          {viewToggle}
        </div>
        <div className="h-[680px] overflow-hidden rounded-xs border border-border">
          <QuerySchemaTab
            catalog={own}
            scopeKey={`source:${sourceId}`}
            autoPopulateSourceId={sourceId}
            onOpenInSql={
              queryable.length > 0
                ? (sql) => {
                    setSeedSql(sql);
                    setView("sql");
                  }
                : undefined
            }
          />
        </div>
      </div>
    );
  }

  if (!queryable.length) {
    const lockedReason =
      source.tables.find((table) => table.queryable && table.reason)?.reason ??
      t("dataQuery.sourceLocked", { name: sourceName });
    return (
      <div className="space-y-4" data-testid="source-data-tab">
        <div className="flex items-center justify-end">{viewToggle}</div>
        <DataNotice
          title={t("dataQuery.assetLockedTitle")}
          locked
          actions={
            canManageAccess ? (
              <GiveDataAccessButton
                scope={scope}
                access={access}
                onChanged={onReloadCatalog}
              />
            ) : undefined
          }
        >
          {lockedReason}
        </DataNotice>
        <RequestAccess target={{ scopeType: "source", scopeId: sourceId }} />
        {exposure && canChangeExposure && (
          <ExposureSwitch
            target={{ type: "source", id: sourceId }}
            exposure={exposure}
            canChange={canChangeExposure}
            onChange={() => void connections.reload()}
          />
        )}
        <DataAccessSection scope={scope} access={access} />
      </div>
    );
  }

  return (
    <DataTab
      key={seedSql ?? "default"}
      testId="source-data-tab"
      scope={scope}
      catalog={own!}
      sqlName={source.sqlName}
      summary={t("dataQuery.sourceTables", {
        count: queryable.length,
        total: source.tables.length,
      })}
      initialSql={seedSql ?? previewSql(queryable[0]!.sqlName)}
      editorPath={`query://source/${sourceId}.sql`}
      explorer
      actions={viewToggle}
      canGovernExposure={canGovernExposure}
      onAccessChanged={onReloadCatalog}
    />
  );
}

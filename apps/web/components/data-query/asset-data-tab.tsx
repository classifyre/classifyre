"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Spinner } from "@workspace/ui/components/spinner";
import { useTranslation } from "@/hooks/use-translation";
import { useCan } from "@/hooks/use-me";
import { useNsPath } from "@/lib/ns-path";
import { isQueryableSourceType } from "@workspace/schemas/queryable-sources";
import {
  previewSql,
  type QueryCatalog,
  type QueryCatalogTable,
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

/**
 * A table's rows, queried in place: always rendered on an asset's Data tab so
 * users immediately see why it cannot be queried (non-tabular asset, source
 * type not supported, locked for lack of Data reader access) alongside inline
 * actions to fix it without hunting through Governance.
 */
export function AssetDataTab({
  catalog,
  catalogLoading = false,
  table,
  assetId,
  assetName,
  sourceId,
  sourceType,
  canGovernExposure = false,
  onReloadCatalog,
  onOpenGovernance,
}: {
  catalog: QueryCatalog | null;
  catalogLoading?: boolean;
  table: QueryCatalogTable | null;
  assetId: string;
  assetName: string;
  sourceId?: string | null;
  sourceType?: string | null;
  canGovernExposure?: boolean;
  onReloadCatalog?: () => void;
  onOpenGovernance?: () => void;
}) {
  const { t } = useTranslation();
  const nsPath = useNsPath();
  const canManageAccess = useCan("access.manage");
  const canManageSql = useCan("data.connection.manage");

  const resolvedAssetId = table?.assetId ?? assetId;
  const resolvedSourceId = table?.sourceId ?? sourceId ?? "";
  const scope = React.useMemo<DataScope>(
    () => ({
      kind: "asset",
      assetId: resolvedAssetId,
      sourceId: resolvedSourceId,
      name: table?.name ?? assetName,
    }),
    [assetName, resolvedAssetId, resolvedSourceId, table?.name],
  );
  const access = useDataAccessGrants(scope);

  const endpoint = useSqlEndpoint();
  const gatewayAvailable = endpointState(endpoint) !== "off";
  const canCheckExposure =
    gatewayAvailable && Boolean(table) && (canGovernExposure || canManageSql);
  const connections = useDataConnections(
    canCheckExposure ? { kind: "asset", id: resolvedAssetId } : null,
  );
  const exposure = connections.data?.exposure;
  const canChangeExposure = Boolean(
    connections.data?.canGovern || connections.data?.canManage,
  );

  if (catalogLoading && !catalog) {
    return (
      <div className="flex justify-center py-12" data-testid="asset-data-loading">
        <Spinner />
      </div>
    );
  }

  if (!table) {
    const supported = sourceType ? isQueryableSourceType(sourceType) : false;
    return (
      <div className="space-y-4" data-testid="asset-data-tab">
        <DataNotice
          title={t("dataQuery.notQueryable")}
          actions={
            <>
              {resolvedSourceId && (
                <Button size="sm" variant="outline" asChild>
                  <Link href={nsPath(`/sources/${resolvedSourceId}`)}>
                    {t("assets.detail.openSource")}
                    <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
                  </Link>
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
          {supported
            ? t("dataQuery.assetNotTable")
            : t("dataQuery.sourceTypeUnsupported")}
        </DataNotice>
      </div>
    );
  }

  if (!table.queryable) {
    return (
      <div className="space-y-4" data-testid="asset-data-tab">
        <DataNotice
          title={t("dataQuery.notQueryable")}
          actions={
            resolvedSourceId ? (
              <Button size="sm" variant="outline" asChild>
                <Link href={nsPath(`/sources/${resolvedSourceId}`)}>
                  {t("assets.detail.openSource")}
                  <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
                </Link>
              </Button>
            ) : undefined
          }
        >
          {table.reason ?? t("dataQuery.notQueryable")}
        </DataNotice>
      </div>
    );
  }

  if (!table.canQuery) {
    return (
      <div className="space-y-4" data-testid="asset-data-tab">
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
          {table.reason ?? t("dataQuery.assetLocked")}
        </DataNotice>
        <RequestAccess
          target={{ scopeType: "asset", scopeId: table.assetId }}
        />
        {exposure && canChangeExposure && (
          <ExposureSwitch
            target={{ type: "asset", id: table.assetId }}
            exposure={exposure}
            canChange={canChangeExposure}
            onChange={() => void connections.reload()}
          />
        )}
        <DataAccessSection scope={scope} access={access} />
      </div>
    );
  }

  // Masked or hidden for this person: they may ask to read it in clear.
  const masked =
    (table.hiddenColumns ?? 0) > 0 ||
    table.columns.some((column) => column.access && !column.inClear);
  return (
    <DataTab
      testId="asset-data-tab"
      scope={scope}
      catalog={catalog!}
      sqlName={table.sqlName}
      initialSql={previewSql(table.sqlName)}
      editorPath={`query://asset/${table.assetId}.sql`}
      canGovernExposure={canGovernExposure}
      onAccessChanged={onReloadCatalog}
      actions={
        masked ? (
          <RequestAccess
            target={{ scopeType: "asset", scopeId: table.assetId }}
            unmasked
            compact
          />
        ) : undefined
      }
    />
  );
}

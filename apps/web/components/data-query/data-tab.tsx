"use client";

import * as React from "react";
import Link from "next/link";
import { ExternalLink, Lock } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { ConnectToolButton } from "@/components/sql-connections/connect-tool-button";
import { InlineSqlExposureButton } from "@/components/sql-connections/exposure-switch";
import { useNamespace } from "@/components/namespace-provider";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { type QueryCatalog } from "@/lib/data-query";
import {
  endpointState,
  useDataConnections,
  useSqlEndpoint,
} from "@/lib/sql-connections";
import {
  DataAccessSection,
  GiveDataAccessButton,
  useDataAccessGrants,
  type DataScope,
} from "./data-access";
import { QueryExplorer } from "./query-explorer";
import { QueryWorkbench, type QueryWorkbenchHandle } from "./query-workbench";

/**
 * The one layout of a Data tab, on a table and on a source: the SQL name and
 * what it holds, then Give access, SQL connection controls and Open in SQL;
 * the editor and its result (with the source's tables beside it, for a
 * source); then Access and Activity for exactly this scope.
 */
export function DataTab({
  scope,
  catalog,
  sqlName,
  summary,
  initialSql,
  editorPath,
  explorer = false,
  actions,
  canGovernExposure = false,
  onAccessChanged,
  testId,
}: {
  scope: DataScope;
  /** What the editor completes and the explorer lists: just this scope. */
  catalog: QueryCatalog;
  sqlName: string;
  summary?: React.ReactNode;
  initialSql: string;
  editorPath: string;
  /** Lists the scope's tables beside the editor (a source's tab). */
  explorer?: boolean;
  /** More buttons beside Give access (asking to read in clear). */
  actions?: React.ReactNode;
  /** Caller governs this scope (owner, steward, or asset.govern). */
  canGovernExposure?: boolean;
  onAccessChanged?: () => void;
  testId: string;
}) {
  const { t } = useTranslation();
  const { nsHref } = useNamespace();
  const canManage = useCan("access.manage");
  const canManageSql = useCan("data.connection.manage");
  const access = useDataAccessGrants(scope);
  const endpoint = useSqlEndpoint();
  const gatewayAvailable = endpointState(endpoint) !== "off";
  const connections = useDataConnections(
    gatewayAvailable && (canGovernExposure || canManageSql)
      ? scope.kind === "asset"
        ? { kind: "asset", id: scope.assetId }
        : { kind: "source", id: scope.sourceId }
      : null,
  );
  const exposure = connections.data?.exposure;
  const canChangeExposure = Boolean(
    connections.data?.canGovern || connections.data?.canManage,
  );
  const exposureTarget =
    scope.kind === "asset"
      ? ({ type: "asset", id: scope.assetId } as const)
      : ({ type: "source", id: scope.sourceId } as const);

  const workbench = React.useRef<QueryWorkbenchHandle>(null);
  const [sql, setSql] = React.useState(initialSql);

  const editor = (
    <QueryWorkbench
      ref={workbench}
      catalog={catalog}
      initialSql={initialSql}
      editorPath={editorPath}
      editorHeight={explorer ? 200 : 140}
      resultHeight={380}
      onRunFinished={(run) => setSql(run.sql)}
    />
  );

  return (
    <div className="space-y-4" data-testid={testId}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <code className="rounded bg-muted px-1.5 py-0.5 text-xs">
          {sqlName}
        </code>
        {summary && (
          <span className="text-xs text-muted-foreground">{summary}</span>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {actions}
          {canManage && (
            <GiveDataAccessButton
              scope={scope}
              access={access}
              onChanged={onAccessChanged}
            />
          )}
          {gatewayAvailable &&
            canChangeExposure &&
            exposure &&
            !exposure.open && (
              <InlineSqlExposureButton
                target={exposureTarget}
                exposure={exposure}
                canChange={canChangeExposure}
                onChange={() => void connections.reload()}
              />
            )}
          <ConnectToolButton
            scope={scope}
            canGovernExposure={canGovernExposure}
            onExposureChanged={() => void connections.reload()}
          />
          <Button asChild size="sm" variant="ghost">
            <Link
              href={`${nsHref("/query")}?sql=${encodeURIComponent(sql)}`}
              title={t("dataQuery.openInQueryHint")}
            >
              <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
              {t("dataQuery.openInQuery")}
            </Link>
          </Button>
        </div>
      </div>

      {explorer ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0">{editor}</div>
          <aside
            className="min-w-0 lg:max-h-[640px] lg:border-l lg:pl-3"
            aria-label={t("dataQuery.explorer.tables")}
          >
            <QueryExplorer
              catalog={catalog}
              tablesOnly
              onInsert={(text) => workbench.current?.insert(text)}
            />
          </aside>
        </div>
      ) : (
        editor
      )}

      <DataAccessSection scope={scope} access={access} />
    </div>
  );
}

/** Why a Data tab shows no editor: not queryable, or no access to the rows. */
export function DataNotice({
  title,
  children,
  locked = false,
  actions,
}: {
  title: string;
  children: React.ReactNode;
  locked?: boolean;
  actions?: React.ReactNode;
}) {
  return (
    <div
      className="rounded-[6px] border-2 border-border bg-card p-6 text-sm"
      data-testid="data-notice"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            {locked && <Lock className="h-4 w-4 text-muted-foreground" />}
            {title}
          </div>
          <p className="text-muted-foreground leading-relaxed">{children}</p>
        </div>
        {actions && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}

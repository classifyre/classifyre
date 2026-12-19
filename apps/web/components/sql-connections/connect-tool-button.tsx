"use client";

import { useState } from "react";
import Link from "next/link";
import { Bot, Database, Plus, TriangleAlert } from "lucide-react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import { useCan } from "@/hooks/use-me";
import { useInstanceSettings } from "@/components/instance-settings-provider";
import { useNamespace } from "@/components/namespace-provider";
import type { DataScope } from "@/components/data-query/data-access";
import {
  endpointState,
  useDataConnections,
  useReachable,
  useSqlEndpoint,
  type DataConnectionDto,
  type DataConnectionSecretDto,
} from "@/lib/sql-connections";
import { ConnectDetails, ConnectIcon } from "./connect-details";
import { SqlEndpointNotice } from "./endpoint-notice";
import { ExposureSwitch } from "./exposure-switch";
import {
  ConnectionSecretDialog,
  CreateConnectionDialog,
} from "./connections-panel";
import { McpConnectPanel } from "./mcp-connect-panel";

/** What the window connects to; nothing means the whole workspace. */
export type ConnectScope =
  | DataScope
  | {
      kind: "product";
      productId: string;
      name: string;
      /** The product is open to SQL connections. */
      open: boolean;
    };

/** Whether an active connection reaches this table or source (by its own scope). */
function covers(connection: DataConnectionDto, scope?: ConnectScope): boolean {
  if (connection.status !== "active") return false;
  if (!scope || connection.scope.length === 0) return true;
  if (scope.kind === "product") {
    return connection.scope.some(
      (item) => item.type === "data_product" && item.id === scope.productId,
    );
  }
  return connection.scope.some((item) =>
    scope.kind === "asset"
      ? (item.type === "asset" && item.id === scope.assetId) ||
        (item.type === "source" && item.id === scope.sourceId)
      : item.type === "source" && item.id === scope.sourceId,
  );
}

/**
 * "Connect a tool", the same window on the SQL editor, a source, a table and
 * a Data Product (DQ §5.7): over SQL with one of your connections, or over MCP
 * for an AI agent. It says whether this is open to SQL connections, lists your
 * connections that reach it, and makes a new one for it.
 */
export function ConnectToolButton({
  scope,
  canGovernExposure = false,
  onExposureChanged,
}: {
  scope?: ConnectScope;
  /** Caller can open/close SQL connections on this scope (owner, steward, asset.govern, or admin). */
  canGovernExposure?: boolean;
  onExposureChanged?: () => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [secret, setSecret] = useState<DataConnectionSecretDto | null>(null);
  const [reachableVersion, setReachableVersion] = useState(0);
  const canManageSql = useCan("data.connection.manage");
  const { settings, loading: settingsLoading } = useInstanceSettings();
  // A product is opened and closed as a whole, on its Access tab.
  const dataScope = scope && scope.kind !== "product" ? scope : undefined;
  const canCheckTargetExposure = Boolean(
    dataScope && (canGovernExposure || canManageSql),
  );
  const endpoint = useSqlEndpoint();
  const mine = useDataConnections(open ? { kind: "mine" } : null);
  const targetScope =
    open && canCheckTargetExposure && dataScope
      ? dataScope.kind === "asset"
        ? ({ kind: "asset", id: dataScope.assetId } as const)
        : ({ kind: "source", id: dataScope.sourceId } as const)
      : null;
  const targetConnections = useDataConnections(targetScope);
  const reachable = useReachable(open, reachableVersion);
  const { nsHref } = useNamespace();
  const usable = (mine.data?.items ?? []).filter((c) => covers(c, scope));
  const [chosen, setChosen] = useState<string | null>(null);
  const current = usable.find((c) => c.id === chosen) ?? usable[0];
  // Nothing until both are known (a button that is drawn and then taken
  // back flashes), and nothing where the deployment runs neither the gateway
  // nor MCP. With the gateway on but no public address the button stays, and
  // says what is missing.
  const state = endpointState(endpoint);
  const overSql = state !== "off";
  const overMcp = settings.mcpEnabled;
  if (state === "loading" || settingsLoading || (!overSql && !overMcp)) {
    return null;
  }
  const unconfigured = state === "unconfigured";

  const exposure = targetConnections.data?.exposure;
  const canChangeExposure = Boolean(
    targetConnections.data?.canGovern || targetConnections.data?.canManage,
  );
  const reachableHere =
    !scope
      ? true
      : scope.kind === "product"
        ? scope.open
        : exposure
          ? exposure.open
          : !reachable
            ? true
            : reachable.some((source) =>
                scope.kind === "source"
                  ? source.id === scope.sourceId
                  : source.tables.some((table) => table.id === scope.assetId),
              );
  const governanceHref =
    scope?.kind === "asset"
      ? nsHref(`/assets/${scope.assetId}?tab=governance`)
      : scope?.kind === "source"
        ? nsHref(`/sources/${scope.sourceId}?tab=governance`)
        : scope?.kind === "product"
          ? nsHref(`/data-products/${scope.productId}?tab=access`)
          : null;
  const targetForExposure = dataScope
    ? dataScope.kind === "asset"
      ? ({ type: "asset", id: dataScope.assetId } as const)
      : ({ type: "source", id: dataScope.sourceId } as const)
    : null;

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => setOpen(true)}
        data-testid="connect-tool"
      >
        <ConnectIcon className="mr-1.5 h-4 w-4" />
        {t("sqlConnections.connectTool")}
        {unconfigured && (
          <TriangleAlert
            className="ml-1.5 h-3.5 w-3.5 text-amber-600 dark:text-amber-400"
            aria-label={t("sqlConnections.setupNeededTitle")}
            data-testid="connect-tool-unconfigured"
          />
        )}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl" data-testid="connect-tool-dialog">
          <DialogHeader>
            <DialogTitle>
              {scope
                ? t("sqlConnections.connectToolFor", { name: scope.name })
                : t("sqlConnections.connectTool")}
            </DialogTitle>
            <DialogDescription>{t("connect.intro")}</DialogDescription>
          </DialogHeader>
          <Tabs defaultValue={overSql ? "sql" : "mcp"}>
            <TabsList>
              {overSql && (
                <TabsTrigger value="sql" data-testid="connect-tab-sql">
                  <Database className="mr-1.5 size-3.5" aria-hidden />
                  {t("connect.sqlTab")}
                </TabsTrigger>
              )}
              {overMcp && (
                <TabsTrigger value="mcp" data-testid="connect-tab-mcp">
                  <Bot className="mr-1.5 size-3.5" aria-hidden />
                  {t("connect.mcpTab")}
                </TabsTrigger>
              )}
            </TabsList>
            {overSql && (
              <TabsContent value="sql" className="mt-3 space-y-4">
                <p className="text-sm text-muted-foreground">
                  {t("sqlConnections.connectIntro")}
                </p>
                <SqlEndpointNotice endpoint={endpoint} />
                {!reachableHere ? (
                  targetForExposure && exposure && canChangeExposure ? (
                    <ExposureSwitch
                      target={targetForExposure}
                      exposure={exposure}
                      canChange={canChangeExposure}
                      compact
                      onChange={() => {
                        void targetConnections.reload();
                        setReachableVersion((v) => v + 1);
                        onExposureChanged?.();
                      }}
                    />
                  ) : (
                    <p className="rounded-[4px] border border-dashed px-3 py-3 text-sm text-muted-foreground">
                      {t(
                        scope?.kind === "product"
                          ? "connect.productClosed"
                          : "sqlConnections.notOpenHere",
                      )}{" "}
                      {governanceHref && (
                        <Link href={governanceHref} className="font-medium underline underline-offset-4">
                          {t(
                            scope?.kind === "product"
                              ? "connect.productAccess"
                              : "sqlConnections.openOnGovernance",
                          )}
                        </Link>
                      )}
                    </p>
                  )
                ) : usable.length > 0 && current ? (
                  <div className="space-y-3">
                    {usable.length > 1 && (
                      <Select value={current.id} onValueChange={setChosen}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {usable.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name} · {c.username}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    <ConnectDetails
                      endpoint={endpoint}
                      username={current.username}
                      showNotice={false}
                    />
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {scope
                      ? t("sqlConnections.noConnectionHere")
                      : t("sqlConnections.noConnectionYet")}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href={nsHref("/settings?tab=sql-connections")}
                    className="text-sm font-medium underline underline-offset-4"
                  >
                    {t("sqlConnections.manage")}
                  </Link>
                  {reachableHere && mine.data?.canCreate && (
                    <Button size="sm" onClick={() => setCreating(true)}>
                      <Plus className="mr-1.5 h-4 w-4" />
                      {scope
                        ? t("sqlConnections.createFor", { name: scope.name })
                        : t("sqlConnections.create")}
                    </Button>
                  )}
                </div>
              </TabsContent>
            )}
            {overMcp && (
              <TabsContent value="mcp" className="mt-3">
                <McpConnectPanel scope={scope} />
              </TabsContent>
            )}
          </Tabs>
        </DialogContent>
      </Dialog>
      <CreateConnectionDialog
        open={creating}
        onOpenChange={setCreating}
        canConnectAll={Boolean(mine.data?.canConnectAll)}
        initialScope={
          scope
            ? [
                scope.kind === "asset"
                  ? `asset:${scope.assetId}`
                  : scope.kind === "source"
                    ? `source:${scope.sourceId}`
                    : `data_product:${scope.productId}`,
              ]
            : []
        }
        onCreated={(created) => {
          setSecret(created);
          void mine.reload();
        }}
      />
      <ConnectionSecretDialog secret={secret} onClose={() => setSecret(null)} />
    </>
  );
}

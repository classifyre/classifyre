"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, TriangleAlert } from "lucide-react";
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
} from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import { useCan } from "@/hooks/use-me";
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

/** Whether an active connection reaches this table or source (by its own scope). */
function covers(connection: DataConnectionDto, scope?: DataScope): boolean {
  if (connection.status !== "active") return false;
  if (!scope || connection.scope.length === 0) return true;
  return connection.scope.some((item) =>
    scope.kind === "asset"
      ? (item.type === "asset" && item.id === scope.assetId) ||
        (item.type === "source" && item.id === scope.sourceId)
      : item.type === "source" && item.id === scope.sourceId,
  );
}

/**
 * "Connect a tool" next to the SQL editor (DQ §5.7): how to reach these
 * tables from a BI tool with one of your SQL connections. On a table's or
 * source's Data tab it says whether that is open to SQL connections, lists
 * your connections that reach it, and makes a new one for it.
 */
export function ConnectToolButton({
  scope,
  canGovernExposure = false,
  onExposureChanged,
}: {
  scope?: DataScope;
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
  const canCheckTargetExposure = Boolean(
    scope && (canGovernExposure || canManageSql),
  );
  const endpoint = useSqlEndpoint();
  const mine = useDataConnections(open ? { kind: "mine" } : null);
  const targetScope =
    open && canCheckTargetExposure && scope
      ? scope.kind === "asset"
        ? ({ kind: "asset", id: scope.assetId } as const)
        : ({ kind: "source", id: scope.sourceId } as const)
      : null;
  const targetConnections = useDataConnections(targetScope);
  const reachable = useReachable(open, reachableVersion);
  const { nsHref } = useNamespace();
  const usable = (mine.data?.items ?? []).filter((c) => covers(c, scope));
  const [chosen, setChosen] = useState<string | null>(null);
  const current = usable.find((c) => c.id === chosen) ?? usable[0];
  // Nothing until the endpoint is known (a button that is drawn and then taken
  // back flashes), and nothing where the deployment runs no gateway. With the
  // gateway on but no public address the button stays, and says what is missing.
  const state = endpointState(endpoint);
  if (state === "loading" || state === "off") return null;
  const unconfigured = state === "unconfigured";

  const exposure = targetConnections.data?.exposure;
  const canChangeExposure = Boolean(
    targetConnections.data?.canGovern || targetConnections.data?.canManage,
  );
  const reachableHere =
    !scope
      ? true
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
        : null;
  const targetForExposure = scope
    ? scope.kind === "asset"
      ? ({ type: "asset", id: scope.assetId } as const)
      : ({ type: "source", id: scope.sourceId } as const)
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
        <DialogContent className="max-w-2xl" data-testid="connect-tool-dialog">
          <DialogHeader>
            <DialogTitle>
              {scope
                ? t("sqlConnections.connectToolFor", { name: scope.name })
                : t("sqlConnections.connectTool")}
            </DialogTitle>
            <DialogDescription>{t("sqlConnections.connectIntro")}</DialogDescription>
          </DialogHeader>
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
                {t("sqlConnections.notOpenHere")}{" "}
                {governanceHref && (
                  <Link href={governanceHref} className="font-medium underline underline-offset-4">
                    {t("sqlConnections.openOnGovernance")}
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
        </DialogContent>
      </Dialog>
      <CreateConnectionDialog
        open={creating}
        onOpenChange={setCreating}
        canConnectAll={Boolean(mine.data?.canConnectAll)}
        initialScope={
          scope
            ? [scope.kind === "asset" ? `asset:${scope.assetId}` : `source:${scope.sourceId}`]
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

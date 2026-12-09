"use client";

import * as React from "react";
import { api, type WorkspaceMcpConnectionsDto } from "@workspace/api-client";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Spinner,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import { KeyRound, Server, ShieldAlert, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { ActorChip } from "@/components/actor-chip";
import { ColumnHead } from "@/components/column-head";
import { TokenStatusBadge } from "@/components/mcp/mcp-table-parts";
import { useInstanceSettings } from "@/components/instance-settings-provider";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { formatRelative } from "@/lib/date";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { ACCOUNT_MCP_PATH, currentPath, withReturnPath } from "@/lib/return-path";

/**
 * A workspace's Settings → MCP connections: whose MCP tokens reach this
 * workspace and what each of those people may do here. Nothing is managed
 * here: tokens are personal, made and changed on `/account/mcp`, which the
 * button opens (and returns from). Workspace admins can switch MCP off here.
 */
export function WorkspaceMcpConnections() {
  const { t } = useTranslation();
  const [data, setData] = React.useState<WorkspaceMcpConnectionsDto | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [manageHref, setManageHref] = React.useState(ACCOUNT_MCP_PATH);

  React.useEffect(() => {
    setManageHref(withReturnPath(ACCOUNT_MCP_PATH, currentPath()));
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const next = await api.mcp.workspaceMcpConnectionsControllerList();
        if (!cancelled) setData(next);
      } catch (loadError) {
        if (!cancelled) {
          setError(await extractApiErrorMessage(loadError, t("mcp.failedToLoad")));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [t]);

  return (
    <Card className="panel-card rounded-[6px]" data-testid="mcp-connections">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4" />
              <p className="text-xs font-mono uppercase tracking-[0.14em]">
                {t("mcp.title")}
              </p>
            </div>
            <CardTitle>{t("mcp.workspaceTitle")}</CardTitle>
            <CardDescription>{t("mcp.workspaceDesc")}</CardDescription>
          </div>
          <Button size="sm" asChild>
            {/* A full navigation: /account/mcp lives outside the workspace. */}
            <a href={manageHref} data-testid="mcp-manage-own">
              <KeyRound className="h-3.5 w-3.5" />
              {t("mcp.manageOwn")}
            </a>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <WorkspaceMcpSwitch />

        {error ? (
          <Alert variant="destructive" className="border-destructive/40">
            <ShieldAlert className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : !data ? (
          <Spinner
            size="sm"
            label={t("mcp.loading")}
            className="min-h-24 justify-center text-sm text-muted-foreground"
          />
        ) : data.connections.length === 0 ? (
          <EmptyState
            icon={Server}
            title={t("mcp.noConnectionsTitle")}
            description={t("mcp.noConnections")}
            className="rounded-[4px] border border-dashed border-border py-8"
          />
        ) : (
          <div className="overflow-x-auto rounded-[4px] border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <ColumnHead>{t("mcp.columns.person")}</ColumnHead>
                  <ColumnHead>{t("mcp.columns.token")}</ColumnHead>
                  <ColumnHead>{t("mcp.columns.rolesHere")}</ColumnHead>
                  <ColumnHead>{t("mcp.columns.canDo")}</ColumnHead>
                  <ColumnHead>{t("mcp.columns.reaches")}</ColumnHead>
                  <ColumnHead>{t("mcp.columns.status")}</ColumnHead>
                  <ColumnHead>{t("mcp.columns.lastUsed")}</ColumnHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.connections.map((connection) => (
                  <TableRow
                    key={connection.id}
                    className={cn(connection.mine && "bg-muted/30")}
                    data-testid="mcp-connection-row"
                    data-token-name={connection.name}
                    data-mine={connection.mine ? "true" : "false"}
                  >
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <ActorChip actorRef={connection.owner} />
                        {connection.mine ? (
                          <Badge variant="secondary">{t("mcp.you")}</Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm font-medium">{connection.name}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1" data-testid="mcp-connection-roles">
                        {connection.roles.length === 0 ? (
                          <span className="text-xs text-muted-foreground">
                            {t("mcp.noRole")}
                          </span>
                        ) : (
                          connection.roles.map((role) => (
                            <Badge key={role.key} variant="outline">
                              {role.title}
                            </Badge>
                          ))
                        )}
                      </div>
                    </TableCell>
                    <TableCell
                      className="whitespace-nowrap text-xs"
                      data-testid="mcp-connection-can"
                      title={t("mcp.canDoHint", { total: data.totalTools })}
                    >
                      {connection.changeTools === 0 ? (
                        <Badge variant="outline">{t("mcp.readOnly")}</Badge>
                      ) : (
                        <Badge variant="secondary">{t("mcp.readAndChange")}</Badge>
                      )}
                      <span className="ml-2 text-muted-foreground">
                        {t("mcp.toolCounts", {
                          read: connection.readTools,
                          change: connection.changeTools,
                        })}
                      </span>
                    </TableCell>
                    <TableCell className="text-xs">
                      {connection.allWorkspaces
                        ? t("mcp.allWorkspaces")
                        : t("mcp.chosenWorkspaces")}
                    </TableCell>
                    <TableCell>
                      <TokenStatusBadge isActive={connection.isActive} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {connection.lastUsedAt
                        ? formatRelative(connection.lastUsedAt)
                        : t("mcp.neverUsed")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {data && !data.showsEveryone ? (
          <p className="text-xs text-muted-foreground">{t("mcp.onlyOwnNote")}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** This workspace's own off switch: when off, no token reaches it. */
function WorkspaceMcpSwitch() {
  const { t } = useTranslation();
  const { settings, saving, updateSettings } = useInstanceSettings();
  const canChange = useCan("workspace.settings");
  const [toggling, setToggling] = React.useState(false);

  const toggle = async (checked: boolean) => {
    setToggling(true);
    try {
      await updateSettings({ mcpEnabled: checked });
      toast.success(checked ? t("mcp.switchedOn") : t("mcp.switchedOff"));
    } catch (toggleError) {
      toast.error(await extractApiErrorMessage(toggleError, t("mcp.toggleFailed")));
    } finally {
      setToggling(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3 rounded-[4px] border border-border bg-muted/20 px-3 py-2">
        <div>
          <p className="text-sm font-medium">{t("mcp.workspaceSwitch")}</p>
          <p className="text-xs text-muted-foreground">{t("mcp.workspaceSwitchDesc")}</p>
        </div>
        <Switch
          checked={settings.mcpEnabled}
          disabled={!canChange || toggling || saving}
          onCheckedChange={(checked) => void toggle(checked)}
          aria-label={t("mcp.workspaceSwitch")}
          data-testid="mcp-workspace-switch"
        />
      </div>
      {!settings.mcpEnabled ? (
        <Alert className="border-muted/60 bg-muted/30">
          <ShieldOff className="h-4 w-4" />
          <AlertDescription>{t("mcp.disabledNotice")}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

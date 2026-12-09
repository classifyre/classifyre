"use client";

import * as React from "react";
import {
  api,
  type McpOverviewResponseDto,
  type TenantMcpTokenCreatedDto,
  type TenantMcpTokenDto,
  type TenantMcpWorkspaceDto,
} from "@workspace/api-client";
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  MultiSelect,
  MultiSelectContent,
  MultiSelectGroup,
  MultiSelectItem,
  MultiSelectTrigger,
  MultiSelectValue,
  Spinner,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@workspace/ui/components";
import {
  BookOpen,
  Copy,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ActorChip } from "@/components/actor-chip";
import { ColumnHead, TokenStatusBadge } from "@/components/mcp/mcp-table-parts";
import { useTranslation } from "@/hooks/use-translation";
import { copyText } from "@/lib/data-query";
import { formatDate, formatRelative } from "@/lib/date";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";

type RevealState = { name: string; token: string; preview: string };

type EditableToken = {
  id: string;
  name: string;
  isActive: boolean;
  workspaceIds: string[];
};

const MCP_DOCS_HREF = "/docs/settings/mcp-server/";

function stored(created: TenantMcpTokenCreatedDto): TenantMcpTokenDto {
  const { plainTextToken: _plainTextToken, ...token } = created;
  return token;
}

/**
 * The workspaces a token reaches, as a drop-down. Nothing chosen means every
 * workspace the person can see, later ones included: the default.
 */
function WorkspaceMultiSelect({
  workspaces,
  value,
  onChange,
  disabled,
}: {
  workspaces: TenantMcpWorkspaceDto[];
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-1.5">
      <MultiSelect values={value} onValuesChange={onChange}>
        <MultiSelectTrigger
          className="h-auto min-h-9 w-full rounded-[4px] border-2 border-border"
          disabled={disabled || workspaces.length === 0}
          data-testid="mcp-workspace-picker"
        >
          <MultiSelectValue placeholder={t("mcp.allWorkspaces")} overflowBehavior="wrap" />
        </MultiSelectTrigger>
        <MultiSelectContent
          search={{
            placeholder: t("mcp.searchWorkspaces"),
            emptyMessage: t("mcp.noWorkspaceMatch"),
          }}
        >
          <MultiSelectGroup>
            {workspaces.map((workspace) => (
              <MultiSelectItem
                key={workspace.id}
                value={workspace.id}
                badgeLabel={workspace.name}
                data-testid={`mcp-workspace-option-${workspace.slug}`}
              >
                <span className="truncate">{workspace.name}</span>
                {!workspace.mcpEnabled ? (
                  <Badge variant="outline" className="ml-auto">
                    {t("mcp.mcpOff")}
                  </Badge>
                ) : workspace.paused ? (
                  <Badge variant="outline" className="ml-auto">
                    {t("mcp.paused")}
                  </Badge>
                ) : null}
              </MultiSelectItem>
            ))}
          </MultiSelectGroup>
        </MultiSelectContent>
      </MultiSelect>
      <p className="text-xs text-muted-foreground">
        {workspaces.length === 0 ? t("mcp.noWorkspaces") : t("mcp.allWorkspacesHint")}
      </p>
    </div>
  );
}

/**
 * `/account/mcp`: the endpoint, and the signed-in person's MCP tokens for the
 * whole tenant (everyone's for those who manage the tenant's access). The
 * only place tokens are made and changed; a workspace's settings list who
 * connects there and link here.
 */
export function AccountMcpTokens({
  onWorkspaces,
}: {
  /** The workspaces the person can see, once loaded: the page names its way back with them. */
  onWorkspaces?: (workspaces: TenantMcpWorkspaceDto[]) => void;
} = {}) {
  const { t } = useTranslation();
  const [overview, setOverview] = React.useState<McpOverviewResponseDto | null>(
    null,
  );
  const [tokens, setTokens] = React.useState<TenantMcpTokenDto[]>([]);
  const [workspaces, setWorkspaces] = React.useState<TenantMcpWorkspaceDto[]>(
    [],
  );
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [createName, setCreateName] = React.useState("");
  const [createWorkspaceIds, setCreateWorkspaceIds] = React.useState<string[]>(
    [],
  );
  const [creating, setCreating] = React.useState(false);
  const [reveal, setReveal] = React.useState<RevealState | null>(null);

  const [editing, setEditing] = React.useState<EditableToken | null>(null);
  const [savingTokenId, setSavingTokenId] = React.useState<string | null>(null);
  const [deletingToken, setDeletingToken] =
    React.useState<TenantMcpTokenDto | null>(null);
  const [origin, setOrigin] = React.useState<string | null>(null);

  React.useEffect(() => {
    // The endpoint is served from the same origin as this page (the Helm
    // chart's ingress, the all-in-one image's proxy, or this web app).
    setOrigin(window.location.origin);
  }, []);

  const onWorkspacesRef = React.useRef(onWorkspaces);
  onWorkspacesRef.current = onWorkspaces;

  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [nextOverview, nextTokens, nextWorkspaces] = await Promise.all([
          api.mcp.tenantMcpControllerOverview(),
          api.mcp.tenantMcpControllerList(),
          api.mcp.tenantMcpControllerWorkspaces(),
        ]);
        if (cancelled) return;
        setOverview(nextOverview);
        setTokens(nextTokens);
        setWorkspaces(nextWorkspaces);
        onWorkspacesRef.current?.(nextWorkspaces);
      } catch (loadError) {
        if (!cancelled) {
          setError(await extractApiErrorMessage(loadError, t("mcp.failedToLoad")));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [t]);

  const endpointUrl = React.useMemo(() => {
    const path = overview?.endpointPath ?? "/mcp/";
    return origin ? new URL(path, origin).toString() : path;
  }, [origin, overview?.endpointPath]);

  const workspaceName = React.useCallback(
    (id: string) => workspaces.find((w) => w.id === id)?.name,
    [workspaces],
  );
  const showOwner = tokens.some((token) => !token.mine);

  const handleCopy = React.useCallback(
    async (value: string, label: string) => {
      if (await copyText(value)) toast.success(t("mcp.copied", { label }));
      else toast.error(t("mcp.copyFailed", { label }));
    },
    [t],
  );

  const openCreate = () => {
    setCreateName("");
    setCreateWorkspaceIds([]);
    setCreateOpen(true);
  };

  const handleCreate = async () => {
    const name = createName.trim();
    if (!name) {
      toast.error(t("mcp.tokenNameRequired"));
      return;
    }
    setCreating(true);
    try {
      const created = await api.mcp.tenantMcpControllerCreate({
        createTenantMcpTokenDto: {
          name,
          workspaceIds: createWorkspaceIds.length ? createWorkspaceIds : null,
        },
      });
      setTokens((current) => [stored(created), ...current]);
      setReveal({
        name: created.name,
        token: created.plainTextToken,
        preview: created.tokenPreview,
      });
      setCreateOpen(false);
      toast.success(t("mcp.tokenCreated"));
    } catch (createError) {
      toast.error(await extractApiErrorMessage(createError, t("mcp.createFailed")));
    } finally {
      setCreating(false);
    }
  };

  const update = async (
    id: string,
    change: { name?: string; isActive?: boolean; workspaceIds?: string[] | null },
  ): Promise<TenantMcpTokenDto | null> => {
    setSavingTokenId(id);
    try {
      const next = await api.mcp.tenantMcpControllerUpdate({
        id,
        updateTenantMcpTokenDto: change,
      });
      setTokens((current) => current.map((token) => (token.id === id ? next : token)));
      return next;
    } catch (updateError) {
      toast.error(await extractApiErrorMessage(updateError, t("mcp.updateFailed")));
      return null;
    } finally {
      setSavingTokenId(null);
    }
  };

  const handleToggle = async (token: TenantMcpTokenDto) => {
    const next = await update(token.id, { isActive: !token.isActive });
    if (next) {
      toast.success(next.isActive ? t("mcp.tokenReactivated") : t("mcp.tokenRevoked"));
    }
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    const name = editing.name.trim();
    if (!name) {
      toast.error(t("mcp.tokenNameRequired"));
      return;
    }
    const next = await update(editing.id, {
      name,
      isActive: editing.isActive,
      workspaceIds: editing.workspaceIds.length ? editing.workspaceIds : null,
    });
    if (next) {
      setEditing(null);
      toast.success(t("mcp.tokenUpdated"));
    }
  };

  const handleDelete = async () => {
    if (!deletingToken) return;
    const id = deletingToken.id;
    setSavingTokenId(id);
    try {
      await api.mcp.tenantMcpControllerRemove({ id });
      setTokens((current) => current.filter((token) => token.id !== id));
      setDeletingToken(null);
      toast.success(t("mcp.tokenDeleted"));
    } catch (deleteError) {
      toast.error(await extractApiErrorMessage(deleteError, t("mcp.deleteFailed")));
    } finally {
      setSavingTokenId(null);
    }
  };

  const scopeLabel = (token: TenantMcpTokenDto) => {
    if (!token.workspaceIds) return t("mcp.allWorkspaces");
    const names = token.workspaceIds.map((id) => workspaceName(id)).filter(Boolean);
    return names.length > 0 && names.length <= 3
      ? names.join(", ")
      : t("mcp.workspaceCount", { count: token.workspaceIds.length });
  };

  return (
    <>
      <Card className="panel-card rounded-[6px]" data-testid="mcp-settings">
        <CardHeader className="gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2">
              <CardTitle>{t("mcp.exposeDesc")}</CardTitle>
              <CardDescription>{t("mcp.exposeDescLong")}</CardDescription>
            </div>
            <Button
              size="sm"
              onClick={openCreate}
              disabled={loading}
              data-testid="mcp-create-token"
            >
              <Plus className="h-3.5 w-3.5" />
              {t("mcp.createToken")}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {loading ? (
            <Spinner
              size="sm"
              label={t("mcp.loading")}
              className="min-h-32 justify-center text-sm text-muted-foreground"
            />
          ) : null}

          {!loading && error ? (
            <Alert variant="destructive" className="border-destructive/40">
              <ShieldAlert className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {!loading && reveal ? (
            <Alert
              className="border-emerald-500/40 bg-emerald-500/10"
              data-testid="mcp-token-reveal"
            >
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              <AlertDescription className="space-y-3">
                <div className="space-y-1">
                  <p className="text-sm font-semibold">
                    {t("mcp.tokenReady", { name: reveal.name })}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t("mcp.tokenReadyDesc")}
                  </p>
                </div>
                <div
                  className="rounded-[4px] border border-border bg-background p-3 font-mono text-xs break-all"
                  data-testid="mcp-token-value"
                >
                  {reveal.token}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => void handleCopy(reveal.token, t("mcp.token"))}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {t("mcp.copyToken")}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setReveal(null)}>
                    {t("mcp.dismiss")}
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    {t("mcp.storedPreview", { preview: reveal.preview })}
                  </span>
                </div>
              </AlertDescription>
            </Alert>
          ) : null}

          {!loading && overview ? (
            <div className="rounded-[4px] border-2 border-border bg-muted/20 p-4">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4" />
                <p className="text-xs font-mono uppercase tracking-[0.14em]">
                  {t("mcp.connection")}
                </p>
              </div>
              <div className="mt-4 grid gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <code
                    className="rounded-[4px] border border-border bg-background px-2 py-1 text-xs"
                    data-testid="mcp-endpoint"
                  >
                    {endpointUrl}
                  </code>
                  <Button
                    size="icon-xs"
                    variant="outline"
                    aria-label={t("mcp.endpoint")}
                    onClick={() => void handleCopy(endpointUrl, t("mcp.endpoint"))}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    {overview.transport} · {overview.authScheme}
                  </span>
                </div>
                <div className="rounded-[4px] border border-border bg-background p-3 font-mono text-xs">
                  <div>{`POST ${endpointUrl}`}</div>
                  <div>{`Authorization: Bearer ${overview.tokenPrefix}_<id>.<secret>`}</div>
                </div>
                <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {t("mcp.toolsNote")}
                  <a
                    href={MCP_DOCS_HREF}
                    className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-2"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    {t("mcp.toolsLink")}
                  </a>
                </p>
              </div>
            </div>
          ) : null}

          {!loading && !error ? (
            tokens.length === 0 ? (
              <EmptyState
                icon={KeyRound}
                title={t("mcp.noTokensTitle")}
                description={t("mcp.noTokens")}
                className="rounded-[4px] border border-dashed border-border py-8"
              />
            ) : (
              <div className="overflow-x-auto rounded-[4px] border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <ColumnHead>{t("mcp.columns.token")}</ColumnHead>
                      {showOwner ? <ColumnHead>{t("mcp.columns.person")}</ColumnHead> : null}
                      <ColumnHead>{t("mcp.columns.reaches")}</ColumnHead>
                      <ColumnHead>{t("mcp.columns.status")}</ColumnHead>
                      <ColumnHead>{t("mcp.columns.lastUsed")}</ColumnHead>
                      <ColumnHead>{t("mcp.columns.created")}</ColumnHead>
                      <ColumnHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {tokens.map((token) => {
                      const isBusy = savingTokenId === token.id;
                      return (
                        <TableRow
                          key={token.id}
                          data-testid="mcp-token-row"
                          data-token-name={token.name}
                        >
                          <TableCell>
                            <p className="text-sm font-semibold">{token.name}</p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {token.tokenPreview}
                            </p>
                          </TableCell>
                          {showOwner ? (
                            <TableCell>
                              {token.mine ? (
                                <Badge variant="secondary">{t("mcp.you")}</Badge>
                              ) : (
                                <ActorChip actorRef={token.owner} />
                              )}
                            </TableCell>
                          ) : null}
                          <TableCell className="text-xs">
                            <span
                              title={(token.workspaceIds ?? [])
                                .map((id) => workspaceName(id) ?? id)
                                .join(", ")}
                              data-testid="mcp-token-scope"
                            >
                              {scopeLabel(token)}
                            </span>
                          </TableCell>
                          <TableCell>
                            <TokenStatusBadge isActive={token.isActive} />
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                            {token.lastUsedAt
                              ? formatRelative(token.lastUsedAt)
                              : t("mcp.neverUsed")}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                            {formatDate(token.createdAt)}
                          </TableCell>
                          <TableCell>
                            <div className="flex justify-end gap-1">
                              {/* Someone else's token can only be stopped: the
                                  API refuses renaming, re-scoping or restoring it. */}
                              {token.mine ? (
                                <Button
                                  variant="outline"
                                  size="icon-xs"
                                  disabled={isBusy}
                                  aria-label={t("mcp.edit")}
                                  title={t("mcp.edit")}
                                  onClick={() =>
                                    setEditing({
                                      id: token.id,
                                      name: token.name,
                                      isActive: token.isActive,
                                      workspaceIds: token.workspaceIds ?? [],
                                    })
                                  }
                                  data-testid="mcp-token-edit"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                              ) : null}
                              {token.mine || token.isActive ? (
                                <Button
                                  variant="outline"
                                  size="icon-xs"
                                  disabled={isBusy}
                                  aria-label={token.isActive ? t("mcp.revoke") : t("mcp.reactivate")}
                                  title={token.isActive ? t("mcp.revoke") : t("mcp.reactivate")}
                                  onClick={() => void handleToggle(token)}
                                  data-testid="mcp-token-toggle"
                                >
                                  {isBusy ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : token.isActive ? (
                                    <ShieldOff className="h-3.5 w-3.5" />
                                  ) : (
                                    <ShieldCheck className="h-3.5 w-3.5" />
                                  )}
                                </Button>
                              ) : null}
                              <Button
                                variant="destructive"
                                size="icon-xs"
                                disabled={isBusy}
                                aria-label={t("mcp.delete")}
                                title={t("mcp.delete")}
                                onClick={() => setDeletingToken(token)}
                                data-testid="mcp-token-delete"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )
          ) : null}
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={(open) => !creating && setCreateOpen(open)}>
        <DialogContent className="rounded-[4px] border-2 border-border">
          <DialogHeader>
            <DialogTitle>{t("mcp.createTitle")}</DialogTitle>
            <DialogDescription>{t("mcp.createDesc")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="mcp-token-name">{t("mcp.tokenName")}</Label>
              <Input
                id="mcp-token-name"
                data-testid="mcp-token-name"
                value={createName}
                onChange={(event) => setCreateName(event.target.value)}
                placeholder={t("mcp.namePlaceholder")}
                disabled={creating}
                maxLength={120}
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label>{t("mcp.workspaces")}</Label>
              <WorkspaceMultiSelect
                workspaces={workspaces}
                value={createWorkspaceIds}
                onChange={setCreateWorkspaceIds}
                disabled={creating}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={creating}>
              {t("mcp.cancel")}
            </Button>
            <Button
              onClick={() => void handleCreate()}
              disabled={creating}
              data-testid="mcp-create-submit"
            >
              {creating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {t("mcp.creating")}
                </>
              ) : (
                t("mcp.createToken")
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="rounded-[4px] border-2 border-border">
          <DialogHeader>
            <DialogTitle>{t("mcp.editTitle")}</DialogTitle>
            <DialogDescription>{t("mcp.editDesc")}</DialogDescription>
          </DialogHeader>
          {editing ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="mcp-token-edit-name">{t("mcp.tokenName")}</Label>
                <Input
                  id="mcp-token-edit-name"
                  value={editing.name}
                  onChange={(event) =>
                    setEditing((current) =>
                      current ? { ...current, name: event.target.value } : current,
                    )
                  }
                  disabled={savingTokenId === editing.id}
                  maxLength={120}
                />
              </div>
              <div className="space-y-2">
                <Label>{t("mcp.workspaces")}</Label>
                <WorkspaceMultiSelect
                  workspaces={workspaces}
                  value={editing.workspaceIds}
                  onChange={(next) =>
                    setEditing((current) =>
                      current ? { ...current, workspaceIds: next } : current,
                    )
                  }
                  disabled={savingTokenId === editing.id}
                />
              </div>
              <div className="flex items-center justify-between rounded-[4px] border border-border bg-muted/20 px-3 py-3">
                <div className="space-y-1">
                  <p className="text-sm font-medium">{t("mcp.stayActive")}</p>
                  <p className="text-xs text-muted-foreground">{t("mcp.stayActiveDesc")}</p>
                </div>
                <Switch
                  checked={editing.isActive}
                  onCheckedChange={(checked) =>
                    setEditing((current) =>
                      current ? { ...current, isActive: checked } : current,
                    )
                  }
                  disabled={savingTokenId === editing.id}
                />
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setEditing(null)}
              disabled={!!editing && savingTokenId === editing.id}
            >
              {t("mcp.cancel")}
            </Button>
            <Button
              onClick={() => void handleSaveEdit()}
              disabled={!editing || savingTokenId === editing.id}
              data-testid="mcp-edit-submit"
            >
              {editing && savingTokenId === editing.id ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {t("mcp.saving")}
                </>
              ) : (
                t("mcp.saveChanges")
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!deletingToken}
        onOpenChange={(open) => !open && setDeletingToken(null)}
      >
        <AlertDialogContent className="rounded-[4px] border-2 border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("mcp.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {deletingToken
                ? t("mcp.deleteDesc", { name: deletingToken.name })
                : t("mcp.deleteDescGeneral")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Alert variant="destructive" className="border-destructive/40">
            <ShieldAlert className="h-4 w-4" />
            <AlertDescription>{t("mcp.deleteWarning")}</AlertDescription>
          </Alert>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={!!deletingToken && savingTokenId === deletingToken.id}
            >
              {t("mcp.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={!!deletingToken && savingTokenId === deletingToken.id}
              onClick={() => void handleDelete()}
            >
              {!!deletingToken && savingTokenId === deletingToken.id ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {t("mcp.saving")}
                </>
              ) : (
                t("mcp.delete")
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

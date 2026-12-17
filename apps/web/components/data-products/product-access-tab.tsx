"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, KeyRound, Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { api, type GrantDto } from "@workspace/api-client";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
} from "@workspace/ui/components";
import { AccessRequestsList } from "@/components/access-requests/access-requests-list";
import { RequestAccess } from "@/components/access-requests/request-access";
import {
  PanelCard,
  microLabelClass,
  panelHeadingClass,
} from "@/components/panel-card";
import { ConnectionsPanel } from "@/components/sql-connections/connections-panel";
import { ExposurePanel } from "@/components/sql-connections/exposure-switch";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { DATA_READER_UNMASKED } from "@/lib/column-access";
import { portOnlyGrants } from "@/lib/data-product-grants";
import { formatDate, formatRelative } from "@/lib/date";
import {
  addDataProductGrant,
  apiErrorMessage,
  decideDataProductAccessRequest,
  fetchWorkspaceGroups,
  removeDataProductGrant,
  updateDataProduct,
  type DataProductDto,
  type DataProductGroupDto,
  type DataProductOutputPortDto,
} from "@/lib/data-products";

/**
 * Everything about who gets the product, in one place: opening it to SQL
 * connections, the groups that read it, requests, and the access single ports
 * still have of their own.
 */
export function ProductAccessTab({
  product,
  onUpdated,
  onReload,
  onRequestAccess,
}: {
  product: DataProductDto;
  onUpdated: (product: DataProductDto) => void;
  onReload: () => void;
  onRequestAccess: () => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [grantOpen, setGrantOpen] = useState(false);

  const act = async (run: () => Promise<void>) => {
    setBusy(true);
    try {
      await run();
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleGateway = () =>
    act(async () => {
      const open = !product.sqlGatewayOpen;
      onUpdated(await updateDataProduct(product.id, { sqlGatewayOpen: open }));
      toast.success(
        open
          ? t("dataProducts.access.gatewayOpened")
          : t("dataProducts.access.gatewayClosed"),
      );
    });

  const revoke = (grantId: string) =>
    act(async () => {
      await removeDataProductGrant(product.id, grantId);
      onReload();
      toast.success(t("dataProducts.access.grantRevoked"));
    });

  const decide = (requestId: string, decision: "approve" | "deny") =>
    act(async () => {
      onUpdated(
        await decideDataProductAccessRequest(product.id, requestId, {
          decision,
        }),
      );
      toast.success(
        decision === "approve"
          ? t("dataProducts.access.requestApproved")
          : t("dataProducts.access.requestDenied"),
      );
    });

  return (
    <div className="space-y-4" data-testid="dp-access">
      <ExposurePanel
        title={t("dataProducts.access.gatewayTitle")}
        open={product.sqlGatewayOpen}
        hint={t("dataProducts.access.gatewayDesc")}
        canChange={product.canEdit}
        saving={busy}
        onToggle={() => void toggleGateway()}
      />

      <PanelCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className={microLabelClass}>
              {t("dataProducts.access.grantsKicker")}
            </p>
            <h3 className={panelHeadingClass}>
              {t("dataProducts.access.grantsTitle")} ({product.grants.length})
            </h3>
          </div>
          {product.canEdit && (
            <Button
              size="sm"
              onClick={() => setGrantOpen(true)}
              data-testid="dp-grant-group-btn"
            >
              <UserPlus className="mr-1.5 size-4" aria-hidden />
              {t("dataProducts.access.grantGroup")}
            </Button>
          )}
        </div>

        {product.grants.length === 0 ? (
          <p className="rounded-[6px] border border-dashed border-border py-5 text-center text-xs text-muted-foreground">
            {t("dataProducts.access.noGrants")}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("dataProducts.access.group")}</TableHead>
                <TableHead>{t("dataProducts.access.role")}</TableHead>
                <TableHead>{t("dataProducts.access.expires")}</TableHead>
                <TableHead>{t("dataProducts.access.grantedBy")}</TableHead>
                {product.canEdit && <TableHead />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {product.grants.map((grant) => (
                <TableRow key={grant.id}>
                  <TableCell className="font-medium">
                    {grant.group.name}
                  </TableCell>
                  <TableCell>
                    <ToneBadge tone="neutral">{grant.role}</ToneBadge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {grant.expiresAt
                      ? formatDate(grant.expiresAt)
                      : t("dataProducts.access.noExpiry")}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {grant.grantedBy?.name ?? "—"}
                  </TableCell>
                  {product.canEdit && (
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void revoke(grant.id)}
                      >
                        {t("dataProducts.access.revoke")}
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </PanelCard>

      <PanelCard className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className={microLabelClass}>
              {t("dataProducts.access.requestsKicker")}
            </p>
            <h3 className={panelHeadingClass}>
              {t("dataProducts.access.requestsTitle")} (
              {product.accessRequests.length})
            </h3>
          </div>
          {!product.canQuery && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onRequestAccess()}
            >
              <KeyRound className="mr-1.5 size-4" aria-hidden />
              {t("dataProducts.actions.requestAccess")}
            </Button>
          )}
        </div>

        {product.accessRequests.length === 0 ? (
          <p className="rounded-[6px] border border-dashed border-border py-5 text-center text-xs text-muted-foreground">
            {t("dataProducts.access.noRequests")}
          </p>
        ) : (
          <div className="divide-y divide-border rounded-[6px] border-2 border-border">
            {product.accessRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">
                      {req.requester.name}
                    </span>
                    <ToneBadge tone="neutral">{req.group.name}</ToneBadge>
                    <ToneBadge
                      tone={
                        req.status === "APPROVED"
                          ? "done"
                          : req.status === "DENIED"
                            ? "error"
                            : "changed"
                      }
                    >
                      {req.status}
                    </ToneBadge>
                    <span className="text-muted-foreground">
                      {req.durationDays}d · {formatRelative(req.createdAt)}
                    </span>
                  </div>
                  <p className="text-muted-foreground">{req.reason}</p>
                </div>
                {product.canEdit && req.status === "PENDING" && (
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void decide(req.id, "approve")
                      }
                    >
                      {t("dataProducts.access.approve")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void decide(req.id, "deny")
                      }
                    >
                      {t("dataProducts.access.deny")}
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </PanelCard>

      <PortAccessCard product={product} />

      <GrantGroupDialog
        product={product}
        open={grantOpen}
        onOpenChange={setGrantOpen}
        onGranted={onReload}
      />
    </div>
  );
}

/**
 * Access that sits on one port instead of the product: groups given it there,
 * asking for masked columns in clear, requests for the port and the SQL
 * connections that read it.
 */
function PortAccessCard({ product }: { product: DataProductDto }) {
  const { t } = useTranslation();
  const canView = useCan("access.view");
  const canManage = useCan("access.manage");
  const [grants, setGrants] = useState<GrantDto[]>([]);
  const [openPort, setOpenPort] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!canView) return;
    api.access
      .workspaceAccessControllerGrants()
      .then(setGrants)
      .catch(async (err) => toast.error(await apiErrorMessage(err)));
  }, [canView]);
  useEffect(load, [load]);

  const live = product.outputPorts.filter(
    (port): port is DataProductOutputPortDto & { backingAssetId: string } =>
      port.isPublished && Boolean(port.backingAssetId),
  );
  if (live.length === 0) return null;
  const own = portOnlyGrants(grants, product);

  const remove = async (grant: GrantDto) => {
    try {
      await api.access.workspaceAccessControllerRemoveGrant({ id: grant.id });
      toast.success(t("access.removed", { subject: grant.subjectLabel }));
      load();
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    }
  };

  return (
    <PanelCard className="space-y-3" data-testid="dp-port-access">
      <div>
        <h3 className={panelHeadingClass}>
          {t("dataProducts.access.portsTitle")}
        </h3>
        <p className="text-xs text-muted-foreground">
          {t("dataProducts.access.portsDesc")}
        </p>
      </div>

      {own.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("dataProducts.access.group")}</TableHead>
              <TableHead>{t("dataProducts.access.portOnly")}</TableHead>
              <TableHead>{t("dataProducts.access.role")}</TableHead>
              <TableHead>{t("dataProducts.access.expires")}</TableHead>
              {canManage && <TableHead />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {own.map(({ grant, port }) => (
              <TableRow key={grant.id} data-testid="dp-port-only-grant">
                <TableCell className="font-medium">
                  {grant.subjectLabel}
                </TableCell>
                <TableCell>
                  <code className="font-mono text-xs">{port.portName}</code>
                </TableCell>
                <TableCell>
                  <ToneBadge
                    tone={
                      grant.roleKey === DATA_READER_UNMASKED
                        ? "changed"
                        : "neutral"
                    }
                  >
                    {grant.roleKey}
                  </ToneBadge>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {grant.expiresAt
                    ? formatDate(grant.expiresAt)
                    : t("dataProducts.access.noExpiry")}
                </TableCell>
                {canManage && (
                  <TableCell className="text-right">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void remove(grant)}
                    >
                      {t("dataProducts.access.revoke")}
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <ul className="divide-y divide-border rounded-[6px] border-2 border-border">
        {live.map((port) => {
          const open = openPort === port.id;
          return (
            <li key={port.id} className="space-y-3 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <code className="font-mono text-xs font-semibold">
                  {port.sqlName}
                </code>
                <div className="flex flex-wrap items-center gap-1.5">
                  {port.maskedColumnCount > 0 && (
                    <RequestAccess
                      target={{
                        scopeType: "asset",
                        scopeId: port.backingAssetId,
                      }}
                      unmasked
                      compact
                    />
                  )}
                  {product.canEdit && (
                    <Button
                      size="sm"
                      variant="outline"
                      aria-expanded={open}
                      onClick={() => setOpenPort(open ? null : port.id)}
                      data-testid={`dp-port-access-${port.portName}`}
                    >
                      {open ? (
                        <ChevronUp className="mr-1 size-3.5" aria-hidden />
                      ) : (
                        <ChevronDown className="mr-1 size-3.5" aria-hidden />
                      )}
                      {t("dataProducts.access.portDetails")}
                    </Button>
                  )}
                </div>
              </div>
              {open && (
                <div className="space-y-4">
                  <AccessRequestsList
                    filter={{ scopeType: "asset", scopeId: port.backingAssetId }}
                    onDecided={load}
                  />
                  <ConnectionsPanel
                    scope={{ kind: "asset", id: port.backingAssetId }}
                    target={{
                      type: "asset",
                      id: port.backingAssetId,
                      name: port.sqlName,
                    }}
                    withExposure={false}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </PanelCard>
  );
}

function GrantGroupDialog({
  product,
  open,
  onOpenChange,
  onGranted,
}: {
  product: DataProductDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onGranted: () => void;
}) {
  const { t } = useTranslation();
  const [groups, setGroups] = useState<DataProductGroupDto[]>([]);
  const [groupId, setGroupId] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    fetchWorkspaceGroups()
      .then((list) => {
        const grantedIds = new Set(product.grants.map((g) => g.group.id));
        const available = list.filter((g) => !grantedIds.has(g.id));
        setGroups(available);
        setGroupId(available[0]?.id ?? "");
      })
      .catch(() => setGroups([]));
  }, [open, product.grants]);

  const handleGrant = async () => {
    if (!groupId) return;
    setSaving(true);
    try {
      await addDataProductGrant(product.id, { groupId, role: "data-reader" });
      toast.success(t("dataProducts.access.grantedToast"));
      onOpenChange(false);
      onGranted();
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dataProducts.access.grantGroup")}</DialogTitle>
          <DialogDescription>
            {t("dataProducts.access.grantGroupDesc")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>{t("dataProducts.access.group")}</Label>
            <Select value={groupId} onValueChange={setGroupId}>
              <SelectTrigger>
                <SelectValue placeholder={t("dataProducts.publish.selectGroup")} />
              </SelectTrigger>
              <SelectContent>
                {groups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={!groupId || saving}
            onClick={() => void handleGrant()}
          >
            {saving && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            {t("dataProducts.access.grantConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

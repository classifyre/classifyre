"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileArchive,
  FileCode2,
  History,
  KeyRound,
  Loader2,
  Pencil,
  PencilRuler,
  Plus,
  ShieldCheck,
  Sparkles,
  Tag,
  TerminalSquare,
  Trash2,
  UserPlus,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  ToneBadge,
} from "@workspace/ui/components";
import { DetailBackButton } from "@/components/detail-back-button";
import { PageTitle } from "@/components/page-title";
import {
  PanelCard,
  microLabelClass,
  panelHeadingClass,
} from "@/components/panel-card";
import { AuditEventList } from "@/components/audit-history";
import { ConnectToolButton } from "@/components/sql-connections/connect-tool-button";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import { formatDate, formatRelative } from "@/lib/date";
import {
  addDataProductGrant,
  apiErrorMessage,
  decideDataProductAccessRequest,
  deleteDataProduct,
  downloadDataProductBundle,
  exportDataProductOdps,
  fetchWorkspaceGroups,
  publishDataProductVersion,
  removeDataProductGrant,
  removeOutputPort,
  requestDataProductAccess,
  transitionDataProductLifecycle,
  updateDataProduct,
  useDataProduct,
  type DataProductDto,
  type DataProductGroupDto,
  type DataProductOutputPortDto,
} from "@/lib/data-products";
import {
  DataProductBadgePill,
  DataProductHealthPill,
  DataProductLifecycleBadge,
  OutputPortTypeBadge,
} from "./data-product-badges";
import { OutputPortColumnsTable, OutputPortInputsCard } from "./output-port-cards";
import { ClaimProductButton } from "./claim-product-dialog";
import {
  productPath,
  PublishDataProductSheet,
} from "./publish-data-product-sheet";

export function DataProductDetail({ id }: { id: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const href = useNsPath();

  const { data: product, loading, error, reload, setData } = useDataProduct(id);
  const [addPortOpen, setAddPortOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [certifyOpen, setCertifyOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [odpsOpen, setOdpsOpen] = useState(false);
  const [versionOpen, setVersionOpen] = useState(false);
  const [grantOpen, setGrantOpen] = useState(false);
  const [expandedPortId, setExpandedPortId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading && !product) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-40 w-full rounded-[10px]" />
        <Skeleton className="h-64 w-full rounded-[10px]" />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="space-y-4">
        <DetailBackButton fallbackHref="/data-products" />
        <Alert variant="destructive">
          <AlertDescription>
            {error ?? t("dataProducts.detail.notFound")}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const pendingRequests = product.accessRequests.filter(
    (r) => r.status === "PENDING",
  );

  const proposed = product.lifecycleStatus === "proposed";
  /** Readers get something from it: at least one port is live. */
  const served = product.outputPorts.some((port) => port.isPublished);
  const buildHref = (portId: string) =>
    href(`/data-products/${product.id}/build?port=${portId}`);

  const handleToggleSqlGateway = async (checked: boolean) => {
    setBusy(true);
    try {
      const updated = await updateDataProduct(product.id, {
        sqlGatewayOpen: checked,
      });
      setData(updated);
      toast.success(
        checked
          ? t("dataProducts.access.gatewayOpened")
          : t("dataProducts.access.gatewayClosed"),
      );
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRemovePort = async (port: DataProductOutputPortDto) => {
    if (!window.confirm(t("dataProducts.ports.confirmRemove", { name: port.sqlName }))) {
      return;
    }
    setBusy(true);
    try {
      const updated = await removeOutputPort(product.id, port.id);
      setData(updated);
      toast.success(t("dataProducts.ports.removedToast", { name: port.sqlName }));
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeGrant = async (grantId: string) => {
    setBusy(true);
    try {
      await removeDataProductGrant(product.id, grantId);
      reload();
      toast.success(t("dataProducts.access.grantRevoked"));
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDecideRequest = async (
    requestId: string,
    decision: "approve" | "deny",
  ) => {
    setBusy(true);
    try {
      const updated = await decideDataProductAccessRequest(
        product.id,
        requestId,
        { decision },
      );
      setData(updated);
      toast.success(
        decision === "approve"
          ? t("dataProducts.access.requestApproved")
          : t("dataProducts.access.requestDenied"),
      );
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(t("dataProducts.detail.confirmDelete", { name: product.name }))) {
      return;
    }
    setBusy(true);
    try {
      await deleteDataProduct(product.id);
      toast.success(t("dataProducts.detail.deletedToast", { name: product.name }));
      router.push(href("/data-products"));
    } catch (err) {
      toast.error(await apiErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="data-product-detail">
      <div className="space-y-3">
        <DetailBackButton fallbackHref="/data-products" />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <PageTitle title={product.name} description={product.description} />
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs font-semibold">
                products.{product.slug}
              </code>
              <ToneBadge tone="neutral">{product.domain}</ToneBadge>
              <span className="font-mono text-xs text-muted-foreground">
                v{product.currentVersion}
              </span>
              <DataProductLifecycleBadge status={product.lifecycleStatus} />
              <DataProductBadgePill badge={product.badge} />
              {served && <DataProductHealthPill status={product.healthStatus} />}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {product.canClaim && (
              <ClaimProductButton product={product} onClaimed={setData} />
            )}
            {served && (
              <ConnectToolButton
                scope={{
                  kind: "product",
                  productId: product.id,
                  name: product.name,
                  open: product.sqlGatewayOpen,
                }}
              />
            )}
            {served && !product.canQuery && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setRequestOpen(true)}
                data-testid="dp-request-access-btn"
              >
                <KeyRound className="mr-1.5 size-4" aria-hidden />
                {t("dataProducts.actions.requestAccess")}
              </Button>
            )}
            {!proposed && (product.canEdit || product.canCertify) && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setCertifyOpen(true)}
                data-testid="dp-lifecycle-btn"
              >
                <ShieldCheck className="mr-1.5 size-4" aria-hidden />
                {t("dataProducts.actions.lifecycleCertify")}
              </Button>
            )}
            {product.canEdit && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setEditOpen(true)}
                data-testid="dp-edit-btn"
              >
                <Pencil className="mr-1.5 size-4" aria-hidden />
                {t("dataProducts.actions.edit")}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => setOdpsOpen(true)}
              data-testid="dp-export-odps-btn"
            >
              <FileCode2 className="mr-1.5 size-4" aria-hidden />
              {t("dataProducts.odps.button")}
            </Button>
            {product.canManage && (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => void handleDelete()}
                data-testid="dp-delete-btn"
              >
                <Trash2 className="size-4 text-destructive" aria-hidden />
              </Button>
            )}
          </div>
        </div>
      </div>

      {proposed && (
        <Alert data-testid="dp-proposal-note">
          <AlertDescription>
            {t("dataProducts.proposal.note", {
              name: product.createdBy?.name ?? product.owner.name,
              when: formatRelative(product.createdAt),
            })}
          </AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="overview" urlParam="tab">
        <TabsList>
          <TabsTrigger value="overview">
            {t("dataProducts.tabs.overview")}
          </TabsTrigger>
          <TabsTrigger value="ports">
            {t("dataProducts.tabs.ports")} ({product.outputPorts.length})
          </TabsTrigger>
          <TabsTrigger value="inputs">
            {t("dataProducts.tabs.inputs")} ({product.inputPortCount})
          </TabsTrigger>
          <TabsTrigger value="access">
            {t("dataProducts.tabs.access")}
            {pendingRequests.length > 0 && (
              <Badge variant="destructive" className="ml-1.5 px-1.5 py-0 text-[10px]">
                {pendingRequests.length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="versions">
            {t("dataProducts.tabs.versions")} ({product.versions.length})
          </TabsTrigger>
        </TabsList>

        {/* OVERVIEW TAB */}
        <TabsContent value="overview" className="mt-4 space-y-4">
          <div className="grid gap-4 lg:grid-cols-3">
            <PanelCard className="space-y-4 lg:col-span-2">
              <div>
                <p className={microLabelClass}>
                  {t("dataProducts.overview.purposeKicker")}
                </p>
                <h2 className={panelHeadingClass}>
                  {t("dataProducts.overview.purposeTitle")}
                </h2>
              </div>
              <p className="text-sm leading-relaxed text-foreground">
                {product.description || t("dataProducts.overview.noDescription")}
              </p>
              {product.intendedAudience && (
                <div>
                  <p className={microLabelClass}>
                    {t("dataProducts.fields.intendedAudience")}
                  </p>
                  <p className="mt-1 text-sm">{product.intendedAudience}</p>
                </div>
              )}
              {product.tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Tag className="size-3.5 text-muted-foreground" aria-hidden />
                  {product.tags.map((tag) => (
                    <Badge key={tag} variant="outline">
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}
              {product.glossaryTerms.length > 0 && (
                <div>
                  <p className={microLabelClass}>
                    {t("dataProducts.fields.glossaryTerms")}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {product.glossaryTerms.map((term) => (
                      <Link
                        key={term.id}
                        href={href(`/glossary?term=${encodeURIComponent(term.key)}`)}
                        className="rounded border border-border px-2 py-0.5 text-xs hover:bg-muted"
                      >
                        {term.term}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </PanelCard>

            <PanelCard className="space-y-3 text-xs">
              <div>
                <p className={microLabelClass}>
                  {t("dataProducts.overview.ownershipKicker")}
                </p>
                <h3 className={panelHeadingClass}>
                  {t("dataProducts.overview.ownershipTitle")}
                </h3>
              </div>
              <dl className="space-y-2.5">
                <div>
                  <dt className={microLabelClass}>
                    {t("dataProducts.fields.owner")}
                  </dt>
                  <dd className="mt-0.5 font-medium">{product.owner.name}</dd>
                </div>
                <div>
                  <dt className={microLabelClass}>
                    {t("dataProducts.fields.owningGroup")}
                  </dt>
                  <dd className="mt-0.5 font-medium">
                    {product.owningGroup?.name ??
                      t("dataProducts.proposal.noTeamYet")}
                  </dd>
                </div>
                {product.stewards.length > 0 && (
                  <div>
                    <dt className={microLabelClass}>
                      {t("dataProducts.fields.stewards")}
                    </dt>
                    <dd className="mt-0.5">
                      {product.stewards.map((s) => s.name).join(", ")}
                    </dd>
                  </div>
                )}
                {product.slaMetadata?.freshnessTarget && (
                  <div>
                    <dt className={microLabelClass}>
                      {t("dataProducts.sla.freshnessTarget")}
                    </dt>
                    <dd className="mt-0.5">
                      {product.slaMetadata.freshnessTarget}
                    </dd>
                  </div>
                )}
                {product.slaMetadata?.supportChannel && (
                  <div>
                    <dt className={microLabelClass}>
                      {t("dataProducts.sla.supportChannel")}
                    </dt>
                    <dd className="mt-0.5">
                      {product.slaMetadata.supportChannel}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className={microLabelClass}>
                    {t("dataProducts.fields.updatedAt")}
                  </dt>
                  <dd className="mt-0.5">{formatDate(product.updatedAt)}</dd>
                </div>
              </dl>
            </PanelCard>
          </div>

          {(product.context.instructions ||
            (product.context.constraints?.length ?? 0) > 0) && (
            <PanelCard className="space-y-3" data-testid="dp-context">
              <div>
                <p className={microLabelClass}>
                  {t("dataProducts.context.kicker")}
                </p>
                <h3 className={panelHeadingClass}>
                  {t("dataProducts.context.title")}
                </h3>
              </div>
              {product.context.instructions && (
                <p className="whitespace-pre-wrap text-sm leading-relaxed">
                  {product.context.instructions}
                </p>
              )}
              {(product.context.constraints?.length ?? 0) > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  {product.context.constraints?.map((constraint) => (
                    <li key={constraint}>{constraint}</li>
                  ))}
                </ul>
              )}
            </PanelCard>
          )}

          <PanelCard className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className={microLabelClass}>
                  {t("dataProducts.ports.kicker")}
                </p>
                <h3 className={panelHeadingClass}>
                  {t("dataProducts.tabs.ports")} ({product.outputPorts.length})
                </h3>
              </div>
              {product.canEdit && (
                <Button
                  size="sm"
                  onClick={() => setAddPortOpen(true)}
                  data-testid="dp-add-port-btn"
                >
                  <Plus className="mr-1.5 size-4" aria-hidden />
                  {t("dataProducts.ports.addButton")}
                </Button>
              )}
            </div>
            {product.outputPorts.length === 0 ? (
              <p className="rounded-[6px] border border-dashed border-border py-6 text-center text-sm text-muted-foreground">
                {t("dataProducts.ports.empty")}
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {product.outputPorts.map((port) => (
                  <div
                    key={port.id}
                    className="space-y-2 rounded-[6px] border-2 border-border p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold">{port.displayName}</span>
                        <OutputPortTypeBadge />
                        <DataProductHealthPill status={port.runtimeStatus} />
                      </div>
                      {port.isPublished && (
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {t("dataProducts.ports.columnCounts", {
                            count: port.columnCount,
                            masked: port.maskedColumnCount,
                          })}
                        </span>
                      )}
                    </div>
                    <code className="block rounded bg-muted px-2 py-1 font-mono text-xs">
                      {port.sqlName}
                    </code>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {product.canEdit && (
                        <Button size="sm" variant="outline" asChild>
                          <Link
                            href={buildHref(port.id)}
                            data-testid={`dp-open-builder-${port.portName}`}
                          >
                            <PencilRuler className="mr-1.5 size-3.5" aria-hidden />
                            {t("dataProducts.builder.open")}
                          </Link>
                        </Button>
                      )}
                      {port.isPublished && (
                        <>
                          <Button variant="ghost" size="sm" asChild>
                            <Link
                              href={href(
                                `/assets/${port.backingAssetId}?tab=governance`,
                              )}
                            >
                              {t("dataProducts.ports.governance")}
                              <ArrowUpRight className="ml-1 size-3.5" aria-hidden />
                            </Link>
                          </Button>
                          <Button size="sm" variant="outline" asChild>
                            <Link
                              href={href(
                                `/query?sql=${encodeURIComponent(`SELECT * FROM ${port.sqlName} LIMIT 50`)}`,
                              )}
                            >
                              <TerminalSquare
                                className="mr-1.5 size-3.5"
                                aria-hidden
                              />
                              {t("dataProducts.actions.queryInBrowser")}
                            </Link>
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </PanelCard>
        </TabsContent>

        {/* OUTPUT PORTS TAB */}
        <TabsContent value="ports" className="mt-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className={panelHeadingClass}>
              {t("dataProducts.tabs.ports")} ({product.outputPorts.length})
            </h2>
            {product.canEdit && (
              <Button size="sm" onClick={() => setAddPortOpen(true)}>
                <Plus className="mr-1.5 size-4" aria-hidden />
                {t("dataProducts.ports.addButton")}
              </Button>
            )}
          </div>

          {product.outputPorts.length === 0 ? (
            <PanelCard>
              <p className="py-6 text-center text-sm text-muted-foreground">
                {t("dataProducts.ports.empty")}
              </p>
            </PanelCard>
          ) : (
            <div className="space-y-3">
              {product.outputPorts.map((port) => {
                const expanded = expandedPortId === port.id;
                return (
                  <PanelCard key={port.id} className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold">{port.displayName}</h3>
                          <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs">
                            {port.sqlName}
                          </code>
                          <OutputPortTypeBadge />
                          <DataProductHealthPill status={port.runtimeStatus} />
                        </div>
                        {port.description && (
                          <p className="text-xs text-muted-foreground">
                            {port.description}
                          </p>
                        )}
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {port.isPublished
                            ? `rev ${port.revision} · ${t(
                                "dataProducts.ports.columnCounts",
                                {
                                  count: port.columnCount,
                                  masked: port.maskedColumnCount,
                                },
                              )} · `
                            : ""}
                          {t("dataProducts.card.inputsCount", {
                            count: port.isPublished
                              ? port.inputCount
                              : (port.draft?.inputs.length ?? 0),
                          })}{" "}
                          · {port.owningGroup?.name ?? "—"}
                          {port.hasUnpublishedChanges &&
                            port.isPublished &&
                            ` · ${t("dataProducts.ports.unpublishedChanges")}`}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setExpandedPortId(expanded ? null : port.id)
                          }
                        >
                          {expanded ? (
                            <ChevronUp className="mr-1 size-3.5" />
                          ) : (
                            <ChevronDown className="mr-1 size-3.5" />
                          )}
                          {t("dataProducts.ports.schemaAndSql")}
                        </Button>
                        {product.canEdit && (
                          <Button size="sm" variant="outline" asChild>
                            <Link
                              href={buildHref(port.id)}
                            >
                              <PencilRuler
                                className="mr-1 size-3.5"
                                aria-hidden
                              />
                              {t("dataProducts.builder.open")}
                            </Link>
                          </Button>
                        )}
                        {port.isPublished && (
                          <Button size="sm" variant="outline" asChild>
                            <Link
                              href={href(
                                `/assets/${port.backingAssetId}?tab=governance`,
                              )}
                            >
                              {t("dataProducts.ports.governance")}
                              <ArrowUpRight className="ml-1 size-3.5" />
                            </Link>
                          </Button>
                        )}
                        {product.canEdit && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => void handleRemovePort(port)}
                          >
                            <Trash2 className="size-3.5 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {port.unavailableWhy && (
                      <Alert variant="destructive">
                        <AlertDescription>{port.unavailableWhy}</AlertDescription>
                      </Alert>
                    )}

                    {expanded && (
                      <div className="space-y-3 border-t border-border pt-3">
                        {(port.sqlDefinition || port.draft?.sql) && (
                          <pre className="overflow-x-auto rounded-[6px] border-2 border-border bg-muted/40 p-3 font-mono text-xs">
                            {port.sqlDefinition ?? port.draft?.sql}
                          </pre>
                        )}
                        {port.isPublished && (
                          <OutputPortColumnsTable columns={port.columns} />
                        )}
                      </div>
                    )}
                  </PanelCard>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* INPUT PORTS TAB */}
        <TabsContent value="inputs" className="mt-4">
          <OutputPortInputsCard
            inputs={
              served
                ? product.inputPorts
                : product.outputPorts.flatMap((port) => port.draft?.inputs ?? [])
            }
          />
        </TabsContent>

        {/* ACCESS & SQL GATEWAY TAB */}
        <TabsContent value="access" className="mt-4 space-y-4">
          <PanelCard className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className={microLabelClass}>
                {t("dataProducts.access.gatewayKicker")}
              </p>
              <h3 className={panelHeadingClass}>
                {t("dataProducts.access.gatewayTitle")}
              </h3>
              <p className="text-xs text-muted-foreground">
                {t("dataProducts.access.gatewayDesc")}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Switch
                checked={product.sqlGatewayOpen}
                disabled={!product.canEdit || busy}
                onCheckedChange={(v) => void handleToggleSqlGateway(v)}
                data-testid="dp-sql-gateway-switch"
              />
              <span className="text-xs font-semibold">
                {product.sqlGatewayOpen
                  ? t("dataProducts.access.open")
                  : t("dataProducts.access.closed")}
              </span>
            </div>
          </PanelCard>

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
                            onClick={() => void handleRevokeGrant(grant.id)}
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
                  onClick={() => setRequestOpen(true)}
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
                            void handleDecideRequest(req.id, "approve")
                          }
                        >
                          {t("dataProducts.access.approve")}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void handleDecideRequest(req.id, "deny")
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
        </TabsContent>

        {/* VERSIONS & AUDIT TAB */}
        <TabsContent value="versions" className="mt-4 space-y-4">
          <PanelCard className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className={microLabelClass}>
                  {t("dataProducts.versions.kicker")}
                </p>
                <h3 className={panelHeadingClass}>
                  {t("dataProducts.versions.title")} (v{product.currentVersion})
                </h3>
              </div>
              {product.canEdit && (
                <Button
                  size="sm"
                  onClick={() => setVersionOpen(true)}
                  data-testid="dp-publish-version-btn"
                >
                  <History className="mr-1.5 size-4" aria-hidden />
                  {t("dataProducts.versions.publishButton")}
                </Button>
              )}
            </div>

            {product.versions.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {t("dataProducts.versions.empty")}
              </p>
            ) : (
              <div className="divide-y divide-border rounded-[6px] border-2 border-border">
                {product.versions.map((ver) => (
                  <div
                    key={ver.id}
                    className="flex flex-wrap items-start justify-between gap-2 p-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <ToneBadge tone="fresh">v{ver.version}</ToneBadge>
                        <span className="font-medium">
                          {ver.changeSummary || "Release snapshot"}
                        </span>
                      </div>
                      <p className="text-muted-foreground">
                        {ver.publishedBy?.name ?? "System"} ·{" "}
                        {formatDate(ver.publishedAt)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </PanelCard>

          <PanelCard className="space-y-3">
            <div>
              <p className={microLabelClass}>
                {t("dataProducts.versions.auditKicker")}
              </p>
              <h3 className={panelHeadingClass}>
                {t("dataProducts.versions.auditTitle")}
              </h3>
            </div>
            <AuditEventList filter={{ resource: `data_product:${product.id}` }} />
          </PanelCard>
        </TabsContent>
      </Tabs>

      {/* Modals & Sheets */}
      <PublishDataProductSheet
        target={product}
        open={addPortOpen}
        onOpenChange={setAddPortOpen}
        onPublished={(updated, added) => {
          setData(updated);
          if (added) router.push(href(productPath(updated, added)));
        }}
      />

      <RequestAccessDialog
        product={product}
        open={requestOpen}
        onOpenChange={setRequestOpen}
        onRequested={reload}
      />

      <LifecycleCertifyDialog
        product={product}
        open={certifyOpen}
        onOpenChange={setCertifyOpen}
        onUpdated={setData}
      />

      <EditMetadataDialog
        product={product}
        open={editOpen}
        onOpenChange={setEditOpen}
        onUpdated={setData}
      />

      <OdpsExportDialog
        product={product}
        open={odpsOpen}
        onOpenChange={setOdpsOpen}
      />

      <PublishVersionDialog
        product={product}
        open={versionOpen}
        onOpenChange={setVersionOpen}
        onPublished={setData}
      />

      <GrantGroupDialog
        product={product}
        open={grantOpen}
        onOpenChange={setGrantOpen}
        onGranted={reload}
      />
    </div>
  );
}

function RequestAccessDialog({
  product,
  open,
  onOpenChange,
  onRequested,
}: {
  product: DataProductDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRequested: () => void;
}) {
  const { t } = useTranslation();
  const [groups, setGroups] = useState<DataProductGroupDto[]>([]);
  const [groupId, setGroupId] = useState("");
  const [reason, setReason] = useState("");
  const [durationDays, setDurationDays] = useState(90);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    fetchWorkspaceGroups()
      .then((mapped) => {
        setGroups(mapped);
        if (!groupId && mapped[0]) setGroupId(mapped[0].id);
      })
      .catch(() => setGroups([]));
  }, [open, groupId]);

  const handleSubmit = async () => {
    if (!groupId || !reason.trim()) return;
    setSaving(true);
    try {
      await requestDataProductAccess(product.id, {
        groupId,
        reason: reason.trim(),
        durationDays,
      });
      toast.success(t("dataProducts.access.requestedToast"));
      setReason("");
      onOpenChange(false);
      onRequested();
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
          <DialogTitle>
            {t("dataProducts.access.requestDialogTitle", {
              name: product.name,
            })}
          </DialogTitle>
          <DialogDescription>
            {t("dataProducts.access.requestDialogDesc")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>{t("dataProducts.access.group")} *</Label>
            <Select value={groupId} onValueChange={setGroupId}>
              <SelectTrigger>
                <SelectValue />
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
          <div className="space-y-1">
            <Label htmlFor="dp-req-reason">
              {t("dataProducts.access.reasonLabel")} *
            </Label>
            <Textarea
              id="dp-req-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dp-req-days">
              {t("dataProducts.access.durationDays")}
            </Label>
            <Input
              id="dp-req-days"
              type="number"
              min={1}
              max={365}
              value={durationDays}
              onChange={(e) => setDurationDays(Number(e.target.value) || 90)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={!groupId || !reason.trim() || saving}
            onClick={() => void handleSubmit()}
          >
            {saving && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            {t("dataProducts.actions.requestAccess")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LifecycleCertifyDialog({
  product,
  open,
  onOpenChange,
  onUpdated,
}: {
  product: DataProductDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated: (updated: DataProductDto) => void;
}) {
  const { t } = useTranslation();
  const [lifecycleStatus, setLifecycleStatus] = useState<string>(
    product.lifecycleStatus,
  );
  const [badge, setBadge] = useState<string>(product.badge);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setLifecycleStatus(product.lifecycleStatus);
      setBadge(product.badge);
      setError(null);
    }
  }, [open, product.lifecycleStatus, product.badge]);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const updated = await transitionDataProductLifecycle(product.id, {
        lifecycleStatus: lifecycleStatus as
          | "draft"
          | "active"
          | "deprecated"
          | "retired",
        badge: badge as "none" | "promoted" | "certified",
      });
      onUpdated(updated);
      toast.success(t("dataProducts.lifecycleDialog.updatedToast"));
      onOpenChange(false);
    } catch (err) {
      setError(await apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="dp-lifecycle-dialog">
        <DialogHeader>
          <DialogTitle>{t("dataProducts.lifecycleDialog.title")}</DialogTitle>
          <DialogDescription>
            {t("dataProducts.lifecycleDialog.subtitle")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>{t("dataProducts.lifecycleDialog.lifecycleLabel")}</Label>
              <Select
                value={lifecycleStatus}
                onValueChange={setLifecycleStatus}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">
                    {t("dataProducts.lifecycle.draft")}
                  </SelectItem>
                  <SelectItem value="active">
                    {t("dataProducts.lifecycle.active")}
                  </SelectItem>
                  <SelectItem value="deprecated">
                    {t("dataProducts.lifecycle.deprecated")}
                  </SelectItem>
                  <SelectItem value="retired">
                    {t("dataProducts.lifecycle.retired")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>{t("dataProducts.lifecycleDialog.badgeLabel")}</Label>
              <Select value={badge} onValueChange={setBadge}>
                <SelectTrigger data-testid="dp-badge-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">
                    {t("dataProducts.badge.none")}
                  </SelectItem>
                  <SelectItem value="promoted">
                    {t("dataProducts.badge.promoted")}
                  </SelectItem>
                  <SelectItem
                    value="certified"
                    disabled={!product.canCertify || !product.certificationGate.passed}
                  >
                    {t("dataProducts.badge.certified")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Certification Gate Checklist */}
          <div className="space-y-2 rounded-[6px] border-2 border-border p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                <Sparkles className="size-3.5" aria-hidden />
                {t("dataProducts.lifecycleDialog.gateTitle")}
              </span>
              <ToneBadge
                tone={product.certificationGate.passed ? "done" : "changed"}
              >
                {product.certificationGate.passed
                  ? t("dataProducts.lifecycleDialog.gatePassed")
                  : t("dataProducts.lifecycleDialog.gateBlocked")}
              </ToneBadge>
            </div>
            <ul className="space-y-1.5 text-xs">
              {product.certificationGate.checks.map((chk) => (
                <li key={chk.key} className="flex items-start gap-2">
                  {chk.passed ? (
                    <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-accent-ink" />
                  ) : (
                    <XCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                  )}
                  <span>{chk.message}</span>
                </li>
              ))}
            </ul>
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={saving}
            onClick={() => void handleSave()}
            data-testid="dp-lifecycle-save"
          >
            {saving && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditMetadataDialog({
  product,
  open,
  onOpenChange,
  onUpdated,
}: {
  product: DataProductDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated: (updated: DataProductDto) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(product.name);
  const [domain, setDomain] = useState(product.domain);
  const [description, setDescription] = useState(product.description);
  const [intendedAudience, setIntendedAudience] = useState(
    product.intendedAudience,
  );
  const [freshnessTarget, setFreshnessTarget] = useState(
    product.slaMetadata?.freshnessTarget ?? "",
  );
  const [supportChannel, setSupportChannel] = useState(
    product.slaMetadata?.supportChannel ?? "",
  );
  const [tagsText, setTagsText] = useState(product.tags.join(", "));
  const [instructions, setInstructions] = useState("");
  const [constraintsText, setConstraintsText] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName(product.name);
      setDomain(product.domain);
      setDescription(product.description);
      setIntendedAudience(product.intendedAudience);
      setFreshnessTarget(product.slaMetadata?.freshnessTarget ?? "");
      setSupportChannel(product.slaMetadata?.supportChannel ?? "");
      setTagsText(product.tags.join(", "));
      setInstructions(product.context.instructions ?? "");
      setConstraintsText((product.context.constraints ?? []).join("\n"));
    }
  }, [open, product]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await updateDataProduct(product.id, {
        name: name.trim(),
        domain: domain.trim(),
        description: description.trim(),
        intendedAudience: intendedAudience.trim(),
        slaMetadata: {
          ...product.slaMetadata,
          freshnessTarget: freshnessTarget.trim() || undefined,
          supportChannel: supportChannel.trim() || undefined,
        },
        context: {
          instructions: instructions.trim() || undefined,
          constraints: constraintsText
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean),
        },
        tags: tagsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      onUpdated(updated);
      toast.success(t("dataProducts.edit.savedToast"));
      onOpenChange(false);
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
          <DialogTitle>{t("dataProducts.edit.title")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>{t("dataProducts.fields.name")}</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>{t("dataProducts.fields.domain")}</Label>
              <Input
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label>{t("dataProducts.fields.description")}</Label>
            <Textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>{t("dataProducts.fields.intendedAudience")}</Label>
            <Input
              value={intendedAudience}
              onChange={(e) => setIntendedAudience(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>{t("dataProducts.sla.freshnessTarget")}</Label>
              <Input
                value={freshnessTarget}
                placeholder="Daily by 07:00 UTC"
                onChange={(e) => setFreshnessTarget(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>{t("dataProducts.sla.supportChannel")}</Label>
              <Input
                value={supportChannel}
                placeholder="#data-finance"
                onChange={(e) => setSupportChannel(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="dp-context-instructions">
              {t("dataProducts.context.instructions")}
            </Label>
            <Textarea
              id="dp-context-instructions"
              rows={3}
              value={instructions}
              placeholder={t("dataProducts.context.instructionsPlaceholder")}
              onChange={(e) => setInstructions(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dp-context-constraints">
              {t("dataProducts.context.constraints")}
            </Label>
            <Textarea
              id="dp-context-constraints"
              rows={3}
              value={constraintsText}
              placeholder={t("dataProducts.context.constraintsPlaceholder")}
              onChange={(e) => setConstraintsText(e.target.value)}
            />
            <p className="text-[11px] text-muted-foreground">
              {t("dataProducts.context.hint")}
            </p>
          </div>
          <div className="space-y-1">
            <Label>{t("dataProducts.fields.tags")}</Label>
            <Input
              value={tagsText}
              placeholder="finance, executive, revenue"
              onChange={(e) => setTagsText(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={!name.trim() || !domain.trim() || saving}
            onClick={() => void handleSave()}
          >
            {saving && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OdpsExportDialog({
  product,
  open,
  onOpenChange,
}: {
  product: DataProductDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const [yaml, setYaml] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    exportDataProductOdps(product.id)
      .then((res) => setYaml(res.yaml))
      .catch(async (err) => toast.error(await apiErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [open, product.id]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(yaml);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownload = () => {
    const blob = new Blob([yaml], { type: "application/x-yaml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${product.slug}.odps.yaml`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl" data-testid="dp-odps-export-dialog">
        <DialogHeader>
          <DialogTitle>
            {t("dataProducts.odps.exportTitle", { name: product.name })}
          </DialogTitle>
          <DialogDescription>
            {t("dataProducts.odps.exportDesc")}
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <pre className="max-h-[420px] overflow-auto rounded-[6px] border-2 border-border bg-muted/40 p-3 font-mono text-xs">
            {yaml}
          </pre>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => void handleCopy()} disabled={!yaml}>
            {copied ? (
              <Check className="mr-1.5 size-4" />
            ) : (
              <Copy className="mr-1.5 size-4" />
            )}
            {t(copied ? "dataProducts.odps.copied" : "dataProducts.odps.copy")}
          </Button>
          <Button
            variant="outline"
            onClick={handleDownload}
            disabled={!yaml}
          >
            <Download className="mr-1.5 size-4" />
            {product.slug}.odps.yaml
          </Button>
          <Button
            onClick={() =>
              void downloadDataProductBundle(product).catch(async (err) =>
                toast.error(await apiErrorMessage(err)),
              )
            }
            disabled={!yaml}
            data-testid="dp-download-bundle"
          >
            <FileArchive className="mr-1.5 size-4" />
            {t("dataProducts.odps.bundle")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PublishVersionDialog({
  product,
  open,
  onOpenChange,
  onPublished,
}: {
  product: DataProductDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPublished: (updated: DataProductDto) => void;
}) {
  const { t } = useTranslation();
  const [bump, setBump] = useState<"major" | "minor" | "patch">("minor");
  const [summary, setSummary] = useState("");
  const [saving, setSaving] = useState(false);

  const handlePublish = async () => {
    setSaving(true);
    try {
      const updated = await publishDataProductVersion(product.id, {
        bump,
        changeSummary: summary.trim() || undefined,
      });
      onPublished(updated);
      toast.success(
        t("dataProducts.versions.publishedToast", {
          version: updated.currentVersion,
        }),
      );
      setSummary("");
      onOpenChange(false);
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
          <DialogTitle>{t("dataProducts.versions.publishTitle")}</DialogTitle>
          <DialogDescription>
            {t("dataProducts.versions.publishDesc", {
              current: product.currentVersion,
            })}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>{t("dataProducts.versions.bumpLabel")}</Label>
            <Select
              value={bump}
              onValueChange={(v) => setBump(v as "major" | "minor" | "patch")}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="patch">Patch (bug fix / metadata)</SelectItem>
                <SelectItem value="minor">Minor (additive columns / ports)</SelectItem>
                <SelectItem value="major">Major (breaking schema change)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>{t("dataProducts.versions.summaryLabel")}</Label>
            <Textarea
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder={t("dataProducts.versions.summaryPlaceholder")}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button disabled={saving} onClick={() => void handlePublish()}>
            {saving && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            {t("dataProducts.versions.publishButton")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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

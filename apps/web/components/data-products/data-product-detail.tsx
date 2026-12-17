"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Archive,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileArchive,
  FileCode2,
  History,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Tag,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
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
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  ToneBadge,
} from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import { DetailBackButton } from "@/components/detail-back-button";
import { PageTitle } from "@/components/page-title";
import {
  PanelCard,
  microLabelClass,
  panelHeadingClass,
  tileActiveClass,
  tileIdleClass,
  tileMutedText,
} from "@/components/panel-card";
import { ConnectToolButton } from "@/components/sql-connections/connect-tool-button";
import { useCan } from "@/hooks/use-me";
import { useTermHref } from "@/components/glossary/glossary-ui";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import { formatDate, formatRelative } from "@/lib/date";
import {
  editPath,
  portNamed,
  readProductPage,
  writeProductPage,
  type ProductPageState,
  type ProductTab,
} from "@/lib/data-product-paths";
import {
  apiErrorMessage,
  downloadDataProductBundle,
  exportDataProductOdps,
  publishDataProductVersion,
  removeOutputPort,
  transitionDataProductLifecycle,
  useDataProduct,
  type DataProductDto,
  type DataProductOutputPortDto,
} from "@/lib/data-products";
import { productInputs } from "@/lib/product-canvas-layout";
import {
  DataProductBadgePill,
  DataProductHealthPill,
  DataProductLifecycleBadge,
} from "./data-product-badges";
import { ClaimProductButton } from "./claim-product-dialog";
import { OutputPortInputsCard } from "./output-port-cards";
import { OutputPortView } from "./output-port-view";
import { ProductAccessTab } from "./product-access-tab";
import { ProductActivityTab } from "./product-activity-tab";
import { ProductCanvas } from "./product-canvas";
import { RequestProductAccessDialog } from "./request-product-access-dialog";

/** The open tab, port and view, kept in the URL so each can be linked to. */
function useProductPage() {
  const query = useSearchParams().toString();
  const [page, setPage] = useState<ProductPageState>(() =>
    readProductPage(query),
  );
  useEffect(() => setPage(readProductPage(query)), [query]);
  const latest = useRef(page);
  latest.current = page;
  const go = useCallback((next: Partial<ProductPageState>) => {
    const state = { ...latest.current, ...next };
    latest.current = state;
    setPage(state);
    const url = new URL(window.location.href);
    url.search = writeProductPage(url.search, state);
    window.history.replaceState(null, "", url);
  }, []);
  return { page, go };
}

/** A product without ports: what one is for, and adding the first. */
function NoPorts({ canEdit, addHref }: { canEdit: boolean; addHref: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center gap-3 rounded-[4px] border-2 border-dashed border-border px-6 py-10 text-center">
      <p className="text-sm text-muted-foreground">
        {t("dataProducts.ports.empty")}
      </p>
      {canEdit && (
        <Button size="sm" asChild>
          <Link href={addHref} data-testid="dp-add-first-port-btn">
            <Plus className="mr-1.5 size-4" aria-hidden />
            {t("dataProducts.ports.addButton")}
          </Link>
        </Button>
      )}
    </div>
  );
}

export function DataProductDetail({ id }: { id: string }) {
  const { t } = useTranslation();
  const termHref = useTermHref();
  const href = useNsPath();

  const { data, loading, error, reload, setData } = useDataProduct(id);
  const product = data;
  const { page, go } = useProductPage();
  const canViewActivity = useCan("activity.view");
  const [requestOpen, setRequestOpen] = useState(false);
  const [certifyOpen, setCertifyOpen] = useState(false);
  const [retireOpen, setRetireOpen] = useState(false);
  /** The port someone asked to remove, until they confirm. */
  const [removing, setRemoving] = useState<DataProductOutputPortDto | null>(
    null,
  );
  const [odpsOpen, setOdpsOpen] = useState(false);
  const [versionOpen, setVersionOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const openPort = useCallback(
    (port: DataProductOutputPortDto) =>
      go({ tab: "ports", port: port.portName }),
    [go],
  );
  const inputs = useMemo(
    () => productInputs(data?.outputPorts ?? []),
    [data?.outputPorts],
  );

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
  const retired = product.lifecycleStatus === "retired";
  /** Readers get something from it: at least one port is live. */
  const served = product.outputPorts.some((port) => port.isPublished);
  const port = portNamed(product.outputPorts, page.port);
  const addPortHref = href(`/data-products/new?product=${product.id}`);

  const handleRemovePort = async (port: DataProductOutputPortDto) => {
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

  const handleRetire = async () => {
    setBusy(true);
    try {
      setData(
        await transitionDataProductLifecycle(product.id, {
          lifecycleStatus: "retired",
        }),
      );
      toast.success(
        t("dataProducts.detail.retiredToast", { name: product.name }),
      );
    } catch (err) {
      toast.error(await apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="data-product-detail">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 basis-96 items-start gap-4">
          <DetailBackButton
            fallbackHref="/data-products"
            className="shrink-0"
          />
          <div className="min-w-0 space-y-2">
            <PageTitle title={product.name} description={product.description} />
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs font-semibold">
                products.{product.slug}
              </code>
              {product.domains.map((domain) => (
                <Link
                  key={domain.id}
                  href={termHref(domain.key)}
                  title={t("dataProducts.domains.openTerm", {
                    name: domain.term,
                  })}
                  data-testid={`dp-domain-${domain.key}`}
                >
                  <ToneBadge tone="neutral" className="hover:underline">
                    {domain.term}
                  </ToneBadge>
                </Link>
              ))}
              <span className="font-mono text-xs text-muted-foreground">
                v{product.currentVersion}
              </span>
              <DataProductLifecycleBadge status={product.lifecycleStatus} />
              <DataProductBadgePill badge={product.badge} />
              {served && <DataProductHealthPill status={product.healthStatus} />}
            </div>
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
          {product.canEdit && !retired && (
            <Button size="sm" variant="outline" asChild>
              <Link href={href(editPath(product))} data-testid="dp-edit-btn">
                <Pencil className="mr-1.5 size-4" aria-hidden />
                {t("dataProducts.actions.edit")}
              </Link>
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
          {product.canManage && !retired && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => setRetireOpen(true)}
              data-testid="dp-retire-btn"
            >
              <Archive className="mr-1.5 size-4" aria-hidden />
              {t("dataProducts.actions.retire")}
            </Button>
          )}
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

      <Tabs
        value={page.tab}
        onValueChange={(tab) => go({ tab: tab as ProductTab })}
      >
        <TabsList>
          <TabsTrigger value="overview">
            {t("dataProducts.tabs.overview")}
          </TabsTrigger>
          <TabsTrigger value="ports" data-testid="dp-tab-ports">
            {t("dataProducts.tabs.ports")} ({product.outputPorts.length})
          </TabsTrigger>
          <TabsTrigger value="access" data-testid="dp-tab-access">
            {t("dataProducts.tabs.access")}
            {pendingRequests.length > 0 && (
              <Badge variant="destructive" className="ml-1.5 px-1.5 py-0 text-[10px]">
                {pendingRequests.length}
              </Badge>
            )}
          </TabsTrigger>
          {canViewActivity && (
            <TabsTrigger value="activity" data-testid="dp-tab-activity">
              {t("dataProducts.tabs.activity")}
            </TabsTrigger>
          )}
          <TabsTrigger value="versions">
            {t("dataProducts.tabs.versions")} ({product.versions.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4 space-y-4">
          {product.outputPorts.length === 0 ? (
            <NoPorts canEdit={product.canEdit} addHref={addPortHref} />
          ) : (
            <ProductCanvas product={product} onOpenPort={openPort} />
          )}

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

          {inputs.length > 0 && <OutputPortInputsCard inputs={inputs} />}
        </TabsContent>

        <TabsContent value="ports" className="mt-4 space-y-3">
          {!port ? (
            <NoPorts canEdit={product.canEdit} addHref={addPortHref} />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label={t("dataProducts.tabs.ports")}
                  className="flex flex-wrap items-center gap-2"
                >
                  {product.outputPorts.map((one) => {
                    const active = one.id === port.id;
                    return (
                      <button
                        key={one.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => openPort(one)}
                        className={cn(
                          "flex cursor-pointer items-center gap-2 rounded-[4px] border-2 px-3 py-1.5 font-mono text-xs font-semibold",
                          active ? tileActiveClass : tileIdleClass,
                        )}
                        data-testid={`dp-port-tab-${one.portName}`}
                      >
                        {one.portName}
                        {!one.isPublished && (
                          <span className={tileMutedText(active)}>
                            {t("dataProducts.health.draft")}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                {product.canEdit && (
                  <Button size="sm" variant="outline" className="ml-auto" asChild>
                    <Link href={addPortHref} data-testid="dp-add-port-btn">
                      <Plus className="mr-1.5 size-4" aria-hidden />
                      {t("dataProducts.ports.addButton")}
                    </Link>
                  </Button>
                )}
              </div>
              <OutputPortView
                key={port.id}
                product={product}
                port={port}
                view={page.view}
                onViewChange={(view) => go({ view })}
                onOpenAccess={() => go({ tab: "access" })}
                onRemove={() => setRemoving(port)}
                onChanged={reload}
                busy={busy}
              />
            </>
          )}
        </TabsContent>

        <TabsContent value="access" className="mt-4">
          <ProductAccessTab
            product={product}
            onUpdated={setData}
            onReload={reload}
            onRequestAccess={() => setRequestOpen(true)}
          />
        </TabsContent>

        {canViewActivity && (
          <TabsContent value="activity" className="mt-4">
            <ProductActivityTab product={product} />
          </TabsContent>
        )}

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
        </TabsContent>
      </Tabs>

      {/* Modals & Sheets */}
      <RequestProductAccessDialog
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

      <ConfirmDialog
        open={retireOpen}
        onOpenChange={setRetireOpen}
        title={t("dataProducts.detail.retireTitle", { name: product.name })}
        description={t("dataProducts.detail.retireDesc")}
        action={t("dataProducts.actions.retire")}
        onConfirm={() => void handleRetire()}
        testId="dp-retire-confirm"
      />

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("dataProducts.ports.confirmRemove", {
          name: removing?.sqlName ?? "",
        })}
        description={t("dataProducts.ports.confirmRemoveDesc")}
        action={t("dataProducts.ports.removeAction")}
        onConfirm={() => removing && void handleRemovePort(removing)}
        testId="dp-remove-port-confirm"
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
    </div>
  );
}

/** Asks before something other people would notice. */
function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  action,
  onConfirm,
  testId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  action: string;
  onConfirm: () => void;
  testId: string;
}) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} data-testid={testId}>
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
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
      <DialogContent
        className="sm:max-w-3xl"
        data-testid="dp-odps-export-dialog"
      >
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
          <pre className="max-h-[min(420px,50dvh)] min-w-0 overflow-auto rounded-[6px] border-2 border-border bg-muted/40 p-3 font-mono text-xs">
            {yaml}
          </pre>
        )}
        <DialogFooter className="sm:flex-wrap">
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

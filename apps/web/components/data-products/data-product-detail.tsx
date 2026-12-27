"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Copy,
  Download,
  FileArchive,
  FileCode2,
  KeyRound,
  Pencil,
  Plus,
  ShieldCheck,
  Tag,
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
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  ToneBadge,
} from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import { DetailBackButton } from "@/components/detail-back-button";
import { PageTitle } from "@/components/page-title";
import {
  PanelCard,
  microLabelClass,
  panelHeadingClass,
} from "@/components/panel-card";
import { ConnectToolButton } from "@/components/sql-connections/connect-tool-button";
import { useCan } from "@/hooks/use-me";
import { useTermHref } from "@/components/glossary/glossary-ui";
import { useSignedIn } from "@/hooks/use-tenant";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import { formatDate, formatRelative } from "@/lib/date";
import {
  DRAFT_VERSION,
  editPath,
  portNamed,
  portsInOrder,
  readProductPage,
  writeProductPage,
  type ProductPageState,
  type ProductTab,
} from "@/lib/data-product-paths";
import {
  apiErrorMessage,
  downloadDataProductBundle,
  exportDataProductOdps,
  removeOutputPort,
  useDataProduct,
  type DataProductDto,
  type DataProductOutputPortDto,
} from "@/lib/data-products";
import { inputsOfPort } from "@/lib/product-canvas-layout";
import { changedPorts } from "@/lib/product-versions";
import { CertificationCard } from "./certification-card";
import { ConfirmDialog } from "./confirm-dialog";
import {
  DataProductBadgePill,
  DataProductBuildKindBadge,
  DataProductHealthPill,
  DataProductLifecycleBadge,
} from "./data-product-badges";
import { ClaimProductButton } from "./claim-product-dialog";
import { MetricsCard } from "./metrics/metrics-card";
import { MetricsTab } from "./metrics/metrics-tab";
import { UnpublishedMetrics } from "./metrics/unpublished-metrics";
import { MoveProductButton } from "./move-product-dialog";
import { LifecycleDialog } from "./lifecycle-dialog";
import { OutputPortInputsCard } from "./output-port-cards";
import { OutputPortTabs } from "./output-port-tabs";
import { OutputPortView } from "./output-port-view";
import { ProductAccessTab } from "./product-access-tab";
import { ProductActivityTab } from "./product-activity-tab";
import { ProductCanvas } from "./product-canvas";
import { ProductVersionsTab } from "./product-versions-tab";
import { PublishVersionDialog } from "./publish-version-dialog";
import { RequestProductAccessDialog } from "./request-product-access-dialog";
import { ProductWorkflows } from "./workflow-port";
import { useEntityDocumentTitle } from "@/components/document-title-updater";
import { FollowButton } from "@/components/notifications/follow-button";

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
  useEntityDocumentTitle(product?.name);
  const { page, go } = useProductPage();
  const canViewActivity = useCan("activity.view");
  /** Connecting, asking for access and exporting need an account. */
  const signedIn = useSignedIn();
  const [requestOpen, setRequestOpen] = useState(false);
  const [certifyOpen, setCertifyOpen] = useState(false);
  /** The port someone asked to remove, until they confirm. */
  const [removing, setRemoving] = useState<DataProductOutputPortDto | null>(
    null,
  );
  const [odpsOpen, setOdpsOpen] = useState(false);
  const [versionOpen, setVersionOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const openPort = useCallback(
    (port: DataProductOutputPortDto) =>
      go({ tab: "ports", port: port.portName, view: "overview" }),
    [go],
  );
  const inputs = useMemo(
    () => (data?.outputPorts ?? []).flatMap(inputsOfPort),
    [data?.outputPorts],
  );
  const ports = useMemo(
    () => portsInOrder(data?.outputPorts ?? []),
    [data?.outputPorts],
  );
  const port = portNamed(ports, page.port);

  // The URL names what is open, also what opened by itself.
  const loaded = data !== null;
  const shownPort = port?.portName ?? null;
  const shownView = port && !port.isPublished ? "definition" : page.view;
  useEffect(() => {
    if (!loaded) return;
    const url = new URL(window.location.href);
    const search = writeProductPage(url.search, {
      ...page,
      port: shownPort,
      view: shownView,
    });
    if (search === url.searchParams.toString()) return;
    url.search = search;
    window.history.replaceState(null, "", url);
  }, [loaded, page, shownPort, shownView]);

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
  const showsGate =
    !retired && !proposed && product.certificationGate.checks.length > 0;
  // Before the first version only a workflow's port shows here: its table came
  // without anybody at the builder, where the others are published.
  const unpublished =
    product.canEdit && !retired && !proposed
      ? changedPorts(product).filter(
          (port) => served || port.workflow?.hasResult,
        )
      : [];
  const addPortHref = href(`/data-products/new?product=${product.id}`);

  const handleRemovePort = async (port: DataProductOutputPortDto) => {
    setBusy(true);
    try {
      const updated = await removeOutputPort(product.id, port.id);
      setData(updated);
      toast.success(
        t("dataProducts.ports.removedToast", { name: port.sqlName }),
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
            <PageTitle
              record
              title={product.name}
              description={product.description}
            />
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
              <DataProductBuildKindBadge buildKind={product.buildKind} />
              <DataProductBadgePill
                badge={product.badge}
                certification={product.certification}
              />
              {served && (
                <DataProductHealthPill status={product.healthStatus} />
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {signedIn && (
            <FollowButton
              type="data_product"
              id={product.id}
              name={product.name}
            />
          )}
          {product.canClaim && (
            <ClaimProductButton product={product} onClaimed={setData} />
          )}
          {signedIn && served && (
            <ConnectToolButton
              scope={{
                kind: "product",
                productId: product.id,
                name: product.name,
                open: product.sqlGatewayOpen,
              }}
            />
          )}
          {signedIn && served && !product.canQuery && (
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
          {(proposed
            ? product.canManage
            : product.canEdit || product.canCertify) && (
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
          {product.canEdit && !retired && !proposed && (
            <Button size="sm" variant="outline" asChild>
              <Link href={addPortHref} data-testid="dp-header-add-port-btn">
                <Plus className="mr-1.5 size-4" aria-hidden />
                {t("dataProducts.ports.addButton")}
              </Link>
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
          {signedIn && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setOdpsOpen(true)}
              data-testid="dp-export-odps-btn"
            >
              <FileCode2 className="mr-1.5 size-4" aria-hidden />
              {t("dataProducts.odps.button")}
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

      {product.sunset && (
        <Alert data-testid="dp-sunset-banner">
          <CalendarClock className="size-4" aria-hidden />
          <AlertDescription>
            {/* One sentence: the description lays out its children as rows. */}
            <p>
              <span className="font-semibold">
                {t("dataProducts.sunset.banner", {
                  date: formatDate(product.sunset.at),
                })}
              </span>
              {product.sunset.replacement && (
                <>
                  {" "}
                  {t("dataProducts.sunset.useInstead")}{" "}
                  <Link
                    href={href(
                      `/data-products/${product.sunset.replacement.id}`,
                    )}
                    className="font-semibold underline underline-offset-4"
                    data-testid="dp-sunset-replacement-link"
                  >
                    {product.sunset.replacement.name}
                  </Link>
                  .
                </>
              )}
            </p>
            {product.sunset.note && (
              <p className="text-muted-foreground">“{product.sunset.note}”</p>
            )}
          </AlertDescription>
        </Alert>
      )}

      {served &&
        product.healthStatus !== "healthy" &&
        (product.healthSummary.causes?.length ?? 0) > 0 && (
          <Alert data-testid="dp-health-causes">
            <AlertTriangle className="size-4" aria-hidden />
            <AlertDescription>
              <p className="font-semibold">
                {t("dataProducts.healthCauses.title")}
              </p>
              <ul className="mt-1 space-y-0.5 text-xs">
                {product.healthSummary.causes!.map((cause, index) => (
                  <li key={`${cause.table}:${cause.rule}:${index}`}>
                    {t(
                      cause.kind === "not_measured"
                        ? "dataProducts.healthCauses.notMeasured"
                        : "dataProducts.healthCauses.upstream",
                      { table: cause.table, rule: cause.rule },
                    )}
                    {cause.detail && (
                      <span className="text-muted-foreground">
                        {" "}
                        · {cause.detail}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

      {unpublished.length > 0 && page.tab !== "versions" && (
        <div
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[4px] border-2 border-border bg-muted/40 px-4 py-2.5 text-sm"
          data-testid="dp-unpublished"
        >
          <p className="min-w-0">
            {t(
              served
                ? "dataProducts.versions.unpublishedNote"
                : "dataProducts.versions.readyNote",
              {
                ports: unpublished.map((one) => one.portName).join(", "),
                version: product.currentVersion,
              },
            )}
          </p>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => go({ tab: "versions", version: DRAFT_VERSION })}
            >
              {t("dataProducts.versions.seeChanges")}
            </Button>
            <Button
              size="sm"
              onClick={() => setVersionOpen(true)}
              data-testid="dp-unpublished-publish"
            >
              {t("dataProducts.versions.publishButton")}
            </Button>
          </div>
        </div>
      )}

      {product.unpublishedMetrics.length > 0 && (
        <UnpublishedMetrics product={product} onChanged={reload} />
      )}

      <Tabs
        value={!signedIn && page.tab === "access" ? "overview" : page.tab}
        onValueChange={(tab) => go({ tab: tab as ProductTab })}
      >
        <TabsList>
          <TabsTrigger value="overview">
            {t("dataProducts.tabs.overview")}
          </TabsTrigger>
          <TabsTrigger value="ports" data-testid="dp-tab-ports">
            {t("dataProducts.tabs.ports")} ({product.outputPorts.length})
          </TabsTrigger>
          <TabsTrigger value="metrics" data-testid="dp-tab-metrics">
            {t("dataProducts.tabs.metrics")} ({product.metricCount})
          </TabsTrigger>
          {signedIn && (
            <TabsTrigger value="access" data-testid="dp-tab-access">
              {t("dataProducts.tabs.access")}
              {pendingRequests.length > 0 && (
                <Badge
                  variant="destructive"
                  className="ml-1.5 px-1.5 py-0 text-[10px]"
                >
                  {pendingRequests.length}
                </Badge>
              )}
            </TabsTrigger>
          )}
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
          <ProductWorkflows ports={product.outputPorts} />
          {product.metricCount > 0 && (
            <MetricsCard
              product={product}
              onOpen={(metric) => go({ tab: "metrics", metric, tables: false })}
            />
          )}

          <div className="grid gap-4 lg:grid-cols-3">
            <PanelCard
              className={cn("space-y-4", !showsGate && "lg:col-span-2")}
            >
              <div>
                <p className={microLabelClass}>
                  {t("dataProducts.overview.purposeKicker")}
                </p>
                <h2 className={panelHeadingClass}>
                  {t("dataProducts.overview.purposeTitle")}
                </h2>
              </div>
              <p className="text-sm leading-relaxed text-foreground">
                {product.description ||
                  t("dataProducts.overview.noDescription")}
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
                        href={termHref(term.key)}
                        className="rounded border border-border px-2 py-0.5 text-xs hover:bg-muted"
                        data-testid={`dp-term-${term.key}`}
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
                  <dd className="mt-0.5 flex items-center justify-between gap-2 font-medium">
                    <span>
                      {product.owningGroup?.name ??
                        t("dataProducts.proposal.noTeamYet")}
                    </span>
                    {product.canEdit && !proposed && !retired && (
                      <MoveProductButton product={product} onMoved={setData} />
                    )}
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
            {showsGate && (
              <CertificationCard
                gate={product.certificationGate}
                certification={product.certification}
              />
            )}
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

        <TabsContent value="ports" className="mt-4">
          {!port ? (
            <NoPorts canEdit={product.canEdit} addHref={addPortHref} />
          ) : (
            <div className="flex h-[calc(100dvh-9rem)] min-h-[560px] flex-col overflow-hidden rounded-[4px] border-2 border-border bg-background">
              <OutputPortTabs
                ports={ports}
                activeId={port.id}
                onOpen={openPort}
              >
                {product.canEdit && (
                  <Button size="sm" variant="ghost" className="h-8" asChild>
                    <Link href={addPortHref} data-testid="dp-add-port-btn">
                      <Plus className="mr-1.5 size-4" aria-hidden />
                      {t("dataProducts.ports.addButton")}
                    </Link>
                  </Button>
                )}
              </OutputPortTabs>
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
            </div>
          )}
        </TabsContent>

        <TabsContent value="metrics" className="mt-4">
          <MetricsTab
            product={product}
            openMetric={page.metric}
            onOpenMetric={(metric) => go({ metric })}
            tablesOpen={page.tables}
            onOpenTables={(tables) => go({ tables, metric: null })}
            onOpenPorts={() => go({ tab: "ports" })}
            onRequestAccess={
              signedIn && !product.canQuery
                ? () => setRequestOpen(true)
                : undefined
            }
            onChanged={reload}
          />
        </TabsContent>

        {signedIn && (
          <TabsContent value="access" className="mt-4">
            <ProductAccessTab
              product={product}
              onUpdated={setData}
              onReload={reload}
              onRequestAccess={() => setRequestOpen(true)}
            />
          </TabsContent>
        )}

        {canViewActivity && (
          <TabsContent value="activity" className="mt-4">
            <ProductActivityTab product={product} />
          </TabsContent>
        )}

        <TabsContent value="versions" className="mt-4">
          <ProductVersionsTab
            product={product}
            openVersion={page.version}
            onOpenVersion={(version) => go({ version })}
            onPublish={() => setVersionOpen(true)}
            onUpdated={setData}
            canViewActivity={canViewActivity}
          />
        </TabsContent>
      </Tabs>

      {/* Modals & Sheets */}
      <RequestProductAccessDialog
        product={product}
        open={requestOpen}
        onOpenChange={setRequestOpen}
        onRequested={reload}
      />

      <LifecycleDialog
        product={product}
        open={certifyOpen}
        onOpenChange={setCertifyOpen}
        onUpdated={setData}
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
          <Button
            variant="outline"
            onClick={() => void handleCopy()}
            disabled={!yaml}
          >
            {copied ? (
              <Check className="mr-1.5 size-4" />
            ) : (
              <Copy className="mr-1.5 size-4" />
            )}
            {t(copied ? "dataProducts.odps.copied" : "dataProducts.odps.copy")}
          </Button>
          <Button variant="outline" onClick={handleDownload} disabled={!yaml}>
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

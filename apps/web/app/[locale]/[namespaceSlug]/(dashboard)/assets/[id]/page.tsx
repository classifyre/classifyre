"use client";

import { useNsPath } from "@/lib/ns-path";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useRouteId } from "@/lib/use-route-id";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { api, type AssetListItemDto } from "@workspace/api-client";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Separator,
  SourceIcon,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components";
import { FindingsTable } from "@/components/findings-table";
import dynamic from "next/dynamic";
import { AssetMetadataCard } from "@/components/asset-metadata-card";
import { AssetKindBadge } from "@/components/asset-kind-badge";
import { ReferencingFindingsPanel } from "@/components/referencing-findings-panel";
import { formatAssetKind } from "@/lib/asset-kind";
import { DetailBackButton } from "@/components/detail-back-button";
import { useTranslation } from "@/hooks/use-translation";
import { useEntityDocumentTitle } from "@/components/document-title-updater";
import {
  catalogTableFor,
  fetchCatalog,
  type QueryCatalog,
} from "@/lib/data-query";
import {
  useAssetColumns,
  useAssetGovernance,
  useAssetQuality,
  useAssetUsage,
} from "@/lib/governance";
import { useCan } from "@/hooks/use-me";
import { AssetGovernanceView } from "@/components/governance/asset-governance-view";
import { AssetGovernanceSummary } from "@/components/governance/governance-summary";
import { UsageCard } from "@/components/governance/usage-card";
import { GovernanceBadge } from "@/components/governance/governance-badge";
import { QualityChip } from "@/components/governance/quality-chip";
import { ActorChip } from "@/components/actor-chip";
import { AuditEventList } from "@/components/audit-history";
import { useDataProductByPortAsset } from "@/lib/data-products";
import {
  DataProductBadgePill,
  DataProductHealthPill,
  OutputPortTypeBadge,
} from "@/components/data-products/data-product-badges";
import {
  OutputPortDefinitionCard,
  OutputPortInputsCard,
  OutputPortOverviewCard,
} from "@/components/data-products/output-port-cards";

// Monaco and the results grid: client-only, loaded when the Data tab opens.
const AssetDataTab = dynamic(
  () =>
    import("@/components/data-query/asset-data-tab").then(
      (m) => m.AssetDataTab,
    ),
  { ssr: false },
);

// The canvas measures the DOM: client-only, loaded when the tab opens.
const ExploreWorkspace = dynamic(
  () =>
    import("@/components/explore/explore-workspace").then(
      (m) => m.ExploreWorkspace,
    ),
  { ssr: false },
);

export default function AssetDetailPage() {
  const nsPath = useNsPath();
  const router = useRouter();
  const { t } = useTranslation();
  const assetId = useRouteId();

  const [assetDetails, setAssetDetails] = useState<AssetListItemDto | null>(
    null,
  );
  const [sourceMeta, setSourceMeta] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // SQL catalog for the Data tab (always rendered so users see why an asset
  // cannot be queried and can grant/request access or open SQL connections).
  const [queryCatalog, setQueryCatalog] = useState<QueryCatalog | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);

  const reloadCatalog = useCallback(() => {
    setCatalogLoading(true);
    fetchCatalog()
      .then((catalog) => setQueryCatalog(catalog))
      .catch(() => undefined)
      .finally(() => setCatalogLoading(false));
  }, []);

  useEffect(() => {
    reloadCatalog();
  }, [reloadCatalog]);
  const queryTable = assetId ? catalogTableFor(queryCatalog, assetId) : null;
  // Owners, description, lifecycle (docs/prd/GOV-governed-data-assets.md).
  const governance = useAssetGovernance(assetId);
  const columns = useAssetColumns(assetId);
  const quality = useAssetQuality(assetId);
  const [tab, setTab] = useState("overview");
  const usage = useAssetUsage(assetId, useCan("activity.view"));
  const owner = governance.data?.roles.find(
    (role: { role: string }) => role.role === "OWNER",
  );

  useEffect(() => {
    let isActive = true;

    const fetchAsset = async () => {
      if (!assetId) return;
      try {
        setLoading(true);
        setError(null);

        const assetResponse = await api.assets.assetsControllerGetAsset({
          id: assetId,
        });
        if (!isActive) return;
        setAssetDetails(assetResponse);

        if (assetResponse.sourceId) {
          try {
            const sourceResponse = await api.sources.sourcesControllerGetSource(
              {
                id: assetResponse.sourceId,
              },
            );
            if (!isActive) return;
            setSourceMeta({
              id: assetResponse.sourceId,
              name:
                sourceResponse.name?.trim() || t("assets.detail.unknownSource"),
            });
          } catch {
            if (!isActive) return;
            setSourceMeta({
              id: assetResponse.sourceId,
              name: t("assets.detail.unknownSource"),
            });
          }
        } else {
          setSourceMeta(null);
        }
      } catch (fetchError) {
        if (!isActive) return;
        setError(
          fetchError instanceof Error
            ? fetchError.message
            : "Failed to load asset details",
        );
        setAssetDetails(null);
        setSourceMeta(null);
      } finally {
        if (isActive) {
          setLoading(false);
        }
      }
    };

    fetchAsset();

    return () => {
      isActive = false;
    };
  }, [assetId]);

  // Backing asset of a Data Product Output Port (`sourceType === "DATA_PRODUCT"`).
  const isOutputPort = assetDetails?.sourceType === "DATA_PRODUCT";
  const outputPort = useDataProductByPortAsset(isOutputPort ? assetId : null);
  const canViewActivity = useCan("activity.view");

  const sourceId = sourceMeta?.id || assetDetails?.sourceId;
  const sourceLabel = sourceMeta?.name || t("assets.detail.unknownSource");
  const sourceType = assetDetails?.sourceType ?? "filesystem";

  const assetLabel =
    assetDetails?.name ||
    assetDetails?.externalUrl ||
    assetDetails?.id ||
    assetId;

  const lockedFilters = useMemo(() => {
    if (!assetDetails?.id) {
      return undefined;
    }

    return {
      assetId: [assetDetails.id],
      includeResolved: true,
    };
  }, [assetDetails?.id]);

  useEntityDocumentTitle(assetLabel !== assetId ? assetLabel : null);

  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Spinner size="lg" label={t("assets.detail.loading")} />
      </div>
    );
  }

  if (error || !assetDetails) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <DetailBackButton fallbackHref="/dashboard" />
          <div>
            <h1 className="font-serif text-3xl font-black uppercase tracking-[0.08em]">
              {t("assets.detail.notAvailable")}
            </h1>
            <p className="text-muted-foreground">
              {error || t("assets.detail.notFound")}
            </p>
          </div>
        </div>
        <EmptyState
          icon={ShieldAlert}
          title={t("assets.detail.couldntLoad")}
          description={t("assets.detail.tryAgain")}
          action={{
            label: t("assets.detail.backToDiscovery"),
            onClick: () => router.push(nsPath("/dashboard")),
          }}
          secondaryAction={{
            label: t("assets.detail.goBack"),
            onClick: () => router.back(),
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <DetailBackButton fallbackHref="/dashboard" />
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-serif text-3xl font-black uppercase tracking-[0.08em]">
                {t("assets.detail.title")}
              </h1>
              {isOutputPort ? (
                outputPort.product && outputPort.port && (
                  <>
                    <OutputPortTypeBadge portType={outputPort.port.portType} />
                    <DataProductBadgePill badge={outputPort.product.badge} />
                    <DataProductHealthPill
                      status={outputPort.port.runtimeStatus}
                    />
                  </>
                )
              ) : (
                <>
                  <AssetKindBadge kind={assetDetails.assetType} />
                  <Badge variant="outline">{assetDetails.sourceType}</Badge>
                </>
              )}
              {governance.data && (
                <GovernanceBadge status={governance.data.status} />
              )}
              {quality.data && quality.data.rules.length > 0 && (
                <button
                  type="button"
                  onClick={() => setTab("governance")}
                  className="rounded-[4px]"
                  data-testid="asset-quality-chip"
                >
                  <QualityChip
                    quality={{
                      rules: quality.data.rules.filter((rule) => rule.enabled)
                        .length,
                      failing: quality.data.failing,
                      score: quality.data.score ?? null,
                    }}
                  />
                </button>
              )}
              {owner && (
                <span
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground"
                  data-testid="asset-owner"
                >
                  {t("governance.role.OWNER")}
                  <ActorChip actorRef={owner.principal.ref} />
                </span>
              )}
            </div>
            <p className="text-muted-foreground">
              {assetLabel} • {sourceLabel}
            </p>
          </div>
        </div>
        {isOutputPort ? (
          <Button size="sm" asChild>
            <Link
              href={nsPath(
                outputPort.product
                  ? `/data-products/${outputPort.product.id}`
                  : "/data-products",
              )}
            >
              {outputPort.product
                ? t("dataProducts.portCard.openProduct")
                : t("dataProducts.storefront.title")}
            </Link>
          </Button>
        ) : (
          sourceId && (
            <Button size="sm" asChild>
              <Link href={nsPath(`/sources/${sourceId}`)}>
                {t("assets.detail.openSource")}
              </Link>
            </Button>
          )
        )}
      </div>

      {lockedFilters && (
        <Tabs
          key={isOutputPort ? "output-port" : "asset"}
          value={tab}
          onValueChange={setTab}
          urlParam="tab"
          className="space-y-4"
        >
          <TabsList>
            <TabsTrigger value="overview" data-testid="asset-overview-tab">
              {t("governance.overviewTab")}
            </TabsTrigger>
            {isOutputPort && (
              <TabsTrigger value="definition" data-testid="port-definition-tab">
                {t("dataProducts.definition.tab")}
              </TabsTrigger>
            )}
            <TabsTrigger value="governance" data-testid="asset-governance-tab">
              {t("governance.tab")}
            </TabsTrigger>
            {!isOutputPort && (
              <TabsTrigger value="findings">
                {t("correlation.findingsTab")}
              </TabsTrigger>
            )}
            <TabsTrigger
              value="connections"
              data-testid="asset-connections-tab"
            >
              {t("explore.assetTab")}
            </TabsTrigger>
            <TabsTrigger value="data" data-testid="asset-data-tab-trigger">
              {t("dataQuery.assetTab")}
            </TabsTrigger>
            {isOutputPort && canViewActivity && (
              <TabsTrigger value="activity" data-testid="port-activity-tab">
                {t("dataProducts.detail.activityTab")}
              </TabsTrigger>
            )}
          </TabsList>
          <TabsContent value="overview" className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-3">
              <div className="space-y-4 lg:col-span-2">
                {governance.data && (
                  <AssetGovernanceSummary
                    governance={governance.data}
                    quality={quality.data}
                    onOpen={() => setTab("governance")}
                  />
                )}
                {isOutputPort && outputPort.product && outputPort.port && (
                  <OutputPortOverviewCard
                    product={outputPort.product}
                    port={outputPort.port}
                  />
                )}
                {!isOutputPort && (
                <Card className="lg:col-span-2">
                  <CardHeader>
                    <CardTitle>{t("assets.detail.metadata")}</CardTitle>
                    <CardDescription>
                      {t("assets.detail.metadataDesc")}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center gap-3">
                      <SourceIcon source={sourceType} size="md" />
                      <div>
                        <div className="text-sm text-muted-foreground">
                          {t("common.source")}
                        </div>
                        {sourceId ? (
                          <Link
                            href={nsPath(`/sources/${sourceId}`)}
                            className="text-base font-semibold underline-offset-4 hover:underline"
                            title={sourceLabel}
                          >
                            {sourceLabel}
                          </Link>
                        ) : (
                          <div className="text-base font-semibold">
                            {sourceLabel}
                          </div>
                        )}
                      </div>
                    </div>
                    <Separator />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <div className="text-xs text-muted-foreground">
                          {t("assets.detail.assetName")}
                        </div>
                        <div className="text-sm font-semibold break-words">
                          {assetLabel}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-muted-foreground">
                          {t("assets.detail.assetType")}
                        </div>
                        <div className="text-sm font-semibold">
                          {formatAssetKind(assetDetails.assetType)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-muted-foreground">
                          {t("assets.detail.externalUrl")}
                        </div>
                        <div className="text-sm font-mono break-all">
                          {assetDetails.externalUrl || "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-muted-foreground">
                          {t("assets.detail.sourceProfile")}
                        </div>
                        {sourceId ? (
                          <Link
                            href={nsPath(`/sources/${sourceId}`)}
                            className="text-sm font-semibold underline-offset-4 hover:underline"
                          >
                            {t("assets.detail.openSourceDetails")}
                          </Link>
                        ) : (
                          <div className="text-sm font-semibold">
                            {t("assets.detail.unavailable")}
                          </div>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
                )}
              </div>
              <div className="space-y-4">
                {(usage.data || usage.loading) && (
                  <UsageCard usage={usage.data} loading={usage.loading} />
                )}
              </div>
            </div>
            {!isOutputPort &&
              assetDetails.metadata &&
              Object.keys(assetDetails.metadata).length > 0 && (
                <AssetMetadataCard metadata={assetDetails.metadata} />
              )}
          </TabsContent>
          {isOutputPort && (
            <TabsContent value="definition" className="space-y-4">
              {outputPort.product && outputPort.port ? (
                <OutputPortDefinitionCard
                  product={outputPort.product}
                  port={outputPort.port}
                />
              ) : (
                <Spinner />
              )}
            </TabsContent>
          )}
          <TabsContent value="governance" className="space-y-4">
            <AssetGovernanceView
              extraSteps={
                isOutputPort && outputPort.port
                  ? [
                      {
                        id: "inputs",
                        title: t("dataProducts.inputs.step"),
                        description: t("dataProducts.inputs.stepDesc"),
                        complete: !outputPort.port.inputs.some(
                          (i) => i.blocked,
                        ),
                        content: (
                          <OutputPortInputsCard
                            inputs={outputPort.port.inputs}
                          />
                        ),
                      },
                    ]
                  : []
              }
              governance={governance.data}
              loading={governance.loading}
              onChange={governance.setData}
              reload={() => void governance.reload()}
              columns={columns.data}
              onColumnsChange={columns.setData}
              quality={quality.data}
              onQualityChange={quality.setData}
              isTable={Boolean(queryTable)}
              reloadAll={() => {
                void governance.reload();
                void columns.reload();
                void quality.reload();
              }}
              sourceHref={sourceId ? nsPath(`/sources/${sourceId}`) : undefined}
            />
          </TabsContent>
          {isOutputPort && canViewActivity && (
            <TabsContent value="activity" className="space-y-4">
              <AuditEventList filter={{ resource: `output_port:${assetDetails.id}` }} />
            </TabsContent>
          )}
          <TabsContent value="findings" className="space-y-4">
            <Suspense>
              <FindingsTable lockedFilters={lockedFilters} />
            </Suspense>
            {/*
              An integrity check or a derived profile is its own asset that
              references the thing it is about, so this tab could read "No
              findings found" while a finding pointed straight at the asset
              (field report P12). Renders nothing when nothing points here.
            */}
            <ReferencingFindingsPanel assetId={assetDetails.id} />
          </TabsContent>
          {/*
            What this asset is connected to and why: lineage traced either
            way (column to column where the scan read it: tables are drawn
            with their columns), duplicates and shared values (fingerprints),
            the concepts it is about and what reads alike, on Explore's
            canvas. Its meaning and links by hand are in the canvas's Details
            for the asset; a column's lineage path, in Details for the column.
          */}
          <TabsContent value="connections" className="space-y-4">
            <ExploreWorkspace mode="asset" assetId={assetDetails.id} />
          </TabsContent>
          <TabsContent value="data" className="space-y-4">
            <AssetDataTab
              catalog={queryCatalog}
              catalogLoading={catalogLoading}
              table={queryTable}
              assetId={assetDetails.id}
              assetName={assetLabel}
              sourceId={sourceId}
              sourceType={assetDetails.sourceType}
              canGovernExposure={Boolean(governance.data?.canGovern)}
              onReloadCatalog={reloadCatalog}
              onOpenGovernance={() => setTab("governance")}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

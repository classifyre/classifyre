"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  Database,
  FileUp,
  GitBranch,
  LayoutGrid,
  List,
  Loader2,
  Package,
  Plus,
  TerminalSquare,
} from "lucide-react";
import { toast } from "sonner";
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  ToggleGroup,
  ToggleGroupItem,
  ToneBadge,
} from "@workspace/ui/components";
import { SearchAssetsFiltersDtoKindEnum } from "@workspace/api-client";
import { PageTitle } from "@/components/page-title";
import {
  PanelCard,
  microLabelClass,
  panelHeadingClass,
} from "@/components/panel-card";
import { SearchInput } from "@/components/search-input";
import {
  RailLegend,
  SegmentRail,
  type RailSegment,
} from "@/components/dashboard/segment-rail";
import {
  UsageChartCard,
  type UsageSort,
} from "@/components/dashboard/usage-chart-card";
import { useGovernanceUsage } from "@/lib/governance";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import {
  apiErrorMessage,
  createDataProduct,
  importDataProductOdps,
  sqlWord,
  useDataProductOptions,
  useDataProducts,
  type DataProductSummaryDto,
  type ImportOdpsResultDto,
} from "@/lib/data-products";
import {
  DataProductBadgePill,
  DataProductHealthPill,
  DataProductLifecycleBadge,
} from "./data-product-badges";

const USAGE_DAYS = 30;

export function DataProductStorefront() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const href = useNsPath();

  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [domain, setDomain] = useState<string>(
    () => searchParams.get("domain") ?? "ALL",
  );
  const [badge, setBadge] = useState<string>(
    () => searchParams.get("badge") ?? "ALL",
  );
  const [health, setHealth] = useState<string>(
    () => searchParams.get("health") ?? "ALL",
  );
  const [view, setView] = useState<"grid" | "table">("grid");
  const [usageSort, setUsageSort] = useState<UsageSort>("used");

  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const { data: products, loading, error, reload } = useDataProducts({
    domain: domain === "ALL" ? undefined : domain,
    badge: badge === "ALL" ? undefined : badge,
    health: health === "ALL" ? undefined : health,
    q: query.trim() || undefined,
  });
  const { data: allProducts, reload: reloadAll } = useDataProducts();
  const { data: options } = useDataProductOptions(true);

  const usage = useGovernanceUsage({
    scope: "all",
    days: USAGE_DAYS,
    sort: usageSort,
    kind: SearchAssetsFiltersDtoKindEnum.DataProduct,
  });

  const domains = useMemo(() => {
    const set = new Set<string>();
    for (const p of allProducts) {
      if (p.domain) set.add(p.domain);
    }
    for (const d of options?.domains ?? []) set.add(d);
    return [...set].sort();
  }, [allProducts, options?.domains]);

  const healthSegments = useMemo<RailSegment[]>(() => {
    const counts = { healthy: 0, degraded: 0, blocked: 0, unavailable: 0 };
    for (const p of allProducts) {
      if (p.healthStatus === "healthy") counts.healthy++;
      else if (p.healthStatus === "degraded") counts.degraded++;
      else if (p.healthStatus === "blocked") counts.blocked++;
      else counts.unavailable++;
    }
    return [
      {
        key: "healthy",
        label: t("dataProducts.health.healthy"),
        count: counts.healthy,
        className: "bg-accent text-accent-foreground",
      },
      {
        key: "degraded",
        label: t("dataProducts.health.degraded"),
        count: counts.degraded,
        className: "bg-amber-400 text-foreground",
      },
      {
        key: "blocked",
        label: t("dataProducts.health.blocked"),
        count: counts.blocked,
        className: "bg-destructive text-destructive-foreground",
      },
      {
        key: "unavailable",
        label: t("dataProducts.health.unavailable"),
        count: counts.unavailable,
        className: "bg-muted text-foreground",
      },
    ];
  }, [allProducts, t]);

  const certifiedCount = useMemo(
    () => allProducts.filter((p) => p.badge === "certified").length,
    [allProducts],
  );
  const promotedCount = useMemo(
    () => allProducts.filter((p) => p.badge === "promoted").length,
    [allProducts],
  );

  const canPublish = Boolean(options?.canPublish);

  return (
    <div className="space-y-6" data-testid="data-products-storefront">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle
          title={t("dataProducts.storefront.title")}
          description={t("dataProducts.storefront.subtitle")}
        />
        <div className="flex flex-wrap items-center gap-2">
          {canPublish && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setImportOpen(true)}
                data-testid="dp-import-odps-btn"
              >
                <FileUp className="mr-1.5 size-4" aria-hidden />
                {t("dataProducts.actions.importOdps")}
              </Button>
              <Button
                size="sm"
                onClick={() => setCreateOpen(true)}
                data-testid="dp-new-btn"
              >
                <Plus className="mr-1.5 size-4" aria-hidden />
                {t("dataProducts.actions.newProduct")}
              </Button>
            </>
          )}
          <Button variant="outline" size="sm" asChild>
            <Link href={href("/query")}>
              <TerminalSquare className="mr-1.5 size-4" aria-hidden />
              {t("dataProducts.actions.publishFromQuery")}
            </Link>
          </Button>
        </div>
      </div>

      {/* Storefront Insights Strip */}
      <div className="grid gap-4 xl:grid-cols-2">
        <PanelCard className="flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className={microLabelClass}>
                {t("dataProducts.storefront.portfolioKicker")}
              </p>
              <h2 className={panelHeadingClass}>
                {t("dataProducts.storefront.healthTitle")}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <ToneBadge tone="done">
                {certifiedCount} {t("dataProducts.badge.certified")}
              </ToneBadge>
              <ToneBadge tone="fresh">
                {promotedCount} {t("dataProducts.badge.promoted")}
              </ToneBadge>
            </div>
          </div>
          {allProducts.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t("dataProducts.storefront.noHealthYet")}
            </p>
          ) : (
            <div className="space-y-4">
              <SegmentRail
                segments={healthSegments}
                label={t("dataProducts.storefront.healthTitle")}
                testId="dp-health-rail"
              />
              <RailLegend
                segments={healthSegments}
                testIdPrefix="dp-health-legend"
                columns="grid-cols-2 sm:grid-cols-4"
              />
            </div>
          )}
        </PanelCard>

        <UsageChartCard
          part="trend"
          usage={usage.data}
          loading={usage.loading}
          days={USAGE_DAYS}
          sort={usageSort}
          onSortChange={setUsageSort}
        />
      </div>

      {/* Filters & View Switcher */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-[220px] flex-1">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={t("dataProducts.storefront.searchPlaceholder")}
          />
        </div>
        <Select value={domain} onValueChange={setDomain}>
          <SelectTrigger className="w-[170px]" data-testid="dp-filter-domain">
            <SelectValue placeholder={t("dataProducts.fields.domain")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">
              {t("dataProducts.filters.allDomains")}
            </SelectItem>
            {domains.map((d) => (
              <SelectItem key={d} value={d}>
                {d}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={badge} onValueChange={setBadge}>
          <SelectTrigger className="w-[160px]" data-testid="dp-filter-badge">
            <SelectValue placeholder={t("dataProducts.filters.badge")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">
              {t("dataProducts.filters.allBadges")}
            </SelectItem>
            <SelectItem value="certified">
              {t("dataProducts.badge.certified")}
            </SelectItem>
            <SelectItem value="promoted">
              {t("dataProducts.badge.promoted")}
            </SelectItem>
            <SelectItem value="none">
              {t("dataProducts.badge.none")}
            </SelectItem>
          </SelectContent>
        </Select>
        <Select value={health} onValueChange={setHealth}>
          <SelectTrigger className="w-[160px]" data-testid="dp-filter-health">
            <SelectValue placeholder={t("dataProducts.filters.health")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">
              {t("dataProducts.filters.allHealth")}
            </SelectItem>
            <SelectItem value="healthy">
              {t("dataProducts.health.healthy")}
            </SelectItem>
            <SelectItem value="degraded">
              {t("dataProducts.health.degraded")}
            </SelectItem>
            <SelectItem value="blocked">
              {t("dataProducts.health.blocked")}
            </SelectItem>
            <SelectItem value="unavailable">
              {t("dataProducts.health.unavailable")}
            </SelectItem>
          </SelectContent>
        </Select>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={view}
          onValueChange={(v) => v && setView(v as "grid" | "table")}
        >
          <ToggleGroupItem
            value="grid"
            aria-label={t("dataProducts.storefront.gridView")}
          >
            <LayoutGrid className="size-4" />
          </ToggleGroupItem>
          <ToggleGroupItem
            value="table"
            aria-label={t("dataProducts.storefront.tableView")}
          >
            <List className="size-4" />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-48 w-full rounded-[10px]" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <EmptyState
          icon={Package}
          title={t("dataProducts.storefront.emptyTitle")}
          description={t("dataProducts.storefront.emptyDescription")}
          action={
            canPublish
              ? {
                  label: t("dataProducts.actions.newProduct"),
                  onClick: () => setCreateOpen(true),
                  testId: "dp-empty-new-btn",
                }
              : undefined
          }
        />
      ) : view === "grid" ? (
        <div
          className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
          data-testid="dp-card-grid"
        >
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      ) : (
        <PanelCard className="p-0 sm:p-0">
          <Table data-testid="dp-table">
            <TableHeader>
              <TableRow>
                <TableHead>{t("dataProducts.fields.name")}</TableHead>
                <TableHead>{t("dataProducts.fields.domain")}</TableHead>
                <TableHead>{t("dataProducts.filters.badge")}</TableHead>
                <TableHead>{t("dataProducts.filters.health")}</TableHead>
                <TableHead>{t("dataProducts.fields.ports")}</TableHead>
                <TableHead>{t("dataProducts.fields.owner")}</TableHead>
                <TableHead>{t("dataProducts.fields.version")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <Link
                      href={href(`/data-products/${p.id}`)}
                      className="font-semibold underline-offset-4 hover:underline"
                    >
                      {p.name}
                    </Link>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      products.{p.slug}
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{p.domain}</TableCell>
                  <TableCell>
                    <DataProductBadgePill badge={p.badge} />
                  </TableCell>
                  <TableCell>
                    <DataProductHealthPill status={p.healthStatus} />
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {p.outputPortCount} out · {p.inputPortCount} in
                  </TableCell>
                  <TableCell className="text-xs">{p.owner.name}</TableCell>
                  <TableCell className="font-mono text-xs">
                    v{p.currentVersion}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </PanelCard>
      )}

      <CreateShellProductDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        domains={domains}
        groups={options?.groups ?? []}
        onCreated={(created) => {
          reload();
          reloadAll();
          router.push(href(`/data-products/${created.id}`));
        }}
      />

      <ImportOdpsDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        groups={options?.groups ?? []}
        onImported={(productId) => {
          reload();
          reloadAll();
          router.push(href(`/data-products/${productId}`));
        }}
      />
    </div>
  );
}

function ProductCard({ product }: { product: DataProductSummaryDto }) {
  const { t } = useTranslation();
  const href = useNsPath();

  return (
    <PanelCard
      className="flex flex-col justify-between gap-4 transition-colors hover:border-foreground"
      data-testid={`dp-card-${product.slug}`}
    >
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={microLabelClass}>{product.domain}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <DataProductBadgePill badge={product.badge} />
            <DataProductHealthPill status={product.healthStatus} />
          </div>
        </div>

        <div>
          <Link
            href={href(`/data-products/${product.id}`)}
            className="font-serif text-lg font-black uppercase tracking-[0.04em] underline-offset-4 hover:underline"
          >
            {product.name}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
              products.{product.slug}
            </code>
            <span className="font-mono text-[11px] text-muted-foreground">
              v{product.currentVersion}
            </span>
            <DataProductLifecycleBadge status={product.lifecycleStatus} />
          </div>
        </div>

        {product.description && (
          <p className="line-clamp-2 text-xs text-muted-foreground">
            {product.description}
          </p>
        )}
      </div>

      <div className="space-y-3 border-t border-border pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1 font-mono">
            <Database className="size-3.5" aria-hidden />
            {t("dataProducts.card.portsCount", {
              count: product.outputPortCount,
            })}
          </span>
          <span className="flex items-center gap-1 font-mono">
            <GitBranch className="size-3.5" aria-hidden />
            {t("dataProducts.card.inputsCount", {
              count: product.inputPortCount,
            })}
          </span>
          <span className="truncate">{product.owner.name}</span>
        </div>

        <div className="flex items-center justify-between gap-2">
          {product.sqlGatewayOpen ? (
            <ToneBadge tone="active">SQL Gateway</ToneBadge>
          ) : (
            <span />
          )}
          <Button variant="outline" size="sm" asChild>
            <Link href={href(`/data-products/${product.id}`)}>
              {t("dataProducts.actions.open")}
              <ArrowUpRight className="ml-1 size-3.5" aria-hidden />
            </Link>
          </Button>
        </div>
      </div>
    </PanelCard>
  );
}

function CreateShellProductDialog({
  open,
  onOpenChange,
  domains,
  groups,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  domains: string[];
  groups: { id: string; name: string }[];
  onCreated: (product: { id: string }) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [domain, setDomain] = useState("");
  const [description, setDescription] = useState("");
  const [intendedAudience, setIntendedAudience] = useState("");
  const [owningGroupId, setOwningGroupId] = useState(groups[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveGroupId = owningGroupId || groups[0]?.id || "";
  const ready = Boolean(name.trim() && domain.trim() && effectiveGroupId);

  const handleSubmit = async () => {
    if (!ready) return;
    setSaving(true);
    setError(null);
    try {
      const created = await createDataProduct({
        name: name.trim(),
        slug: sqlWord(slug || name) || undefined,
        domain: domain.trim(),
        description: description.trim() || undefined,
        intendedAudience: intendedAudience.trim() || undefined,
        owningGroupId: effectiveGroupId,
      });
      toast.success(
        t("dataProducts.publish.createdToast", { name: created.name }),
      );
      setName("");
      setSlug("");
      setSlugTouched(false);
      setDomain("");
      setDescription("");
      setIntendedAudience("");
      onOpenChange(false);
      onCreated(created);
    } catch (err) {
      setError(await apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="create-dp-dialog">
        <DialogHeader>
          <DialogTitle>{t("dataProducts.actions.newProduct")}</DialogTitle>
          <DialogDescription>
            {t("dataProducts.storefront.createDesc")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="new-dp-name">
                {t("dataProducts.fields.name")} *
              </Label>
              <Input
                id="new-dp-name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!slugTouched) setSlug(sqlWord(e.target.value));
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-dp-slug">
                {t("dataProducts.fields.slug")}
              </Label>
              <Input
                id="new-dp-slug"
                className="font-mono"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(sqlWord(e.target.value));
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="new-dp-domain">
                {t("dataProducts.fields.domain")} *
              </Label>
              <Input
                id="new-dp-domain"
                list="storefront-domains-list"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
              />
              <datalist id="storefront-domains-list">
                {domains.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1">
              <Label>{t("dataProducts.fields.owningGroup")} *</Label>
              <Select
                value={effectiveGroupId}
                onValueChange={setOwningGroupId}
              >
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
          </div>

          <div className="space-y-1">
            <Label htmlFor="new-dp-desc">
              {t("dataProducts.fields.description")}
            </Label>
            <Textarea
              id="new-dp-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="new-dp-audience">
              {t("dataProducts.fields.intendedAudience")}
            </Label>
            <Input
              id="new-dp-audience"
              value={intendedAudience}
              onChange={(e) => setIntendedAudience(e.target.value)}
            />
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
            disabled={!ready || saving}
            onClick={() => void handleSubmit()}
          >
            {saving && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            {t("dataProducts.actions.create")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ImportOdpsDialog({
  open,
  onOpenChange,
  groups,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: { id: string; name: string }[];
  onImported: (productId: string) => void;
}) {
  const { t } = useTranslation();
  const [yaml, setYaml] = useState("");
  const [owningGroupId, setOwningGroupId] = useState(groups[0]?.id ?? "");
  const [result, setResult] = useState<ImportOdpsResultDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveGroupId = owningGroupId || groups[0]?.id || "";

  const runImport = async (dryRun: boolean) => {
    if (!yaml.trim() || !effectiveGroupId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await importDataProductOdps({
        yaml,
        owningGroupId: effectiveGroupId,
        dryRun,
      });
      setResult(res);
      if (!dryRun && res.product) {
        toast.success(t("dataProducts.odps.importedToast", { name: res.name }));
        onOpenChange(false);
        onImported(res.product.id);
      }
    } catch (err) {
      setError(await apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl" data-testid="import-odps-dialog">
        <DialogHeader>
          <DialogTitle>{t("dataProducts.odps.importTitle")}</DialogTitle>
          <DialogDescription>
            {t("dataProducts.odps.importDesc")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>{t("dataProducts.fields.owningGroup")} *</Label>
            <Select value={effectiveGroupId} onValueChange={setOwningGroupId}>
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
            <Label htmlFor="odps-yaml-input">ODPS v1.0 YAML</Label>
            <Textarea
              id="odps-yaml-input"
              rows={10}
              className="font-mono text-xs"
              value={yaml}
              onChange={(e) => {
                setYaml(e.target.value);
                setResult(null);
              }}
              placeholder={"apiVersion: v1.0.0\nkind: DataProduct\n..."}
            />
          </div>

          {result && (
            <div className="space-y-2 rounded-[6px] border-2 border-border p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">
                  {result.name} ({result.domain}) · {result.portCount} ports
                </span>
                <ToneBadge tone={result.valid ? "done" : "error"}>
                  {result.valid ? "Valid" : "Invalid"}
                </ToneBadge>
              </div>
              {result.problems.length > 0 && (
                <ul className="list-disc pl-4 text-destructive">
                  {result.problems.map((p, idx) => (
                    <li key={idx}>{p}</li>
                  ))}
                </ul>
              )}
              {result.warnings.length > 0 && (
                <ul className="list-disc pl-4 text-amber-700 dark:text-amber-300">
                  {result.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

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
            variant="outline"
            disabled={busy || !yaml.trim() || !effectiveGroupId}
            onClick={() => void runImport(true)}
          >
            {t("dataProducts.odps.validateDryRun")}
          </Button>
          <Button
            disabled={busy || !yaml.trim() || !effectiveGroupId}
            onClick={() => void runImport(false)}
          >
            {busy && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            {t("dataProducts.odps.importApply")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { TickedText } from "@/components/ticked-text";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Database,
  FileUp,
  GitBranch,
  LayoutGrid,
  List,
  Loader2,
  Package,
  Plug,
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
  Label,
  MultiSelect,
  MultiSelectContent,
  MultiSelectItem,
  MultiSelectTrigger,
  MultiSelectValue,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Textarea,
  ToggleGroup,
  ToggleGroupItem,
  ToneBadge,
} from "@workspace/ui/components";
import { DataTableFooter } from "@/components/data-table-footer";
import { DataTableUpdating } from "@/components/data-table-parts";
import { PanelCard, microLabelClass } from "@/components/panel-card";
import { SearchInput } from "@/components/search-input";
import { useSignedIn } from "@/hooks/use-tenant";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import { useUrlParams } from "@/lib/url-filters";
import {
  apiErrorMessage,
  importDataProductOdps,
  isServedProduct,
  useDataProductOptions,
  useDataProducts,
  type DataProductSummaryDto,
  type ImportOdpsResultDto,
} from "@/lib/data-products";
import {
  asProductSort,
  asSortOrder,
  defaultSortOrder,
  PRODUCT_SORTS,
  sortDataProducts,
  type ProductSort,
} from "@/lib/sort-data-products";
import type { TranslationKey } from "@/i18n";
import {
  DataProductBadgePill,
  DataProductBuildKindBadge,
  DataProductSunsetPill,
  DataProductHealthPill,
  DataProductLifecycleBadge,
} from "./data-product-badges";
import {
  DataProductsSummary,
  NEEDS_ATTENTION,
  productTotals,
} from "./data-products-summary";
import {
  DataProductsTable,
  DataProductsTableSkeleton,
  ProductUsage,
} from "./data-products-table";
import { PageHeading } from "@/components/page-title";

const ALL = "ALL";
const PAGE_SIZE_OPTIONS = [24, 48, 96] as const;
type View = "list" | "grid";

/** A column's name, for a sort the menu does not offer (set from the list). */
const COLUMN_SORT_LABEL: Partial<Record<ProductSort, TranslationKey>> = {
  updated: "dataProducts.list.updated",
  domain: "dataProducts.list.domains",
  owner: "dataProducts.list.owner",
  health: "dataProducts.list.status",
  version: "dataProducts.list.version",
  ports: "dataProducts.list.ports",
  built: "dataProducts.list.built",
};

/** Health and badge are matched here: the strip counts without them. */
function matches(
  product: DataProductSummaryDto,
  { badge, health }: { badge: string; health: string },
) {
  if (badge !== ALL && product.badge !== badge) return false;
  if (health !== ALL && !health.split(",").includes(product.healthStatus)) {
    return false;
  }
  return true;
}

/**
 * `/data-products`: every product the person can see, as a list (the
 * default) or as cards, with the numbers that matter over it. Search,
 * filters, the view and the order are kept in the URL, so a link (the
 * dashboard's, someone's bookmark) opens the same list.
 */
export function DataProductStorefront() {
  const { t } = useTranslation();
  const router = useRouter();
  const signedIn = useSignedIn();
  const { searchParams, setParams } = useUrlParams();
  const href = useNsPath();

  const [searchInput, setSearchInput] = useState(
    () => searchParams.get("q") ?? "",
  );
  const [query, setQuery] = useState(searchInput);
  const [domains, setDomains] = useState<string[]>(
    () => searchParams.get("domain")?.split(",").filter(Boolean) ?? [],
  );
  const [badge, setBadge] = useState<string>(
    () => searchParams.get("badge") ?? ALL,
  );
  const [health, setHealth] = useState<string>(
    () => searchParams.get("health") ?? ALL,
  );
  const [lifecycle, setLifecycle] = useState<string>(
    () => searchParams.get("lifecycle") ?? ALL,
  );
  const [built, setBuilt] = useState<string>(
    () => searchParams.get("built") ?? ALL,
  );
  const [mine, setMine] = useState(() => searchParams.get("mine") === "true");
  const [view, setView] = useState<View>(() =>
    searchParams.get("view") === "grid" ? "grid" : "list",
  );
  const [sort, setSortKey] = useState<ProductSort>(() =>
    asProductSort(searchParams.get("sort")),
  );
  const [order, setOrder] = useState(() =>
    asSortOrder(
      searchParams.get("order"),
      asProductSort(searchParams.get("sort")),
    ),
  );
  const [pageSize, setPageSize] = useState(String(PAGE_SIZE_OPTIONS[0]));
  const [page, setPage] = useState(1);

  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(searchInput), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // ── Kept in the URL ───────────────────────────────────────────────────────
  const urlSynced = useRef(false);
  useEffect(() => {
    if (!urlSynced.current) {
      urlSynced.current = true;
      return;
    }
    setParams({
      q: query.trim() || null,
      domain: domains.length ? domains.join(",") : null,
      badge: badge !== ALL ? badge : null,
      health: health !== ALL ? health : null,
      lifecycle: lifecycle !== ALL ? lifecycle : null,
      built: built !== ALL ? built : null,
      mine: mine ? "true" : null,
      view: view === "grid" ? "grid" : null,
      sort: sort !== "used" ? sort : null,
      order: order !== defaultSortOrder(sort) ? order : null,
    });
  }, [
    query,
    domains,
    badge,
    health,
    lifecycle,
    built,
    mine,
    view,
    sort,
    order,
    setParams,
  ]);

  // A new question starts on its first page.
  useEffect(() => {
    setPage(1);
  }, [
    query,
    domains,
    badge,
    health,
    lifecycle,
    built,
    mine,
    sort,
    order,
    pageSize,
  ]);

  const {
    data: products,
    loading,
    error,
    reload,
  } = useDataProducts({
    domain: domains.length ? domains.join(",") : undefined,
    lifecycle: lifecycle === ALL ? undefined : lifecycle,
    q: query.trim() || undefined,
    mine,
  });
  const { data: options } = useDataProductOptions(true);
  // The first answer shows skeletons; later ones keep the rows under a veil.
  const [loadedOnce, setLoadedOnce] = useState(false);
  useEffect(() => {
    if (!loading) setLoadedOnce(true);
  }, [loading]);
  const initialLoading = loading && !loadedOnce;

  const canPublish = Boolean(options?.canPublish);
  const canStart = canPublish || Boolean(options?.canPropose);
  const newHref = href("/data-products/new");

  const base = useMemo(
    () =>
      built === ALL ? products : products.filter((p) => p.buildKind === built),
    [products, built],
  );
  const totals = useMemo(() => productTotals(base), [base]);
  const sorted = useMemo(
    () =>
      sortDataProducts(
        base.filter((p) => matches(p, { badge, health })),
        sort,
        order,
      ),
    [base, badge, health, sort, order],
  );

  const resolvedPageSize = Number(pageSize);
  const totalPages = Math.max(1, Math.ceil(sorted.length / resolvedPageSize));
  const clampedPage = Math.min(page, totalPages);
  const pageRows = sorted.slice(
    (clampedPage - 1) * resolvedPageSize,
    clampedPage * resolvedPageSize,
  );
  const filtered =
    query.trim() !== "" ||
    domains.length > 0 ||
    badge !== ALL ||
    health !== ALL ||
    lifecycle !== ALL ||
    built !== ALL ||
    mine;

  const chooseSort = (next: ProductSort) => {
    if (next === sort) {
      setOrder((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(next);
      setOrder(defaultSortOrder(next));
    }
  };

  const triggerClass = "h-9 rounded-[4px] border-2 border-border";
  const columnSortLabel = COLUMN_SORT_LABEL[sort];

  return (
    <div className="space-y-5" data-testid="data-products-storefront">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-3">
            <Package className="size-7 shrink-0" aria-hidden />
            <PageHeading>{t("dataProducts.storefront.title")}</PageHeading>
          </div>
          <p className="max-w-3xl text-sm text-muted-foreground">
            {t("dataProducts.storefront.subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {signedIn && (
            <Button
              variant="outline"
              size="sm"
              className="rounded-[4px] border-2"
              asChild
            >
              <Link href={href("/query")}>
                <TerminalSquare className="mr-1.5 size-4" aria-hidden />
                {t("dataProducts.actions.publishFromQuery")}
              </Link>
            </Button>
          )}
          {canPublish && (
            <Button
              variant="outline"
              size="sm"
              className="rounded-[4px] border-2"
              onClick={() => setImportOpen(true)}
              data-testid="dp-import-odps-btn"
            >
              <FileUp className="mr-1.5 size-4" aria-hidden />
              {t("dataProducts.actions.importOdps")}
            </Button>
          )}
          {canStart && (
            <Button
              size="sm"
              className="rounded-[4px]"
              asChild
              data-testid="dp-new-btn"
            >
              <Link href={newHref}>
                <Plus className="mr-1.5 size-4" aria-hidden />
                {t(
                  canPublish
                    ? "dataProducts.actions.newProduct"
                    : "dataProducts.proposal.proposeProduct",
                )}
              </Link>
            </Button>
          )}
        </div>
      </div>

      <DataProductsSummary
        totals={initialLoading ? null : totals}
        loading={initialLoading}
        health={health}
        badge={badge}
        onHealthChange={setHealth}
        onBadgeChange={setBadge}
      />

      {/* ── Filter bar ── */}
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={searchInput}
          onChange={setSearchInput}
          placeholder={t("dataProducts.storefront.searchPlaceholder")}
          className="min-w-[240px] flex-[1.6]"
        />
        <MultiSelect values={domains} onValuesChange={setDomains}>
          <MultiSelectTrigger
            className={`${triggerClass} w-[190px]`}
            data-testid="dp-filter-domain"
          >
            <MultiSelectValue
              placeholder={t("dataProducts.filters.allDomains")}
            />
          </MultiSelectTrigger>
          <MultiSelectContent
            search={{
              placeholder: t("dataProducts.domains.search"),
              emptyMessage: t("dataProducts.domains.empty"),
            }}
          >
            {(options?.domains ?? []).map((d) => (
              <MultiSelectItem key={d.id} value={d.key} keywords={[d.term]}>
                {d.term}
              </MultiSelectItem>
            ))}
          </MultiSelectContent>
        </MultiSelect>
        <Select value={health} onValueChange={setHealth}>
          <SelectTrigger
            className={`${triggerClass} w-[160px]`}
            data-testid="dp-filter-health"
          >
            <SelectValue placeholder={t("dataProducts.filters.health")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>
              {t("dataProducts.filters.allHealth")}
            </SelectItem>
            <SelectItem value="healthy">
              {t("dataProducts.health.healthy")}
            </SelectItem>
            <SelectItem value={NEEDS_ATTENTION}>
              {t("dataProducts.filters.needsAttention")}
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
        <Select value={badge} onValueChange={setBadge}>
          <SelectTrigger
            className={`${triggerClass} w-[148px]`}
            data-testid="dp-filter-badge"
          >
            <SelectValue placeholder={t("dataProducts.filters.badge")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>
              {t("dataProducts.filters.allBadges")}
            </SelectItem>
            <SelectItem value="certified">
              {t("dataProducts.badge.certified")}
            </SelectItem>
            <SelectItem value="promoted">
              {t("dataProducts.badge.promoted")}
            </SelectItem>
            <SelectItem value="none">{t("dataProducts.badge.none")}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={lifecycle} onValueChange={setLifecycle}>
          <SelectTrigger
            className={`${triggerClass} w-[148px]`}
            data-testid="dp-filter-lifecycle"
          >
            <SelectValue placeholder={t("dataProducts.filters.lifecycle")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>
              {t("dataProducts.filters.allLifecycles")}
            </SelectItem>
            {(
              ["proposed", "draft", "active", "deprecated", "retired"] as const
            ).map((status) => (
              <SelectItem key={status} value={status}>
                {t(`dataProducts.lifecycle.${status}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={built} onValueChange={setBuilt}>
          <SelectTrigger
            className={`${triggerClass} w-[160px]`}
            data-testid="dp-filter-built"
          >
            <SelectValue placeholder={t("dataProducts.list.built")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>
              {t("dataProducts.filters.allBuilt")}
            </SelectItem>
            <SelectItem value="live_sql">
              {t("dataProducts.external.kindLive")}
            </SelectItem>
            <SelectItem value="workflow">
              {t("dataProducts.external.kindWorkflow")}
            </SelectItem>
            <SelectItem value="external">
              {t("dataProducts.external.kindExternal")}
            </SelectItem>
          </SelectContent>
        </Select>
        {signedIn && (
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            className="h-9"
            value={mine ? "mine" : "all"}
            onValueChange={(v) => v && setMine(v === "mine")}
            data-testid="dp-filter-mine"
          >
            <ToggleGroupItem value="all" className="h-9 px-3">
              {t("dataProducts.filters.everyone")}
            </ToggleGroupItem>
            <ToggleGroupItem value="mine" className="h-9 px-3">
              {t("dataProducts.filters.mine")}
            </ToggleGroupItem>
          </ToggleGroup>
        )}

        <div className="ml-auto flex items-center gap-2">
          {view === "grid" && (
            <Select
              value={sort}
              onValueChange={(next) => {
                const key = asProductSort(next);
                setSortKey(key);
                setOrder(defaultSortOrder(key));
              }}
            >
              <SelectTrigger
                className={`${triggerClass} w-[150px]`}
                aria-label={t("dataProducts.sort.label")}
                data-testid="dp-sort"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRODUCT_SORTS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {t(`dataProducts.sort.${option}`)}
                  </SelectItem>
                ))}
                {columnSortLabel && (
                  <SelectItem value={sort}>{t(columnSortLabel)}</SelectItem>
                )}
              </SelectContent>
            </Select>
          )}
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={view}
            onValueChange={(v) => v && setView(v as View)}
            data-testid="dp-view"
          >
            <ToggleGroupItem
              value="list"
              className="h-9 px-2.5"
              aria-label={t("dataProducts.storefront.tableView")}
              data-testid="dp-view-list"
            >
              <List className="size-4" />
            </ToggleGroupItem>
            <ToggleGroupItem
              value="grid"
              className="h-9 px-2.5"
              aria-label={t("dataProducts.storefront.gridView")}
              data-testid="dp-view-grid"
            >
              <LayoutGrid className="size-4" />
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="relative min-h-[240px]">
        {initialLoading ? (
          view === "list" ? (
            <DataProductsTableSkeleton />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <Skeleton key={idx} className="h-56 w-full rounded-[6px]" />
              ))}
            </div>
          )
        ) : error ? null : sorted.length === 0 ? (
          filtered ? (
            <EmptyState
              icon={Package}
              title={t("dataProducts.storefront.noMatchTitle")}
              description={t("dataProducts.storefront.noMatchDescription")}
            />
          ) : (
            <EmptyState
              icon={Package}
              title={t("dataProducts.storefront.emptyTitle")}
              description={t("dataProducts.storefront.emptyDescription")}
              action={
                canStart
                  ? {
                      label: t("dataProducts.actions.newProduct"),
                      onClick: () => router.push(newHref),
                      testId: "dp-empty-new-btn",
                    }
                  : undefined
              }
            />
          )
        ) : view === "grid" ? (
          <div
            className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
            data-testid="dp-card-grid"
          >
            {pageRows.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        ) : (
          <DataProductsTable
            products={pageRows}
            sort={sort}
            order={order}
            onSort={chooseSort}
          />
        )}
        {loading && !initialLoading && sorted.length > 0 ? (
          <DataTableUpdating label={t("dataProducts.storefront.updating")} />
        ) : null}
      </div>

      {!initialLoading && (
        <DataTableFooter
          page={clampedPage}
          totalPages={totalPages}
          total={sorted.length}
          pageSize={pageSize}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          totalLabel={t("dataProducts.storefront.count", {
            count: sorted.length.toLocaleString(),
          })}
          emptyLabel={t("dataProducts.storefront.count", { count: 0 })}
        />
      )}

      <ImportOdpsDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        groups={options?.groups ?? []}
        onImported={(productId) => {
          reload();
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
      className="relative flex flex-col gap-4 transition-colors focus-within:border-foreground hover:border-foreground"
      data-testid={`dp-card-${product.slug}`}
    >
      <div className="flex-1 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={microLabelClass}>
            {product.domains.map((d) => d.term).join(", ")}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <DataProductBuildKindBadge buildKind={product.buildKind} />
            <DataProductBadgePill
              badge={product.badge}
              certification={product.certification}
            />
            {isServedProduct(product) && (
              <DataProductHealthPill status={product.healthStatus} />
            )}
            {product.sunset ? (
              <DataProductSunsetPill sunset={product.sunset} />
            ) : (
              product.lifecycleStatus !== "active" && (
                <DataProductLifecycleBadge status={product.lifecycleStatus} />
              )
            )}
          </div>
        </div>

        <div>
          {/* The whole card opens the product. */}
          <Link
            href={href(`/data-products/${product.id}`)}
            className="font-serif text-lg font-black uppercase tracking-[0.04em] underline-offset-4 outline-none after:absolute after:inset-0 hover:underline focus-visible:underline"
          >
            {product.name}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
            <code className="break-all">products.{product.slug}</code>
            <span>v{product.currentVersion}</span>
          </div>
        </div>

        {product.description && (
          <p className="line-clamp-2 text-sm text-muted-foreground">
            {product.description}
          </p>
        )}
      </div>

      <div className="border-t border-border pt-3">
        <ProductUsage product={product} />
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <GitBranch className="size-3.5" aria-hidden />
          {t("dataProducts.card.inputsCount", {
            count: product.inputPortCount,
          })}
        </span>
        <span className="flex items-center gap-1">
          <Database className="size-3.5" aria-hidden />
          {t("dataProducts.card.portsCount", {
            count: product.outputPortCount,
          })}
        </span>
        {product.sqlGatewayOpen && (
          <span className="flex items-center gap-1">
            <Plug className="size-3.5" aria-hidden />
            {t("dataProducts.card.gatewayOpen")}
          </span>
        )}
        <span className="ml-auto truncate">{product.owner.name}</span>
      </div>
    </PanelCard>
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
      <DialogContent className="sm:max-w-2xl" data-testid="import-odps-dialog">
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
            <Label htmlFor="odps-yaml-input">ODPS YAML</Label>
            <Textarea
              id="odps-yaml-input"
              rows={10}
              className="font-mono text-xs"
              value={yaml}
              onChange={(e) => {
                setYaml(e.target.value);
                setResult(null);
              }}
              placeholder={"apiVersion: v1.1.0\nkind: DataProduct\n..."}
            />
          </div>

          {result && (
            <div className="space-y-2 rounded-[6px] border-2 border-border p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">
                  {result.name} ({result.domains.join(", ")}) ·{" "}
                  {result.portCount} ports
                </span>
                <ToneBadge tone={result.valid ? "done" : "error"}>
                  {result.valid ? "Valid" : "Invalid"}
                </ToneBadge>
              </div>
              {result.problems.length > 0 && (
                <ul className="list-disc pl-4 text-destructive">
                  {result.problems.map((p, idx) => (
                    <li key={idx}>
                      <TickedText text={p} />
                    </li>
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

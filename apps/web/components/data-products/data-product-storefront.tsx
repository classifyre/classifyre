"use client";

import { TickedText } from "@/components/ticked-text";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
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
import { PageTitle } from "@/components/page-title";
import { PanelCard, microLabelClass } from "@/components/panel-card";
import { DayBars } from "@/components/governance/day-bars";
import { SearchInput } from "@/components/search-input";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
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
  PRODUCT_SORTS,
  sortDataProducts,
  type ProductSort,
} from "@/lib/sort-data-products";
import {
  DataProductBadgePill,
  DataProductBuildKindBadge,
  DataProductSunsetPill,
  DataProductHealthPill,
  DataProductLifecycleBadge,
} from "./data-product-badges";

/** The dashboard counts and links to these together. */
const NEEDS_ATTENTION = "degraded,blocked,unavailable";

export function DataProductStorefront() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const href = useNsPath();

  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [domains, setDomains] = useState<string[]>(
    () => searchParams.get("domain")?.split(",").filter(Boolean) ?? [],
  );
  const [badge, setBadge] = useState<string>(
    () => searchParams.get("badge") ?? "ALL",
  );
  const [health, setHealth] = useState<string>(
    () => searchParams.get("health") ?? "ALL",
  );
  const [lifecycle, setLifecycle] = useState<string>(
    () => searchParams.get("lifecycle") ?? "ALL",
  );
  const [mine, setMine] = useState(() => searchParams.get("mine") === "true");
  const [view, setView] = useState<"grid" | "table">("grid");
  const [sort, setSort] = useState<ProductSort>(() =>
    asProductSort(searchParams.get("sort")),
  );

  const [importOpen, setImportOpen] = useState(false);

  const { data: products, loading, error, reload } = useDataProducts({
    domain: domains.length ? domains.join(",") : undefined,
    badge: badge === "ALL" ? undefined : badge,
    health: health === "ALL" ? undefined : health,
    lifecycle: lifecycle === "ALL" ? undefined : lifecycle,
    q: query.trim() || undefined,
    mine,
  });
  const { data: options } = useDataProductOptions(true);

  const canPublish = Boolean(options?.canPublish);
  const canStart = canPublish || Boolean(options?.canPropose);
  const newHref = href("/data-products/new");
  const sorted = useMemo(
    () => sortDataProducts(products, sort),
    [products, sort],
  );

  return (
    <div className="space-y-6" data-testid="data-products-storefront">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle
          title={t("dataProducts.storefront.title")}
          description={t("dataProducts.storefront.subtitle")}
        />
        <div className="flex flex-wrap items-center gap-2">
          {canPublish && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setImportOpen(true)}
              data-testid="dp-import-odps-btn"
            >
              <FileUp className="mr-1.5 size-4" aria-hidden />
              {t("dataProducts.actions.importOdps")}
            </Button>
          )}
          {canStart && (
            <Button size="sm" asChild data-testid="dp-new-btn">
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
          <Button variant="outline" size="sm" asChild>
            <Link href={href("/query")}>
              <TerminalSquare className="mr-1.5 size-4" aria-hidden />
              {t("dataProducts.actions.publishFromQuery")}
            </Link>
          </Button>
        </div>
      </div>

      {/* Filters & View Switcher */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-[200px] flex-1">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={t("dataProducts.storefront.searchPlaceholder")}
          />
        </div>
        <MultiSelect values={domains} onValuesChange={setDomains}>
          <MultiSelectTrigger
            className="w-[190px]"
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
        <Select value={badge} onValueChange={setBadge}>
          <SelectTrigger className="w-[148px]" data-testid="dp-filter-badge">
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
          <SelectTrigger className="w-[148px]" data-testid="dp-filter-health">
            <SelectValue placeholder={t("dataProducts.filters.health")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">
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
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={mine ? "mine" : "all"}
          onValueChange={(v) => v && setMine(v === "mine")}
          data-testid="dp-filter-mine"
        >
          <ToggleGroupItem value="all" className="px-3">
            {t("dataProducts.filters.everyone")}
          </ToggleGroupItem>
          <ToggleGroupItem value="mine" className="px-3">
            {t("dataProducts.filters.mine")}
          </ToggleGroupItem>
        </ToggleGroup>
        <Select value={lifecycle} onValueChange={setLifecycle}>
          <SelectTrigger className="w-[148px]" data-testid="dp-filter-lifecycle">
            <SelectValue placeholder={t("dataProducts.filters.lifecycle")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">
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
        <Select
          value={sort}
          onValueChange={(next) => setSort(asProductSort(next))}
        >
          <SelectTrigger
            className="w-[148px]"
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
            <Skeleton key={idx} className="h-56 w-full rounded-[4px]" />
          ))}
        </div>
      ) : products.length === 0 ? (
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
      ) : view === "grid" ? (
        <div
          className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
          data-testid="dp-card-grid"
        >
          {sorted.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      ) : (
        <PanelCard className="p-0 sm:p-0">
          <Table data-testid="dp-table">
            <TableHeader>
              <TableRow>
                <TableHead>{t("dataProducts.fields.name")}</TableHead>
                <TableHead>{t("dataProducts.usage.column")}</TableHead>
                <TableHead>{t("dataProducts.fields.domains")}</TableHead>
                <TableHead>{t("dataProducts.filters.badge")}</TableHead>
                <TableHead>{t("dataProducts.filters.health")}</TableHead>
                <TableHead>{t("dataProducts.fields.ports")}</TableHead>
                <TableHead>{t("dataProducts.fields.owner")}</TableHead>
                <TableHead>{t("dataProducts.fields.version")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((p) => (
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
                  <TableCell className="min-w-44">
                    <ProductUsage product={p} />
                  </TableCell>
                  <TableCell className="text-xs">
                    {p.domains.map((d) => d.term).join(", ")}
                  </TableCell>
                  <TableCell>
                    <DataProductBadgePill
                      badge={p.badge}
                      certification={p.certification}
                    />
                    <DataProductSunsetPill sunset={p.sunset} />
                  </TableCell>
                  <TableCell>
                    {isServedProduct(p) && (
                      <DataProductHealthPill status={p.healthStatus} />
                    )}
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

/** Who reads it: the count, the people, and the shape of the last 30 days. */
function ProductUsage({ product }: { product: DataProductSummaryDto }) {
  const { t } = useTranslation();
  const { usage } = product;
  if (!usage || usage.reads === 0) {
    return (
      <p className="text-xs text-muted-foreground" data-testid="dp-usage">
        {t(
          isServedProduct(product)
            ? "dataProducts.usage.none"
            : "dataProducts.usage.notServed",
        )}
      </p>
    );
  }
  return (
    <div className="flex items-end justify-between gap-4" data-testid="dp-usage">
      <div className="min-w-0">
        <p className="font-serif text-2xl font-black leading-none tabular-nums">
          {usage.reads.toLocaleString()}
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          {t("dataProducts.usage.summary", {
            days: usage.days,
            readers: usage.readers,
          })}
        </p>
      </div>
      <DayBars
        className="h-9 w-28 shrink-0"
        label={t("dataProducts.usage.trend", {
          reads: usage.reads,
          days: usage.days,
          previous: usage.previous,
        })}
        days={usage.perDay.map((value) => ({ value }))}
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
                  {result.name} ({result.domains.join(", ")}) · {result.portCount} ports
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

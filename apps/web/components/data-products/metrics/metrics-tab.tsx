"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Ellipsis, Plus, Sigma, Sparkles, Table2, Upload } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  ToggleGroup,
  ToggleGroupItem,
} from "@workspace/ui/components";
import {
  EmbeddedAssistantLauncher,
  EmbeddedAssistantOverlay,
} from "@/components/embedded-assistant/embedded-assistant";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTableFooter } from "@/components/data-table-footer";
import { LoadFailed } from "@/components/load-failed";
import { SearchInput } from "@/components/search-input";
import { useTranslation } from "@/hooks/use-translation";
import { newMetricPath, type MetricsView } from "@/lib/data-product-paths";
import { apiErrorMessage, type DataProductDto } from "@/lib/data-products";
import { useNsPath } from "@/lib/ns-path";
import {
  METRIC_SORTS,
  SEVERAL_TABLES,
  dropMetric,
  fetchMetricSuggestions,
  filterMetrics,
  firstQuestion,
  metricRows,
  questionFor,
  readQuestion,
  semanticsOf,
  sortMetrics,
  withSuggestions,
  type MetricQuestion,
  type MetricRow,
} from "@/lib/product-metrics";
import { useUrlParams } from "@/lib/url-filters";
import { MetricExplorer } from "./metric-explorer";
import { MetricsImportDialog } from "./metrics-import-dialog";
import { MetricsTable, MetricsTableSkeleton } from "./metrics-table";
import { TablesView } from "./tables-view";
import { WatchKeys } from "./watch-keys";
import { useMetricAnswer } from "./use-metric-answer";
import { useMetricsAssistant } from "./use-metrics-assistant";
import { useMetricsDraft, usePublishedMetrics } from "./use-product-metrics";

const ALL = "all";
const PAGE_SIZES = [20, 50, 100] as const;
const SEARCH_DELAY_MS = 300;

/**
 * The metrics of a Data Product: what they mean, whether the person looking
 * gets a number, and a place to ask them. Editors add and change them here;
 * readers keep what is published until the owner publishes again.
 */
export function MetricsTab({
  product,
  openMetric,
  onOpenMetric,
  view,
  onOpenView,
  ask,
  onAsk,
  onOpenPorts,
  onRequestAccess,
  onChanged,
}: {
  product: DataProductDto;
  /** The metric whose row is open, by its name or id in the address. */
  openMetric: string | null;
  onOpenMetric: (name: string | null) => void;
  view: MetricsView;
  onOpenView: (view: MetricsView) => void;
  /** The question of *Try it*, as the address holds it. */
  ask: string | null;
  /** Asks something in *Try it*. */
  onAsk: (question: string) => void;
  onOpenPorts: () => void;
  /** Left out for people who already have access, or have no account. */
  onRequestAccess?: () => void;
  /** What is published or waits for it changed: read the product again. */
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const mayEdit =
    product.canEdit &&
    product.lifecycleStatus !== "retired" &&
    product.lifecycleStatus !== "proposed";
  const { published, error, reload } = usePublishedMetrics(
    product.id,
    product.currentVersion,
  );
  const draftApi = useMetricsDraft(product.id, mayEdit);
  const { draft } = draftApi;
  const chat = useMetricsAssistant({
    product,
    api: draftApi,
    published,
    canEdit: mayEdit,
    onSaved: onChanged,
  });
  const { searchParams, setParams } = useUrlParams();
  const answers = useMetricAnswer(product.id);
  const [removing, setRemoving] = useState<MetricRow | null>(null);
  const router = useRouter();
  const href = useNsPath();
  const [suggesting, setSuggesting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(String(PAGE_SIZES[0]));

  const rows = useMemo(
    () => (published ? metricRows(published, draft) : []),
    [published, draft],
  );
  // Typing must not wait for the address.
  const [search, setSearch] = useState(
    () => searchParams.get("metric_search") ?? "",
  );
  useEffect(() => {
    if (search === (searchParams.get("metric_search") ?? "")) return;
    const timer = setTimeout(
      () => setParams({ metric_search: search }),
      SEARCH_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [search, searchParams, setParams]);
  const filters = {
    search,
    table: searchParams.get("metric_table"),
    readyOnly: searchParams.get("metric_ready") === "1",
  };
  const clear = () => {
    setSearch("");
    setParams({ metric_search: null, metric_table: null, metric_ready: null });
  };

  if (error) return <LoadFailed message={error} onRetry={reload} />;
  if (mayEdit && draftApi.error && !draft) {
    return (
      <LoadFailed
        message={draftApi.error}
        onRetry={() => void draftApi.reload()}
      />
    );
  }
  if (!published || (mayEdit && !draft)) return <MetricsTableSkeleton />;

  if (!product.outputPorts.some((port) => port.isPublished)) {
    return (
      <EmptyState
        icon={Sigma}
        title={t("dataProducts.metrics.empty.editorTitle")}
        description={t("dataProducts.metrics.empty.noPort")}
        action={{
          label: t("dataProducts.metrics.empty.openPorts"),
          onClick: onOpenPorts,
        }}
      />
    );
  }

  const overlay = mayEdit && (
    <EmbeddedAssistantOverlay
      session={chat.session}
      placeholder={t("embeddedAssistant.metrics.placeholder")}
      floatingOnly
    />
  );

  if (view === "tables" && mayEdit && draft) {
    return (
      <>
        <TablesView
          productId={product.id}
          api={draftApi}
          draft={draft}
          chat={chat}
          onBack={() => onOpenView("list")}
          onSaved={onChanged}
        />
        {overlay}
      </>
    );
  }

  const add = () => router.push(href(newMetricPath(product)));
  const suggest = async () => {
    if (!draft) return;
    setSuggesting(true);
    try {
      const found = withSuggestions(
        semanticsOf(draft),
        await fetchMetricSuggestions(product.id),
      );
      if (found.metrics === 0) {
        toast.info(t("dataProducts.metrics.suggestions.none"));
        return;
      }
      await draftApi.save(found.semantics);
      onChanged();
      toast.success(
        t("dataProducts.metrics.suggestions.added", { count: found.metrics }),
      );
    } catch (cause) {
      toast.error(await apiErrorMessage(cause));
    } finally {
      setSuggesting(false);
    }
  };
  const remove = async (row: MetricRow) => {
    if (!draft) return;
    try {
      await draftApi.save(dropMetric(semanticsOf(draft), row.id));
      onOpenMetric(null);
      onChanged();
      toast.success(
        t("dataProducts.metrics.detail.removedToast", { name: row.label }),
      );
    } catch (cause) {
      toast.error(await apiErrorMessage(cause));
    }
  };

  const importer = draft && mayEdit && (
    <MetricsImportDialog
      api={draftApi}
      draft={draft}
      open={importing}
      onOpenChange={setImporting}
      onImported={onChanged}
    />
  );

  const sort =
    METRIC_SORTS.find((one) => one === searchParams.get("metric_sort")) ??
    "metric";
  const descending = searchParams.get("metric_dir") === "desc";
  const found = sortMetrics(filterMetrics(rows, filters), sort, descending);
  const open =
    rows.find((row) => row.name === openMetric || row.id === openMetric) ??
    null;
  const size = Number(pageSize);
  const pages = Math.max(1, Math.ceil(found.length / size));
  // An address that names a metric shows the page it is on.
  const at = open && page === 1 ? found.indexOf(open) : -1;
  const shownPage = Math.min(at >= 0 ? Math.floor(at / size) + 1 : page, pages);
  const shown = found.slice((shownPage - 1) * size, shownPage * size);
  const question = readQuestion(published, ask) ?? firstQuestion(published);
  const askAbout = (next: MetricQuestion) => onAsk(JSON.stringify(next));

  if (rows.length === 0) {
    return (
      <div className="space-y-3" data-testid="metrics-tab">
        {mayEdit && (
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              className="h-9 rounded-[4px] border-2"
              onClick={() => setImporting(true)}
              data-testid="metrics-import-first"
            >
              <Upload className="size-4" aria-hidden />
              {t("dataProducts.metrics.import.open")}
            </Button>
            <EmbeddedAssistantLauncher
              session={chat.session}
              className="h-9 rounded-[4px]"
            />
          </div>
        )}
        <EmptyState
          icon={Sigma}
          title={t("dataProducts.metrics.empty.editorTitle")}
          description={
            mayEdit
              ? t("dataProducts.metrics.empty.editor")
              : t("dataProducts.metrics.empty.reader")
          }
          action={
            mayEdit
              ? {
                  label: t("dataProducts.metrics.suggest"),
                  onClick: () => void suggest(),
                  testId: "metrics-suggest-first",
                }
              : undefined
          }
          secondaryAction={
            mayEdit
              ? { label: t("dataProducts.metrics.add"), onClick: add }
              : undefined
          }
        />
        {importer}
        {overlay}
      </div>
    );
  }

  const count = (n: number) => t("dataProducts.metrics.count", { count: n });
  return (
    <div className="space-y-3" data-testid="metrics-tab">
      <div className="flex flex-wrap items-center gap-2">
        {published.metrics.length > 0 && (
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            className="h-9"
            value={view}
            onValueChange={(next) => next && onOpenView(next as MetricsView)}
            aria-label={t("dataProducts.metrics.views.label")}
            data-testid="metrics-view"
          >
            <ToggleGroupItem value="list" className="h-9 px-3">
              {t("dataProducts.metrics.views.list")}
            </ToggleGroupItem>
            <ToggleGroupItem
              value="try"
              className="h-9 px-3"
              data-testid="metrics-view-try"
            >
              {t("dataProducts.metrics.tryIt")}
            </ToggleGroupItem>
          </ToggleGroup>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {mayEdit && (
            <>
              <EmbeddedAssistantLauncher
                session={chat.session}
                className="h-9 rounded-[4px]"
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="icon"
                    variant="outline"
                    className="size-9 rounded-[4px] border-2"
                    aria-label={t("dataProducts.metrics.moreActions")}
                    data-testid="metrics-more"
                  >
                    <Ellipsis className="size-4" aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onSelect={() => onOpenView("tables")}
                    data-testid="metrics-tables"
                  >
                    <Table2 className="size-4" aria-hidden />
                    {t("dataProducts.metrics.tablesAndKeys")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={suggesting}
                    onSelect={() => void suggest()}
                    data-testid="metrics-suggest"
                  >
                    <Sparkles className="size-4" aria-hidden />
                    {t("dataProducts.metrics.suggest")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => setImporting(true)}
                    data-testid="metrics-import-open"
                  >
                    <Upload className="size-4" aria-hidden />
                    {t("dataProducts.metrics.import.open")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button className="h-9" onClick={add} data-testid="metrics-add">
                <Plus className="mr-1.5 size-4" aria-hidden />
                {t("dataProducts.metrics.add")}
              </Button>
            </>
          )}
        </div>
      </div>

      {view === "try" && published.metrics.length > 0 ? (
        <MetricExplorer
          product={product}
          published={published}
          question={question}
          answers={answers}
          onQuestionChange={askAbout}
          onRequestAccess={onRequestAccess}
        />
      ) : (
        <>
          {mayEdit && published.metrics.length > 0 && (
            <WatchKeys tables={published.tables} />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              value={search}
              onChange={(value) => {
                setSearch(value);
                setPage(1);
              }}
              placeholder={t("dataProducts.metrics.search")}
              className="min-w-[200px] flex-1"
            />
            <Select
              value={filters.table ?? ALL}
              onValueChange={(value) => {
                setPage(1);
                setParams({ metric_table: value === ALL ? null : value });
              }}
            >
              <SelectTrigger
                className="h-9 w-[180px] rounded-[4px] border-2 border-border"
                aria-label={t("dataProducts.metrics.columns.table")}
                data-testid="metrics-filter-table"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>
                  {t("dataProducts.metrics.allTables")}
                </SelectItem>
                {published.tables.map((table) => (
                  <SelectItem key={table.id} value={table.id}>
                    {table.label}
                  </SelectItem>
                ))}
                {rows.some((row) => row.table === null) && (
                  <SelectItem value={SEVERAL_TABLES}>
                    {t("dataProducts.metrics.severalTables")}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              className="h-9"
              value={filters.readyOnly ? "ready" : ALL}
              onValueChange={(next) => {
                if (!next) return;
                setPage(1);
                setParams({ metric_ready: next === "ready" ? "1" : null });
              }}
              aria-label={t("dataProducts.metrics.columns.forYou")}
            >
              <ToggleGroupItem value={ALL} className="h-9 px-3">
                {t("dataProducts.metrics.allMetrics")}
              </ToggleGroupItem>
              <ToggleGroupItem
                value="ready"
                className="h-9 px-3"
                data-testid="metrics-ready-only"
              >
                {t("dataProducts.metrics.readyForMe")}
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
          {openMetric && !open && (
            <p className="text-sm" role="status">
              {t("dataProducts.metrics.detail.notFound", { name: openMetric })}
            </p>
          )}
          {found.length === 0 ? (
            <EmptyState
              title={t("dataProducts.metrics.empty.noMatchTitle")}
              description={t("dataProducts.metrics.empty.noMatch")}
              action={{
                label: t("dataProducts.metrics.clearFilters"),
                onClick: clear,
              }}
            />
          ) : (
            <>
              <MetricsTable
                product={product}
                published={published}
                rows={shown}
                open={open?.id ?? null}
                onOpen={(row) => {
                  setPage(shownPage);
                  onOpenMetric(row?.name ?? null);
                }}
                sort={sort}
                descending={descending}
                onSort={(next) => {
                  setPage(1);
                  setParams({
                    metric_sort: next === "metric" ? null : next,
                    metric_dir: next === sort && !descending ? "desc" : null,
                  });
                }}
                mayEdit={mayEdit}
                onTry={(row) => {
                  if (!row.published) return;
                  const next = questionFor(published, row.published);
                  askAbout(next);
                  void answers.calculate(next);
                }}
                onRemove={setRemoving}
                onRequestAccess={onRequestAccess}
              />
              <DataTableFooter
                page={shownPage}
                totalPages={pages}
                total={found.length}
                pageSize={pageSize}
                pageSizeOptions={PAGE_SIZES}
                onPageChange={(next) => {
                  onOpenMetric(null);
                  setPage(next);
                }}
                onPageSizeChange={(next) => {
                  setPageSize(next);
                  setPage(1);
                }}
                totalLabel={count(found.length)}
                emptyLabel={count(0)}
              />
            </>
          )}
        </>
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(next) => !next && setRemoving(null)}
        title={t("dataProducts.metrics.detail.removeTitle", {
          name: removing?.label ?? "",
        })}
        description={t("dataProducts.metrics.detail.removeDesc")}
        action={t("dataProducts.metrics.detail.remove")}
        onConfirm={() => removing && void remove(removing)}
        testId="metric-remove-confirm"
      />
      {importer}
      {overlay}
    </div>
  );
}

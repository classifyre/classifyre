"use client";

import { useMemo, useRef, useState } from "react";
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
  Skeleton,
} from "@workspace/ui/components";
import {
  EmbeddedAssistantLauncher,
  EmbeddedAssistantOverlay,
} from "@/components/embedded-assistant/embedded-assistant";
import { LoadFailed } from "@/components/load-failed";
import { panelHeadingClass } from "@/components/panel-card";
import { SearchInput } from "@/components/search-input";
import { useTranslation } from "@/hooks/use-translation";
import { apiErrorMessage, type DataProductDto } from "@/lib/data-products";
import {
  dropMetric,
  fetchMetricSuggestions,
  filterMetrics,
  firstQuestion,
  metricRows,
  newMetric,
  questionFor,
  semanticsOf,
  withSuggestions,
  type MetricQuestion,
  type MetricRow,
  type SemanticMetric,
} from "@/lib/product-metrics";
import { useUrlParams } from "@/lib/url-filters";
import { MetricEditor } from "./metric-editor";
import { MetricSheet } from "./metric-sheet";
import { MetricsImportDialog } from "./metrics-import-dialog";
import { MetricsTable } from "./metrics-table";
import { TablesView } from "./tables-view";
import { TryIt } from "./try-it";
import { useMetricsAssistant } from "./use-metrics-assistant";
import { useMetricsDraft, usePublishedMetrics } from "./use-product-metrics";

const ALL = "all";

/**
 * The metrics of a Data Product: what they mean, whether the person looking
 * gets a number, and a place to ask them. Editors add and change them here;
 * readers keep what is published until the owner publishes again.
 */
export function MetricsTab({
  product,
  openMetric,
  onOpenMetric,
  tablesOpen,
  onOpenTables,
  onOpenPorts,
  onRequestAccess,
  onChanged,
}: {
  product: DataProductDto;
  /** The metric whose drawer is open, by its name in the address. */
  openMetric: string | null;
  onOpenMetric: (name: string | null) => void;
  /** "Tables and keys" instead of the list. */
  tablesOpen: boolean;
  onOpenTables: (open: boolean) => void;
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
  const [editing, setEditing] = useState<{
    metric: SemanticMetric;
    isNew: boolean;
  } | null>(null);
  const [asked, setAsked] = useState<MetricQuestion | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [importing, setImporting] = useState(false);
  const tryRef = useRef<HTMLElement>(null);

  const rows = useMemo(
    () => (published ? metricRows(published, draft) : []),
    [published, draft],
  );
  // Typing must not wait for the address.
  const [search, setSearch] = useState(
    () => searchParams.get("metric_search") ?? "",
  );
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
  if (!published || (mayEdit && !draft)) {
    return (
      <div className="space-y-2" data-testid="metrics-loading">
        <Skeleton className="h-9 w-full rounded-[4px]" />
        {[0, 1, 2, 3].map((row) => (
          <Skeleton key={row} className="h-14 w-full rounded-[4px]" />
        ))}
      </div>
    );
  }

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

  // In the drawer of a metric it stands beside the form instead.
  const overlay = mayEdit && !editing && (
    <EmbeddedAssistantOverlay
      session={chat.session}
      placeholder={t("embeddedAssistant.metrics.placeholder")}
      floatingOnly
    />
  );

  if (tablesOpen && mayEdit && draft) {
    return (
      <>
        <TablesView
          productId={product.id}
          api={draftApi}
          draft={draft}
          chat={chat}
          onBack={() => onOpenTables(false)}
          onSaved={onChanged}
        />
        {overlay}
      </>
    );
  }

  const add = () =>
    draft &&
    setEditing({
      metric: newMetric(draft.tables.length === 1 ? draft.tables[0]!.id : null),
      isNew: true,
    });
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

  const shown = filterMetrics(rows, filters);
  const open = rows.find((row) => row.name === openMetric) ?? null;
  const question = asked ?? firstQuestion(published);
  const editor = editing && draft && (
    <MetricEditor
      key={editing.metric.id}
      api={draftApi}
      draft={draft}
      initial={editing.metric}
      isNew={editing.isNew}
      chat={chat}
      onClose={() => setEditing(null)}
      onSaved={onChanged}
    />
  );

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
        {editor}
        {importer}
        {overlay}
      </div>
    );
  }

  return (
    <div className="space-y-8" data-testid="metrics-tab">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={filters.search}
            onChange={(value) => {
              setSearch(value);
              setParams({ metric_search: value });
            }}
            placeholder={t("dataProducts.metrics.search")}
            className="min-w-[200px] flex-1"
          />
          <Select
            value={filters.table ?? ALL}
            onValueChange={(value) =>
              setParams({ metric_table: value === ALL ? null : value })
            }
          >
            <SelectTrigger
              className="h-9 w-[180px] rounded-[4px] border-2 border-border"
              aria-label={t("dataProducts.metrics.columns.table")}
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
            </SelectContent>
          </Select>
          <Button
            variant={filters.readyOnly ? "default" : "outline"}
            className="h-9 rounded-[4px] border-2"
            aria-pressed={filters.readyOnly}
            onClick={() =>
              setParams({ metric_ready: filters.readyOnly ? null : "1" })
            }
            data-testid="metrics-ready-only"
          >
            {t("dataProducts.metrics.readyForMe")}
          </Button>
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
                    onSelect={() => onOpenTables(true)}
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
        {shown.length === 0 ? (
          <EmptyState
            title={t("dataProducts.metrics.empty.noMatchTitle")}
            description={t("dataProducts.metrics.empty.noMatch")}
            action={{
              label: t("dataProducts.metrics.clearFilters"),
              onClick: clear,
            }}
          />
        ) : (
          <MetricsTable rows={shown} onOpen={(row) => onOpenMetric(row.name)} />
        )}
      </div>

      {published.metrics.length > 0 && (
        <section
          ref={tryRef}
          className="scroll-mt-4 space-y-3"
          tabIndex={-1}
          aria-labelledby="metrics-try-title"
        >
          <h2 id="metrics-try-title" className={panelHeadingClass}>
            {t("dataProducts.metrics.try.title")}
          </h2>
          <TryIt
            product={product}
            published={published}
            question={question}
            onQuestionChange={setAsked}
            onRequestAccess={onRequestAccess}
          />
        </section>
      )}

      <MetricSheet
        product={product}
        published={published}
        row={open}
        missing={openMetric && !open ? openMetric : null}
        mayEdit={mayEdit}
        onClose={() => onOpenMetric(null)}
        onTry={(row) => {
          if (!row.published) return;
          setAsked(questionFor(published, row.published));
          onOpenMetric(null);
          // After the drawer gave the focus back.
          setTimeout(() => {
            tryRef.current?.scrollIntoView({ block: "start" });
            tryRef.current?.focus({ preventScroll: true });
          }, 350);
        }}
        onEdit={(row) => {
          const metric =
            draft &&
            semanticsOf(draft).metrics.find((one) => one.id === row.id);
          if (!metric) return;
          onOpenMetric(null);
          setEditing({ metric, isNew: false });
        }}
        onRemove={(row) => void remove(row)}
      />
      {editor}
      {importer}
      {overlay}
    </div>
  );
}

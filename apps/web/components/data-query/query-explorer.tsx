"use client";

import * as React from "react";
import {
  Database,
  FileText,
  History,
} from "lucide-react";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs";
import { Badge } from "@workspace/ui/components/badge";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { TooltipProvider } from "@workspace/ui/components/tooltip";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import { useNamespace } from "@/components/namespace-provider";
import { formatDate, formatRelative } from "@/lib/date";
import type {
  QueryCatalog,
  QueryCatalogSource,
  QueryCatalogTable,
  QueryRun,
  SavedQueryDto,
} from "@/lib/data-query";
import { SchemaCatalogRail } from "@/components/visual-schema/schema-catalog-rail";

/** When a run or a saved query was last touched, in the reader's language. */
function ShortTime({ at }: { at: string | Date }) {
  return <span title={formatDate(at)}>{formatRelative(at)}</span>;
}

function StatusDot({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "h-2 w-2 shrink-0 rounded-full",
        status === "SUCCESS" && "bg-emerald-500",
        status === "ERROR" && "bg-destructive",
        status === "TIMEOUT" && "bg-amber-500",
        status === "CANCELLED" && "bg-muted-foreground",
        (status === "PENDING" || status === "RUNNING") && "bg-sky-500",
      )}
      title={status}
    />
  );
}

function RunSqlPreview({ sql }: { sql: string }) {
  const first = sql.replace(/\s+/g, " ").trim();
  return (
    <span
      className="block min-w-0 flex-1 truncate font-mono text-xs"
      title={sql}
    >
      {first.length > 80 ? `${first.slice(0, 80)}…` : first}
    </span>
  );
}

/** The explorer tree while the catalog loads: sources with a few tables. */
function TreeSkeleton({ label }: { label: string }) {
  const widths = [
    ["w-28", "w-24", "w-32", "w-20"],
    ["w-32", "w-28", "w-20"],
    ["w-24", "w-32", "w-28", "w-24"],
  ];
  return (
    <div
      className="space-y-3 px-1 pt-1"
      role="status"
      aria-busy="true"
      aria-label={label}
      data-testid="query-catalog-skeleton"
    >
      {widths.map((tables, index) => (
        <div key={index} className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <Skeleton className="size-3.5" />
            <Skeleton className="size-4 rounded-full" />
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="ml-auto h-3.5 w-7" />
          </div>
          <div className="ml-3 space-y-1.5 border-l border-border/60 pl-3">
            {tables.map((width, row) => (
              <div key={row} className="flex items-center gap-1.5">
                <Skeleton className="size-3" />
                <Skeleton className={cn("h-3", width)} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** History and Saved while they load: a few query cards. */
function CardsSkeleton({ label }: { label: string }) {
  return (
    <div className="space-y-1" role="status" aria-busy="true" aria-label={label}>
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="space-y-2 rounded border p-2">
          <div className="flex items-center gap-1.5">
            <Skeleton className="size-2 rounded-full" />
            <Skeleton className={cn("h-3", index % 2 ? "w-40" : "w-52")} />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-2.5 w-14" />
            <Skeleton className="h-2.5 w-10" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * The database explorer beside the SQL workbench: reuses the shared
 * `SchemaCatalogRail` for the Tables tab, alongside History and Saved queries.
 * Scrolls strictly inside itself so the workbench stays fixed in the viewport.
 */
export function QueryExplorer({
  catalog,
  onInsert,
  onOpenSource,
  onOpenSchema,
  onOpenTable,
  activeSourceId,
  activeAssetId,
  tablesOnly = false,
  history = [],
  historyLoading = false,
  saved = [],
  savedLoading = false,
  onOpenRun,
  onOpenSaved,
  activeRunId,
  onRefresh,
}: {
  catalog: QueryCatalog | null;
  /** Writes a table or column name where the editor's cursor stands. */
  onInsert: (text: string) => void;
  /** Opens a database/source overview + tables tab inside the workbench. */
  onOpenSource?: (source: QueryCatalogSource) => void;
  /** Opens a Visual Schema ER tab pre-populated for this source. */
  onOpenSchema?: (source: QueryCatalogSource) => void;
  /** Opens a table/asset data + info tab inside the workbench. */
  onOpenTable?: (table: QueryCatalogTable, source: QueryCatalogSource) => void;
  /** Highlights the source row whose tab is currently active. */
  activeSourceId?: string | null;
  /** Highlights the table row whose tab is currently active. */
  activeAssetId?: string | null;
  tablesOnly?: boolean;
  history?: QueryRun[];
  historyLoading?: boolean;
  saved?: SavedQueryDto[];
  savedLoading?: boolean;
  onOpenRun?: (run: QueryRun) => void;
  onOpenSaved?: (saved: SavedQueryDto) => void;
  activeRunId?: string | null;
  /** Refreshes the catalog metadata. */
  onRefresh?: () => void;
}) {
  const { t } = useTranslation();
  const { nsHref } = useNamespace();
  const [tab, setTab] = React.useState("tables");

  return (
    <TooltipProvider delayDuration={300}>
      <Tabs
        value={tab}
        onValueChange={setTab}
        className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden"
      >
        {!tablesOnly && (
          <div className="shrink-0 border-b border-border/50 px-2 py-1.5">
            <TabsList className="grid h-8 w-full grid-cols-3 p-0.5">
              <TabsTrigger value="tables" className="h-7 gap-1.5 px-1 text-xs">
                <Database className="h-3.5 w-3.5" />
                {t("visualSchema.rail.title")}
              </TabsTrigger>
              <TabsTrigger value="history" className="h-7 gap-1.5 px-1 text-xs">
                <History className="h-3.5 w-3.5" />
                {t("dataQuery.explorer.history")}
              </TabsTrigger>
              <TabsTrigger value="saved" className="h-7 gap-1.5 px-1 text-xs">
                <FileText className="h-3.5 w-3.5" />
                {t("dataQuery.explorer.saved")}
              </TabsTrigger>
            </TabsList>
          </div>
        )}

        <TabsContent
          value="tables"
          className="mt-0 flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
        >
          <SchemaCatalogRail
            mode="explorer"
            catalog={catalog}
            loading={!catalog}
            showHeader
            showOnlyQueryableToggle
            activeSourceId={activeSourceId}
            activeAssetId={activeAssetId}
            onOpenSource={onOpenSource}
            onOpenSchema={onOpenSchema}
            onOpenTable={onOpenTable}
            onInsertTable={onInsert}
            onColumnClick={onInsert}
            onRefresh={onRefresh}
            getSourceHref={(sourceId) => nsHref(`/sources/${sourceId}`)}
            getAssetHref={(assetId) => nsHref(`/assets/${assetId}`)}
            loadingFallback={
              <TreeSkeleton label={t("visualSchema.rail.title")} />
            }
            testId="query-catalog"
          />
        </TabsContent>

        <TabsContent
          value="history"
          className="mt-0 flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden p-2 data-[state=inactive]:hidden"
        >
          <div
            className="flex h-full min-h-0 w-full min-w-0 flex-col gap-1 overflow-y-auto overflow-x-hidden overscroll-contain pr-0.5"
            data-testid="query-history"
          >
            {historyLoading && !history.length && (
              <CardsSkeleton label={t("dataQuery.explorer.loadingHistory")} />
            )}
            {!historyLoading && !history.length && (
              <p className="px-0.5 text-xs text-muted-foreground">
                {t("dataQuery.explorer.noHistory")}
              </p>
            )}
            {history.map((run) => (
              <button
                key={run.id}
                type="button"
                className={cn(
                  "group w-full min-w-0 shrink-0 cursor-pointer rounded border p-2 text-left hover:bg-muted",
                  activeRunId === run.id && "border-primary bg-muted",
                )}
                onClick={() => onOpenRun?.(run)}
                title={t("dataQuery.explorer.reopenHint")}
                data-testid={`query-history-${run.id}`}
              >
                <div className="flex items-center gap-1.5">
                  <StatusDot status={run.status} />
                  <RunSqlPreview sql={run.sql} />
                </div>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                  <ShortTime at={run.createdAt} />
                  {run.rowCount !== null && run.rowCount !== undefined && (
                    <span>{t("dataQuery.rows", { count: run.rowCount })}</span>
                  )}
                  {run.resultFormat && (
                    <Badge variant="outline" className="h-4 px-1 text-[10px]">
                      {run.resultFormat}
                    </Badge>
                  )}
                </div>
              </button>
            ))}
          </div>
        </TabsContent>

        <TabsContent
          value="saved"
          className="mt-0 flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden p-2 data-[state=inactive]:hidden"
        >
          <div
            className="flex h-full min-h-0 w-full min-w-0 flex-col gap-1 overflow-y-auto overflow-x-hidden overscroll-contain pr-0.5"
            data-testid="query-saved"
          >
            {savedLoading && !saved.length && (
              <CardsSkeleton label={t("dataQuery.explorer.loadingSaved")} />
            )}
            {!savedLoading && !saved.length && (
              <p className="px-0.5 text-xs text-muted-foreground">
                {t("dataQuery.explorer.noSaved")}
              </p>
            )}
            {saved.map((item) => (
              <button
                key={item.id}
                type="button"
                className="group w-full min-w-0 shrink-0 cursor-pointer rounded border p-2 text-left hover:bg-muted"
                onClick={() => onOpenSaved?.(item)}
                title={t("dataQuery.explorer.reopenHint")}
                data-testid={`query-saved-${item.id}`}
              >
                <div className="flex items-center gap-1.5">
                  <FileText className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate text-xs font-medium">
                    {item.name}
                  </span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    <ShortTime at={item.updatedAt} />
                  </span>
                </div>
                <RunSqlPreview sql={item.sql} />
              </button>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </TooltipProvider>
  );
}

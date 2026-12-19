"use client";

import { copyText } from "@workspace/ui/lib/copy-text";
import * as React from "react";
import Link from "next/link";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  CircleSlash,
  Copy,
  ExternalLink,
  EyeOff,
  Filter,
  KeyRound,
  Link2,
  Lock,
  Network,
  PanelRightClose,
  Plus,
  RefreshCw,
  Search,
  Table2,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import { ScrollArea } from "@workspace/ui/components/scroll-area";
import { SourceIcon } from "@workspace/ui/components/source-icon";
import { Switch } from "@workspace/ui/components/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import { useRowWords } from "@/hooks/use-row-words";
import { describeFilter } from "@/lib/row-filters";
import {
  type QueryCatalog,
  type QueryCatalogSource,
  type QueryCatalogTable,
} from "@/lib/data-query";
import { ColumnAccessChip } from "@/components/governance/column-access-chip";
import type { ColumnAction, MaskKind } from "@/lib/column-access";
import { SCHEMA_DRAG_MIME, type SchemaRailSection } from "./types";
import { indexFkColumnsByAsset } from "./lib/catalog-helpers";

export type SchemaCatalogMode = "schema" | "explorer";

export interface SchemaCatalogRailProps {
  /**
   * - `"schema"` (default): Visual Schema catalog — supports drag-to-canvas,
   *   multi-select, `+` add-to-canvas button, and source auto-generation.
   * - `"explorer"`: Data Query sidebar catalog — clicking a table opens a query/data tab
   *   (or inserts SQL), with Copy and Details actions instead of `+`, plus an optional
   *   "Only what I can query" filter switch.
   */
  mode?: SchemaCatalogMode;
  catalog: QueryCatalog | null;
  loading?: boolean;
  canEdit?: boolean;
  allowLockedTables?: boolean;
  /** Render the top "Catalog" title bar with refresh/collapse controls (default true). */
  showHeader?: boolean;
  /** Render the "Only what I can query" switch below search (default true). */
  showOnlyQueryableToggle?: boolean;
  placedAssetIds?: ReadonlySet<string>;
  activeSourceId?: string | null;
  activeAssetId?: string | null;
  onAddTables?: (tables: QueryCatalogTable[]) => void;
  onGenerateSource?: (source: QueryCatalogSource) => void;
  onOpenSource?: (source: QueryCatalogSource) => void;
  onOpenSchema?: (source: QueryCatalogSource) => void;
  onOpenTable?: (table: QueryCatalogTable, source: QueryCatalogSource) => void;
  onInsertTable?: (sqlName: string) => void;
  onColumnClick?: (columnName: string) => void;
  getSourceHref?: (sourceId: string) => string;
  getAssetHref?: (assetId: string) => string;
  onRefresh?: () => void;
  onCollapse?: () => void;
  loadingFallback?: React.ReactNode;
  className?: string;
  /** Named groups of tables; a source appears in each group it has tables in. */
  sections?: SchemaRailSection[];
  /** A mark after the table's name, e.g. whether a Data Product may use it. */
  renderTableBadge?: (assetId: string) => React.ReactNode;
  testId?: string;
}

const EMPTY_SET: ReadonlySet<string> = new Set();

/** Most Data Products call their port "main": the product tells them apart. */
function railTableName(table: QueryCatalogTable): string {
  return table.sqlName.startsWith("products.")
    ? table.sqlName.slice("products.".length)
    : table.table || table.name;
}

export function SchemaCatalogRail({
  mode = "schema",
  catalog,
  loading = false,
  canEdit = false,
  allowLockedTables = false,
  showHeader = true,
  showOnlyQueryableToggle = true,
  placedAssetIds = EMPTY_SET,
  activeSourceId = null,
  activeAssetId = null,
  onAddTables,
  onGenerateSource,
  onOpenSource,
  onOpenSchema,
  onOpenTable,
  onInsertTable,
  onColumnClick,
  getSourceHref,
  getAssetHref,
  onRefresh,
  onCollapse,
  loadingFallback,
  className,
  sections,
  renderTableBadge,
  testId,
}: SchemaCatalogRailProps) {
  const { t } = useTranslation();
  const rowWords = useRowWords();
  const isSchemaMode = mode === "schema";
  const onlyQueryableSwitchId = React.useId();

  const [search, setSearch] = React.useState("");
  const [onlyQueryable, setOnlyQueryable] = React.useState(false);
  const [collapsedSources, setCollapsedSources] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [expandedTables, setExpandedTables] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [selectedAssetIds, setSelectedAssetIds] = React.useState<Set<string>>(
    () => new Set(),
  );

  const needle = search.trim().toLowerCase();

  const fullSourceById = React.useMemo(() => {
    const map = new Map<string, QueryCatalogSource>();
    for (const src of catalog?.sources ?? []) {
      map.set(src.id, src);
    }
    return map;
  }, [catalog]);

  const sources = React.useMemo(() => {
    const raw = catalog?.sources ?? [];
    const filtered = raw
      .map((source) => {
        const tables = source.tables.filter((table) => {
          if (onlyQueryable && !table.canQuery) return false;
          if (!needle) return true;
          return (
            table.sqlName.toLowerCase().includes(needle) ||
            table.name.toLowerCase().includes(needle) ||
            source.name.toLowerCase().includes(needle) ||
            source.sqlName.toLowerCase().includes(needle) ||
            (table.terms ?? []).some((term) =>
              term.term.toLowerCase().includes(needle),
            ) ||
            table.columns.some(
              (c) =>
                c.name.toLowerCase().includes(needle) ||
                Boolean(c.term?.term.toLowerCase().includes(needle)),
            )
          );
        });
        return { ...source, tables };
      })
      .filter((s) => s.tables.length > 0);
    return isSchemaMode
      ? filtered
      : filtered.sort((a, b) => a.name.localeCompare(b.name));
  }, [catalog, needle, onlyQueryable, isSchemaMode]);

  // Without sections the rail is one unnamed group.
  const groups = React.useMemo(
    () =>
      sections
        ? sections.map((section) => ({
            key: section.key,
            label: section.label,
            hint: section.hint,
            sources: sources
              .map((source) => ({
                ...source,
                tables: source.tables.filter((table) =>
                  section.includes(table, source),
                ),
              }))
              .filter((source) => source.tables.length > 0),
          }))
        : [{ key: "all", label: "", hint: undefined, sources }],
    [sections, sources],
  );

  const totalTables = React.useMemo(
    () => sources.reduce((sum, s) => sum + s.tables.length, 0),
    [sources],
  );

  const queryableCount = React.useMemo(
    () =>
      (catalog?.sources ?? []).reduce(
        (n, source) => n + source.tables.filter((s) => s.canQuery).length,
        0,
      ),
    [catalog],
  );

  const tableByAssetId = React.useMemo(() => {
    const map = new Map<string, QueryCatalogTable>();
    for (const src of sources) {
      for (const tbl of src.tables) map.set(tbl.assetId, tbl);
    }
    return map;
  }, [sources]);

  const fkColumnsByAsset = React.useMemo(
    () => indexFkColumnsByAsset(catalog),
    [catalog],
  );

  const toggleSource = (id: string) => {
    setCollapsedSources((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleTableExpand = (id: string) => {
    setExpandedTables((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const doCopy = React.useCallback(
    (text: string) => {
      void copyText(text).then((ok) => {
        if (ok) toast.success(t("dataQuery.explorer.copied", { name: text }));
      });
    },
    [t],
  );

  const handleSchemaRowClick = (e: React.MouseEvent, assetId: string) => {
    if (e.metaKey || e.ctrlKey) {
      e.preventDefault();
      setSelectedAssetIds((prev) => {
        const next = new Set(prev);
        if (next.has(assetId)) next.delete(assetId);
        else next.add(assetId);
        return next;
      });
    } else if (selectedAssetIds.size > 0) {
      setSelectedAssetIds(new Set());
    }
  };

  const addSelected = () => {
    if (!onAddTables) return;
    const picked: QueryCatalogTable[] = [];
    for (const id of selectedAssetIds) {
      const tbl = tableByAssetId.get(id);
      if (tbl && (tbl.queryable || allowLockedTables)) picked.push(tbl);
    }
    if (picked.length > 0) {
      onAddTables(picked);
      setSelectedAssetIds(new Set());
    }
  };

  const resolvedTestId =
    testId ?? (isSchemaMode ? "schema-catalog-rail" : "query-catalog");

  return (
    <aside
      className={cn(
        "flex h-full min-h-0 flex-col",
        isSchemaMode
          ? "border-l border-border/50 bg-muted/20"
          : "bg-transparent",
        className,
      )}
      data-testid={resolvedTestId}
    >
      <div className="shrink-0 space-y-2 border-b border-border/50 px-3 py-2.5">
        {showHeader && (
          <div className="flex items-center justify-between gap-1">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t("visualSchema.rail.title")}
            </span>
            <div className="flex items-center gap-0.5">
              {onRefresh && (
                <button
                  type="button"
                  onClick={onRefresh}
                  className="rounded-xs p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                  title={t("visualSchema.rail.refresh")}
                  aria-label={t("visualSchema.rail.refresh")}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              )}
              {onCollapse && (
                <button
                  type="button"
                  onClick={onCollapse}
                  className="rounded-xs p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                  title={t("visualSchema.rail.collapse")}
                  aria-label={t("visualSchema.rail.collapse")}
                >
                  <PanelRightClose className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("visualSchema.rail.searchPlaceholder")}
            className="h-8 pl-8 text-xs"
            data-testid={
              isSchemaMode ? "schema-catalog-search" : "query-catalog-search"
            }
          />
        </div>
        {showOnlyQueryableToggle && (
          <div className="flex items-center gap-1.5 px-0.5">
            <Switch
              id={onlyQueryableSwitchId}
              checked={onlyQueryable}
              onCheckedChange={setOnlyQueryable}
            />
            <Label
              htmlFor={onlyQueryableSwitchId}
              className="text-xs font-normal"
            >
              {t("dataQuery.onlyQueryable")}
            </Label>
            <span className="ml-auto font-mono text-[10px] tabular-nums text-muted-foreground">
              {t("dataQuery.explorer.queryableCount", {
                count: queryableCount,
              })}
            </span>
          </div>
        )}
      </div>

      <ScrollArea className="min-h-0 flex-1 overflow-hidden [&_[data-slot=scroll-area-viewport]>div]:!block [&_[data-slot=scroll-area-viewport]>div]:!w-full [&_[data-slot=scroll-area-viewport]>div]:!min-w-0">
        <div className="w-full min-w-0 space-y-1 p-2">
          {(loading || !catalog) && !catalog ? (
            (loadingFallback ?? (
              <p className="px-2 py-4 text-xs text-muted-foreground">
                {t("common.loading")}
              </p>
            ))
          ) : sources.length === 0 ? (
            <p className="px-2 py-4 text-xs text-muted-foreground">
              {t("visualSchema.rail.empty")}
            </p>
          ) : (
            groups.map((group) => (
              <section
                key={group.key}
                aria-label={group.label}
                className="min-w-0 space-y-1"
                data-testid={
                  group.label ? `rail-section-${group.key}` : undefined
                }
              >
                {group.label && (
                  <h3
                    className="flex items-center justify-between gap-2 px-1.5 pb-0.5 pt-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground"
                    title={group.hint}
                  >
                    {group.label}
                    <span className="tabular-nums">
                      {group.sources.reduce((n, s) => n + s.tables.length, 0)}
                    </span>
                  </h3>
                )}
                {group.label && group.sources.length === 0 && (
                  <p className="px-1.5 pb-1 text-[11px] text-muted-foreground">
                    {group.hint ?? t("visualSchema.rail.empty")}
                  </p>
                )}
                {group.sources.map((source) => {
                  const groupKey = `${group.key}:${source.id}`;
                  const collapsed = needle
                    ? false
                    : collapsedSources.has(groupKey);
                  const fullSource = fullSourceById.get(source.id) ?? source;
                  const isSourceActive =
                    !isSchemaMode && activeSourceId === source.id;

                  return (
                    <div key={groupKey} className="min-w-0 space-y-0.5">
                      <div
                        role={
                          !isSchemaMode && onOpenSource ? "button" : undefined
                        }
                        tabIndex={!isSchemaMode && onOpenSource ? 0 : undefined}
                        onClick={
                          !isSchemaMode && onOpenSource
                            ? () => onOpenSource(fullSource)
                            : undefined
                        }
                        onKeyDown={
                          !isSchemaMode && onOpenSource
                            ? (e) => {
                                if (e.key !== "Enter" && e.key !== " ") return;
                                e.preventDefault();
                                onOpenSource(fullSource);
                              }
                            : undefined
                        }
                        className={cn(
                          "group flex min-w-0 items-center gap-1 rounded-xs px-1.5 py-1 hover:bg-muted/70",
                          !isSchemaMode && onOpenSource && "cursor-pointer",
                          isSourceActive &&
                            "bg-accent/50 font-semibold text-foreground",
                        )}
                        data-testid={`catalog-source-${source.id}`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            if (!isSchemaMode && onOpenSource)
                              e.stopPropagation();
                            toggleSource(groupKey);
                          }}
                          className={cn(
                            "flex min-w-0 items-center gap-1.5 text-left text-xs font-medium",
                            isSchemaMode || !onOpenSource
                              ? "flex-1"
                              : "shrink-0 rounded-xs p-0.5 hover:bg-background/60",
                          )}
                          aria-label={source.sqlName}
                        >
                          {collapsed ? (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          )}
                          {(isSchemaMode || !onOpenSource) && (
                            <>
                              <SourceIcon source={source.type} size="sm" />
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className="min-w-0 flex-1 truncate">
                                    {source.name}
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent side="left" className="text-xs">
                                  {source.name}
                                </TooltipContent>
                              </Tooltip>
                              <span className="ml-auto shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                                {source.tables.length}
                              </span>
                            </>
                          )}
                        </button>

                        {!isSchemaMode && onOpenSource && (
                          <>
                            <SourceIcon source={source.type} size="sm" />
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className="min-w-0 flex-1 truncate text-xs font-medium">
                                  {source.name}
                                </span>
                              </TooltipTrigger>
                              <TooltipContent side="left" className="text-xs">
                                {source.name}
                              </TooltipContent>
                            </Tooltip>
                            <span className="ml-auto shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                              {source.tables.length}
                            </span>
                          </>
                        )}

                        {isSchemaMode &&
                          canEdit &&
                          onGenerateSource &&
                          source.tables.length > 0 && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onGenerateSource(source);
                                  }}
                                  className="shrink-0 rounded-xs p-0.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                                  aria-label={t(
                                    "visualSchema.rail.generateSource",
                                    {
                                      name: source.name,
                                    },
                                  )}
                                  data-testid={`vs-generate-source-${source.id}`}
                                >
                                  <Wand2 className="h-3.5 w-3.5" />
                                </button>
                              </TooltipTrigger>
                              <TooltipContent>
                                {t("visualSchema.rail.generateSource", {
                                  name: source.name,
                                })}
                              </TooltipContent>
                            </Tooltip>
                          )}

                        {!isSchemaMode && (
                          <div className="flex shrink-0 items-center gap-0.5">
                            {!onOpenSource && getSourceHref && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Link
                                    href={getSourceHref(source.id)}
                                    className="rounded-xs p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-accent-foreground group-hover:opacity-100"
                                    onClick={(e) => e.stopPropagation()}
                                    aria-label={t(
                                      "dataQuery.explorer.openSourceHint",
                                      {
                                        name: source.name,
                                      },
                                    )}
                                  >
                                    <ExternalLink className="h-3 w-3" />
                                  </Link>
                                </TooltipTrigger>
                                <TooltipContent side="left" className="text-xs">
                                  {t("dataQuery.explorer.openSourceHint", {
                                    name: source.name,
                                  })}
                                </TooltipContent>
                              </Tooltip>
                            )}
                            {onOpenSchema && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenSchema(fullSource);
                                    }}
                                    className="rounded-xs p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-accent-foreground group-hover:opacity-100"
                                    aria-label={t(
                                      "dataQuery.schema.openSourceSchemaHint",
                                      {
                                        name: source.name,
                                      },
                                    )}
                                    data-testid={`catalog-schema-source-${source.id}`}
                                  >
                                    <Network className="h-3 w-3" />
                                  </button>
                                </TooltipTrigger>
                                <TooltipContent side="left" className="text-xs">
                                  {t("dataQuery.schema.openSourceSchemaHint", {
                                    name: source.name,
                                  })}
                                </TooltipContent>
                              </Tooltip>
                            )}
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    doCopy(source.sqlName);
                                  }}
                                  className="rounded-xs p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-accent-foreground group-hover:opacity-100"
                                  aria-label={t(
                                    "dataQuery.explorer.copySourceHint",
                                    {
                                      name: source.sqlName,
                                    },
                                  )}
                                  data-testid={`catalog-copy-source-${source.id}`}
                                >
                                  <Copy className="h-3 w-3" />
                                </button>
                              </TooltipTrigger>
                              <TooltipContent
                                side="left"
                                className="font-mono text-xs"
                              >
                                {t("dataQuery.explorer.copySourceHint", {
                                  name: source.sqlName,
                                })}
                              </TooltipContent>
                            </Tooltip>
                          </div>
                        )}
                      </div>

                      {!collapsed && (
                        <div className="min-w-0 space-y-0.5 pl-3">
                          {source.tables.map((table) => {
                            const disabled =
                              isSchemaMode &&
                              !table.queryable &&
                              !allowLockedTables;
                            const locked = table.queryable && !table.canQuery;
                            const expanded = expandedTables.has(table.assetId);
                            const onCanvas =
                              isSchemaMode && placedAssetIds.has(table.assetId);
                            const isSelected =
                              isSchemaMode &&
                              selectedAssetIds.has(table.assetId);
                            const isTableActive =
                              !isSchemaMode && activeAssetId === table.assetId;
                            const explorerClickable =
                              !isSchemaMode &&
                              (Boolean(onOpenTable) ||
                                (Boolean(onInsertTable) && table.canQuery));

                            const handleExplorerTableActivate = () => {
                              if (onOpenTable) {
                                onOpenTable(table, fullSource);
                              } else if (table.canQuery && onInsertTable) {
                                onInsertTable(table.sqlName);
                              }
                            };

                            const row = (
                              <div
                                key={table.assetId}
                                draggable={isSchemaMode && !disabled && canEdit}
                                role={!isSchemaMode ? "button" : undefined}
                                tabIndex={explorerClickable ? 0 : undefined}
                                aria-disabled={
                                  !isSchemaMode ? !explorerClickable : undefined
                                }
                                onClick={(e) => {
                                  if (isSchemaMode) {
                                    handleSchemaRowClick(e, table.assetId);
                                  } else {
                                    handleExplorerTableActivate();
                                  }
                                }}
                                onKeyDown={
                                  !isSchemaMode
                                    ? (e) => {
                                        if (e.key !== "Enter" && e.key !== " ")
                                          return;
                                        e.preventDefault();
                                        handleExplorerTableActivate();
                                      }
                                    : undefined
                                }
                                onDragStart={(e) => {
                                  if (!isSchemaMode || disabled || !canEdit)
                                    return;
                                  const ids =
                                    selectedAssetIds.has(table.assetId) &&
                                    selectedAssetIds.size > 1
                                      ? [...selectedAssetIds]
                                      : [table.assetId];
                                  e.dataTransfer.setData(
                                    SCHEMA_DRAG_MIME,
                                    JSON.stringify({ assetIds: ids }),
                                  );
                                  e.dataTransfer.effectAllowed = "copy";
                                }}
                                className={cn(
                                  "group min-w-0 rounded-xs border text-xs transition-colors",
                                  disabled
                                    ? "cursor-not-allowed border-transparent opacity-50"
                                    : "border-transparent hover:border-border/60 hover:bg-card",
                                  !isSchemaMode &&
                                    (explorerClickable
                                      ? "cursor-pointer"
                                      : "cursor-not-allowed"),
                                  !isSchemaMode &&
                                    !table.canQuery &&
                                    "text-muted-foreground",
                                  isSelected && "border-foreground bg-muted",
                                  isTableActive &&
                                    "border-border/70 bg-accent/60 font-medium text-foreground",
                                )}
                                data-testid={`catalog-table-${table.sqlName}`}
                              >
                                <div className="flex min-w-0 items-center gap-1 px-1.5 py-1">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleTableExpand(table.assetId);
                                    }}
                                    className="shrink-0 rounded-xs p-0.5 text-muted-foreground hover:bg-muted"
                                    aria-label={railTableName(table)}
                                  >
                                    {expanded ? (
                                      <ChevronDown className="h-3 w-3" />
                                    ) : (
                                      <ChevronRight className="h-3 w-3" />
                                    )}
                                  </button>
                                  {!table.queryable && !isSchemaMode ? (
                                    <CircleSlash className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                  ) : (
                                    <Table2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                  )}
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <span className="min-w-0 flex-1 truncate font-mono text-[11px]">
                                        {railTableName(table)}
                                      </span>
                                    </TooltipTrigger>
                                    <TooltipContent
                                      side="left"
                                      className="font-mono text-xs"
                                    >
                                      {table.sqlName}
                                    </TooltipContent>
                                  </Tooltip>
                                  {renderTableBadge?.(table.assetId)}
                                  {onCanvas && (
                                    <Check
                                      className="h-3 w-3 shrink-0 text-[var(--accent-ink)]"
                                      aria-label={t(
                                        "visualSchema.rail.onCanvas",
                                      )}
                                    />
                                  )}
                                  {locked && !renderTableBadge && (
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <Lock
                                          className="h-3 w-3 shrink-0 text-[var(--cb-amber)]"
                                          data-testid={`catalog-locked-${table.sqlName}`}
                                        />
                                      </TooltipTrigger>
                                      <TooltipContent>
                                        {t("visualSchema.rail.lockedHint")}
                                      </TooltipContent>
                                    </Tooltip>
                                  )}
                                  {isSchemaMode &&
                                    !disabled &&
                                    canEdit &&
                                    onAddTables && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onAddTables([table]);
                                        }}
                                        className="shrink-0 rounded-xs p-0.5 text-muted-foreground opacity-75 hover:bg-accent hover:text-accent-foreground group-hover:opacity-100"
                                        title={t(
                                          "visualSchema.rail.addToCanvas",
                                        )}
                                        aria-label={t(
                                          "visualSchema.rail.addTable",
                                          { table: table.sqlName },
                                        )}
                                        data-testid={`add-table-${table.sqlName}`}
                                      >
                                        <Plus className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  {!isSchemaMode && (
                                    <div className="flex shrink-0 items-center gap-0.5">
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              doCopy(table.sqlName);
                                            }}
                                            className="rounded-xs p-0.5 text-muted-foreground opacity-75 hover:bg-accent hover:text-accent-foreground group-hover:opacity-100"
                                            title={t(
                                              "dataQuery.explorer.copyNameHint",
                                              {
                                                name: table.sqlName,
                                              },
                                            )}
                                            aria-label={t(
                                              "dataQuery.explorer.copyNameHint",
                                              { name: table.sqlName },
                                            )}
                                            data-testid={`catalog-copy-${table.sqlName}`}
                                          >
                                            <Copy className="h-3 w-3" />
                                          </button>
                                        </TooltipTrigger>
                                        <TooltipContent
                                          side="left"
                                          className="font-mono text-xs"
                                        >
                                          {t(
                                            "dataQuery.explorer.copyNameHint",
                                            {
                                              name: table.sqlName,
                                            },
                                          )}
                                        </TooltipContent>
                                      </Tooltip>
                                      {getAssetHref && (
                                        <Tooltip>
                                          <TooltipTrigger asChild>
                                            <Link
                                              href={getAssetHref(table.assetId)}
                                              onClick={(e) =>
                                                e.stopPropagation()
                                              }
                                              className="rounded-xs p-0.5 text-muted-foreground opacity-75 hover:bg-accent hover:text-accent-foreground group-hover:opacity-100"
                                              title={t(
                                                "dataQuery.objectView.openFullAsset",
                                              )}
                                              aria-label={t(
                                                "dataQuery.objectView.openFullAsset",
                                              )}
                                              data-testid={`catalog-details-${table.sqlName}`}
                                            >
                                              <ExternalLink className="h-3 w-3" />
                                            </Link>
                                          </TooltipTrigger>
                                          <TooltipContent
                                            side="left"
                                            className="text-xs"
                                          >
                                            {t(
                                              "dataQuery.objectView.openFullAsset",
                                            )}
                                          </TooltipContent>
                                        </Tooltip>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {expanded && (
                                  <ul
                                    className="min-w-0 space-y-0.5 border-t border-border/40 px-2.5 py-1.5"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {!isSchemaMode && !table.canQuery && (
                                      <li className="pb-0.5 text-[10px] text-muted-foreground">
                                        {table.queryable
                                          ? t("dataQuery.locked")
                                          : (table.reason ??
                                            t("dataQuery.notQueryable"))}
                                      </li>
                                    )}
                                    {table.terms && table.terms.length > 0 && (
                                      <li className="flex flex-wrap items-center gap-1 pb-1">
                                        <BookOpen
                                          className="size-2.5 shrink-0 text-muted-foreground"
                                          aria-hidden
                                        />
                                        {table.terms.map((term) => (
                                          <span
                                            key={term.id}
                                            className="rounded-[3px] border border-border/70 bg-background px-1 py-px text-[9px] font-medium text-foreground/85"
                                          >
                                            {term.term}
                                          </span>
                                        ))}
                                      </li>
                                    )}
                                    {table.columns.length === 0 ? (
                                      <li className="text-[10px] text-muted-foreground">
                                        {t("visualSchema.rail.noColumns")}
                                      </li>
                                    ) : (
                                      table.columns.map((col) => {
                                        const isFk =
                                          fkColumnsByAsset
                                            .get(table.assetId)
                                            ?.has(col.name.toLowerCase()) ??
                                          false;
                                        const typeLabel = `${col.type}${col.nullable === true ? "?" : ""}`;
                                        const colInner = (
                                          <>
                                            {col.isPrimaryKey && (
                                              <KeyRound
                                                className="h-2.5 w-2.5 shrink-0 text-[var(--cb-amber)]"
                                                aria-label="PK"
                                              />
                                            )}
                                            {isFk && (
                                              <Link2
                                                className="h-2.5 w-2.5 shrink-0 text-[var(--cb-violet)]"
                                                aria-label="FK"
                                              />
                                            )}
                                            <Tooltip>
                                              <TooltipTrigger asChild>
                                                <span className="min-w-0 flex-1 truncate font-mono text-foreground/90">
                                                  {col.name}
                                                </span>
                                              </TooltipTrigger>
                                              <TooltipContent
                                                side="left"
                                                className="font-mono text-xs"
                                              >
                                                {col.name}
                                              </TooltipContent>
                                            </Tooltip>
                                            {col.term && (
                                              <span
                                                className="max-w-[5rem] shrink-0 truncate rounded-[3px] border border-border/70 bg-muted/60 px-1 py-px text-[9px] font-medium text-foreground/85"
                                                title={col.term.term}
                                              >
                                                {col.term.term}
                                              </span>
                                            )}
                                            {typeLabel && (
                                              <span
                                                className="max-w-[5.5rem] shrink-0 truncate font-mono text-[10px] text-muted-foreground"
                                                title={typeLabel}
                                              >
                                                {typeLabel}
                                              </span>
                                            )}
                                            {col.access && (
                                              <span className="shrink-0">
                                                <ColumnAccessChip
                                                  action={
                                                    col.access as ColumnAction
                                                  }
                                                  mask={
                                                    col.mask as
                                                      MaskKind | undefined
                                                  }
                                                  inClear={col.inClear}
                                                  compact
                                                />
                                              </span>
                                            )}
                                          </>
                                        );
                                        return (
                                          <li
                                            key={col.name}
                                            className="min-w-0"
                                          >
                                            {onColumnClick ? (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  onColumnClick(col.name)
                                                }
                                                className="flex w-full min-w-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-xs px-0.5 py-0.5 text-left text-[11px] hover:bg-muted"
                                                title={t(
                                                  "dataQuery.explorer.insertHint",
                                                  { name: col.name },
                                                )}
                                              >
                                                {colInner}
                                              </button>
                                            ) : (
                                              <div className="flex w-full min-w-0 items-center gap-1.5 overflow-hidden text-[11px]">
                                                {colInner}
                                              </div>
                                            )}
                                          </li>
                                        );
                                      })
                                    )}
                                    {!isSchemaMode && table.rowFilter && (
                                      <li
                                        className="flex items-start gap-1 pt-0.5 text-[10px] text-muted-foreground"
                                        data-testid="explorer-row-filter"
                                      >
                                        <Filter
                                          className="mt-0.5 h-2.5 w-2.5 shrink-0"
                                          aria-hidden
                                        />
                                        <span>
                                          {t("rowFilters.tableFiltered", {
                                            rows: describeFilter(
                                              table.rowFilter.anyOf,
                                              rowWords,
                                            ),
                                          })}
                                        </span>
                                      </li>
                                    )}
                                    {(table.hiddenColumns ?? 0) > 0 && (
                                      <li
                                        className="flex items-center gap-1 pt-0.5 font-mono text-[10px] text-muted-foreground"
                                        data-testid={
                                          !isSchemaMode
                                            ? "explorer-hidden-columns"
                                            : undefined
                                        }
                                      >
                                        <EyeOff className="h-2.5 w-2.5 text-[var(--cb-amber)]" />
                                        {t("visualSchema.node.hiddenColumns", {
                                          count: table.hiddenColumns ?? 0,
                                        })}
                                      </li>
                                    )}
                                  </ul>
                                )}
                              </div>
                            );

                            if (disabled && table.reason) {
                              return (
                                <Tooltip key={table.assetId}>
                                  <TooltipTrigger asChild>{row}</TooltipTrigger>
                                  <TooltipContent>
                                    {table.reason}
                                  </TooltipContent>
                                </Tooltip>
                              );
                            }
                            return row;
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            ))
          )}
        </div>
      </ScrollArea>

      {/* Footer strip */}
      <div className="shrink-0 border-t border-border/50 bg-muted/30 px-3 py-1.5 font-mono text-[10px] text-muted-foreground">
        <div className="flex items-center justify-between gap-2">
          <span>
            {t("visualSchema.rail.tableCount", { count: totalTables })}
          </span>
          {isSchemaMode &&
            (selectedAssetIds.size > 0 && canEdit ? (
              <button
                type="button"
                onClick={addSelected}
                className="rounded-xs bg-foreground px-1.5 py-0.5 font-semibold text-background hover:opacity-90"
                data-testid="vs-add-selected-tables"
              >
                {t("visualSchema.rail.addSelected", {
                  count: selectedAssetIds.size,
                })}
              </button>
            ) : (
              <span className="truncate opacity-75">
                {t("visualSchema.rail.multiSelectHint")}
              </span>
            ))}
        </div>
      </div>
    </aside>
  );
}

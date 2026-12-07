"use client";

import * as React from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Columns3,
  CornerUpLeft,
  ExternalLink,
  Focus,
  Highlighter,
  X,
} from "lucide-react";
import { api, type ExploreColumnsResponseDto } from "@workspace/api-client";
import {
  columnPath,
  type ColumnPathStep,
  type ExploreColumnLink,
  type ExploreGraph,
} from "@workspace/case-board/explore";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@workspace/ui/components/tooltip";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import { columnAssetIds, constantOf, EXPLORE_COLUMNS_MAX, indirectOf, type ExploreColumnMode } from "@/lib/explore";

/**
 * The columns and column lineage of what a canvas shows, read once per set
 * of assets. Null until read, and on a canvas without tables.
 */
export function useExploreColumns(graph: ExploreGraph | null, enabled: boolean) {
  const ids = React.useMemo(() => (graph ? columnAssetIds(graph) : []), [graph]);
  return useColumnsFor(ids, enabled);
}

/**
 * The columns of these assets and the column lineage into and out of them
 * (Explore's canvas and Visual Schema's lineage overlay). Read again only
 * when the set of assets changes; null until read.
 */
export function useColumnsFor(assetIds: readonly string[], enabled: boolean) {
  const key = [...new Set(assetIds)].slice(0, EXPLORE_COLUMNS_MAX).join(",");
  const [data, setData] = React.useState<{ key: string; res: ExploreColumnsResponseDto } | null>(null);
  React.useEffect(() => {
    if (!enabled || !key) return;
    if (data?.key === key) return;
    const controller = new AbortController();
    api.explore
      .exploreControllerColumns({ exploreColumnsRequestDto: { assetIds: key.split(",") } }, { signal: controller.signal })
      .then((res) => setData({ key, res }))
      .catch(() => {
        // Column lineage annotates the canvas; without it the canvas still stands.
        if (!controller.signal.aborted) setData({ key, res: { assets: [], edges: [], truncated: false } });
      });
    return () => controller.abort();
    // `data` is only read to skip a repeat of the same question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);
  return data && data.key === key ? data.res : null;
}

/**
 * Columns, in the top bar: on (tables on the lineage band drawn as cards
 * with their columns, other assets as cards with their name), only (just
 * what column lines connect; off where there are none, with why), or off
 * (square nodes). On by default.
 */
export function ColumnsSwitch({
  mode,
  onMode,
  links,
  loading,
}: {
  mode: ExploreColumnMode;
  onMode: (mode: ExploreColumnMode) => void;
  /** Column lines on the canvas. */
  links: number;
  loading: boolean;
}) {
  const { t } = useTranslation();
  const none = !loading && links === 0;
  const options: { value: ExploreColumnMode; label: string; hint: string }[] = [
    { value: "auto", label: t("explore.columns.on"), hint: t("explore.columns.onHint") },
    { value: "only", label: t("explore.columns.only"), hint: t("explore.columns.onlyHint") },
    { value: "off", label: t("explore.columns.off"), hint: t("explore.columns.offHint") },
  ];
  return (
    <div
      role="group"
      aria-label={t("explore.columns.groupLabel")}
      className={cn(
        "flex h-9 shrink-0 items-stretch overflow-hidden rounded-[4px] border-2 border-border bg-card",
      )}
      data-testid="explore-columns-switch"
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="flex items-center gap-1.5 border-r-2 border-border px-2.5">
            <Columns3 className="size-3.5 shrink-0" aria-hidden />
            <span className="hidden font-mono text-[10px] tracking-[0.12em] uppercase @5xl/topbar:inline">
              {t("explore.columns.label")}
            </span>
            {links > 0 && (
              <span className="font-mono text-[13px] font-bold tabular-nums" data-testid="explore-columns-count">
                {links}
              </span>
            )}
          </span>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="max-w-[300px]">
          {none ? (
            <>
              <p className="font-semibold">{t("explore.columns.none")}</p>
              <p>{t("explore.columns.noneHint")}</p>
            </>
          ) : (
            t("explore.columns.count", { count: links })
          )}
        </TooltipContent>
      </Tooltip>
      {options.map((o) => (
        <Tooltip key={o.value}>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-pressed={mode === o.value}
              disabled={none && o.value === "only"}
              onClick={() => onMode(o.value)}
              className={cn(
                "px-2.5 font-mono text-[11px] font-semibold transition-colors disabled:cursor-default",
                "[&:not(:nth-child(2))]:border-l-2 [&:not(:nth-child(2))]:border-border",
                (none && mode === "only" ? "auto" : mode) === o.value
                  ? "bg-foreground text-background"
                  : "enabled:hover:bg-muted",
              )}
              data-testid={`explore-columns-${o.value}`}
            >
              {o.label}
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">{o.hint}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
}

const MICRO = "font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground";

/**
 * The selected column's lineage, in the Details panel: what it is computed
 * from and what is computed from it, each hop read left to right the way the
 * data moves (`orders.total → SUM → spend`), how it was learned and how sure
 * that is, and the SQL it was read from one click away. The canvas lights the
 * same path; "Show path only" leaves it alone there.
 */
export function ColumnTrace({
  graph,
  columns,
  assetId,
  column,
  isolate,
  onIsolate,
  onClear,
  onSelectColumn,
  onDiveIn,
  openHref,
  footer,
}: {
  /** More ways on, at the end (Visual Schema: open these tables in Explore). */
  footer?: React.ReactNode;
  graph: ExploreGraph;
  columns: ExploreColumnsResponseDto | null;
  assetId: string;
  column: string;
  isolate: boolean;
  onIsolate: (on: boolean) => void;
  onClear: () => void;
  onSelectColumn: (assetId: string, column: string) => void;
  /** Follow a line that leaves the canvas: dive into (or start from) that table. */
  onDiveIn?: (assetId: string) => void;
  openHref: (assetId: string) => string;
}) {
  const { t } = useTranslation();
  const path = React.useMemo(
    () => columnPath(graph.columnLinks ?? [], assetId, column),
    [assetId, column, graph.columnLinks],
  );
  const onCanvas = React.useMemo(() => new Set(graph.assets.map((a) => a.id)), [graph.assets]);
  const labels = React.useMemo(() => {
    const out = new Map<string, string>();
    for (const e of columns?.edges ?? []) {
      out.set(e.fromId, e.fromLabel);
      out.set(e.toId, e.toLabel);
    }
    for (const a of graph.assets) out.set(a.id, a.label);
    return out;
  }, [columns?.edges, graph.assets]);
  const sqlOf = React.useMemo(() => new Map((columns?.edges ?? []).map((e) => [e.id, e.sql ?? null])), [columns?.edges]);
  const nameOf = (id: string) => labels.get(id) ?? id;
  const indirect = columns ? indirectOf(columns, assetId) : [];
  const constant = columns ? constantOf(columns, assetId, column) : null;
  // Lines that leave the canvas: the table they go to, once each.
  const leaving = [...path.upstream, ...path.downstream]
    .map((s) => (onCanvas.has(s.link.source) ? s.link.target : s.link.source))
    .filter((id, i, all) => !onCanvas.has(id) && all.indexOf(id) === i);

  return (
    <div className="space-y-4 p-4" data-testid="explore-column-trace">
      <div className="space-y-1">
        <p className={MICRO}>{t("explore.columns.trace.title")}</p>
        <p className="break-words font-mono text-sm">
          <span className="text-muted-foreground">{nameOf(assetId)}.</span>
          <span className="font-semibold">{column}</span>
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <Button
          size="sm"
          variant={isolate ? "outline" : "default"}
          className="h-8 gap-1.5 rounded-[4px] text-xs"
          onClick={() => onIsolate(false)}
          aria-pressed={!isolate}
          data-testid="explore-column-highlight"
        >
          <Highlighter className="size-3.5" aria-hidden />
          {t("explore.columns.trace.highlight")}
        </Button>
        <Button
          size="sm"
          variant={isolate ? "default" : "outline"}
          className="h-8 gap-1.5 rounded-[4px] text-xs"
          onClick={() => onIsolate(true)}
          aria-pressed={isolate}
          data-testid="explore-column-isolate"
        >
          <Focus className="size-3.5" aria-hidden />
          {t("explore.columns.trace.isolate")}
        </Button>
        <Button size="sm" variant="ghost" className="h-8 gap-1.5 rounded-[4px] text-xs" onClick={onClear}>
          <X className="size-3.5" aria-hidden />
          {t("explore.columns.trace.clear")}
        </Button>
      </div>

      {constant && (
        <p className="rounded-[4px] border border-border p-2 font-mono text-xs" data-testid="explore-trace-constant">
          {[
            constant.aggregated ? t("explore.columns.trace.counted") : t("explore.columns.trace.constant"),
            ...constant.steps,
          ].join(" → ")}{" "}
          → <span className="font-semibold">{column}</span>
        </p>
      )}
      <TraceSection
        title={t("explore.columns.trace.computedFrom")}
        empty={constant ? null : t("explore.columns.trace.computedFromNone")}
        steps={path.upstream}
        nameOf={nameOf}
        sqlOf={sqlOf}
        onSelectColumn={onSelectColumn}
        testId="explore-trace-upstream"
      />
      <TraceSection
        title={t("explore.columns.trace.feeds")}
        empty={t("explore.columns.trace.feedsNone")}
        steps={path.downstream}
        nameOf={nameOf}
        sqlOf={sqlOf}
        onSelectColumn={onSelectColumn}
        testId="explore-trace-downstream"
      />

      {leaving.length > 0 && (
        <div className="space-y-1.5">
          {leaving.map((id) => (
            <div key={id} className="flex items-center gap-2 rounded-[4px] border border-dashed border-border p-2 text-xs">
              <CornerUpLeft className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">{t("explore.columns.trace.continuesIn", { name: nameOf(id) })}</span>
              {onDiveIn && (
                <Button size="sm" variant="outline" className="h-7 rounded-[4px] text-xs" onClick={() => onDiveIn(id)}>
                  {t("explore.columns.trace.diveIn")}
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      {indirect.length > 0 && (
        <div className="space-y-1.5">
          <p className={MICRO}>{t("explore.columns.trace.shapedBy")}</p>
          {indirect.map((x) => (
            <div key={x.from} className="space-y-1">
              <p className="font-mono text-xs">{x.columns.join(", ")}</p>
              <p className="text-[11px] text-muted-foreground">{t("explore.columns.trace.shapedByHint", { from: x.from })}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3 text-[11px]">
        {onCanvas.has(assetId) && (
          <a href={openHref(assetId)} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline">
            <ExternalLink className="size-3" aria-hidden />
            {t("explore.columns.trace.openTable")}
          </a>
        )}
        <a
          href="/docs/sources/lineage/column-level/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline"
        >
          {t("explore.columns.trace.howToRead")}
          <ExternalLink className="size-3" aria-hidden />
        </a>
        {footer}
      </div>
    </div>
  );
}

function TraceSection({
  title,
  empty,
  steps,
  nameOf,
  sqlOf,
  onSelectColumn,
  testId,
}: {
  title: string;
  /** Said when nothing is listed; null says nothing. */
  empty: string | null;
  steps: ColumnPathStep[];
  nameOf: (id: string) => string;
  sqlOf: Map<string, string | null>;
  onSelectColumn: (assetId: string, column: string) => void;
  testId: string;
}) {
  return (
    <div className="space-y-1.5" data-testid={testId}>
      <p className={MICRO}>
        {title} {steps.length > 0 && <span className="tabular-nums">· {steps.length}</span>}
      </p>
      {steps.length === 0 ? (
        empty && <p className="text-xs text-muted-foreground">{empty}</p>
      ) : (
        <ul className="space-y-1">
          {steps.map((s) => (
            <TraceStep key={`${s.link.id}:${s.depth}`} step={s} nameOf={nameOf} sql={sqlOf.get(s.link.edgeId) ?? null} onSelectColumn={onSelectColumn} />
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * One hop, read the way the data moves: `orders.total → SUM → vip.spend`.
 * Either end is a link: it traces that column instead.
 */
function TraceStep({
  step,
  nameOf,
  sql,
  onSelectColumn,
}: {
  step: ColumnPathStep;
  nameOf: (id: string) => string;
  sql: string | null;
  onSelectColumn: (assetId: string, column: string) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);
  const l: ExploreColumnLink = step.link;
  // Stored outermost first; the value meets the innermost first.
  const fns = [...(l.steps ?? [])].reverse();
  const hasDetail = Boolean(l.transform || sql);
  const end = (id: string, col: string) => (
    <button
      type="button"
      onClick={() => onSelectColumn(id, col)}
      className="text-left hover:underline"
      title={`${nameOf(id)}.${col}`}
    >
      <span className="text-muted-foreground">{shortName(nameOf(id))}.</span>
      <span className="font-semibold">{col}</span>
    </button>
  );
  return (
    <li className="rounded-[4px] border border-border bg-card p-2 text-xs" style={{ marginLeft: (step.depth - 1) * 10 }}>
      <div className="flex flex-wrap items-center gap-1 font-mono">
        {end(l.source, l.sourceColumn)}
        {fns.map((name, i) => (
          <React.Fragment key={`${name}:${i}`}>
            <ArrowRight className="size-3 text-muted-foreground" aria-hidden />
            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
              {name}
            </Badge>
          </React.Fragment>
        ))}
        <ArrowRight className="size-3 text-muted-foreground" aria-hidden />
        {end(l.target, l.targetColumn)}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1">
        <Badge variant="outline" className="text-[10px]">
          {t(`explore.columns.transform.${l.type}` as TranslationKey)}
        </Badge>
        {l.method && (
          <Badge variant="outline" className="text-[10px] text-muted-foreground" title={t("explore.columns.trace.learned")}>
            {t(`explore.columns.method.${l.method}` as TranslationKey)}
            {l.confidence != null ? ` · ${Math.round(l.confidence * 100)}%` : ""}
          </Badge>
        )}
        {hasDetail && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="ml-auto inline-flex items-center gap-0.5 text-[11px] text-muted-foreground hover:text-foreground"
            aria-expanded={open}
          >
            {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
            {t("explore.columns.trace.sql")}
          </button>
        )}
      </div>
      {open && (
        <div className="mt-1.5 space-y-1.5">
          {l.transform && <pre className="whitespace-pre-wrap rounded bg-muted px-2 py-1 font-mono text-[11px]">{l.transform}</pre>}
          {sql && (
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded border border-border px-2 py-1 font-mono text-[11px] text-muted-foreground">
              {sql}
            </pre>
          )}
        </div>
      )}
    </li>
  );
}

/** "warehouse.sales.orders" → "orders": the table is what reads in a chain. */
function shortName(label: string): string {
  const parts = label.split(".");
  return parts[parts.length - 1] ?? label;
}

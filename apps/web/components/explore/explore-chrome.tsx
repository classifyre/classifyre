"use client";

import * as React from "react";
import { ArrowLeft, ChevronDown, PanelRightClose, PanelRightOpen } from "lucide-react";
import { EXPLORE_KINDS, KindLine, type ExploreKind, type ExploreSpotlight, type ExploreWords } from "@workspace/case-board/explore";
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@workspace/ui/components/breadcrumb";
import { Button } from "@workspace/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@workspace/ui/components/select";
import { cn } from "@workspace/ui/lib/utils";
import { DirectionSwitch, HopLadder } from "@/components/case-board/ui/trace-controls";
import { Segmented } from "@/components/discover/segmented";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import {
  EXPLORE_SCOPES,
  EXPLORE_VIEWS,
  type ExploreScope,
  type ExploreViewName,
  type TraceDirection,
} from "@/lib/explore";

/** The side panel's tabs, in order. */
export type ExploreDrawer = "details" | "suggestions" | "find" | "marks";
const DRAWERS: ExploreDrawer[] = ["details", "suggestions", "find", "marks"];

/** Steps traced; past the last one means as far as it goes. */
const DEPTHS = [1, 2, 3, 4, 6];
const depthLabel = (depth: number) => (depth >= 6 ? "∞" : String(depth));

/**
 * What the canvas shows, in one row and in the main map's own controls: which
 * connections, how far to trace them, columns or not; on the right which side
 * of the source they are on, where a dive has led, and the page's own actions.
 */
export function ExploreToolbar({
  view,
  custom,
  counts,
  onView,
  trace,
  columns,
  scope,
  onScope,
  trail,
  actions,
}: {
  view: ExploreViewName | null;
  /** Kinds were chosen by hand: no view is the current one. */
  custom: boolean;
  counts: Record<ExploreViewName, number> | null;
  onView: (view: ExploreViewName) => void;
  trace?: React.ReactNode;
  columns?: React.ReactNode;
  scope?: ExploreScope;
  onScope?: (scope: ExploreScope) => void;
  trail?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <header
      className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b-2 border-border bg-background px-3 py-2"
      data-testid="explore-top-bar"
    >
      <Segmented<ExploreViewName>
        label={t("explore.view.show")}
        value={custom ? undefined : (view ?? undefined)}
        onChange={onView}
        options={EXPLORE_VIEWS.map((v) => ({
          value: v,
          label: t(`explore.views.${v}` as TranslationKey),
          hint: t(`explore.viewHints.${v}` as TranslationKey),
          count: counts?.[v],
          testId: `view-${v}`,
        }))}
        testId="explore-view"
      />
      {trace}
      {columns}
      <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2">
        {trail}
        {scope && onScope && <ScopeSelect scope={scope} onScope={onScope} />}
        {actions}
      </div>
    </header>
  );
}

/** All connections, those that stay inside the source, or those that leave it. */
function ScopeSelect({ scope, onScope }: { scope: ExploreScope; onScope: (scope: ExploreScope) => void }) {
  const { t } = useTranslation();
  return (
    <Select value={scope} onValueChange={(next) => onScope(next as ExploreScope)}>
      <SelectTrigger
        className="h-9 w-auto min-w-[130px] shrink-0 rounded-[4px] border-2 border-border"
        aria-label={t("explore.scope.label")}
        title={t("explore.scope.label")}
        data-testid="explore-scope"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {EXPLORE_SCOPES.map((value) => (
          <SelectItem key={value} value={value} data-testid={`explore-scope-${value}`}>
            {t(`explore.scope.${value}` as TranslationKey)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Where diving in has led, on the right: the level before this one and this
 * one; every level further back sits behind the ellipsis, which lists them
 * all. Dives can go deep, and a full trail would push everything else off
 * the bar.
 */
export function ExploreTrail({
  levels,
  current,
  onBack,
}: {
  levels: string[];
  current: string;
  onBack: (index: number) => void;
}) {
  const { t } = useTranslation();
  const last = levels.length - 1;
  const hidden = levels.slice(0, Math.max(0, last));
  const crumb = "max-w-[10rem] truncate rounded-[3px] px-1 text-sm hover:bg-muted hover:text-foreground";
  return (
    <Breadcrumb aria-label={t("explore.trail")} className="min-w-0" data-testid="explore-trail">
      <BreadcrumbList className="flex-nowrap text-sm">
        {hidden.length > 0 && (
          <>
            <BreadcrumbItem className="shrink-0">
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="inline-flex size-7 items-center justify-center rounded-[4px] hover:bg-muted"
                  aria-label={t("explore.trailEarlier")}
                  title={t("explore.trailEarlier")}
                  data-testid="explore-trail-more"
                >
                  <BreadcrumbEllipsis className="size-7" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-w-80">
                  {hidden.map((label, i) => (
                    <DropdownMenuItem key={i} onSelect={() => onBack(i)}>
                      <span className="truncate">{label}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
          </>
        )}
        <BreadcrumbItem className="shrink-0">
          <button type="button" onClick={() => onBack(last)} className={crumb} title={t("explore.diveOut", { name: levels[last] ?? "" })}>
            {levels[last]}
          </button>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem className="min-w-0">
          <BreadcrumbPage className="block max-w-[16rem] truncate text-sm font-bold" title={current}>
            {current}
          </BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}

/** How far and which way to trace, and the kinds drawn when no view fits. */
export function ExploreTracePopover({
  kinds,
  depth,
  direction,
  words,
  onKinds,
  onDepth,
  onDirection,
}: {
  kinds: ReadonlySet<ExploreKind>;
  depth: number;
  direction: TraceDirection;
  words: ExploreWords;
  onKinds: (kinds: ExploreKind[]) => void;
  onDepth: (depth: number) => void;
  onDirection: (direction: TraceDirection) => void;
}) {
  const { t } = useTranslation();
  const toggle = (kind: ExploreKind) => {
    const next = kinds.has(kind) ? [...kinds].filter((k) => k !== kind) : [...kinds, kind];
    onKinds(next.length ? next : [kind]);
  };
  const traced = kinds.has("lineage") || kinds.has("links");
  const way = t(`caseBoard.connections.${direction === "up" ? "upstream" : direction === "down" ? "downstream" : "both"}` as TranslationKey);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-[4px] border-2 border-border bg-card px-2.5 text-sm hover:bg-muted"
          title={t("explore.view.trace")}
          data-testid="explore-trace"
        >
          <span className="text-muted-foreground">{t("explore.view.steps")}</span>
          {way} · {depthLabel(depth)}
          <ChevronDown className="size-3.5" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-[70vh] w-80 space-y-4 overflow-y-auto rounded-[4px] border-2 p-4 shadow-none">
        <Section title={t("explore.view.trace")}>
          <DirectionSwitch value={direction} onChange={onDirection} />
          <HopLadder<number>
            value={depth}
            label={t("explore.view.trace")}
            disabled={!traced}
            options={DEPTHS.map((value) => ({ value, label: depthLabel(value) }))}
            onChange={onDepth}
          />
          <p className="text-xs text-muted-foreground">{t("explore.view.traceHint")}</p>
        </Section>
        <Section title={t("explore.view.kinds")}>
          <div className="grid grid-cols-2 gap-1.5">
            {EXPLORE_KINDS.map((kind) => {
              const on = kinds.has(kind);
              return (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(kind)}
                  title={t(`explore.kindHint.${kind}` as TranslationKey)}
                  data-testid={`kind-${kind}`}
                  className={cn(
                    "flex items-center gap-2 rounded-[4px] border-2 px-2 py-1.5 text-left text-xs",
                    on ? "border-foreground bg-card" : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{words.kinds[kind]}</span>
                  <KindLine kind={kind} muted={!on} />
                </button>
              );
            })}
          </div>
        </Section>
      </PopoverContent>
    </Popover>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-xs font-bold">{title}</h3>
      {children}
    </section>
  );
}

/**
 * What is on the canvas and what its lines mean, the main map's legend: click
 * a kind to light it, again to see everything.
 */
export function ExploreLegend({
  text,
  kinds,
  counts,
  spotlight,
  onSpotlight,
  words,
  open,
  onPanel,
}: {
  text: string | null;
  kinds: ExploreKind[];
  counts: Partial<Record<ExploreKind, number>> | null;
  spotlight: ExploreSpotlight | null;
  onSpotlight: (next: ExploreSpotlight | null) => void;
  words: ExploreWords;
  /** Whether the side panel is open. */
  open: boolean;
  onPanel: () => void;
}) {
  const { t } = useTranslation();
  const label = t(open ? "explore.railCollapse" : "explore.railExpand");
  return (
    <section
      className="flex shrink-0 items-start gap-2 border-b-2 border-border bg-card px-2 py-1.5"
      aria-label={t("explore.ledger")}
      data-testid="explore-legend"
    >
      <div className="flex max-h-[92px] min-w-0 flex-1 flex-wrap items-center gap-x-1 gap-y-0.5 overflow-y-auto">
        <p className="mr-2 flex min-h-7 items-center px-1 text-xs text-muted-foreground" role="status" data-testid="explore-guide">
          {text}
        </p>
        {counts &&
          kinds.map((kind) => {
            const on = spotlight === kind;
            const count = counts[kind] ?? 0;
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={on}
                disabled={!count && !on}
                title={on ? t("explore.spotlightClear") : t(`explore.kindHint.${kind}` as TranslationKey)}
                onClick={() => onSpotlight(on ? null : kind)}
                data-testid={`legend-${kind}`}
                className={cn(
                  "flex h-7 items-center gap-1.5 rounded-[3px] px-2 text-xs disabled:opacity-50",
                  on ? "bg-accent text-accent-foreground" : "enabled:hover:bg-muted",
                )}
              >
                <KindLine kind={kind} />
                {words.kinds[kind]}
                <span className="font-mono text-[11px] tabular-nums opacity-70">{count.toLocaleString()}</span>
              </button>
            );
          })}
      </div>
      <button
        type="button"
        onClick={onPanel}
        aria-expanded={open}
        aria-label={label}
        title={label}
        className="flex size-7 shrink-0 items-center justify-center rounded-[3px] hover:bg-muted"
        data-testid="explore-panel-toggle"
      >
        {open ? <PanelRightClose className="size-4" aria-hidden /> : <PanelRightOpen className="size-4" aria-hidden />}
      </button>
    </section>
  );
}

/** Beside the canvas: one steady panel with a tab for each thing it holds. */
export function ExplorePanel({
  drawer,
  onDrawer,
  badges,
  back,
  children,
}: {
  drawer: ExploreDrawer;
  onDrawer: (next: ExploreDrawer) => void;
  badges: Partial<Record<ExploreDrawer, number>>;
  /** Back to the list a detail was opened from, in the same tab. */
  back?: { label: string; onBack: () => void };
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <aside
      className="flex w-[320px] max-w-[85vw] shrink-0 flex-col border-l-2 border-border bg-card max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-20"
      aria-label={t("explore.rail")}
      data-testid="explore-drawer"
    >
      <div role="tablist" aria-label={t("explore.rail")} className="flex h-10 shrink-0 items-stretch border-b-2 border-border px-1">
        {DRAWERS.map((kind) => {
          const on = drawer === kind;
          const badge = badges[kind] ?? 0;
          return (
            <button
              key={kind}
              type="button"
              role="tab"
              aria-selected={on}
              title={t(`explore.drawer.${kind}` as TranslationKey)}
              onClick={() => onDrawer(kind)}
              data-testid={`explore-rail-${kind}`}
              className={cn(
                "-mb-0.5 flex min-w-0 items-center gap-1 border-b-2 px-2 text-xs",
                on ? "border-foreground font-bold" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <span className="truncate">{t(`explore.tab.${kind}` as TranslationKey)}</span>
              {badge > 0 && <span className="font-mono text-[11px] font-normal tabular-nums opacity-70">{badge > 99 ? "99+" : badge}</span>}
            </button>
          );
        })}
      </div>
      {back && (
        <div className="shrink-0 border-b-2 border-border px-2 py-1">
          <Button size="sm" variant="ghost" className="h-7 gap-1.5 rounded-[4px] px-2 text-xs" onClick={back.onBack} data-testid="explore-drawer-back">
            <ArrowLeft className="size-3.5" aria-hidden />
            {back.label}
          </Button>
        </div>
      )}
      <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto">
        {children}
      </div>
    </aside>
  );
}

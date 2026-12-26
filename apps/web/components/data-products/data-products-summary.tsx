"use client";

import type { ReactNode } from "react";
import { Skeleton } from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import { DayBars } from "@/components/governance/day-bars";
import {
  invertedSkeletonClass,
  tileActiveClass,
  tileIdleClass,
  tileMutedText,
} from "@/components/panel-card";
import { useTranslation } from "@/hooks/use-translation";
import {
  isServedProduct,
  type DataProductSummaryDto,
} from "@/lib/data-products";

/** The dashboard counts and links to these together. */
export const NEEDS_ATTENTION = "degraded,blocked,unavailable";
const ATTENTION = new Set(NEEDS_ATTENTION.split(","));

export type ProductTotals = {
  products: number;
  live: number;
  workflow: number;
  external: number;
  reads: number;
  previous: number;
  days: number;
  perDay: number[];
  attention: number;
  degraded: number;
  blocked: number;
  unavailable: number;
  certified: number;
  promoted: number;
  unpublished: number;
};

/** What the strip counts, for the products the list's other filters leave. */
export function productTotals(
  products: readonly DataProductSummaryDto[],
): ProductTotals {
  const days = products.find((p) => p.usage)?.usage.days ?? 30;
  const perDay = Array.from({ length: days }, () => 0);
  const totals: ProductTotals = {
    products: products.length,
    live: 0,
    workflow: 0,
    external: 0,
    reads: 0,
    previous: 0,
    days,
    perDay,
    attention: 0,
    degraded: 0,
    blocked: 0,
    unavailable: 0,
    certified: 0,
    promoted: 0,
    unpublished: 0,
  };
  for (const product of products) {
    if (product.buildKind === "external") totals.external++;
    else if (product.buildKind === "workflow") totals.workflow++;
    else totals.live++;
    if (product.usage) {
      totals.reads += product.usage.reads;
      totals.previous += product.usage.previous;
      product.usage.perDay.forEach((value, index) => {
        if (index < perDay.length) perDay[index]! += value;
      });
    }
    if (!isServedProduct(product)) totals.unpublished++;
    else if (ATTENTION.has(product.healthStatus)) {
      totals.attention++;
      if (product.healthStatus === "degraded") totals.degraded++;
      if (product.healthStatus === "blocked") totals.blocked++;
      if (product.healthStatus === "unavailable") totals.unavailable++;
    }
    if (product.badge === "certified") totals.certified++;
    if (product.badge === "promoted") totals.promoted++;
  }
  return totals;
}

/** "+12%", "−40%", "new", or "even" — the reads against the period before. */
function change(reads: number, previous: number): string | null {
  if (previous === 0) return reads > 0 ? "new" : null;
  const percent = Math.round(((reads - previous) / previous) * 100);
  if (percent === 0) return "±0%";
  return `${percent > 0 ? "+" : "−"}${Math.abs(percent)}%`;
}

/**
 * The numbers over the list, small: what the filters leave, how much of it
 * is read, and what needs looking at. Each follows the search and filters;
 * a tile that is a filter itself counts as if it were not set, so it says
 * what choosing it would leave (as the severity cards on Findings).
 */
export function DataProductsSummary({
  totals,
  loading,
  health,
  badge,
  onHealthChange,
  onBadgeChange,
}: {
  totals: ProductTotals | null;
  loading: boolean;
  health: string;
  badge: string;
  onHealthChange: (value: string) => void;
  onBadgeChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const n = (value: number | undefined) =>
    loading || value === undefined ? null : value.toLocaleString();
  const delta = totals ? change(totals.reads, totals.previous) : null;
  const unfiltered = health === "ALL" && badge === "ALL";

  return (
    <div
      className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      data-testid="dp-summary"
    >
      <SummaryTile
        label={t("dataProducts.summary.products")}
        value={n(totals?.products)}
        sub={
          totals &&
          t("dataProducts.summary.productsSub", {
            live: totals.live.toLocaleString(),
            workflow: totals.workflow.toLocaleString(),
            external: totals.external.toLocaleString(),
          })
        }
        active={unfiltered}
        onClick={() => {
          onHealthChange("ALL");
          onBadgeChange("ALL");
        }}
        testId="dp-summary-products"
      />
      <SummaryTile
        label={t("dataProducts.summary.reads", { days: totals?.days ?? 30 })}
        value={n(totals?.reads)}
        sub={
          totals &&
          (totals.reads === 0 && totals.previous === 0
            ? t("dataProducts.summary.readsNone")
            : delta === "new"
              ? t("dataProducts.summary.readsNew")
              : t("dataProducts.summary.readsChange", {
                  change: delta ?? "±0%",
                  previous: totals.previous.toLocaleString(),
                }))
        }
        aside={
          totals && !loading && totals.reads > 0 ? (
            <DayBars
              className="h-8 w-24 shrink-0"
              label={t("dataProducts.usage.trend", {
                reads: totals.reads,
                days: totals.days,
                previous: totals.previous,
              })}
              days={totals.perDay.map((value) => ({ value }))}
            />
          ) : null
        }
        testId="dp-summary-reads"
      />
      <SummaryTile
        label={t("dataProducts.summary.attention")}
        value={n(totals?.attention)}
        sub={
          totals &&
          (totals.attention === 0
            ? t("dataProducts.summary.attentionNone")
            : t("dataProducts.summary.attentionSub", {
                degraded: totals.degraded.toLocaleString(),
                blocked: totals.blocked.toLocaleString(),
                unavailable: totals.unavailable.toLocaleString(),
              }))
        }
        warn={Boolean(totals && totals.attention > 0)}
        active={health === NEEDS_ATTENTION}
        onClick={() =>
          onHealthChange(health === NEEDS_ATTENTION ? "ALL" : NEEDS_ATTENTION)
        }
        testId="dp-summary-attention"
      />
      <SummaryTile
        label={t("dataProducts.summary.certified")}
        value={n(totals?.certified)}
        sub={
          totals &&
          t("dataProducts.summary.certifiedSub", {
            promoted: totals.promoted.toLocaleString(),
            unpublished: totals.unpublished.toLocaleString(),
          })
        }
        active={badge === "certified"}
        onClick={() =>
          onBadgeChange(badge === "certified" ? "ALL" : "certified")
        }
        testId="dp-summary-certified"
      />
    </div>
  );
}

function SummaryTile({
  label,
  value,
  sub,
  aside,
  active = false,
  warn = false,
  onClick,
  testId,
}: {
  label: string;
  /** null while loading. */
  value: string | null;
  sub: string | null;
  aside?: ReactNode;
  active?: boolean;
  /** Something here needs looking at: the number says so in red. */
  warn?: boolean;
  onClick?: () => void;
  testId: string;
}) {
  const body = (
    <span className="flex w-full items-end justify-between gap-3">
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block font-mono text-[11px] uppercase tracking-[0.16em]",
            tileMutedText(active),
          )}
        >
          {label}
        </span>
        {value === null ? (
          <Skeleton
            className={cn("mt-1 h-7 w-16", active && invertedSkeletonClass)}
          />
        ) : (
          <span
            className={cn(
              "mt-1 block text-2xl font-black leading-none tabular-nums",
              warn && !active && "text-destructive",
            )}
            style={{ fontFamily: "var(--font-hero)" }}
          >
            {value}
          </span>
        )}
        {value === null || sub === null ? (
          <Skeleton
            className={cn("mt-1.5 h-3.5 w-32", active && invertedSkeletonClass)}
          />
        ) : (
          <span
            className={cn("mt-1 block truncate text-xs", tileMutedText(active))}
          >
            {sub}
          </span>
        )}
      </span>
      {aside}
    </span>
  );

  const className = cn(
    "flex min-w-0 rounded-[6px] border-2 px-4 py-3 text-left",
    active ? tileActiveClass : tileIdleClass,
  );
  if (!onClick) {
    return (
      <div className={cn(className, "hover:bg-card")} data-testid={testId}>
        {body}
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        className,
        "cursor-pointer outline-none transition-transform hover:-translate-y-px focus-visible:ring-2 focus-visible:ring-ring/50 motion-reduce:transition-none",
      )}
      data-testid={testId}
    >
      {body}
    </button>
  );
}

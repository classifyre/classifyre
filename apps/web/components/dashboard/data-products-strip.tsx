"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Package,
  ShieldCheck,
} from "lucide-react";
import { PanelCard, microLabelClass } from "@/components/panel-card";
import { useTranslation } from "@/hooks/use-translation";
import { isServedProduct, useDataProducts } from "@/lib/data-products";
import { useNsPath } from "@/lib/ns-path";

/**
 * Compact Data Products summary strip on the workspace dashboard: surfaces
 * Certified, Healthy, Degraded, and Blocked counts and links directly into the
 * filtered Data Products storefront.
 */
export function DataProductsStrip({ enabled }: { enabled: boolean }) {
  if (!enabled) return null;
  return <DataProductsStripInner />;
}

function DataProductsStripInner() {
  const { t } = useTranslation();
  const nsPath = useNsPath();
  const { data: products, loading } = useDataProducts();

  if (loading && products.length === 0) {
    return null;
  }

  let certified = 0;
  let healthy = 0;
  let degraded = 0;
  let blocked = 0;

  for (const product of products) {
    if (!isServedProduct(product)) continue;
    if (product.badge === "certified") certified += 1;
    if (product.healthStatus === "healthy") healthy += 1;
    else if (product.healthStatus === "degraded") degraded += 1;
    else if (
      product.healthStatus === "blocked" ||
      product.healthStatus === "unavailable"
    ) {
      blocked += 1;
    }
  }

  return (
    <PanelCard
      className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
      data-testid="dashboard-data-products-strip"
    >
      <div className="flex items-center gap-2.5">
        <Package className="size-4 text-muted-foreground" aria-hidden />
        <span className={microLabelClass}>
          {t("dashboard.dataProductsStrip.label")}
        </span>
        <span className="font-mono text-sm font-bold tabular-nums">
          {products.length}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs">
        <Link
          href={nsPath("/data-products?badge=certified")}
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-border px-2.5 py-1 transition-colors hover:bg-muted"
          data-testid="dashboard-dp-certified"
        >
          <ShieldCheck className="size-3.5 text-[var(--accent-ink)]" aria-hidden />
          <span className="text-muted-foreground">
            {t("dashboard.dataProductsStrip.certified")}
          </span>
          <span className="font-mono font-bold tabular-nums">{certified}</span>
        </Link>

        <Link
          href={nsPath("/data-products?health=healthy")}
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-border px-2.5 py-1 transition-colors hover:bg-muted"
          data-testid="dashboard-dp-healthy"
        >
          <CheckCircle2 className="size-3.5 text-[var(--accent-ink)]" aria-hidden />
          <span className="text-muted-foreground">
            {t("dashboard.dataProductsStrip.healthy")}
          </span>
          <span className="font-mono font-bold tabular-nums">{healthy}</span>
        </Link>

        <Link
          href={nsPath("/data-products?health=degraded")}
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-border px-2.5 py-1 transition-colors hover:bg-muted"
          data-testid="dashboard-dp-degraded"
        >
          <AlertTriangle className="size-3.5 text-amber-600 dark:text-amber-400" aria-hidden />
          <span className="text-muted-foreground">
            {t("dashboard.dataProductsStrip.degraded")}
          </span>
          <span className="font-mono font-bold tabular-nums">{degraded}</span>
        </Link>

        <Link
          href={nsPath("/data-products?health=blocked")}
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-border px-2.5 py-1 transition-colors hover:bg-muted"
          data-testid="dashboard-dp-blocked"
        >
          <Ban className="size-3.5 text-destructive" aria-hidden />
          <span className="text-muted-foreground">
            {t("dashboard.dataProductsStrip.blocked")}
          </span>
          <span className="font-mono font-bold tabular-nums">{blocked}</span>
        </Link>
      </div>

      <Link
        href={nsPath("/data-products")}
        className="inline-flex items-center gap-1 font-mono text-xs font-semibold uppercase tracking-[0.08em] text-foreground underline-offset-4 hover:underline"
        data-testid="dashboard-dp-open-storefront"
      >
        {t("dashboard.dataProductsStrip.openStorefront")}
        <ArrowUpRight className="size-3.5" aria-hidden />
      </Link>
    </PanelCard>
  );
}

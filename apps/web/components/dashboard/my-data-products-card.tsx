"use client";

import Link from "next/link";
import { PanelCard, panelHeadingClass } from "@/components/panel-card";
import {
  DataProductBadgePill,
  DataProductHealthPill,
  DataProductLifecycleBadge,
  DataProductSunsetPill,
} from "@/components/data-products/data-product-badges";
import { useTranslation } from "@/hooks/use-translation";
import { isServedProduct, useDataProducts } from "@/lib/data-products";
import { useNsPath } from "@/lib/ns-path";

const SHOWN = 6;

/**
 * The Data Products this person answers for: as owner, steward, or member
 * of the owning team. Unhealthy, suspended and ending ones first. Shows only
 * when there is at least one.
 */
export function MyDataProductsCard({ className }: { className?: string }) {
  const { t } = useTranslation();
  const href = useNsPath();
  const { data: products, loading } = useDataProducts({ mine: true });
  if (loading || products.length === 0) return null;

  const attention = (p: (typeof products)[number]) =>
    (isServedProduct(p) && p.healthStatus !== "healthy" ? 4 : 0) +
    (p.certification && p.certification.state !== "active" ? 2 : 0) +
    (p.sunset ? 1 : 0);
  const sorted = [...products].sort((a, b) => attention(b) - attention(a));

  return (
    <PanelCard
      className={`space-y-3 ${className ?? ""}`}
      data-testid="dashboard-my-data-products"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className={panelHeadingClass}>
          {t("dashboard.myDataProducts.title")}
        </h2>
        <Link
          href={href("/data-products?mine=true")}
          className="font-mono text-[10px] uppercase tracking-wide text-muted-foreground hover:text-foreground hover:underline"
        >
          {t("dashboard.myDataProducts.all", { count: products.length })}
        </Link>
      </div>
      <ul className="divide-y divide-border">
        {sorted.slice(0, SHOWN).map((p) => (
          <li
            key={p.id}
            className="flex flex-wrap items-center justify-between gap-2 py-2"
            data-testid={`dashboard-my-dp-${p.slug}`}
          >
            <Link
              href={href(`/data-products/${p.id}`)}
              className="min-w-0 truncate text-sm font-semibold underline-offset-4 hover:underline"
            >
              {p.name}
            </Link>
            <span className="flex flex-wrap items-center gap-1.5">
              <DataProductBadgePill
                badge={p.badge}
                certification={p.certification}
              />
              {isServedProduct(p) ? (
                <DataProductHealthPill status={p.healthStatus} />
              ) : (
                <DataProductLifecycleBadge status={p.lifecycleStatus} />
              )}
              <DataProductSunsetPill sunset={p.sunset} />
            </span>
          </li>
        ))}
      </ul>
    </PanelCard>
  );
}

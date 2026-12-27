"use client";

import { Button } from "@workspace/ui/components";
import { PanelCard, panelHeadingClass } from "@/components/panel-card";
import { useTranslation } from "@/hooks/use-translation";
import type { DataProductDto } from "@/lib/data-products";
import { ReadinessBadge } from "./metric-words";
import { usePublishedMetrics } from "./use-product-metrics";

const SHOWN = 4;

/** The first metrics on the overview, and the way to all of them. */
export function MetricsCard({
  product,
  onOpen,
}: {
  product: DataProductDto;
  onOpen: (metric: string | null) => void;
}) {
  const { t } = useTranslation();
  const { published } = usePublishedMetrics(product.id, product.currentVersion);
  // It repeats the tab: while it loads, or when it cannot, the tab says so.
  if (!published?.metrics.length) return null;
  return (
    <PanelCard className="space-y-3" data-testid="dp-metrics-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={panelHeadingClass}>{t("dataProducts.metrics.title")}</h2>
        <Button size="sm" variant="outline" onClick={() => onOpen(null)}>
          {t("dataProducts.metrics.seeAll")} ({published.metrics.length})
        </Button>
      </div>
      <ul className="divide-y divide-border">
        {published.metrics.slice(0, SHOWN).map((metric) => (
          <li
            key={metric.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
          >
            <div className="min-w-0 flex-1 basis-64">
              <button
                type="button"
                className="cursor-pointer text-left text-sm font-semibold underline-offset-4 hover:underline"
                onClick={() => onOpen(metric.name)}
              >
                {metric.label}
              </button>
              <p className="line-clamp-1 text-xs text-muted-foreground">
                {metric.description}
              </p>
            </div>
            <ReadinessBadge readiness={metric.readiness} />
          </li>
        ))}
      </ul>
    </PanelCard>
  );
}

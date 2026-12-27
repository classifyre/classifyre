"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import { apiErrorMessage, type DataProductDto } from "@/lib/data-products";
import { discardMetricsDraft, fetchMetricsDraft } from "@/lib/product-metrics";
import { ConfirmDialog } from "../confirm-dialog";
import { PublishMetricsDialog } from "./publish-metrics-dialog";

/** What editors changed about the metrics that readers do not have yet. */
export function UnpublishedMetrics({
  product,
  onChanged,
}: {
  product: DataProductDto;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const [publishing, setPublishing] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const metrics = product.unpublishedMetrics.filter(
    (one) => one.what === "metric",
  );
  const count = (change: string) =>
    metrics.filter((one) => one.change === change).length;
  const counts = {
    added: count("added"),
    removed: count("removed"),
    calculation: count("calculation"),
  };
  const other =
    product.unpublishedMetrics.length -
    counts.added -
    counts.removed -
    counts.calculation;
  const changes = Object.entries({ ...counts, other })
    .filter(([, n]) => n > 0)
    .map(([kind, n]) =>
      t(
        `dataProducts.metrics.unpublished.${kind as keyof typeof counts | "other"}`,
        { count: n },
      ),
    )
    .join(", ");

  const discard = async () => {
    try {
      const { draftVersion } = await fetchMetricsDraft(product.id);
      await discardMetricsDraft(product.id, draftVersion);
      toast.success(t("dataProducts.metrics.unpublished.discardedToast"));
      onChanged();
    } catch (cause) {
      toast.error(await apiErrorMessage(cause));
    }
  };

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[4px] border-2 border-border bg-muted/40 px-4 py-2.5 text-sm"
      data-testid="dp-unpublished-metrics"
    >
      <p className="min-w-0">
        {t("dataProducts.metrics.unpublished.note", { changes })}
      </p>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setDiscarding(true)}
          data-testid="metrics-discard"
        >
          {t("dataProducts.metrics.unpublished.discard")}
        </Button>
        <Button
          size="sm"
          onClick={() => setPublishing(true)}
          data-testid="metrics-publish"
        >
          {t("dataProducts.metrics.unpublished.publish")}
        </Button>
      </div>
      <ConfirmDialog
        open={discarding}
        onOpenChange={setDiscarding}
        title={t("dataProducts.metrics.unpublished.discardTitle")}
        description={t("dataProducts.metrics.unpublished.discardDesc")}
        action={t("dataProducts.metrics.unpublished.discard")}
        onConfirm={() => void discard()}
        testId="metrics-discard-confirm"
      />
      <PublishMetricsDialog
        product={product}
        open={publishing}
        onOpenChange={setPublishing}
        onPublished={onChanged}
      />
    </div>
  );
}

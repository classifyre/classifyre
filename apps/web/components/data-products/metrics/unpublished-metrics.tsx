"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import { apiErrorMessage, type DataProductDto } from "@/lib/data-products";
import { discardMetricsDraft, fetchMetricsDraft } from "@/lib/product-metrics";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { NoteWithActions } from "../version-parts";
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
    <>
      <NoteWithActions
        testId="dp-unpublished-metrics"
        actions={
          <>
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
          </>
        }
      >
        {t("dataProducts.metrics.unpublished.note", { changes })}
      </NoteWithActions>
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
    </>
  );
}

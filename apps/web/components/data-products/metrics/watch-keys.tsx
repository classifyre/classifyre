"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@workspace/api-client";
import { Button } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import { apiErrorMessage } from "@/lib/data-products";
import type { ProductMetricsDto } from "@/lib/product-metrics";
import { NoteWithActions } from "../version-parts";

type PublishedTable = ProductMetricsDto["tables"][number];

/**
 * The check looked at the keys once. This offers the quality rule that keeps
 * looking: a key that repeats later makes sums count rows twice. It goes away
 * when every key is watched, and is not shown to people who may not add rules.
 */
export function WatchKeys({ tables }: { tables: readonly PublishedTable[] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<PublishedTable[]>([]);
  const [busy, setBusy] = useState(false);

  const find = useCallback(async () => {
    const checked = await Promise.all(
      tables
        .filter((table) => table.assetId && table.key.length > 0)
        .map(async (table) => {
          const quality = await api.governance.governanceControllerAssetQuality(
            { id: table.assetId! },
          );
          const key = [...table.key].sort().join();
          const watched = quality.rules.some(
            (rule) =>
              rule.metric === "duplicateValues" &&
              (rule.columnName
                ? rule.columnName === key
                : [...(rule.arguments.properties ?? [])].sort().join() === key),
          );
          return quality.canGovern && !watched ? [table] : [];
        }),
    );
    return checked.flat();
  }, [tables]);

  useEffect(() => {
    let alive = true;
    find()
      .then((found) => alive && setOpen(found))
      // An offer: whoever cannot read the rules is not bothered with it.
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [find]);

  if (open.length === 0) return null;

  const watch = async () => {
    setBusy(true);
    try {
      for (const { assetId, key } of open) {
        await api.governance.governanceControllerCreateQualityRule({
          id: assetId!,
          saveQualityRuleDto: {
            name: t("dataProducts.metrics.watchKeys.ruleName", {
              columns: key.join(", "),
            }),
            dimension: "uniqueness",
            type: "library",
            metric: "duplicateValues",
            operator: "mustBe",
            threshold: 0,
            severity: "HIGH",
            ...(key.length === 1
              ? { columnName: key[0] }
              : { arguments: { properties: key } }),
          },
        });
      }
      toast.success(t("dataProducts.metrics.watchKeys.done"));
    } catch (cause) {
      toast.error(await apiErrorMessage(cause));
    } finally {
      setOpen(await find().catch(() => []));
      setBusy(false);
    }
  };

  return (
    <NoteWithActions
      testId="metrics-watch-keys"
      actions={
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void watch()}
          data-testid="metrics-watch-keys-add"
        >
          {busy && (
            <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden />
          )}
          {t("dataProducts.metrics.watchKeys.add")}
        </Button>
      }
    >
      {t("dataProducts.metrics.watchKeys.note", {
        tables: open.map((table) => table.label).join(", "),
      })}
    </NoteWithActions>
  );
}

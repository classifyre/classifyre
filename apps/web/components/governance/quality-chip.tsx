"use client";

import { Gauge } from "lucide-react";
import { ToneBadge } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import { qualityTone } from "@/lib/quality-status";

/**
 * An asset's data quality at a glance: its score, how many checks fail now
 * and how many could not be measured. Failing checks read red, a full pass
 * lime, nothing measured yet grey.
 */
export function QualityChip({
  quality,
  className,
}: {
  quality:
    | {
        rules: number;
        failing: number;
        unmeasured: number;
        score?: number | null;
      }
    | null
    | undefined;
  className?: string;
}) {
  const { t } = useTranslation();
  if (!quality || quality.rules === 0) return null;
  return (
    <ToneBadge
      tone={qualityTone(quality)}
      className={`gap-1 ${className ?? ""}`}
      data-testid="quality-chip"
      data-failing={quality.failing}
      data-unmeasured={quality.unmeasured}
      title={t("governance.qualityChip.hint", {
        rules: quality.rules,
        failing: quality.failing,
      })}
    >
      <Gauge className="h-3 w-3" aria-hidden />
      {quality.score === null || quality.score === undefined
        ? t("governance.qualityChip.unmeasured")
        : t("governance.qualityChip.score", { score: quality.score })}
      {quality.failing > 0 && (
        <span className="font-semibold">
          · {t("governance.qualityChip.failing", { count: quality.failing })}
        </span>
      )}
      {quality.unmeasured > 0 &&
        quality.score !== null &&
        quality.score !== undefined && (
          <span className="font-semibold">
            ·{" "}
            {t("governance.quality.notMeasured", { count: quality.unmeasured })}
          </span>
        )}
    </ToneBadge>
  );
}

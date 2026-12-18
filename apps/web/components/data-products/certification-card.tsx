"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import { ToneBadge } from "@workspace/ui/components";
import { PanelCard, panelHeadingClass } from "@/components/panel-card";
import { useTranslation } from "@/hooks/use-translation";
import type { DataProductDto } from "@/lib/data-products";

/** What a product has, and still needs, before it can be certified. */
export function CertificationCard({
  gate,
}: {
  gate: DataProductDto["certificationGate"];
}) {
  const { t } = useTranslation();
  return (
    <PanelCard className="space-y-3 text-xs" data-testid="dp-certification">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className={panelHeadingClass}>
          {t("dataProducts.lifecycleDialog.gateTitle")}
        </h3>
        <ToneBadge tone={gate.passed ? "done" : "changed"}>
          {t("dataProducts.lifecycleDialog.gateCount", {
            passed: gate.checks.filter((check) => check.passed).length,
            total: gate.checks.length,
          })}
        </ToneBadge>
      </div>
      <ul className="space-y-2">
        {gate.checks.map((check) => (
          <li key={check.key} className="flex items-start gap-2">
            {check.passed ? (
              <CheckCircle2
                className="mt-px size-3.5 shrink-0 text-accent-ink"
                aria-label={t("dataProducts.lifecycleDialog.checkPassed")}
              />
            ) : (
              <XCircle
                className="mt-px size-3.5 shrink-0 text-destructive"
                aria-label={t("dataProducts.lifecycleDialog.checkOpen")}
              />
            )}
            <span>{check.message}</span>
          </li>
        ))}
      </ul>
    </PanelCard>
  );
}

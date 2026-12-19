"use client";

import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { ToneBadge } from "@workspace/ui/components";
import { PanelCard, panelHeadingClass } from "@/components/panel-card";
import { useTranslation } from "@/hooks/use-translation";
import type { DataProductDto } from "@/lib/data-products";

/** What a product has, and still needs, before it can be certified. */
export function CertificationCard({
  gate,
  certification,
}: {
  gate: DataProductDto["certificationGate"];
  /** While certified: whether it holds right now. */
  certification?: DataProductDto["certification"];
}) {
  const { t } = useTranslation();
  const held = certification && certification.state !== "active";
  return (
    <PanelCard className="space-y-3 text-xs" data-testid="dp-certification">
      {held && (
        <p
          className="flex items-start gap-2 rounded-[4px] border border-[var(--cb-amber)]/50 bg-[var(--cb-amber)]/10 p-2"
          data-testid="dp-certification-state"
          data-state={certification.state}
        >
          <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
          <span>
            <span className="font-semibold">
              {t(`dataProducts.certification.state.${certification.state as "suspended"}`)}
            </span>
            {": "}
            {certification.reason ??
              t(`dataProducts.certification.hint.${certification.state as "suspended"}`)}
          </span>
        </p>
      )}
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

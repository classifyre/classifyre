"use client";

import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Code2,
  Package,
  ShieldCheck,
  Sparkles,
  Table2,
} from "lucide-react";
import { ToneBadge } from "@workspace/ui/components";
import type { StatusTone } from "@workspace/ui/lib/status-tone";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";

export const HEALTH_TONE: Record<string, StatusTone> = {
  healthy: "done",
  ok: "done",
  degraded: "changed",
  blocked: "error",
  unavailable: "error",
  retired: "archived",
};

export const LIFECYCLE_TONE: Record<string, StatusTone> = {
  draft: "idle",
  active: "done",
  deprecated: "changed",
  retired: "archived",
};

export function DataProductHealthPill({ status }: { status: string }) {
  const { t } = useTranslation();
  const key = status.toLowerCase();
  const Icon =
    key === "healthy" || key === "ok"
      ? CheckCircle2
      : key === "blocked"
        ? Ban
        : AlertTriangle;
  return (
    <ToneBadge tone={HEALTH_TONE[key] ?? "neutral"} data-testid="dp-health-pill">
      <Icon className="mr-1 inline h-3 w-3" aria-hidden />
      {t(`dataProducts.health.${key}` as TranslationKey)}
    </ToneBadge>
  );
}

export function DataProductBadgePill({ badge }: { badge: string }) {
  const { t } = useTranslation();
  if (badge === "certified") {
    return (
      <ToneBadge tone="done" data-testid="dp-certified-badge">
        <ShieldCheck className="mr-1 inline h-3 w-3" aria-hidden />
        {t("dataProducts.badge.certified")}
      </ToneBadge>
    );
  }
  if (badge === "promoted") {
    return (
      <ToneBadge tone="fresh" data-testid="dp-promoted-badge">
        <Sparkles className="mr-1 inline h-3 w-3" aria-hidden />
        {t("dataProducts.badge.promoted")}
      </ToneBadge>
    );
  }
  return null;
}

export function DataProductLifecycleBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  const key = status.toLowerCase();
  return (
    <ToneBadge tone={LIFECYCLE_TONE[key] ?? "idle"}>
      {t(`dataProducts.lifecycle.${key}` as TranslationKey)}
    </ToneBadge>
  );
}

export function OutputPortTypeBadge({ portType }: { portType: string }) {
  const { t } = useTranslation();
  if (portType === "governed_table") {
    return (
      <ToneBadge tone="active">
        <Table2 className="mr-1 inline h-3 w-3" aria-hidden />
        {t("dataProducts.portType.governed_table")}
      </ToneBadge>
    );
  }
  return (
    <ToneBadge tone="fresh">
      <Code2 className="mr-1 inline h-3 w-3" aria-hidden />
      {t("dataProducts.portType.live_sql")}
    </ToneBadge>
  );
}

export function DataProductTypeBadge() {
  const { t } = useTranslation();
  return (
    <ToneBadge tone="fresh">
      <Package className="mr-1 inline h-3 w-3" aria-hidden />
      {t("dataProducts.badge.product")}
    </ToneBadge>
  );
}

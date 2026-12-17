"use client";

import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Code2,
  Package,
  PencilRuler,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { ToneBadge } from "@workspace/ui/components";
import type { StatusTone } from "@workspace/ui/lib/status-tone";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";

export type DataProductHealthStatus =
  | "draft"
  | "healthy"
  | "degraded"
  | "blocked"
  | "unavailable"
  | "retired";

export type OutputPortRuntimeStatus =
  | "draft"
  | "ok"
  | "degraded"
  | "blocked"
  | "unavailable"
  | "retired";

export type DataProductLifecycleStatus =
  | "proposed"
  | "draft"
  | "active"
  | "deprecated"
  | "retired";

export type DataProductBadge = "none" | "promoted" | "certified";

export const HEALTH_TONE: Record<
  DataProductHealthStatus | OutputPortRuntimeStatus,
  StatusTone
> = {
  draft: "idle",
  healthy: "done",
  ok: "done",
  degraded: "changed",
  blocked: "error",
  unavailable: "error",
  retired: "archived",
};

export const LIFECYCLE_TONE: Record<DataProductLifecycleStatus, StatusTone> = {
  proposed: "changed",
  draft: "idle",
  active: "done",
  deprecated: "changed",
  retired: "archived",
};

function isHealthKey(
  value: string,
): value is DataProductHealthStatus | OutputPortRuntimeStatus {
  return value in HEALTH_TONE;
}

function isLifecycleKey(value: string): value is DataProductLifecycleStatus {
  return value in LIFECYCLE_TONE;
}

export function DataProductHealthPill({ status }: { status: string }) {
  const { t } = useTranslation();
  const key = status.toLowerCase();
  const tone: StatusTone = isHealthKey(key) ? HEALTH_TONE[key] : "neutral";
  const Icon =
    key === "healthy" || key === "ok"
      ? CheckCircle2
      : key === "draft"
        ? PencilRuler
        : key === "blocked"
        ? Ban
        : AlertTriangle;
  return (
    <ToneBadge tone={tone} data-testid="dp-health-pill">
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
  const tone: StatusTone = isLifecycleKey(key) ? LIFECYCLE_TONE[key] : "idle";
  return (
    <ToneBadge tone={tone}>
      {t(`dataProducts.lifecycle.${key}` as TranslationKey)}
    </ToneBadge>
  );
}

export function OutputPortTypeBadge() {
  const { t } = useTranslation();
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

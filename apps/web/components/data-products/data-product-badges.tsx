"use client";

import {
  AlertTriangle,
  Ban,
  CalendarClock,
  CheckCircle2,
  Code2,
  NotebookPen,
  Package,
  PencilRuler,
  ShieldCheck,
  Sparkles,
  Workflow,
} from "lucide-react";
import {
  ToneBadge,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components";
import { formatDate } from "@/lib/date";
import type { StatusTone } from "@workspace/ui/lib/status-tone";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";

export type DataProductHealthStatus =
  "draft" | "healthy" | "degraded" | "blocked" | "unavailable" | "retired";

export type OutputPortRuntimeStatus =
  "draft" | "ok" | "degraded" | "blocked" | "unavailable" | "retired";

export type DataProductLifecycleStatus =
  "proposed" | "draft" | "active" | "deprecated" | "retired";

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

export function DataProductBadgePill({
  badge,
  certification,
}: {
  badge: string;
  /** Whether a Certified badge holds right now, and why not. */
  certification?: { state: string; reason: string | null } | null;
}) {
  const { t } = useTranslation();
  if (badge === "certified") {
    const state = certification?.state ?? "active";
    if (state === "suspended" || state === "recertify") {
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <span data-testid="dp-certified-badge" data-state={state}>
              <ToneBadge tone="changed">
                <AlertTriangle className="mr-1 inline h-3 w-3" aria-hidden />
                {t(`dataProducts.certification.state.${state}`)}
              </ToneBadge>
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            {certification?.reason ??
              t(`dataProducts.certification.hint.${state}`)}
          </TooltipContent>
        </Tooltip>
      );
    }
    return (
      <ToneBadge
        tone="done"
        data-testid="dp-certified-badge"
        data-state="active"
      >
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

const BUILT = {
  live_sql: { icon: Code2, label: "dataProducts.portType.live_sql" },
  workflow: { icon: NotebookPen, label: "dataProducts.portType.workflow" },
  external_table: {
    icon: Workflow,
    label: "dataProducts.portType.external_table",
  },
} as const;

/**
 * How a port is built: SQL Classifyre runs, a table one of its workflows
 * builds, or a table built elsewhere.
 */
export function OutputPortTypeBadge({
  portType = "live_sql",
  byWorkflow = false,
}: {
  portType?: string;
  byWorkflow?: boolean;
}) {
  const { t } = useTranslation();
  const { icon: Icon, label } =
    BUILT[
      byWorkflow
        ? "workflow"
        : portType === "external_table"
          ? "external_table"
          : "live_sql"
    ];
  return (
    <ToneBadge tone="fresh" data-testid="dp-port-type">
      <Icon className="mr-1 inline h-3 w-3" aria-hidden />
      {t(label)}
    </ToneBadge>
  );
}

/** Only for a product that shares tables: live query is what one expects. */
export function DataProductBuildKindBadge({
  buildKind,
}: {
  buildKind?: string;
}) {
  if (buildKind !== "external" && buildKind !== "workflow") return null;
  return (
    <OutputPortTypeBadge
      portType="external_table"
      byWorkflow={buildKind === "workflow"}
    />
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

/** A deprecated product's end: "Ends 3 Mar · use EU Revenue". */
export function DataProductSunsetPill({
  sunset,
}: {
  sunset?: {
    at: Date;
    replacement: { name: string } | null;
  } | null;
}) {
  const { t } = useTranslation();
  if (!sunset) return null;
  return (
    <ToneBadge tone="changed" data-testid="dp-sunset-pill">
      <CalendarClock className="mr-1 inline h-3 w-3" aria-hidden />
      {sunset.replacement
        ? t("dataProducts.sunset.pillWithReplacement", {
            date: formatDate(sunset.at),
            name: sunset.replacement.name,
          })
        : t("dataProducts.sunset.pill", { date: formatDate(sunset.at) })}
    </ToneBadge>
  );
}

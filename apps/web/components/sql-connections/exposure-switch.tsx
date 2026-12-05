"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, Lock, Plug, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Badge, Button } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import { ActorChip } from "@/components/actor-chip";
import { useNsPath } from "@/lib/ns-path";
import { formatDate } from "@/lib/date";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { setExposure, type DataConnectionExposureDto } from "@/lib/sql-connections";

/**
 * Open to SQL connections, or not (opt-in, DQ §5.7): BI tools reach a table
 * only once it or its source is opened (respecting per-table overrides).
 * Its owner, a steward or an admin switches it; everyone else sees the state.
 */
export function ExposureSwitch({
  target,
  exposure,
  canChange,
  onChange,
  compact = false,
}: {
  target: { type: "asset" | "source"; id: string };
  exposure: DataConnectionExposureDto;
  canChange: boolean;
  onChange: (next: DataConnectionExposureDto) => void;
  /** Compact banner form for inline dialogs and toolbars. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const nsPath = useNsPath();
  // An override only matters when it differs from the source's rule.
  const differs =
    target.type === "asset" &&
    exposure.overridden &&
    exposure.open !== exposure.sourceOpen;
  const overrides = target.type === "source" ? (exposure.overrides ?? []) : [];

  const run = async (open: boolean, options?: { inherit?: boolean }) => {
    setSaving(true);
    try {
      const next = await setExposure(target, open, options);
      onChange(next);
      toast.success(
        options?.inherit
          ? t("sqlConnections.resetToSourceDone")
          : next.open
            ? t("sqlConnections.opened")
            : t("sqlConnections.closed"),
      );
    } catch (caught) {
      toast.error(
        await extractApiErrorMessage(caught, t("sqlConnections.failed")),
      );
    } finally {
      setSaving(false);
    }
  };

  const hint = (() => {
    if (target.type === "source") {
      return exposure.open
        ? t("sqlConnections.openSourceHint")
        : t("sqlConnections.closedSourceHint");
    }
    if (exposure.open) {
      if (exposure.inheritedFromSource) {
        return t("sqlConnections.openViaSource");
      }
      return differs
        ? t("sqlConnections.openOverrideHint")
        : t("sqlConnections.openHint");
    }
    return differs
      ? t("sqlConnections.closedOverrideHint")
      : t("sqlConnections.closedHint");
  })();

  const statusLabel = (() => {
    if (exposure.open) {
      if (target.type === "asset" && exposure.inheritedFromSource) {
        return t("sqlConnections.stateOpenInherited");
      }
      if (differs) {
        return t("sqlConnections.stateOpenOverride");
      }
      return t("sqlConnections.stateOpen");
    }
    if (differs) {
      return t("sqlConnections.stateClosedOverride");
    }
    return t("sqlConnections.stateClosed");
  })();

  return (
    <div
      className={`flex flex-col gap-3 rounded-[6px] border-2 border-border bg-muted/25 ${
        compact ? "p-3" : "p-3.5"
      }`}
      data-testid="sql-exposure"
      data-open={exposure.open ? "true" : "false"}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-foreground">
              {target.type === "asset"
                ? t("sqlConnections.exposureTable")
                : t("sqlConnections.exposureSource")}
            </span>
            <Badge
              variant={exposure.open ? "default" : "outline"}
              className="rounded-[4px] font-mono text-[10px] uppercase tracking-[0.08em]"
              data-testid="sql-exposure-status"
            >
              {statusLabel}
            </Badge>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {hint}
          </p>
          {exposure.open && exposure.openedAt && (
            <p className="flex flex-wrap items-center gap-1 pt-0.5 text-xs text-muted-foreground">
              {t("sqlConnections.openedAt", {
                when: formatDate(exposure.openedAt),
              })}
              {exposure.openedBy && <ActorChip actorRef={exposure.openedBy} />}
            </p>
          )}
        </div>
        {canChange && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={exposure.open ? "outline" : "default"}
              disabled={saving}
              onClick={() => void run(!exposure.open)}
              data-testid="sql-exposure-toggle"
            >
              {saving ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : exposure.open ? (
                <Lock className="mr-1.5 h-3.5 w-3.5" />
              ) : (
                <Plug className="mr-1.5 h-3.5 w-3.5" />
              )}
              {exposure.open
                ? t("sqlConnections.closeAction")
                : t("sqlConnections.openAction")}
            </Button>
            {target.type === "asset" && exposure.overridden && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={saving}
                onClick={() => void run(exposure.sourceOpen, { inherit: true })}
                data-testid="sql-exposure-reset"
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                {t("sqlConnections.resetToSource")}
              </Button>
            )}
          </div>
        )}
      </div>
      {overrides.length > 0 && (
        <div
          className="space-y-1.5 border-t-2 border-border pt-3"
          data-testid="sql-exposure-overrides"
        >
          <p className="text-xs font-semibold text-foreground">
            {t("sqlConnections.overridesTitle", { count: overrides.length })}
          </p>
          <p className="text-xs text-muted-foreground">
            {exposure.open
              ? t("sqlConnections.overridesLeadOpen")
              : t("sqlConnections.overridesLeadClosed")}
          </p>
          <ul className="flex flex-col gap-1">
            {overrides.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2"
              >
                <Link
                  href={nsPath(`/assets/${item.id}`)}
                  className="min-w-0 truncate text-sm font-medium underline-offset-2 hover:underline"
                >
                  {item.name}
                </Link>
                <Badge
                  variant={item.open ? "default" : "outline"}
                  className="rounded-[4px] font-mono text-[10px] uppercase tracking-[0.08em]"
                >
                  {item.open
                    ? t("sqlConnections.stateOpenOverride")
                    : t("sqlConnections.stateClosedOverride")}
                </Badge>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * Prominent inline button for Data tabs / Query views: lets an owner, steward
 * or SQL-connection admin open (or close) the source/table directly without
 * leaving for Governance. Renders nothing if the caller cannot change it.
 */
export function InlineSqlExposureButton({
  target,
  exposure,
  canChange,
  onChange,
}: {
  target: { type: "asset" | "source"; id: string };
  exposure: DataConnectionExposureDto | null | undefined;
  canChange: boolean;
  onChange: (next: DataConnectionExposureDto) => void;
}) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);

  if (!canChange || !exposure) return null;

  const toggle = async () => {
    setSaving(true);
    try {
      const next = await setExposure(target, !exposure.open);
      onChange(next);
      toast.success(
        next.open ? t("sqlConnections.opened") : t("sqlConnections.closed"),
      );
    } catch (caught) {
      toast.error(
        await extractApiErrorMessage(caught, t("sqlConnections.failed")),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Button
      type="button"
      size="sm"
      variant={exposure.open ? "outline" : "default"}
      disabled={saving}
      onClick={() => void toggle()}
      data-testid="inline-sql-exposure-toggle"
    >
      {saving ? (
        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
      ) : exposure.open ? (
        <Plug className="mr-1.5 h-3.5 w-3.5" />
      ) : (
        <Plug className="mr-1.5 h-3.5 w-3.5" />
      )}
      {exposure.open
        ? t("sqlConnections.openBadgeAction")
        : t("sqlConnections.openAction")}
    </Button>
  );
}

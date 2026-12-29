"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Package, Workflow, type LucideIcon } from "lucide-react";
import { StateChip } from "@workspace/case-board/components/state-chip";
import { SUBJECT_STATE_TONE, type SubjectState } from "@workspace/case-board/components/subject-card";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import { formatDate, formatRelative } from "@/lib/date";
import {
  affectedPath,
  leadSignal,
  type AffectedObject,
  type AffectedSignal,
  type AffectedType,
} from "@/lib/incidents";
import { useNsPath } from "@/lib/ns-path";
import { getSourceIcon } from "@/lib/source-type-icon";

export function affectedIcon(ref: { type: AffectedType; sourceType?: string | null }): LucideIcon {
  if (ref.type === "workflow") return Workflow;
  if (ref.type === "data_product") return Package;
  return getSourceIcon(ref.sourceType ?? "") as LucideIcon;
}

/** The words for signals and states, in the reader's language. */
export function useAffectedText() {
  const { t } = useTranslation();
  return React.useMemo(() => {
    const what = (signal: AffectedSignal): string =>
      signal.kind === "data_product_health"
        ? t(`incidents.health.${signal.details.status ?? "degraded"}` as TranslationKey)
        : t(`incidents.signals.${signal.kind}` as TranslationKey);
    /** How bad, in numbers: "4 in a row", "812 findings, usually 40". */
    const numbers = ({ details }: AffectedSignal): string | null => {
      if (details.failures && details.failures > 1) return t("incidents.inARow", { count: details.failures });
      if (details.findings !== undefined && details.usual !== undefined) {
        return t("incidents.spike", {
          findings: details.findings.toLocaleString(),
          usual: details.usual.toLocaleString(),
        });
      }
      return null;
    };
    const when = (signal: AffectedSignal): string =>
      signal.recoveredAt
        ? t("incidents.recoveredWhen", { when: formatRelative(signal.recoveredAt) })
        : t("incidents.startedWhen", { when: formatRelative(signal.firstSeenAt) });
    return {
      what,
      numbers,
      when,
      why: ({ details }: AffectedSignal): string | null =>
        details.reason ? t(`incidents.reasons.${details.reason}` as TranslationKey) : null,
      line: (signal: AffectedSignal): string => [what(signal), when(signal)].join(" · "),
      kind: (type: AffectedObject["type"]): string => t(`incidents.types.${type}`),
      state: (state: SubjectState): string => t(`incidents.states.${state}`),
    };
  }, [t]);
}

/** Everything that is or was wrong with one object, newest first. */
export function SignalList({ signals }: { signals: readonly AffectedSignal[] }) {
  const text = useAffectedText();
  const { t } = useTranslation();
  const nsPath = useNsPath();
  if (signals.length === 0) return <p className="text-xs text-muted-foreground">{t("incidents.noSignals")}</p>;
  return (
    <ul className="space-y-2" data-testid="signal-list">
      {signals.map((signal) => (
        <li
          key={signal.id}
          className={cn(
            "space-y-0.5 rounded-[4px] border-2 border-border px-3 py-2 text-xs",
            !signal.recoveredAt && "border-l-destructive",
          )}
        >
          <p className="font-semibold">{text.what(signal)}</p>
          {text.why(signal) && <p>{text.why(signal)}</p>}
          <p
            className="text-muted-foreground"
            title={`${formatDate(signal.firstSeenAt)} – ${formatDate(signal.recoveredAt ?? signal.lastSeenAt)}`}
          >
            {[text.numbers(signal), text.when(signal)].filter(Boolean).join(" · ")}
          </p>
          {signal.path && (
            <Link href={nsPath(signal.path)} className="inline-flex items-center gap-1 pt-0.5 font-medium hover:underline">
              {t("incidents.seeWhy")} <ArrowRight className="size-3" aria-hidden />
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

/** One affected object as a row: icon, name, what is wrong, state. */
export function AffectedRow({
  affected,
  onOpen,
  actions,
}: {
  affected: AffectedObject;
  /** Click on the name; without it the name links to the object's page. */
  onOpen?: () => void;
  actions?: React.ReactNode;
}) {
  const text = useAffectedText();
  const nsPath = useNsPath();
  const Icon = affectedIcon(affected);
  const signal = leadSignal(affected);
  return (
    <div className="flex items-center gap-2" data-testid="affected-row" data-state={affected.state}>
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-label={text.kind(affected.type)} />
      <div className="min-w-0 flex-1">
        {onOpen || affected.state === "missing" ? (
          <button
            type="button"
            onClick={onOpen}
            disabled={!onOpen}
            className="block max-w-full truncate text-left text-sm font-medium enabled:hover:underline"
          >
            {affected.name}
          </button>
        ) : (
          <Link href={nsPath(affectedPath(affected))} className="block truncate text-sm font-medium hover:underline">
            {affected.name}
          </Link>
        )}
        <p className="truncate text-[11px] text-muted-foreground">
          {signal ? text.line(signal) : text.kind(affected.type)}
        </p>
      </div>
      {affected.state !== "none" && (
        <StateChip tone={SUBJECT_STATE_TONE[affected.state]}>{text.state(affected.state)}</StateChip>
      )}
      {actions}
    </div>
  );
}

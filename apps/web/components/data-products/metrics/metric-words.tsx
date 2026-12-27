"use client";

import { ToneBadge } from "@workspace/ui/components";
import type { StatusTone } from "@workspace/ui/lib/status-tone";
import { useInstanceSettings } from "@/components/instance-settings-provider";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import { languageIntlTag } from "@/lib/locale-detection";
import {
  semanticsOf,
  type MetricDraftState,
  type MetricReadinessDto,
  type SemanticChangeDto,
  type SemanticProblemDto,
  type SemanticsDraftDto,
} from "@/lib/product-metrics";

export function useNumberLanguage(): string {
  return languageIntlTag(useInstanceSettings().resolvedLanguage);
}

/** One word for "do I get this number", with its tone (never colour alone). */
const READINESS: Record<string, { tone: StatusTone; key: TranslationKey }> = {
  ready: { tone: "done", key: "dataProducts.metrics.readiness.ready" },
  ready_filtered: {
    tone: "fresh",
    key: "dataProducts.metrics.readiness.readyFiltered",
  },
  refused: { tone: "changed", key: "dataProducts.metrics.readiness.refused" },
  no_access: {
    tone: "neutral",
    key: "dataProducts.metrics.readiness.noAccess",
  },
  unavailable: {
    tone: "error",
    key: "dataProducts.metrics.readiness.unavailable",
  },
};

export function ReadinessBadge({
  readiness,
}: {
  readiness: MetricReadinessDto | null;
}) {
  const { t } = useTranslation();
  if (!readiness) {
    return (
      <ToneBadge tone="neutral" dot data-testid="metric-readiness-draft">
        {t("dataProducts.metrics.readiness.unpublished")}
      </ToneBadge>
    );
  }
  const { tone, key } = READINESS[readiness.state] ?? READINESS.unavailable!;
  return (
    <ToneBadge
      tone={tone}
      dot
      data-testid={`metric-readiness-${readiness.state}`}
    >
      {t(key)}
    </ToneBadge>
  );
}

const CHANGE_TONE: Record<MetricDraftState, StatusTone> = {
  added: "fresh",
  changed: "changed",
  removed: "error",
};

export function MetricChangeBadge({ change }: { change: MetricDraftState }) {
  const { t } = useTranslation();
  return (
    <ToneBadge tone={CHANGE_TONE[change]} data-testid={`metric-${change}`}>
      {t(`dataProducts.metrics.change.${change}`)}
    </ToneBadge>
  );
}

/** Why somebody gets no number, or only one about their rows. */
export function useReadinessReason(): (
  readiness: MetricReadinessDto,
  tableLabel: (id: string | undefined) => string,
) => string | null {
  const { t } = useTranslation();
  return (readiness, tableLabel) => {
    const table = tableLabel(readiness.portId);
    if (readiness.state === "ready") return null;
    if (readiness.state === "ready_filtered") {
      return t("dataProducts.metrics.reason.readyFiltered");
    }
    if (readiness.state === "unavailable") {
      return t("dataProducts.metrics.reason.unavailable", { table });
    }
    if (readiness.state === "no_access") {
      return t("dataProducts.metrics.reason.noAccess", { table });
    }
    if (readiness.code === "metric_key_masked") {
      return t("dataProducts.metrics.reason.keyMasked", { table });
    }
    if (readiness.code === "metric_hidden_column" || !readiness.column) {
      return t("dataProducts.metrics.reason.hiddenColumn");
    }
    return t("dataProducts.metrics.reason.masked", {
      column: readiness.column,
      table,
    });
  };
}

/** What a version changes, in one line each. */
export function useChangeText(): (change: SemanticChangeDto) => string {
  const { t } = useTranslation();
  return ({ what, change, name, from }) => {
    const known = `dataProducts.metrics.changes.${what}.${change}`;
    return t(known as TranslationKey, { name, from: from || "–" });
  };
}

/** What keeps a draft from being published, in the words of the app. */
export function useProblemText(
  draft: SemanticsDraftDto | null,
): (problem: SemanticProblemDto) => string {
  const { t } = useTranslation();
  const semantics = draft ? semanticsOf(draft) : null;
  const tableLabel = (id: string | null | undefined) =>
    draft?.tables.find((table) => table.id === id)?.label ??
    t("dataProducts.metrics.aTable");
  return (problem) => {
    const metric = semantics?.metrics.find(
      (one) => one.id === problem.metricId,
    );
    const link = semantics?.links.find((one) => one.id === problem.linkId);
    const [rows = "", different = ""] = (problem.detail ?? "").split("/");
    const place = link ? "link" : metric ? "metric" : "table";
    const params = {
      metric:
        metric?.label || metric?.name || t("dataProducts.metrics.unnamed"),
      table: tableLabel(problem.portId ?? metric?.table),
      from: tableLabel(link?.from),
      to: tableLabel(link?.to),
      column: problem.column ?? "",
      detail: problem.detail ?? "",
      rows,
      different,
    };
    const own = PLACED.has(problem.code)
      ? `dataProducts.metrics.problems.${problem.code}.${place}`
      : `dataProducts.metrics.problems.${problem.code}`;
    const text = t(own as TranslationKey, params);
    // A new kind of problem the app has no words for yet.
    return text === own ? problem.message : text;
  };
}

/** Said differently about a metric, a table and a link. */
const PLACED = new Set([
  "port_gone",
  "column_gone",
  "needs_clear",
  "not_readable",
  "calculation",
]);

/** What a version did to the metrics, keys and links. */
export function VersionMetricChanges({
  changes,
}: {
  changes: readonly SemanticChangeDto[];
}) {
  const { t } = useTranslation();
  const changeText = useChangeText();
  return (
    <section className="space-y-1.5" data-testid="dp-version-metrics">
      <h4 className="text-sm font-semibold">
        {t("dataProducts.metrics.versions.title")}
      </h4>
      <ul className="list-disc space-y-0.5 pl-5 text-sm">
        {changes.map((change, index) => (
          <li key={index}>{changeText(change)}</li>
        ))}
      </ul>
    </section>
  );
}

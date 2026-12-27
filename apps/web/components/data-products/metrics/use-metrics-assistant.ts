"use client";

import * as React from "react";
import type {
  AssistantProductMetricsAction,
  AssistantUiAction,
} from "@workspace/schemas/assistant";
import type { EmbeddedSurface } from "@/components/embedded-assistant/surface";
import { useEmbeddedAssistant } from "@/components/embedded-assistant/use-embedded-assistant";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import { apiErrorMessage, type DataProductDto } from "@/lib/data-products";
import {
  fetchMetricSuggestions,
  formatMetric,
  semanticsOf,
  type ProductMetricsDto,
  type SemanticMetric,
  type Semantics,
} from "@/lib/product-metrics";
import {
  metricsForChat,
  proposedCalculation,
  suggestionsForChat,
} from "@/lib/product-metrics-chat";
import { draftProblems } from "./metric-check";
import { useNumberLanguage } from "./metric-words";
import type { MetricsDraftApi } from "./use-product-metrics";

/**
 * A form over the draft that holds what is not saved yet. The chat sees what
 * is in it, never writes over it, and shows in it what it changed.
 */
export interface MetricsForm {
  /** The draft with what the form holds. */
  semantics: Semantics;
  /** The metric that is open in it. */
  metric?: SemanticMetric;
  /** Saves what the form holds, where the next save would undo the chat. */
  flush?: () => Promise<void>;
  /** The open metric after the chat, or undo, changed the draft. */
  show?: (metric: SemanticMetric | null) => void;
}

interface Snapshot {
  semantics: Semantics;
  metricId: string | null;
}

const proposalOf = (actions: readonly AssistantUiAction[]) =>
  actions.find(
    (action): action is AssistantProductMetricsAction =>
      action.type === "set_product_metrics",
  );

/** The chat of the Metrics tab: one for the list, the page of a metric and the keys. */
export function useMetricsAssistant({
  product,
  api,
  published,
  canEdit,
  onSaved,
}: {
  product: DataProductDto;
  api: MetricsDraftApi;
  published: ProductMetricsDto | null;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const language = useNumberLanguage();
  const { draft } = api;
  /** The form that is open, if one is; it registers itself. */
  const form = React.useRef<MetricsForm | null>(null);
  const page = React.useRef({ product, api, published, onSaved });
  page.current = { product, api, published, onSaved };
  const suggested = React.useRef<ReturnType<
    typeof fetchMetricSuggestions
  > | null>(null);

  const metrics = draft ? semanticsOf(draft).metrics.length : 0;
  const keyless = draft
    ? draft.tables.filter(
        (table) => !semanticsOf(draft).tables[table.id]?.key.length,
      ).length
    : 0;
  const problems = draft ? draftProblems(draft).length : 0;

  const greeting = React.useMemo<EmbeddedSurface["greeting"]>(() => {
    const move = (id: string, kind: "question" | "change", key: string) => ({
      id,
      kind,
      label: t(`embeddedAssistant.metrics.ask.${key}` as TranslationKey),
    });
    const build = {
      ...move("build", "change", "build"),
      prefill: t("embeddedAssistant.metrics.ask.buildPrefill"),
    };
    if (metrics === 0) {
      return {
        text: t("embeddedAssistant.metrics.empty"),
        suggestions: [
          move("suggest", "change", "suggest"),
          build,
          move("tables", "question", "tables"),
        ],
      };
    }
    return {
      text: [
        t("embeddedAssistant.metrics.greeting"),
        ...(problems > 0 ? [t("embeddedAssistant.metrics.problems")] : []),
      ].join(" "),
      suggestions: [
        ...(problems > 0 ? [move("fix", "change", "fix")] : []),
        ...(keyless > 0 ? [move("keys", "change", "keys")] : []),
        build,
        move("missing", "change", "missing"),
        move("explain", "question", "explain"),
      ].slice(0, 4),
    };
  }, [t, metrics, keyless, problems]);

  const surface = React.useMemo(() => {
    const onScreen = (): Semantics | null =>
      form.current?.semantics ??
      (page.current.api.draft ? semanticsOf(page.current.api.draft) : null);
    const show = (metric: SemanticMetric | null) =>
      form.current?.show?.(metric);
    return {
      surface: "data-product-metrics" as const,
      getContext: async () => {
        const { product, api, published } = page.current;
        const { draft } = api;
        const semantics = onScreen();
        suggested.current ??= fetchMetricSuggestions(product.id);
        // They help; the chat works without them.
        const found = await suggested.current.catch(() => null);
        if (!found) suggested.current = null;
        return {
          surface: "data-product-metrics" as const,
          title: product.name,
          entityId: product.id,
          values:
            draft && semantics ? metricsForChat(draft.tables, semantics) : {},
          metadata: {
            // `query_data` wants tables by their full name.
            queryAs: Object.fromEntries(
              product.outputPorts.flatMap((port) =>
                port.sqlName ? [[port.portName, port.sqlName]] : [],
              ),
            ),
            published: (published?.metrics ?? []).map((one) => one.reference),
            problems: draft
              ? draftProblems(draft).map((problem) => problem.message)
              : [],
            suggested:
              draft && found ? suggestionsForChat(draft.tables, found) : null,
            open: form.current?.metric?.name || null,
          },
        };
      },
      applyAction: async (action: AssistantUiAction) => {
        if (action.type !== "set_product_metrics") return;
        const {
          type: _type,
          summary: _summary,
          check: _check,
          ...rest
        } = action;
        const open = form.current?.metric;
        try {
          const { api, onSaved } = page.current;
          await form.current?.flush?.();
          const before = page.current.api.draft;
          const known =
            open &&
            before &&
            semanticsOf(before).metrics.some((one) => one.id === open.id);
          const next = semanticsOf(await api.propose(rest));
          const names = (rest.metrics ?? []).map((one) => one.name);
          const changed = next.metrics.filter((one) =>
            names.includes(one.name),
          );
          const shown = known
            ? changed.find((one) => one.id === open.id)
            : // A form for a new metric holds the one that was asked for.
              changed.length === 1
              ? changed[0]
              : undefined;
          if (shown) show(shown);
          onSaved();
        } catch (cause) {
          throw new Error(await apiErrorMessage(cause), { cause });
        }
        return t("embeddedAssistant.metrics.applied");
      },
      snapshotFor: (): Snapshot | null => {
        const semantics = onScreen();
        return (
          semantics && {
            semantics,
            metricId: form.current?.metric?.id ?? null,
          }
        );
      },
      restoreSnapshot: async (state: unknown) => {
        const { semantics, metricId } = state as Snapshot;
        try {
          await page.current.api.save(semantics);
          form.current?.show?.(
            semantics.metrics.find((one) => one.id === metricId) ?? null,
          );
          page.current.onSaved();
        } catch (cause) {
          throw new Error(await apiErrorMessage(cause), { cause });
        }
      },
      describeProposal: (actions: readonly AssistantUiAction[]) => {
        const proposal = proposalOf(actions);
        if (!proposal) return null;
        const { check } = proposal;
        const valueOf = new Map(
          (check?.values ?? []).map((one) => [one.name, one.value]),
        );
        return {
          fields: [
            ...(proposal.metrics ?? []).map((metric) => {
              const value = valueOf.get(metric.name);
              return {
                label: metric.label,
                value: [
                  metric.description,
                  proposedCalculation(metric),
                  ...(value === null || value === undefined
                    ? []
                    : [
                        `= ${formatMetric(
                          value,
                          {
                            format: metric.format ?? "number",
                            unit: metric.unit ?? null,
                            decimals:
                              metric.decimals ??
                              (metric.aggregation?.startsWith("count") ? 0 : 2),
                          },
                          language,
                        )}`,
                      ]),
                ].join("\n"),
              };
            }),
            ...(proposal.tables ?? []).flatMap((table) => [
              ...(table.key?.length
                ? [
                    {
                      label: t("dataProducts.metrics.editor.key", {
                        table: table.table,
                      }),
                      value: table.key.join(", "),
                    },
                  ]
                : []),
              ...(table.timeColumn
                ? [
                    {
                      label: t("dataProducts.metrics.tablesView.time"),
                      value: `${table.table}.${table.timeColumn}`,
                    },
                  ]
                : []),
            ]),
            ...(proposal.links ?? []).map((link) => ({
              label: t("dataProducts.metrics.tablesView.link"),
              value: link.fromColumns
                .map(
                  (column, at) =>
                    `${link.from}.${column} → ${link.to}.${link.toColumns[at]}`,
                )
                .join("\n"),
            })),
          ],
          ...(check
            ? {
                check:
                  check.status === "passed"
                    ? {
                        status: "passed" as const,
                        text: t("embeddedAssistant.metrics.checked"),
                      }
                    : {
                        status: "skipped" as const,
                        text: t("embeddedAssistant.metrics.open", {
                          note: check.note ?? "",
                        }),
                      },
              }
            : {}),
        };
      },
    };
  }, [t, language]);

  const session = useEmbeddedAssistant({
    ...surface,
    subject: product.id,
    title: product.name,
    state: draft?.next ? t("embeddedAssistant.dataProduct.draft") : undefined,
    canEdit,
    greeting,
    fingerprint: JSON.stringify(draft?.semantics ?? null),
  });
  return { session, form };
}

export type MetricsAssistant = ReturnType<typeof useMetricsAssistant>;

/** Tells the chat about the form that is open, for as long as it is. */
export function useMetricsForm({ form }: MetricsAssistant, open: MetricsForm) {
  form.current = open;
  React.useEffect(
    () => () => {
      form.current = null;
    },
    [form],
  );
}

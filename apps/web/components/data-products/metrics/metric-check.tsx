"use client";

import { AlertTriangle, Check, Info, Loader2, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import {
  formatMetric,
  semanticsOf,
  type SemanticProblemDto,
  type SemanticsDraftDto,
} from "@/lib/product-metrics";
import { useNumberLanguage, useProblemText } from "./metric-words";

function Line({
  icon: Icon,
  tone,
  children,
  testId,
}: {
  icon: LucideIcon;
  tone?: "bad" | "warn";
  children: ReactNode;
  testId?: string;
}) {
  return (
    <li className="flex items-start gap-2 text-sm" data-testid={testId}>
      <Icon
        className={cn(
          "mt-0.5 size-4 shrink-0",
          tone === "bad" && "text-destructive",
          tone === "warn" && "text-[var(--cb-amber)]",
        )}
        aria-hidden
      />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </li>
  );
}

/** Everything in the way of publishing: in the draft, and found by the check. */
export function draftProblems(draft: SemanticsDraftDto): SemanticProblemDto[] {
  const found = draft.check?.current ? draft.check.problems : [];
  const seen = new Set<string>();
  return [...draft.problems, ...found].filter((problem) => {
    const { message: _message, ...what } = problem;
    const key = JSON.stringify(what);
    return !seen.has(key) && Boolean(seen.add(key));
  });
}

/** What stands between one metric and its readers. */
function problemsFor(
  draft: SemanticsDraftDto,
  id: string,
): SemanticProblemDto[] {
  const metric = semanticsOf(draft).metrics.find((one) => one.id === id);
  return draftProblems(draft).filter((problem) =>
    problem.metricId
      ? problem.metricId === id
      : // A formula may use every table and link; a simple one uses its own.
        metric?.table === null || problem.portId === metric?.table,
  );
}

/** Whether the last check calculated it and found nothing in the way. */
export const isMetricChecked = (
  draft: SemanticsDraftDto,
  id: string,
): boolean =>
  Boolean(draft.check?.current) &&
  draft.check?.status !== "running" &&
  draft.check?.metrics.some((one) => one.id === id) === true &&
  problemsFor(draft, id).length === 0;

/**
 * What the check says about one metric: its value, whether its key holds, and
 * which groups would get no number. The owner learns it before publishing.
 */
export function MetricCheck({
  draft,
  metricId,
  unsaved,
}: {
  draft: SemanticsDraftDto;
  metricId: string;
  /** The form says something else than what was checked. */
  unsaved: boolean;
}) {
  const { t } = useTranslation();
  const language = useNumberLanguage();
  const problemText = useProblemText(draft);
  const metric = semanticsOf(draft).metrics.find((one) => one.id === metricId);
  const { check } = draft;
  const running = check?.status === "running";
  const current = Boolean(check?.current) && !unsaved && !running;
  const result = current
    ? check?.metrics.find((one) => one.id === metricId)
    : undefined;
  const table = draft.tables.find((one) => one.id === metric?.table);
  const key = current
    ? check?.tables.find((one) => one.id === metric?.table)
    : undefined;
  const problems = unsaved || !metric ? [] : problemsFor(draft, metricId);
  const without = (current ? (check?.groups ?? []) : []).filter((group) =>
    group.without.includes(metricId),
  );

  return (
    <div aria-live="polite" data-testid="metric-check">
      <ul className="space-y-1.5">
        {running && (
          <li className="flex items-center gap-2 text-sm">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {t("dataProducts.metrics.editor.checking")}
          </li>
        )}
        {!running && !current && (
          <Line icon={Info}>
            {check
              ? t("dataProducts.metrics.editor.notChecked")
              : t("dataProducts.metrics.editor.checkIntro")}
          </Line>
        )}
        {result && metric && problems.length === 0 && (
          <Line icon={Check} testId="metric-check-value">
            {result.valueHidden
              ? t("dataProducts.metrics.editor.calculatedHidden")
              : t("dataProducts.metrics.editor.calculated", {
                  value: formatMetric(result.value, metric, language),
                })}
          </Line>
        )}
        {key && table && !problems.some((one) => one.portId === table.id) && (
          <Line icon={Check}>
            {t("dataProducts.metrics.editor.keyOk", {
              table: table.label,
              rows: new Intl.NumberFormat(language).format(key.rows),
            })}
          </Line>
        )}
        {problems.map((problem, index) => (
          <Line
            key={index}
            icon={X}
            tone="bad"
            testId={`metric-problem-${problem.code}`}
          >
            {problemText(problem)}
          </Line>
        ))}
        {result &&
          (without.length > 0 ? (
            <Line
              icon={AlertTriangle}
              tone="warn"
              testId="metric-check-without"
            >
              {t("dataProducts.metrics.editor.groupsWithout", {
                without: without.length,
                all: check?.groups.length ?? 0,
                names: without.map((group) => group.name).join(", "),
              })}
            </Line>
          ) : (
            (check?.groups.length ?? 0) > 0 && (
              <Line icon={Check}>
                {t("dataProducts.metrics.editor.groupsAll")}
              </Line>
            )
          ))}
      </ul>
    </div>
  );
}

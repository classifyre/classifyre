"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "@/hooks/use-translation";
import {
  apiErrorMessage,
  cancelQuery,
  fetchRows,
  runErrorMessage,
  waitForRun,
  type QueryRows,
  type QueryRun,
} from "@/lib/data-query";
import { askMetrics, type MetricQuestion } from "@/lib/product-metrics";

export interface MetricAnswer {
  /** The question it answers: it is shown under no other. */
  key: string;
  state: "busy" | "done" | "failed";
  run: QueryRun | null;
  rows: QueryRows | null;
  error: string | null;
  /** Why the server refused, such as `metric_masked`. */
  code: string | null;
}

export const questionKey = (question: MetricQuestion | null): string =>
  JSON.stringify(question);

/**
 * Asks the published metrics and keeps the last answer with its question.
 * Calculating reads data and is on record, so it happens only when somebody
 * asks for it: with *Try it* on a metric, a quick start, or *Calculate*.
 */
export function useMetricAnswer(productId: string) {
  const { t } = useTranslation();
  const [answer, setAnswer] = useState<MetricAnswer | null>(null);
  const going = useRef<{ control: AbortController; runId?: string } | null>(
    null,
  );

  const stop = useCallback(() => {
    const { current } = going;
    going.current = null;
    if (!current) return;
    current.control.abort();
    if (current.runId) void cancelQuery(current.runId).catch(() => undefined);
    setAnswer((now) => (now?.state === "busy" ? null : now));
  }, []);
  useEffect(() => stop, [stop]);

  const calculate = useCallback(
    async (question: MetricQuestion) => {
      stop();
      const mine = { control: new AbortController() } as NonNullable<
        typeof going.current
      >;
      going.current = mine;
      const { signal } = mine.control;
      const key = questionKey(question);
      const show = (next: Partial<MetricAnswer>) =>
        !signal.aborted &&
        setAnswer({
          key,
          state: "busy",
          run: null,
          rows: null,
          error: null,
          code: null,
          ...next,
        });
      show({});
      try {
        const started = await askMetrics(productId, question);
        mine.runId = started.id;
        if (signal.aborted) {
          void cancelQuery(started.id).catch(() => undefined);
          return;
        }
        const run = await waitForRun(
          started.id,
          (next) => show({ run: next }),
          signal,
        );
        if (run.status !== "SUCCESS") {
          show({
            state: "failed",
            run,
            error: runErrorMessage(run) ?? t("dataQuery.export.failed"),
            code: run.error?.code ?? null,
          });
          return;
        }
        const rows = await fetchRows(run);
        show({ state: "done", run, rows });
      } catch (cause) {
        const error = await apiErrorMessage(cause);
        show({ state: "failed", error });
      } finally {
        if (going.current === mine) going.current = null;
      }
    },
    [productId, stop, t],
  );

  return { answer, calculate, stop };
}

export type MetricAnswerApi = ReturnType<typeof useMetricAnswer>;

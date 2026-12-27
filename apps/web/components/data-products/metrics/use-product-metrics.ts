"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ProductMetricsProposal } from "@workspace/schemas/assistant";
import { apiErrorMessage } from "@/lib/data-products";
import {
  applyMetricsProposal,
  discardMetricsDraft,
  fetchMetricsDraft,
  fetchProductMetrics,
  importMetricsFiles,
  saveMetricsDraft,
  startMetricsCheck,
  type ImportChoices,
  type ProductMetricsDto,
  type Semantics,
  type SemanticsDraftDto,
} from "@/lib/product-metrics";

const CHECK_POLL_MS = 1_200;

/**
 * An editor's draft of the metrics: read, saved, checked. Everything written
 * names the draft it started from, so nobody overwrites somebody else.
 */
export function useMetricsDraft(productId: string, enabled: boolean) {
  const [draft, setDraft] = useState<SemanticsDraftDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<SemanticsDraftDto | null>(null);
  const keep = useCallback((next: SemanticsDraftDto) => {
    latest.current = next;
    setDraft(next);
    setError(null);
    return next;
  }, []);

  const reload = useCallback(async () => {
    try {
      return keep(await fetchMetricsDraft(productId));
    } catch (cause) {
      setError(await apiErrorMessage(cause));
      return null;
    }
  }, [productId, keep]);

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  // A check runs on the server: ask until it is done.
  const running = draft?.check?.status === "running";
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => void reload(), CHECK_POLL_MS);
    return () => clearInterval(timer);
  }, [running, reload]);

  const version = () => latest.current?.draftVersion ?? 0;
  const save = useCallback(
    async (semantics: Semantics) =>
      keep(await saveMetricsDraft(productId, version(), semantics)),
    [productId, keep],
  );
  const propose = useCallback(
    async (proposal: ProductMetricsProposal) =>
      keep(await applyMetricsProposal(productId, version(), proposal)),
    [productId, keep],
  );
  const check = useCallback(
    async () => keep(await startMetricsCheck(productId, version())),
    [productId, keep],
  );
  const importFiles = useCallback(
    async (choices: ImportChoices) => {
      const report = await importMetricsFiles(productId, version(), choices);
      if (report.draft) keep(report.draft);
      return report;
    },
    [productId, keep],
  );
  const discard = useCallback(
    async () => keep(await discardMetricsDraft(productId, version())),
    [productId, keep],
  );
  return {
    draft,
    error,
    reload,
    save,
    propose,
    importFiles,
    check,
    discard,
  };
}

export type MetricsDraftApi = ReturnType<typeof useMetricsDraft>;

/** What readers have, and which of it the signed-in person gets. */
export function usePublishedMetrics(productId: string, version: string) {
  const [published, setPublished] = useState<ProductMetricsDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    let alive = true;
    setError(null);
    fetchProductMetrics(productId)
      .then((next) => alive && setPublished(next))
      .catch(async (cause) => {
        const message = await apiErrorMessage(cause);
        if (alive) setError(message);
      });
    return () => {
      alive = false;
    };
    // Another main version has other metrics.
  }, [productId, version, asked]);
  const reload = useCallback(() => setAsked((n) => n + 1), []);
  return { published, error, reload };
}

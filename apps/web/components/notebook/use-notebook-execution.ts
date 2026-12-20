"use client";

import * as React from "react";
import { api } from "@workspace/api-client";

export type ExecutionStatus =
  | "PENDING"
  | "RUNNING"
  | "SUCCESS"
  | "ERROR"
  | "CANCELLED"
  | "TIMEOUT";

export interface ExecutionRecord {
  id: string;
  status: ExecutionStatus;
  mode: string;
  targetCellId?: string | null;
  failedCellId?: string | null;
  durationMs?: number | null;
  outputs?: {
    cells?: Array<{
      cellId: string;
      status: string;
      durationMs: number;
      outputs: unknown[];
    }>;
    result?: { status: string; message: string };
    assets?: unknown[];
    // `warnings` are not contract failures — `ok` stays true — so they are a
    // separate list. The one they exist for is a later cell silently replacing
    // an earlier cell's helper, which leaves a valid notebook that breaks at
    // runtime with no other symptom.
    contract?: { ok: boolean; violations: unknown[]; warnings?: unknown[] };
  } | null;
  error?: {
    type?: string;
    message?: string;
    traceback?: string[];
    cellId?: string | null;
  } | null;
}

const POLL_INTERVAL_MS = 900;
const BACKOFF_MS = 3000;

function isTerminal(status: ExecutionStatus): boolean {
  return (
    status === "SUCCESS" ||
    status === "ERROR" ||
    status === "CANCELLED" ||
    status === "TIMEOUT"
  );
}

/**
 * Start a notebook execution and watch it to completion.
 *
 * Polling rather than a socket: an execution is a short-lived job with one
 * answer at the end, and the run/finish transition is the only event anyone is
 * waiting for. A recursive timeout rather than an interval, so a slow response
 * cannot stack requests on a struggling API.
 */
/** What a caller hands the hook to start an execution somewhere else. */
export type ExecutionStarter = (
  request: Record<string, unknown>,
) => Promise<ExecutionRecord>;

export function useNotebookExecution(
  sourceId: string,
  options: {
    /**
     * Start the execution through another endpoint -- a code detector's
     * notebook runs through /custom-detectors/:id/notebook/executions -- while
     * polling, cancelling and the live view stay the same.
     */
    start?: ExecutionStarter;
  } = {},
) {
  const startOverride = options.start;
  const [execution, setExecution] = React.useState<ExecutionRecord | null>(
    null,
  );
  const [starting, setStarting] = React.useState(false);
  const cancelled = React.useRef(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopPolling = React.useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  React.useEffect(() => {
    cancelled.current = false;
    return () => {
      cancelled.current = true;
      stopPolling();
    };
  }, [stopPolling]);

  const poll = React.useCallback((executionId: string) => {
    const tick = async () => {
      if (cancelled.current) return;
      try {
        const next = (await api.notebooks.notebookControllerGetExecution({
          executionId,
        })) as unknown as ExecutionRecord;
        if (cancelled.current) return;
        setExecution(next);
        if (isTerminal(next.status)) return;
        timer.current = setTimeout(tick, POLL_INTERVAL_MS);
      } catch {
        // A transient failure is not a finished execution: back off and keep
        // watching rather than reporting a result that never arrived.
        if (!cancelled.current) {
          timer.current = setTimeout(tick, BACKOFF_MS);
        }
      }
    };
    timer.current = setTimeout(tick, POLL_INTERVAL_MS);
  }, []);

  const run = React.useCallback(
    async (request: {
      revision: number;
      mode:
        | "cell"
        | "all"
        | "test_connection"
        | "preview_extract"
        | "preview_augment"
        | "preview_detect";
      scope?: "connector" | "augmentation";
      targetCellId?: string;
      maxAssets?: number;
      sourceId?: string;
      assetId?: string;
    }) => {
      stopPolling();
      setStarting(true);
      try {
        const started = startOverride
          ? await startOverride(request)
          : ((await api.notebooks.notebookControllerCreateExecution({
              sourceId,
              createNotebookExecutionDto: request as never,
            })) as unknown as ExecutionRecord);
        setExecution(started);
        poll(started.id);
        return started;
      } finally {
        setStarting(false);
      }
    },
    [sourceId, poll, stopPolling, startOverride],
  );

  const cancel = React.useCallback(async () => {
    if (!execution || isTerminal(execution.status)) return;
    stopPolling();
    await api.notebooks.notebookControllerCancel({ executionId: execution.id });
    setExecution((current) =>
      current ? { ...current, status: "CANCELLED" } : current,
    );
  }, [execution, stopPolling]);

  const clear = React.useCallback(() => {
    stopPolling();
    setExecution(null);
  }, [stopPolling]);

  const busy =
    starting || (execution !== null && !isTerminal(execution.status));

  return { execution, run, cancel, clear, busy, starting };
}

export { isTerminal };

/**
 * Watch one execution to completion, outside React.
 *
 * The hook above owns the editor's live view of a run. This is for callers that
 * simply need the answer once the run has finished.
 */
export async function awaitExecution(
  executionId: string,
  { timeoutMs = 10 * 60 * 1000 }: { timeoutMs?: number } = {},
): Promise<ExecutionRecord | null> {
  const deadline = Date.now() + timeoutMs;
  let record: ExecutionRecord | null = null;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    try {
      record = (await api.notebooks.notebookControllerGetExecution({
        executionId,
      })) as unknown as ExecutionRecord;
      if (isTerminal(record.status)) return record;
    } catch {
      // Transient. Keep watching until the deadline rather than reporting a
      // result that never arrived.
      await new Promise((resolve) => setTimeout(resolve, BACKOFF_MS));
    }
  }
  return record;
}

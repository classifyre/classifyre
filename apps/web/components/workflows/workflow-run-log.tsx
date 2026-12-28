"use client";

import * as React from "react";
import { api, type WorkflowRunDetailDto } from "@workspace/api-client";
import { Skeleton } from "@workspace/ui/components";
import {
  CellOutputs,
  ErrorView,
  type CellOutputValue,
} from "@/components/notebook/cell-output";
import { LoadFailed } from "@/components/load-failed";
import { useFormatDuration } from "@/hooks/use-format-duration";
import { useTranslation } from "@/hooks/use-translation";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { cellResults } from "@/lib/workflows";

/** What each cell of an earlier run printed, how long it took, and what failed. */
export function WorkflowRunLog({
  runId,
  cellNumber,
}: {
  runId: string;
  /** Where the cell is in the notebook now; null once it is gone. */
  cellNumber: (cellId: string) => number | null;
}) {
  const { t } = useTranslation();
  const duration = useFormatDuration();
  const [run, setRun] = React.useState<WorkflowRunDetailDto | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    setError(null);
    void (async () => {
      try {
        const next = await api.workflows.workflowsControllerRun({ runId });
        if (alive) setRun(next);
      } catch (cause) {
        const why = await extractApiErrorMessage(
          cause,
          t("workflows.loadFailed"),
        );
        if (alive) setError(why);
      }
    })();
    return () => {
      alive = false;
    };
  }, [runId, attempt, t]);

  if (error) {
    return (
      <LoadFailed
        message={error}
        onRetry={() => setAttempt((count) => count + 1)}
      />
    );
  }
  if (!run) return <Skeleton className="h-16 w-full" />;

  const cells = [...cellResults(run).values()];
  // A run that failed before its first cell, or outside any, still says why.
  const elsewhere =
    run.error && !cells.some(({ cellId }) => cellId === run.error?.cellId);
  return (
    <div className="space-y-3 py-1" data-testid="workflow-run-log">
      {cells.map(({ cellId, durationMs, outputs }) => (
        <div key={cellId} className="space-y-1.5">
          <p className="flex gap-2 font-mono text-xs text-muted-foreground">
            <span>[{cellNumber(cellId) ?? cellId}]</span>
            {durationMs !== undefined && <span>{duration(durationMs)}</span>}
          </p>
          <CellOutputs outputs={(outputs ?? []) as CellOutputValue[]} />
          {run.error?.cellId === cellId && (
            <ErrorView
              error={{ type: run.error.code, message: run.error.message }}
            />
          )}
        </div>
      ))}
      {elsewhere && run.error && (
        <ErrorView
          error={{ type: run.error.code, message: run.error.message }}
        />
      )}
    </div>
  );
}

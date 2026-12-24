"use client";

import * as React from "react";
import type {
  WorkflowDetailDto,
  WorkflowRunDetailDto,
} from "@workspace/api-client";
import type { CellRunState } from "@/components/notebook/cell-list";
import type { CellOutputValue } from "@/components/notebook/cell-output";
import { isStale, type NotebookCell } from "@/lib/notebook-cells";
import { cellResults, isRunOver } from "@/lib/workflows";

/**
 * How each cell went in the run on screen, and whether its code is still the
 * code that ran.
 */
export function useCellRuns({
  workflow,
  cells,
  run,
  targetCellId,
}: {
  workflow: WorkflowDetailDto;
  /** The cells on the page, saved or not. */
  cells: NotebookCell[];
  run: WorkflowRunDetailDto | null;
  targetCellId: string | null;
}) {
  const results = React.useMemo(() => cellResults(run), [run]);

  // What each cell said when a run started: for one started here what was on
  // the page, for any other what was saved, where the page has seen it.
  const savedCells = React.useRef(new Map<number, NotebookCell[]>());
  const ranCells = React.useRef(new Map<string, NotebookCell[] | null>());
  const starting = React.useRef<NotebookCell[] | null>(null);
  savedCells.current.set(workflow.revision, workflow.cells);
  if (run && !ranCells.current.has(run.id)) {
    ranCells.current.set(run.id, starting.current);
    starting.current = null;
  }
  const ran =
    run &&
    (ranCells.current.get(run.id) ?? savedCells.current.get(run.revision));

  /** The cells the next run starts with; null when it did not start. */
  const startWith = (next: NotebookCell[] | null) => {
    starting.current = next;
  };

  const runState = (cellId: string): CellRunState => {
    const cell = results.get(cellId);
    const failed = run?.error?.cellId === cellId;
    // While it checks, the code is through; only its results are looked at.
    const going =
      run !== null && !isRunOver(run.status) && run.status !== "CHECKING";
    return {
      status: failed
        ? "error"
        : going && (!targetCellId || targetCellId === cellId)
          ? run.status === "PENDING"
            ? "queued"
            : "running"
          : cell
            ? "success"
            : "idle",
      outputs: (cell?.outputs ?? []) as CellOutputValue[],
      durationMs: cell?.durationMs ?? null,
      error:
        failed && run?.error
          ? { type: run.error.code, message: run.error.message, cellId }
          : null,
      blamed: failed && targetCellId !== null && targetCellId !== cellId,
      stale: isStale(ran, cells, cellId),
    };
  };

  return {
    runState,
    startWith,
    /** The cell that failed, while it is still there to go to. */
    failedCell:
      cells.find((cell) => cell.id === run?.error?.cellId)?.id ?? null,
  };
}

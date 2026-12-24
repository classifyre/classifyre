"use client";

import * as React from "react";
import {
  api,
  WorkflowRunKind,
  type WorkflowDraftDto,
  type WorkflowRunDetailDto,
} from "@workspace/api-client";
import { isRunOver } from "@/lib/workflows";

const POLL_MS = 1500;
/** An API restart answers nothing for a while; the run goes on in its job. */
const RETRY_MS = 4000;

/**
 * The run in front of the page: started here or found running, and followed
 * to its end. `onEnd` hears how each one ended.
 */
export function useWorkflowRun(
  workflowId: string,
  onEnd?: (run: WorkflowRunDetailDto) => void,
) {
  const [run, setRun] = React.useState<WorkflowRunDetailDto | null>(null);
  const [starting, setStarting] = React.useState(false);
  const [targetCellId, setTargetCellId] = React.useState<string | null>(null);
  const followed = React.useRef<string | null>(null);
  const ended = React.useRef(onEnd);
  ended.current = onEnd;

  React.useEffect(
    () => () => {
      followed.current = null;
    },
    [],
  );

  /** Follow a run to its end; resolves with it, or null when left behind. */
  const follow = React.useCallback(
    async (runId: string): Promise<WorkflowRunDetailDto | null> => {
      followed.current = runId;
      for (;;) {
        if (followed.current !== runId) return null;
        let wait = POLL_MS;
        try {
          const next = await api.workflows.workflowsControllerRun({ runId });
          if (followed.current !== runId) return null;
          setRun(next);
          if (isRunOver(next.status)) {
            ended.current?.(next);
            return next;
          }
        } catch (error) {
          const status = (error as { response?: Response }).response?.status;
          if (status === 403 || status === 404) throw error;
          wait = RETRY_MS;
        }
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    },
    [],
  );

  const start = React.useCallback(
    async (
      kind: WorkflowRunKind,
      options: { targetCellId?: string; draft?: WorkflowDraftDto } = {},
    ): Promise<WorkflowRunDetailDto | null> => {
      setStarting(true);
      try {
        const started = await api.workflows.workflowsControllerStart({
          id: workflowId,
          startWorkflowRunDto: { kind, ...options },
        });
        setTargetCellId(options.targetCellId ?? null);
        setRun({ ...started, result: null });
        followed.current = started.id;
        setStarting(false);
        return await follow(started.id);
      } finally {
        setStarting(false);
      }
    },
    [workflowId, follow],
  );

  const cancel = React.useCallback(async () => {
    const runId = followed.current;
    if (!runId) return;
    setRun(await api.workflows.workflowsControllerCancel({ runId }));
  }, []);

  return {
    run,
    targetCellId,
    busy: starting || (run !== null && !isRunOver(run.status)),
    start,
    follow,
    cancel,
  };
}

export { WorkflowRunKind };

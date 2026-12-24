"use client";

import * as React from "react";
import { api, type WorkflowStateDto } from "@workspace/api-client";

const POLL_MS = 4000;

/**
 * What happens to the workflow elsewhere while the page is open: saved by an
 * agent or in another window, or run. Asks only while somebody can see it,
 * and at once when they come back.
 */
export function useWorkflowNews(
  workflowId: string,
  onState: (state: WorkflowStateDto) => void,
) {
  const heard = React.useRef(onState);
  heard.current = onState;

  React.useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let asking = false;
    const ask = async () => {
      if (asking) return;
      clearTimeout(timer);
      if (document.hidden) return;
      asking = true;
      try {
        const state = await api.workflows.workflowsControllerState({
          id: workflowId,
        });
        if (alive) heard.current(state);
      } catch {
        // Offline or restarting: the next one tells.
      } finally {
        asking = false;
      }
      if (alive) timer = setTimeout(() => void ask(), POLL_MS);
    };
    const onVisible = () => void ask();
    void ask();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [workflowId]);
}

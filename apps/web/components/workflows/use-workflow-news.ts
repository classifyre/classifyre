"use client";

import * as React from "react";
import {
  api,
  WorkflowRunKind,
  type WorkflowDetailDto,
  type WorkflowStateDto,
  type WorkflowVersionDto,
} from "@workspace/api-client";
import { useActor } from "@/hooks/use-actors";
import { useTranslation } from "@/hooks/use-translation";
import { isThroughMcp } from "@/lib/actor-ref";
import { isRunOver } from "@/lib/workflows";

const POLL_MS = 4000;

/**
 * Asks for the state of a workflow every few seconds: only while somebody can
 * see the page, and at once when they come back.
 */
function useWorkflowState(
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

/** Saved by somebody else while the page was open. */
export interface News {
  version: WorkflowVersionDto;
  /** Set while it waits for the changes made here. */
  waiting: WorkflowDetailDto | null;
}

/**
 * What happens to the workflow elsewhere while the page is open. A new
 * version is shown at once, or waits when there are changes here it would
 * replace; a run somebody else started is followed like one's own.
 */
export function useWorkflowNews(page: {
  workflow: WorkflowDetailDto;
  changed: boolean;
  saving: boolean;
  busy: boolean;
  follow: (runId: string) => Promise<unknown>;
  /** Read what is stored without touching the changes made here. */
  refresh: () => Promise<void>;
  /** Put what is stored on the page, in place of what is on it. */
  show: (stored: WorkflowDetailDto) => void;
}) {
  const { t } = useTranslation();
  const [news, setNews] = React.useState<News | null>(null);
  /** Undefined until the first answer. */
  const knownRun = React.useRef<string | null | undefined>(undefined);
  const latest = React.useRef({ ...page, news });
  latest.current = { ...page, news };

  const onRun = (run: NonNullable<WorkflowStateDto["latestRun"]> | null) => {
    // A run started here is known already.
    if (latest.current.busy) return;
    const first = knownRun.current === undefined;
    const unknown = run && run.id !== knownRun.current;
    knownRun.current = run?.id ?? null;
    if (!unknown) return;
    // Tests the chat makes of its own proposals belong to the chat.
    const shown =
      run.kind === WorkflowRunKind.Run || isThroughMcp(run.triggeredBy);
    if (shown && (!first || !isRunOver(run.status))) {
      void latest.current.follow(run.id).catch(() => undefined);
    }
  };

  const onVersion = (state: WorkflowStateDto) => {
    const { workflow, saving, news, refresh } = latest.current;
    const { version } = state;
    if (saving || !version) return;
    if (state.revision <= workflow.revision) {
      if (state.agentAccess !== workflow.agentAccess) void refresh();
      return;
    }
    if (news?.waiting?.revision === state.revision) return;
    void api.workflows
      .workflowsControllerGet({ id: workflow.id })
      .then((stored) => {
        const now = latest.current;
        if (now.saving || stored.revision <= now.workflow.revision) return;
        // Saved again since the question: the next answer names it.
        if (stored.revision !== version.revision) return;
        if (!now.changed) now.show(stored);
        setNews({ version, waiting: now.changed ? stored : null });
      })
      .catch(() => undefined);
  };

  useWorkflowState(page.workflow.id, (state) => {
    onRun(state.latestRun ?? null);
    onVersion(state);
  });

  const actor = useActor(news?.version.actor);
  // The agent, when there is one: its person is the one looking at the page.
  const by = actor?.via ?? actor?.name ?? t("actors.person");
  const changedCells = React.useMemo(
    () =>
      new Set(
        news && !news.waiting
          ? news.version.changes.flatMap((change) =>
              change.what === "cell" && change.name ? [change.name] : [],
            )
          : [],
      ),
    [news],
  );

  return {
    news,
    setNews,
    /** Who changed a cell, while that is news. */
    changedBy: (cellId: string) => (changedCells.has(cellId) ? by : undefined),
  };
}

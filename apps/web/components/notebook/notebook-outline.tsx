"use client";

import * as React from "react";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import type { NotebookCell } from "@/lib/notebook-cells";
import { notebookOutline } from "@/lib/notebook-outline";
import type { CellStatus } from "./code-cell";

const DOT: Record<CellStatus, string> = {
  idle: "border border-muted-foreground/50",
  queued: "border border-foreground",
  running: "bg-foreground animate-pulse motion-reduce:animate-none",
  success: "bg-accent-ink",
  error: "bg-destructive",
};
const STATUS_TEXT = {
  idle: "notebook.idle",
  queued: "notebook.queued",
  running: "notebook.running",
  success: "notebook.done",
  error: "notebook.failed",
} as const;

/** The notebook at a glance: what is in it, and how each step went. */
export function NotebookOutline({
  cells,
  selected,
  statusOf,
  onGo,
}: {
  cells: NotebookCell[];
  selected: string | null;
  statusOf: (cellId: string) => CellStatus;
  onGo: (cellId: string) => void;
}) {
  const { t } = useTranslation();
  const entries = React.useMemo(() => notebookOutline(cells), [cells]);
  return (
    <nav aria-label={t("notebook.outline")} data-testid="notebook-outline">
      <p className="mb-2 px-2 text-xs font-semibold">{t("notebook.outline")}</p>
      <ol className="space-y-px">
        {entries.map((entry) => {
          const status = statusOf(entry.cellId);
          return (
            <li key={entry.cellId}>
              <button
                type="button"
                onClick={() => onGo(entry.cellId)}
                aria-current={selected === entry.cellId || undefined}
                style={{ paddingLeft: 8 + entry.depth * 10 }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-[4px] py-1 pr-2 text-left text-xs hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
                  selected === entry.cellId && "bg-muted",
                  entry.type === "markdown"
                    ? "font-medium text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {entry.type === "code" && (
                  <span
                    className={cn("size-2 shrink-0", DOT[status])}
                    role="img"
                    aria-label={t(STATUS_TEXT[status])}
                    title={t(STATUS_TEXT[status])}
                  />
                )}
                <span className="truncate">
                  {entry.text || t("notebook.emptyCell")}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

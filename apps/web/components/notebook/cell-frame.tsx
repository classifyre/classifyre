"use client";

import * as React from "react";
import { cn } from "@workspace/ui/lib/utils";
import type { CellStatus } from "./code-cell";

/** What the list does for a cell, whatever kind it is. */
export interface CellControl {
  selected: boolean;
  onSelect: () => void;
  /** Keys while the cell itself has focus, not its editor (command mode). */
  onCommandKey: (event: React.KeyboardEvent<HTMLElement>) => void;
  /** How to put the cursor into this cell; null when it goes away. */
  registerEditor: (cellId: string, focus: (() => void) | null) => void;
  /** Leave the editor for the cell itself (Esc). */
  onLeaveEditor: () => void;
  /** Whose change this is, while it is news. */
  changedBy?: string;
}

export const cellElementId = (cellId: string) => `notebook-cell-${cellId}`;

/** The box around a cell, which takes focus of its own for command mode. */
export function CellFrame({
  cellId,
  label,
  control,
  status,
  blamed = false,
  quiet = false,
  children,
}: {
  cellId: string;
  label: string;
  control?: CellControl;
  status?: CellStatus;
  blamed?: boolean;
  /** Prose: no box until somebody is at it. */
  quiet?: boolean;
  children: React.ReactNode;
}) {
  const failed = status === "error" || blamed;
  return (
    <div
      id={cellElementId(cellId)}
      role="group"
      aria-label={label}
      tabIndex={control ? 0 : undefined}
      onFocus={control?.onSelect}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget) control?.onCommandKey(event);
      }}
      className={cn(
        "group/cell scroll-mt-24 rounded-[4px] border bg-card outline-none transition-colors",
        quiet && "border-transparent bg-transparent",
        quiet && "hover:border-border focus-within:border-border",
        control?.changedBy && "border-violet-600/50 dark:border-violet-400/50",
        failed && "border-destructive/60",
        control?.selected && !failed && "border-foreground",
        "focus-visible:ring-2 focus-visible:ring-ring",
      )}
      data-testid={`cell-${cellId}`}
      data-cell-status={status}
      data-selected={control?.selected || undefined}
    >
      {children}
    </div>
  );
}

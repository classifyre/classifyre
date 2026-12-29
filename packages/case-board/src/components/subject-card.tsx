import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { SUBJECT_CARD_SIZE, type BoardColor } from "@workspace/schemas/case-board";
import { cn } from "@workspace/ui/lib/utils";
import { StateChip, type ChipTone } from "./state-chip";

/** How an affected object is doing. */
export type SubjectState = "failing" | "recovered" | "none" | "missing";

export const SUBJECT_STATE_TONE: Record<SubjectState, ChipTone> = {
  failing: "destructive",
  recovered: "success",
  none: "muted",
  missing: "muted",
};

/**
 * A source, workflow or Data Product an incident affects: what it is, its
 * name, and what is wrong with it. Square like a machine's plate, where the
 * evidence is round. Words come translated from whoever renders it.
 */
export function SubjectCardView({
  icon: Icon,
  kind,
  name,
  state,
  stateLabel,
  detail,
  selected = false,
  pending = false,
  highlight = null,
  pulse = false,
}: {
  icon: LucideIcon | React.ComponentType<{ className?: string }>;
  /** "Source", "Workflow", "Data Product". */
  kind: string;
  name: string;
  state: SubjectState;
  stateLabel: string;
  /** "Scans fail · started 2 hours ago". */
  detail?: string | null;
  selected?: boolean;
  pending?: boolean;
  highlight?: BoardColor | null;
  pulse?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col justify-between overflow-hidden rounded-[4px] border-2 bg-card px-3 py-2 text-card-foreground",
        state === "failing" ? "border-destructive" : "border-foreground/70",
        state === "missing" && "border-dashed opacity-70",
        selected && "ring-2 ring-[var(--cb-select)] ring-offset-2 ring-offset-background",
        pending && "opacity-60",
        pulse && "cb-pulse",
      )}
      style={{
        width: SUBJECT_CARD_SIZE.width,
        height: SUBJECT_CARD_SIZE.height,
        ...(highlight ? { boxShadow: `inset 0 0 0 3px var(--cb-${highlight})` } : {}),
      }}
      data-testid="board-subject-card"
      data-state={state}
    >
      <div className="flex items-center gap-1.5">
        <Icon className="size-3.5 shrink-0" />
        <span className="min-w-0 flex-1 truncate font-mono text-[9px] tracking-[0.12em] text-muted-foreground uppercase">
          {kind}
        </span>
        <StateChip tone={SUBJECT_STATE_TONE[state]}>{stateLabel}</StateChip>
      </div>
      <p className="m-0 truncate text-sm leading-tight font-semibold" title={name}>
        {name}
      </p>
      <p className="m-0 truncate text-[11px] leading-tight text-muted-foreground" title={detail ?? undefined}>
        {detail || "\u00a0"}
      </p>
    </div>
  );
}

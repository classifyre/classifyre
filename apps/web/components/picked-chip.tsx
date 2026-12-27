"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";

/** One picked thing: what it is, and a cross that takes it away. */
export function PickedChip({
  children,
  removeLabel,
  onRemove,
  testId,
}: {
  children: ReactNode;
  /** What the cross does, for screen readers. */
  removeLabel: string;
  onRemove: () => void;
  testId?: string;
}) {
  return (
    <span
      className="inline-flex h-8 max-w-full items-center gap-1 rounded-[4px] border-2 border-border bg-card pl-2 pr-1 text-sm"
      data-testid={testId}
    >
      {children}
      <button
        type="button"
        onClick={onRemove}
        className="cursor-pointer rounded-xs p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label={removeLabel}
      >
        <X className="size-3.5" aria-hidden />
      </button>
    </span>
  );
}

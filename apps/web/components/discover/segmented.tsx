"use client";

import * as React from "react";
import { cn } from "@workspace/ui/lib/utils";

export interface Segment<T> {
  value: T;
  label: string;
  /** How many there are to see; none switches the segment off. */
  count?: number;
  hint?: string;
  disabled?: boolean;
  testId?: string;
}

/** One of a few, with its name in front: the toolbar control of the asset maps. */
export function Segmented<T extends string | null>({
  label,
  value,
  options,
  onChange,
  testId,
}: {
  label: string;
  value: T | undefined;
  options: ReadonlyArray<Segment<T>>;
  onChange: (value: T) => void;
  testId?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex min-w-0 items-center gap-2" data-testid={testId}>
      <span className="shrink-0 text-sm text-muted-foreground" aria-hidden>
        {label}
      </span>
      <div className="flex min-h-9 flex-wrap overflow-hidden rounded-[4px] border-2 border-border bg-border gap-x-0.5">
        {options.map((o) => {
          const on = value === o.value;
          return (
            <button
              key={o.value ?? "none"}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={!on && (o.disabled || o.count === 0)}
              title={o.hint}
              onClick={() => onChange(o.value)}
              data-testid={o.testId}
              className={cn(
                "flex h-8 grow items-center justify-center gap-1.5 px-2.5 text-sm whitespace-nowrap disabled:cursor-default disabled:text-muted-foreground/60",
                on ? "bg-foreground font-bold text-background" : "bg-card enabled:hover:bg-muted",
              )}
            >
              {o.label}
              {!!o.count && <span className="font-mono text-[11px] font-normal tabular-nums opacity-70">{o.count.toLocaleString()}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

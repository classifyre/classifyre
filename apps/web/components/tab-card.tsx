"use client";

import type { ComponentType } from "react";
import { Skeleton, TabsTrigger } from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";

/** On the chosen (inverted) card the placeholders are a white veil. */
const activeSkeleton =
  "group-data-[state=active]:[--skeleton:rgb(255_255_255/0.08)] group-data-[state=active]:[--skeleton-highlight:rgb(255_255_255/0.16)]";

/** The row of cards: add the number of columns. */
export const tabCardListClass =
  "grid h-auto w-full grid-cols-1 gap-3 bg-transparent p-0 group-data-[orientation=horizontal]/tabs:h-auto";

/**
 * A tab that is a card: what it opens, how much is behind it, and a line of
 * detail. For a list page with more than one view (assets, sources). Goes in a
 * `TabsList` with `tabCardListClass`. `compact`: one line, where the view below
 * needs the room.
 */
export function TabCard({
  value,
  icon: Icon,
  label,
  count,
  sub,
  compact = false,
  testId,
}: {
  value: string;
  icon: ComponentType<{ className?: string }>;
  label: string;
  /** null while loading. */
  count: string | null;
  /** null while loading. */
  sub: string | null;
  compact?: boolean;
  testId: string;
}) {
  return (
    <TabsTrigger
      value={value}
      data-testid={testId}
      className={cn(
        "group h-auto w-full flex-col items-stretch justify-start gap-0 whitespace-normal rounded-[6px] border-2 text-left shadow-none transition-all",
        compact ? "px-3 py-1.5" : "p-4 hover:-translate-y-px",
        // As every tile that is a choice (tileIdleClass / tileActiveClass in
        // panel-card): a plain card, dark like Incoming once chosen.
        "data-[state=inactive]:border-border data-[state=inactive]:bg-card data-[state=inactive]:text-foreground data-[state=inactive]:hover:bg-secondary/40 data-[state=inactive]:hover:text-foreground dark:data-[state=inactive]:text-foreground",
        "data-[state=active]:border-accent/30 data-[state=active]:bg-foreground data-[state=active]:text-accent data-[state=active]:shadow-none data-[state=active]:hover:text-accent dark:data-[state=active]:border-accent/30 dark:data-[state=active]:bg-background dark:data-[state=active]:text-accent dark:data-[state=active]:hover:text-accent",
      )}
    >
      {compact ? (
        <span className="flex w-full items-center gap-2 [&_svg]:size-4">
          <Icon />
          <span className="font-mono text-[11px] uppercase tracking-[0.12em]">
            {label}
          </span>
          {count !== null && (
            <span className="ml-auto font-mono text-xs font-bold tabular-nums">
              {count}
            </span>
          )}
        </span>
      ) : (
      <span className="flex w-full items-start gap-3">
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-[6px] [&_svg]:size-5",
            // tileIconClass: inverted, then the accent once chosen.
            "bg-foreground text-background group-data-[state=active]:bg-accent group-data-[state=active]:text-accent-foreground",
          )}
          aria-hidden
        >
          <Icon />
        </span>
        <span className="min-w-0 flex-1">
          <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground group-data-[state=active]:text-accent/70">
            {label}
          </span>
          {count === null ? (
            <Skeleton className={cn("mt-1 h-[30px] w-20", activeSkeleton)} />
          ) : (
            <span
              className="mt-1 block text-3xl font-black leading-none"
              style={{ fontFamily: "var(--font-hero)" }}
            >
              {count}
            </span>
          )}
          {sub === null ? (
            <Skeleton className={cn("mt-1.5 h-4 w-36", activeSkeleton)} />
          ) : (
            <span className="mt-1.5 block truncate text-xs text-muted-foreground group-data-[state=active]:text-accent/70">
              {sub}
            </span>
          )}
        </span>
      </span>
      )}
    </TabsTrigger>
  );
}

"use client";

import { useId } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@workspace/ui/lib/utils";
import {
  tileActiveClass,
  tileIconClass,
  tileIdleClass,
  tileMutedText,
} from "@/components/panel-card";

export interface ChoiceTile<T extends string> {
  value: T;
  label: string;
  /** What choosing it means, or why it cannot be chosen. */
  hint: string;
  icon: LucideIcon;
  disabled?: boolean;
}

/**
 * One choice out of a few, all of them in sight with what they mean. Native
 * radios underneath, so arrow keys and screen readers work as everywhere.
 *
 * `track` joins the tiles into one strip, for stages that follow each other;
 * `rows` puts the icon beside the text, for choices that need a sentence.
 */
export function ChoiceTiles<T extends string>({
  label,
  value,
  onChange,
  options,
  layout = "tiles",
  testId,
}: {
  /** Names the group for screen readers. */
  label: string;
  value: T | null;
  onChange: (value: T) => void;
  options: readonly ChoiceTile<T>[];
  layout?: "track" | "tiles" | "rows";
  testId: string;
}) {
  const name = useId();
  const rows = layout === "rows";
  return (
    <div
      role="radiogroup"
      aria-label={label}
      data-testid={testId}
      className={cn(
        "grid",
        rows ? "gap-2" : "sm:auto-cols-fr sm:grid-flow-col",
        layout === "tiles" && "gap-2",
      )}
    >
      {options.map((option, index) => {
        const active = option.value === value;
        const Icon = option.icon;
        return (
          <label
            key={option.value}
            data-testid={`${testId}-${option.value}`}
            className={cn(
              "relative flex gap-3 border-2 p-3",
              "has-[:focus-visible]:z-20 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
              rows ? "items-start" : "flex-col",
              layout === "track"
                ? cn(
                    "first:rounded-t-[4px] last:rounded-b-[4px] sm:first:rounded-l-[4px] sm:first:rounded-tr-none sm:last:rounded-r-[4px] sm:last:rounded-bl-none",
                    index > 0 && "-mt-0.5 sm:-ml-0.5 sm:mt-0",
                  )
                : "rounded-[4px]",
              active ? cn("z-10", tileActiveClass) : tileIdleClass,
              option.disabled
                ? "cursor-not-allowed opacity-55"
                : "cursor-pointer",
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={active}
              disabled={option.disabled}
              onChange={() => onChange(option.value)}
              className="absolute inset-0 size-full cursor-[inherit] opacity-0"
            />
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-[4px]",
                tileIconClass(active),
              )}
              aria-hidden
            >
              <Icon className="size-4" />
            </span>
            <span className="min-w-0 space-y-0.5">
              <span className="block text-sm font-semibold">{option.label}</span>
              <span className={cn("block text-xs", tileMutedText(active))}>
                {option.hint}
              </span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

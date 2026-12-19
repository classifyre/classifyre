import { cn } from "@workspace/ui/lib/utils";

/**
 * One bar a day, the busiest day full height. A quiet day keeps a faint stub,
 * so the length of the period stays readable.
 */
export function DayBars({
  days,
  label,
  className,
}: {
  days: ReadonlyArray<{ value: number; title?: string }>;
  label: string;
  className?: string;
}) {
  const peak = Math.max(1, ...days.map((day) => day.value));
  return (
    <div
      className={cn("flex items-end gap-px", className)}
      role="img"
      aria-label={label}
    >
      {days.map((day, index) => (
        <div
          key={index}
          title={day.title}
          className="flex-1 rounded-t-sm bg-accent-ink/70"
          style={{
            height: `${Math.max(day.value > 0 ? 8 : 2, (day.value / peak) * 100)}%`,
            opacity: day.value > 0 ? 1 : 0.25,
          }}
        />
      ))}
    </div>
  );
}

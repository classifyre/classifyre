import { cn } from "@workspace/ui/lib/utils";

/**
 * A placeholder for something still loading. Grey in both themes
 * (`--skeleton`, `--skeleton-highlight`) with a slow sweep of light; still
 * when the person prefers reduced motion. On a dark or inverted surface,
 * set the two variables rather than a background colour.
 */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn("skeleton-shimmer rounded-sm", className)}
      {...props}
    />
  );
}

export { Skeleton };

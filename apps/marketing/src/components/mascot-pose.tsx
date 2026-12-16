import { cn } from "@workspace/ui/lib/utils";

export type MascotPoseName =
  | "aha"
  | "check"
  | "compare"
  | "crossed"
  | "explain"
  | "guard"
  | "lean-in"
  | "point"
  | "point-up"
  | "present"
  | "shrug"
  | "spread"
  | "stop"
  | "think"
  | "tirol-coffee"
  | "tirol-tip"
  | "wave";

/**
 * Hand-drawn ink Mr. Fyre character poses (transparent PNGs converted to WebP
 * with white paper fill + edge, so they sit cleanly on both dark #0a0a0a and
 * light #f5f5f5 surfaces without inverting).
 *
 * Directional poses face right by default; pass `flip` when placing Mr. Fyre
 * on the right side facing back toward the headline (never flip `think`).
 */
export function MascotPose({
  pose,
  alt,
  flip = false,
  eager = false,
  className,
}: {
  pose: MascotPoseName;
  alt: string;
  flip?: boolean;
  eager?: boolean;
  className?: string;
}) {
  const shouldFlip = flip && pose !== "think";
  return (
    <img
      src={`/marketing/mascot/poses/${pose}.webp`}
      alt={alt}
      width={640}
      height={640}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      className={cn(
        "pointer-events-none select-none object-contain",
        shouldFlip && "-scale-x-100",
        className,
      )}
    />
  );
}

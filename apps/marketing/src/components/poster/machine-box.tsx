import * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import { useScene } from "@site/src/components/poster/hooks";
import type {
  Machine,
  MachineOptions,
} from "@site/src/components/poster/machine";

/**
 * A machine on a page: a canvas that follows `state`, and that plays through
 * its settings by itself until somebody chooses one. Without WebGL or script
 * the box is not there, and the words beside it say the same.
 */
export function MachineBox({
  label,
  state,
  create,
  className,
  children,
}: {
  label: string;
  state: number;
  create: (
    canvas: HTMLCanvasElement,
    options: MachineOptions,
  ) => Promise<Machine>;
  className?: string;
  children?: React.ReactNode;
}) {
  const [failed, setFailed] = React.useState(false);
  const { box, canvas, scene, still } = useScene((node, calm) =>
    create(node, { still: calm, state }).catch((error: unknown) => {
      setFailed(true);
      throw error;
    }),
  );
  React.useEffect(() => scene?.set(state), [scene, state]);

  return (
    <div
      ref={box}
      className={cn("mc", className)}
      data-failed={failed ? "" : undefined}
    >
      <canvas
        key={String(still)}
        ref={canvas}
        role="img"
        aria-label={label}
        style={{ opacity: scene ? 1 : 0 }}
      />
      {children}
    </div>
  );
}

/** The first change comes soon: whoever arrives should see it move. */
const FIRST_MS = 1500;

/**
 * Goes from one to the next while `box` is on screen. A choice ends that, and
 * so does the pause button; both can be taken back.
 */
export function useRounds(
  count: number,
  holdMs: number,
  firstMs: number = FIRST_MS,
) {
  const [at, setAt] = React.useState(0);
  const [auto, setAuto] = React.useState(true);
  const [seen, setSeen] = React.useState(false);
  const [calm, setCalm] = React.useState(false);
  const [moved, setMoved] = React.useState(false);
  const box = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const node = box.current;
    if (!node) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return setCalm(true);
    const watch = new IntersectionObserver(
      ([entry]) => setSeen(entry?.isIntersecting ?? false),
      { rootMargin: "-12% 0px" },
    );
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  const runs = auto && seen && !calm;
  const hold = moved ? holdMs : firstMs;
  React.useEffect(() => {
    if (!runs) return;
    const id = window.setTimeout(() => {
      setMoved(true);
      setAt((at + 1) % count);
    }, hold);
    return () => window.clearTimeout(id);
  }, [runs, at, count, hold]);

  return {
    box,
    at,
    auto,
    calm,
    /** It is going round right now, and moves on after this long. */
    runs,
    hold,
    toggle: () => setAuto((was) => !was),
    choose(next: number) {
      setAuto(false);
      setMoved(true);
      setAt(next);
    },
  };
}

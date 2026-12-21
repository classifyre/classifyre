"use client";

import * as React from "react";
import { cn } from "@workspace/ui/lib/utils";

/**
 * Flow pictures: boxes joined by wires, with a short dash that travels each
 * wire, and lists that drift slowly down. Everything moves at one linear
 * speed, so a long wire takes longer than a short one and the picture keeps
 * one tempo. The motion utilities (`flow-pulse`, `flow-reel`) live in the
 * shared stylesheet and stop when the person prefers less motion.
 */

/** Pixels per second, for every dash and every list. */
export const FLOW_SPEED = 26;
const DASH_PX = 18;

/**
 * A wire between two nodes, named by their `data-flow-node`. Along `x` it
 * leaves the right edge of `from` and enters the left edge of `to`; along
 * `y`, bottom to top. `fromAt`/`toAt` place it along that edge (0–1).
 */
export interface FlowWire {
  from: string;
  to: string;
  fromAt?: number;
  toAt?: number;
  axis?: "x" | "y";
}

interface DrawnWire {
  key: string;
  d: string;
  length: number;
}

function point(
  rect: DOMRect,
  origin: DOMRect,
  side: "left" | "right" | "top" | "bottom",
  at: number,
): [number, number] {
  const x0 = rect.left - origin.left;
  const y0 = rect.top - origin.top;
  switch (side) {
    case "left":
      return [x0, y0 + rect.height * at];
    case "right":
      return [x0 + rect.width, y0 + rect.height * at];
    case "top":
      return [x0 + rect.width * at, y0];
    case "bottom":
      return [x0 + rect.width * at, y0 + rect.height];
  }
}

/** Length of a cubic Bézier, by sampling: close enough to set a speed. */
function cubicLength(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
): number {
  let length = 0;
  let prev = p0;
  for (let i = 1; i <= 24; i++) {
    const t = i / 24;
    const u = 1 - t;
    const x =
      u * u * u * p0[0] +
      3 * u * u * t * p1[0] +
      3 * u * t * t * p2[0] +
      t * t * t * p3[0];
    const y =
      u * u * u * p0[1] +
      3 * u * u * t * p1[1] +
      3 * u * t * t * p2[1] +
      t * t * t * p3[1];
    length += Math.hypot(x - prev[0], y - prev[1]);
    prev = [x, y];
  }
  return length;
}

function drawWires(
  container: HTMLElement,
  wires: readonly FlowWire[],
): DrawnWire[] {
  const origin = container.getBoundingClientRect();
  const rectOf = (name: string) =>
    container
      .querySelector<HTMLElement>(`[data-flow-node="${name}"]`)
      ?.getBoundingClientRect();
  const drawn: DrawnWire[] = [];
  wires.forEach((wire, index) => {
    const from = rectOf(wire.from);
    const to = rectOf(wire.to);
    if (!from || !to) return;
    const vertical = wire.axis === "y";
    const a = point(
      from,
      origin,
      vertical ? "bottom" : "right",
      wire.fromAt ?? 0.5,
    );
    const b = point(to, origin, vertical ? "top" : "left", wire.toAt ?? 0.5);
    const c1: [number, number] = vertical
      ? [a[0], (a[1] + b[1]) / 2]
      : [(a[0] + b[0]) / 2, a[1]];
    const c2: [number, number] = vertical
      ? [b[0], (a[1] + b[1]) / 2]
      : [(a[0] + b[0]) / 2, b[1]];
    drawn.push({
      key: `${wire.from}-${wire.to}-${index}`,
      d: `M ${a[0]} ${a[1]} C ${c1[0]} ${c1[1]}, ${c2[0]} ${c2[1]}, ${b[0]} ${b[1]}`,
      length: Math.max(1, cubicLength(a, c1, c2, b)),
    });
  });
  return drawn;
}

/**
 * Lays its children out freely and draws `wires` between the ones marked
 * with `data-flow-node`, behind them. The wires follow the boxes when the
 * picture is resized.
 */
export function FlowCanvas({
  wires,
  children,
  className,
  ...rest
}: {
  wires: readonly FlowWire[];
  children: React.ReactNode;
  className?: string;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "children">) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = React.useState<DrawnWire[]>([]);

  React.useLayoutEffect(() => {
    const container = ref.current;
    if (!container) return;
    const measure = () => setDrawn(drawWires(container, wires));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    container
      .querySelectorAll<HTMLElement>("[data-flow-node]")
      .forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [wires]);

  return (
    <div ref={ref} className={cn("relative", className)} {...rest}>
      <svg
        aria-hidden
        className="pointer-events-none absolute inset-0 size-full overflow-visible"
      >
        {drawn.map((wire, index) => {
          const dash = Math.min(0.5, DASH_PX / wire.length);
          const duration = wire.length / FLOW_SPEED;
          // Spread the dashes so the wires never pulse in step.
          const phase = (index * 0.618) % 1;
          return (
            <g key={wire.key}>
              <path
                d={wire.d}
                fill="none"
                className="stroke-foreground/20"
                strokeWidth={1.25}
                strokeDasharray="3 3"
              />
              <path
                d={wire.d}
                pathLength={1}
                fill="none"
                className="flow-pulse stroke-accent-ink dark:stroke-accent"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeDasharray={`${dash} ${1 - dash}`}
                style={
                  {
                    "--flow-dur": `${duration}s`,
                    "--flow-delay": `${-duration * phase}s`,
                  } as React.CSSProperties
                }
              />
            </g>
          );
        })}
      </svg>
      {children}
    </div>
  );
}

/**
 * A window onto a list that drifts slowly down, a few rows at a time, fading
 * at both edges. The list repeats, so it never runs out.
 */
export function FlowReel<T>({
  items,
  rows = 4,
  rowHeight = 30,
  getKey,
  renderItem,
  className,
  ...rest
}: {
  items: readonly T[];
  rows?: number;
  rowHeight?: number;
  getKey: (item: T) => string;
  renderItem: (item: T) => React.ReactNode;
  className?: string;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "children">) {
  // Repeat a short list until one turn is taller than the window.
  const turn = React.useMemo(() => {
    if (items.length === 0) return [];
    const repeated: T[] = [];
    while (repeated.length <= rows) repeated.push(...items);
    return repeated;
  }, [items, rows]);
  const duration = (turn.length * rowHeight) / FLOW_SPEED;

  return (
    <div
      className={cn("relative overflow-hidden", className)}
      style={{
        height: rows * rowHeight,
        maskImage:
          "linear-gradient(to bottom, transparent, black 22%, black 78%, transparent)",
      }}
      {...rest}
    >
      <ul
        className="flow-reel"
        style={{ "--flow-dur": `${duration}s` } as React.CSSProperties}
      >
        {[0, 1].map((copy) =>
          turn.map((item, index) => (
            <li
              key={`${copy}-${index}-${getKey(item)}`}
              aria-hidden={copy === 1 || undefined}
              className="flex items-center"
              style={{ height: rowHeight }}
            >
              {renderItem(item)}
            </li>
          )),
        )}
      </ul>
    </div>
  );
}

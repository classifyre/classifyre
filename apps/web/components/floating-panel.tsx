"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { GripHorizontal } from "lucide-react";
import { cn } from "@workspace/ui/lib/utils";
import type { FloatingRect } from "@/lib/assistant-ui-cookie";

export type { FloatingRect };

const MARGIN = 8;
const KEY_STEP = 24;

/** The rect moved back inside the window, never smaller than the minimum. */
export function clampRect(
  rect: FloatingRect,
  min: { width: number; height: number },
): FloatingRect {
  if (typeof window === "undefined") return rect;
  const maxWidth = window.innerWidth - 2 * MARGIN;
  const maxHeight = window.innerHeight - 2 * MARGIN;
  const width = Math.min(Math.max(rect.width, min.width), maxWidth);
  const height = Math.min(Math.max(rect.height, min.height), maxHeight);
  return {
    width,
    height,
    x: Math.min(Math.max(rect.x, MARGIN), window.innerWidth - width - MARGIN),
    y: Math.min(Math.max(rect.y, MARGIN), window.innerHeight - height - MARGIN),
  };
}

/**
 * Where a panel opens the first time: at the right, under the top bar, or in
 * the bottom corner, clear of the buttons at the top of a record.
 */
export function defaultFloatingRect(
  size = { width: 400, height: 620 },
  corner: "top" | "bottom" = "top",
) {
  if (typeof window === "undefined") return { x: 0, y: 0, ...size };
  if (corner === "bottom") {
    const height = Math.min(size.height, window.innerHeight - 200);
    return clampRect(
      {
        width: size.width,
        height,
        x: window.innerWidth - size.width - 24,
        y: window.innerHeight - height - 24,
      },
      { width: size.width, height: 0 },
    );
  }
  return clampRect(
    {
      ...size,
      x: window.innerWidth - size.width - 24,
      y: 88,
      height: Math.min(size.height, window.innerHeight - 112),
    },
    size,
  );
}

/**
 * A panel that floats over the whole page, out of the layout it came from:
 * dragged by its grip bar, resized from its corner, kept inside the window.
 * It is not modal and holds whatever it is given (a chat, an inspector); the
 * caller keeps the rect, so it can remember where the panel was left.
 *
 * The grip moves it with the arrow keys too, and Shift with an arrow resizes.
 */
export function FloatingPanel({
  rect,
  onRectChange,
  title,
  actions,
  children,
  minWidth = 320,
  minHeight = 280,
  className,
  "data-testid": testId,
  ...rest
}: {
  rect: FloatingRect;
  /** Called when a drag or resize ends (and on each key press). */
  onRectChange: (rect: FloatingRect) => void;
  /** Said by the grip, for whoever cannot see the panel. */
  title: string;
  /** Buttons at the end of the grip bar. */
  actions?: React.ReactNode;
  children: React.ReactNode;
  minWidth?: number;
  minHeight?: number;
  className?: string;
  "data-testid"?: string;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "title" | "children">) {
  const min = React.useMemo(
    () => ({ width: minWidth, height: minHeight }),
    [minWidth, minHeight],
  );
  // Follows the pointer; handed to the caller when the pointer lets go.
  const [live, setLive] = React.useState<FloatingRect>(() =>
    clampRect(rect, min),
  );
  const liveRef = React.useRef(live);
  liveRef.current = live;
  const dragRef = React.useRef<{
    kind: "move" | "resize";
    startX: number;
    startY: number;
    start: FloatingRect;
  } | null>(null);

  React.useEffect(() => {
    if (!dragRef.current) setLive(clampRect(rect, min));
  }, [rect, min]);

  // A smaller window keeps the panel in view.
  React.useEffect(() => {
    const onResize = () => {
      const next = clampRect(liveRef.current, min);
      setLive(next);
      onRectChange(next);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [min, onRectChange]);

  const begin =
    (kind: "move" | "resize") => (event: React.PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      // A button in the grip bar is a button, not a handle.
      if (
        kind === "move" &&
        (event.target as HTMLElement).closest("button, a, input")
      ) {
        return;
      }
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      dragRef.current = {
        kind,
        startX: event.clientX,
        startY: event.clientY,
        start: liveRef.current,
      };
    };
  const move = (event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    setLive(
      clampRect(
        drag.kind === "move"
          ? { ...drag.start, x: drag.start.x + dx, y: drag.start.y + dy }
          : {
              ...drag.start,
              width: drag.start.width + dx,
              height: drag.start.height + dy,
            },
        min,
      ),
    );
  };
  const end = (event: React.PointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    onRectChange(liveRef.current);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const step = {
      ArrowLeft: [-KEY_STEP, 0],
      ArrowRight: [KEY_STEP, 0],
      ArrowUp: [0, -KEY_STEP],
      ArrowDown: [0, KEY_STEP],
    }[event.key];
    if (!step) return;
    event.preventDefault();
    const [dx, dy] = step as [number, number];
    const current = liveRef.current;
    const next = clampRect(
      event.shiftKey
        ? {
            ...current,
            width: current.width + dx,
            height: current.height + dy,
          }
        : { ...current, x: current.x + dx, y: current.y + dy },
      min,
    );
    setLive(next);
    onRectChange(next);
  };

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      {...rest}
      className={cn(
        "z-40 flex flex-col overflow-hidden rounded-[8px] border-2 border-border bg-background",
        "animate-in fade-in-0 zoom-in-95 duration-150 motion-reduce:animate-none",
        className,
      )}
      // Placement is inline: it must hold whatever stylesheet is around.
      style={{
        position: "fixed",
        left: live.x,
        top: live.y,
        width: live.width,
        height: live.height,
      }}
      data-testid={testId}
    >
      <div
        onPointerDown={begin("move")}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        className="flex h-7 shrink-0 cursor-grab touch-none select-none items-center gap-1 border-b border-border/40 bg-muted/60 pr-1 active:cursor-grabbing"
        data-testid={testId ? `${testId}-grip` : undefined}
      >
        <div
          role="button"
          tabIndex={0}
          aria-label={title}
          aria-roledescription="draggable"
          onKeyDown={onKeyDown}
          className="flex h-full flex-1 items-center pl-2 outline-none focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
        >
          <GripHorizontal
            className="size-3.5 text-muted-foreground"
            aria-hidden
          />
        </div>
        {actions}
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      <div
        aria-hidden
        onPointerDown={begin("resize")}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        className="cursor-nwse-resize touch-none"
        style={{
          position: "absolute",
          right: 0,
          bottom: 0,
          width: 16,
          height: 16,
          background:
            "linear-gradient(135deg, transparent 50%, var(--border) 50%, var(--border) 60%, transparent 60%, transparent 75%, var(--border) 75%, var(--border) 85%, transparent 85%)",
          opacity: 0.5,
        }}
        data-testid={testId ? `${testId}-resize` : undefined}
      />
    </div>,
    document.body,
  );
}

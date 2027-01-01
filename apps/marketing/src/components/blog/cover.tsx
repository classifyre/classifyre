import * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

/** The moving version of a showcase cover, when `src` is one. */
export function loopOf(src: string | undefined): string | null {
  return src && /\/showcase\/covers\/[^/]+\.webp$/.test(src)
    ? src.replace(/\.webp$/, "-loop.webp")
    : null;
}

const calm = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The picture of a post. A showcase cover moves while a mouse is over its
 * card, and on a touch screen while it is in the middle of the picture. The
 * loop is only fetched then.
 */
export function Cover({
  src,
  alt = "",
  play = false,
  eager = false,
  className,
}: {
  src: string | undefined;
  /** Left out where the title stands beside it. */
  alt?: string;
  /** Moves all the time it is on screen. */
  play?: boolean;
  eager?: boolean;
  className?: string;
}) {
  const box = React.useRef<HTMLDivElement | null>(null);
  const [on, setOn] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  const loop = loopOf(src);

  React.useEffect(() => {
    const node = box.current;
    if (!node || !loop || calm()) return;
    const touch = window.matchMedia("(hover: none)").matches;
    if (play || touch) {
      const watch = new IntersectionObserver(
        ([entry]) => setOn(entry?.isIntersecting ?? false),
        { rootMargin: play ? "0px" : "-38% 0px -38% 0px" },
      );
      watch.observe(node);
      return () => watch.disconnect();
    }
    const card = node.closest("[data-card]") ?? node;
    const start = () => setOn(true);
    const stop = () => setOn(false);
    card.addEventListener("pointerenter", start);
    card.addEventListener("pointerleave", stop);
    card.addEventListener("focusin", start);
    card.addEventListener("focusout", stop);
    return () => {
      card.removeEventListener("pointerenter", start);
      card.removeEventListener("pointerleave", stop);
      card.removeEventListener("focusin", start);
      card.removeEventListener("focusout", stop);
    };
  }, [loop, play]);

  React.useEffect(() => {
    if (!on) setReady(false);
  }, [on, loop]);

  return (
    <div ref={box} className={cn("bp-pic", className)}>
      {src ? (
        <img
          src={src}
          alt={alt}
          width={1280}
          height={720}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
        />
      ) : null}
      {on && loop ? (
        <img
          key={loop}
          src={loop}
          alt=""
          aria-hidden="true"
          onLoad={() => setReady(true)}
          style={{ opacity: ready ? 1 : 0 }}
        />
      ) : null}
    </div>
  );
}

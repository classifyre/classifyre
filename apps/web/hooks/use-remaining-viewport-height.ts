"use client";

import * as React from "react";

/**
 * Computes the exact remaining viewport height from the container's top edge, so a
 * workbench scrolls inside itself whatever banners or tabs are above it.
 */
export function useRemainingViewportHeight(
  ref: React.RefObject<HTMLDivElement | null>,
): number | null {
  const [height, setHeight] = React.useState<number | null>(null);

  React.useLayoutEffect(() => {
    const update = () => {
      const node = ref.current;
      if (!node) return;
      const top = node.getBoundingClientRect().top;
      setHeight(Math.max(480, Math.floor(window.innerHeight - top)));
    };
    update();
    window.addEventListener("resize", update);
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    if (observer && document.body) observer.observe(document.body);
    return () => {
      window.removeEventListener("resize", update);
      observer?.disconnect();
    };
  }, [ref]);

  return height;
}

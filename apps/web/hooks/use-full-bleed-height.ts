"use client";

import * as React from "react";

/**
 * Fill the viewport below wherever the element starts (app header, banners):
 * the case board's and Explore's canvas pages, which scroll inside rather
 * than with the page. `below` is what to leave free under it.
 */
export function useFullBleedHeight(ref: React.RefObject<HTMLElement | null>, below = 0) {
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      el.style.height = `calc(100dvh - ${Math.max(0, Math.round(top)) + below}px)`;
    };
    apply();
    window.addEventListener("resize", apply);
    const observer = new ResizeObserver(apply);
    // Something above that grows late (counts, a banner) grows one of these.
    for (let up = el.parentElement; up; up = up.parentElement) observer.observe(up);
    return () => {
      window.removeEventListener("resize", apply);
      observer.disconnect();
    };
  }, [ref, below]);
}

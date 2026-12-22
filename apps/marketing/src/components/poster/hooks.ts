import * as React from "react";

/** Whether the element is on screen (or within `margin` of it). */
export function useOnScreen(
  ref: React.RefObject<Element | null>,
  margin = "0px",
): boolean {
  const [on, setOn] = React.useState(false);
  React.useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => setOn(entries.at(-1)?.isIntersecting ?? false),
      { rootMargin: margin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, margin]);
  return on;
}

/** `true` when the visitor asked for less motion. `false` on the server. */
export function useReducedMotion(): boolean {
  return React.useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia("(prefers-reduced-motion: reduce)");
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

interface Scene {
  run(on: boolean): void;
  dispose(): void;
}

/**
 * A three.js scene in a canvas: made when it comes near, moving only while it
 * is on screen. `make` returns null when there is nothing to draw on; when it
 * fails (no WebGL), the words of the section remain.
 */
export function useScene<T extends Scene>(
  make: (canvas: HTMLCanvasElement, still: boolean) => Promise<T>,
) {
  const box = React.useRef<HTMLDivElement | null>(null);
  const canvas = React.useRef<HTMLCanvasElement | null>(null);
  const [scene, setScene] = React.useState<T | null>(null);
  const [wanted, setWanted] = React.useState(false);
  const near = useOnScreen(box, "700px");
  const visible = useOnScreen(box, "-12% 0px");
  const still = useReducedMotion();
  const maker = React.useRef(make);
  maker.current = make;

  React.useEffect(() => {
    if (near) setWanted(true);
  }, [near]);

  React.useEffect(() => {
    if (!wanted || !canvas.current) return;
    let gone = false;
    let made: T | null = null;
    maker
      .current(canvas.current, still)
      .then((next) => {
        if (gone) return next.dispose();
        made = next;
        setScene(next);
      })
      .catch(() => undefined);
    return () => {
      gone = true;
      setScene(null);
      made?.dispose();
    };
  }, [wanted, still]);

  React.useEffect(() => scene?.run(visible), [scene, visible]);

  return { box, canvas, scene, visible, still };
}

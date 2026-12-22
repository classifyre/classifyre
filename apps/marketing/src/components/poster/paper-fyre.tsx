import * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import {
  createPuppet,
  type PaperPose,
  type Puppet,
} from "@site/src/components/poster/fyre-puppet";
import {
  useOnScreen,
  useReducedMotion,
} from "@site/src/components/poster/hooks";

/**
 * Mr. Fyre on the page. The server renders the drawing as an image; once the
 * page is running, the same drawing comes alive in its place. He follows the
 * pointer, and without one he looks around on his own.
 */
export function PaperFyre({
  pose,
  alt,
  flip = false,
  /** Where he looks when there is no pointer to follow: -1 left, 1 right. */
  glance = 0,
  eager = false,
  className,
}: {
  pose: PaperPose;
  alt: string;
  flip?: boolean;
  glance?: number;
  eager?: boolean;
  className?: string;
}) {
  const box = React.useRef<HTMLDivElement | null>(null);
  const canvas = React.useRef<HTMLCanvasElement | null>(null);
  const puppet = React.useRef<Puppet | null>(null);
  const [alive, setAlive] = React.useState(false);
  const near = useOnScreen(box, "300px");
  const visible = useOnScreen(box);
  const still = useReducedMotion();
  const wanted = React.useRef(pose);
  wanted.current = pose;

  React.useEffect(() => {
    if (!near || !canvas.current) return;
    let made: Puppet;
    try {
      made = createPuppet(canvas.current, { flip, still });
    } catch {
      return; // The image stays.
    }
    puppet.current = made;
    let gone = false;
    made
      .pose(wanted.current)
      .then(() => !gone && setAlive(true))
      .catch(() => undefined);
    return () => {
      gone = true;
      puppet.current = null;
      setAlive(false);
      made.dispose();
    };
  }, [near, flip, still]);

  React.useEffect(() => {
    puppet.current?.pose(pose).catch(() => undefined);
  }, [pose, near]);

  React.useEffect(() => {
    const doll = puppet.current;
    if (!doll) return;
    doll.run(visible);
    if (!visible || still) return;
    let followed = 0;
    const follow = (event: PointerEvent) => {
      if (event.pointerType === "touch" || !box.current) return;
      const rect = box.current.getBoundingClientRect();
      const x = event.clientX - (rect.left + rect.width * 0.5);
      const y = event.clientY - (rect.top + rect.height * 0.38);
      followed = performance.now();
      doll.look(x / (rect.width * 0.8), y / (rect.height * 0.8));
    };
    let turn = 0;
    const wander = window.setInterval(() => {
      if (performance.now() - followed < 2500) return;
      turn += 1;
      doll.look(
        turn % 3 === 0 ? -glance * 0.5 : glance,
        turn % 2 ? 0.25 : -0.2,
      );
    }, 1900);
    doll.look(glance, 0);
    window.addEventListener("pointermove", follow, { passive: true });
    return () => {
      window.clearInterval(wander);
      window.removeEventListener("pointermove", follow);
    };
  }, [visible, still, glance, alive]);

  return (
    <div ref={box} className={cn("po-fyre", className)}>
      <img
        src={`/marketing/mascot/paper/${pose}.webp`}
        alt={alt}
        width={1000}
        height={1000}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        style={{
          opacity: alive ? 0 : 1,
          transform: flip ? "scaleX(-1)" : undefined,
        }}
      />
      <canvas
        // A disposed context cannot be used again: a new one needs a new canvas.
        key={`${near}-${flip}-${still}`}
        ref={canvas}
        aria-hidden="true"
        style={{ opacity: alive ? 1 : 0 }}
      />
    </div>
  );
}

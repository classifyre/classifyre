import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  cancelRender,
  continueRender,
  delayRender,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { openFactory } from "@site/src/components/poster/factory";
import type { Hall, Machine, MachineOptions } from "./steel-machine";

/*
 * The steel of classifyre.com, filmed: the scenes and building blocks of
 * apps/marketing/src/components/poster, drawn for the frame of the video.
 */

export type { Hall, Machine };

/** A scene: puts its things into the hall, and returns how they stand at a frame. */
export type Build = (
  hall: Hall,
) => ((frame: number) => void) | Promise<(frame: number) => void>;

/** A machine of the website, with the settings it goes through: [frame, setting]. */
export function machine(
  make: (
    canvas: HTMLCanvasElement,
    options: MachineOptions,
  ) => Promise<unknown>,
  settings: readonly (readonly [frame: number, state: number])[],
  camera?: (hall: Hall, frame: number) => void,
): Make {
  return async (canvas) => {
    const made = (await make(canvas, {
      still: false,
      state: settings[0]?.[1] ?? 0,
    })) as Machine;
    return {
      hall: made.hall,
      paint(frame) {
        let now = 0;
        settings.forEach(([from], n) => {
          if (frame >= from) now = n;
        });
        const [from, state] = settings[now] ?? [0, 0];
        made.paint(
          Math.max(0, (frame - from) / 30),
          state,
          now === 0 ? -1 : (settings[now - 1]?.[1] ?? -1),
        );
        camera?.(made.hall, frame);
      },
    };
  };
}

type Make = (
  canvas: HTMLCanvasElement,
) => Promise<{ hall: Hall; paint(frame: number): void }>;

export const scene =
  (build: Build): Make =>
  async (canvas) => {
    const hall = await openFactory(canvas);
    return { hall, paint: await build(hall) };
  };

/**
 * Steel in a box of the picture, see-through where nothing stands. `make` is
 * read once, when the box appears. `sway` lets the camera drift from side to
 * side: steel only looks like steel when its reflections move.
 */
export function Steel({
  make,
  x = 0,
  y = 0,
  width = 1920,
  height = 1080,
  sway = 1,
  style,
}: {
  make: Make;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  sway?: number;
  style?: CSSProperties;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [made, setMade] = useState<{
    gl: HTMLCanvasElement;
    hall: Hall;
    paint(frame: number): void;
  } | null>(null);
  const [handle] = useState(() =>
    delayRender("steel", { timeoutInMilliseconds: 110_000 }),
  );
  const first = useRef(make);

  useEffect(() => {
    let gone = false;
    let hall: Hall | null = null;
    const gl = document.createElement("canvas");
    first.current(gl).then((next) => {
      hall = next.hall;
      if (gone) return hall.dispose();
      hall.open(
        () => undefined,
        () => false,
      );
      setMade({ gl, ...next });
    }, cancelRender);
    return () => {
      gone = true;
      hall?.dispose();
    };
  }, []);

  useLayoutEffect(() => {
    const target = canvas.current?.getContext("2d");
    if (!made || !target) return;
    const { hall, gl, paint } = made;
    const ratio = window.devicePixelRatio || 1;
    const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
    if (gl.width !== w || gl.height !== h) {
      hall.renderer.setPixelRatio(1);
      hall.renderer.setSize(w, h, false);
    }
    if (target.canvas.width !== w) target.canvas.width = w;
    if (target.canvas.height !== h) target.canvas.height = h;
    hall.camera.aspect = width / height;
    hall.lean(Math.sin(frame / fps / 1.9) * 2.1 * sway);
    paint(frame);
    hall.draw();
    target.clearRect(0, 0, w, h);
    target.drawImage(gl, 0, 0);
    continueRender(handle);
  }, [made, frame, fps, width, height, sway, handle]);

  return (
    <canvas
      ref={canvas}
      style={{ position: "absolute", left: x, top: y, width, height, ...style }}
    />
  );
}

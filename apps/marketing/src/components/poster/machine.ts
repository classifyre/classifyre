import {
  openFactory,
  type Playable,
} from "@site/src/components/poster/factory";

/**
 * A machine with a handful of settings: turn it to one, and it goes there.
 * What it looks like follows from three things only: the setting, the one
 * before it, and the seconds since. So it can be drawn at any moment, and
 * somebody who prefers less motion simply sees how it ends.
 */

export type Hall = Awaited<ReturnType<typeof openFactory>>;

export interface Machine extends Playable {
  set(state: number): void;
}

export interface MachineOptions {
  still: boolean;
  state: number;
}

/** Later than anything takes. */
const DONE = 99;

export async function createMachine(
  canvas: HTMLCanvasElement,
  options: MachineOptions,
  build: (hall: Hall) => {
    /** Seconds until everything has come to rest. */
    long: number;
    paint(t: number, state: number, before: number): void;
  },
): Promise<Machine> {
  const hall = await openFactory(canvas);
  const { long, paint } = build(hall);
  let { state } = options;
  let before = -1;
  // It works for the first time when somebody can see it.
  let t = options.still ? DONE : 0;
  const born = performance.now();

  hall.open(
    () => paint(t, state, before),
    (now, passed) => {
      t += passed;
      if (options.still) return t < long;
      // Slowly from side to side: steel only looks like steel when it moves.
      hall.lean(Math.sin((now - born) / 1900) * 2.1);
      return true;
    },
  );

  return {
    set(next) {
      if (next === state) return;
      before = state;
      state = next;
      t = options.still || !hall.isRunning() ? DONE : 0;
      hall.draw();
      hall.wake();
    },
    run(on) {
      // Nobody watches: finish, instead of stopping halfway.
      if (!on && t > 0) t = DONE;
      hall.run(on);
      if (!on) hall.draw();
    },
    dispose: hall.dispose,
  };
}

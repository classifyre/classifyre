import { openFactory } from "@site/src/components/poster/factory";

/*
 * Stand-in for apps/marketing/src/components/poster/machine.ts. The website
 * lets a machine run on the clock; a film asks what it looks like at a moment.
 * Every machine there already draws itself from three numbers (seconds since
 * the setting changed, the setting, the one before), so only the clock goes.
 */

export type Hall = Awaited<ReturnType<typeof openFactory>>;

export interface MachineOptions {
  still: boolean;
  state: number;
}

export interface Machine {
  hall: Hall;
  /** Seconds until everything has come to rest. */
  long: number;
  paint(t: number, state: number, before: number): void;
}

/** Where a machine would have its camera: middle, lower edge, height, jolt. */
export type Aim = [x: number, bottom: number, tall: number, jolt: number];

/** A hall a machine is built into, in place of a canvas of its own. */
const halls = new WeakMap<HTMLCanvasElement, Hall>();

export async function createMachine(
  canvas: HTMLCanvasElement,
  _options: MachineOptions,
  build: (hall: Hall) => Omit<Machine, "hall">,
): Promise<Machine> {
  const hall = halls.get(canvas) ?? (await openFactory(canvas));
  return { hall, ...build(hall) };
}

/**
 * Puts a machine of the website into a hall that is there already. What it
 * builds goes into `all`, to be placed anywhere; where it wants to look goes
 * into `aim`, and the film decides.
 */
export async function install(
  hall: Hall,
  make: (
    canvas: HTMLCanvasElement,
    options: MachineOptions,
  ) => Promise<unknown>,
) {
  const canvas = document.createElement("canvas");
  const aim: Aim = [0, 0, 6, 0];
  halls.set(canvas, {
    ...hall,
    aim(x, bottom, tall, jolt = 0) {
      aim.splice(0, 4, x, bottom, tall, jolt);
    },
  });
  const before = new Set(hall.scene.children);
  const machine = (await make(canvas, { still: false, state: 0 })) as Machine;
  const all = hall.group();
  for (const thing of hall.scene.children.filter(
    (one) => one !== all && !before.has(one),
  ))
    all.add(thing);
  return { all, aim, paint: machine.paint };
}

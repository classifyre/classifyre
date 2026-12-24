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

export async function createMachine(
  canvas: HTMLCanvasElement,
  _options: MachineOptions,
  build: (hall: Hall) => Omit<Machine, "hall">,
): Promise<Machine> {
  const hall = await openFactory(canvas);
  return { hall, ...build(hall) };
}

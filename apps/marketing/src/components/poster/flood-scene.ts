import { BoxGeometry, PlaneGeometry } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import {
  fall,
  FLOOR,
  glide,
  ramp,
  sign,
} from "@site/src/components/poster/factory";
import {
  createMachine,
  type MachineOptions,
} from "@site/src/components/poster/machine";
import {
  capsuleMaker,
  cardMaker,
} from "@site/src/components/poster/post-scene";
import { INK } from "@site/src/components/poster/tin-scene";

/**
 * One channel, twice. First every Data Product reports for itself: thirteen
 * capsules say "unhealthy", and later thirteen say "healthy". Then the floor
 * opens, and one incident says it for all of them.
 */

export interface FloodLabels {
  channel: string;
  opened: { title: string; subject: string };
  resolved: { title: string; subject: string };
}

/** How many Data Products read the broken table. */
export const TAKERS = 13;

const clamp = (t: number) => Math.max(0, Math.min(1, t));
const GAP = 0.8;
const TOP = FLOOR + 0.58;

export function createFlood(
  canvas: HTMLCanvasElement,
  labels: FloodLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, dull, enamel, glow, put, face, group } = hall;

    /* The tray: two flaps that open, and a frame around them. */
    const long = GAP * TAKERS + 0.5;
    const flap = new RoundedBoxGeometry(long / 2, 0.12, 2.3, 3, 0.03);
    flap.translate(long / 4, 0, 0);
    const flaps = [-1, 1].map((side) => {
      const hinge = group((side * long) / 2, TOP - 0.62, 0);
      const one = put(flap, dull, 0, 0, 0, hinge);
      one.rotation.y = side > 0 ? Math.PI : 0;
      return { hinge, side };
    });
    put(
      new RoundedBoxGeometry(long + 0.5, 0.42, 0.2, 3, 0.04),
      plate,
      0,
      TOP - 0.68,
      1.28,
    );
    put(
      new RoundedBoxGeometry(long + 0.5, 0.42, 0.2, 3, 0.04),
      plate,
      0,
      TOP - 0.68,
      -1.28,
    );
    put(new BoxGeometry(long + 0.5, 0.05, 0.05), glow, 0, TOP - 0.68, 1.4);
    for (const s of [-1, 1])
      put(
        new RoundedBoxGeometry(0.25, 0.42, 2.7, 3, 0.04),
        plate,
        s * (long / 2 + 0.2),
        TOP - 0.68,
        0,
      );

    /* The name of the channel, and a counter. */
    const board = group(0, FLOOR + 4.55, -1.1);
    put(new RoundedBoxGeometry(6.3, 1.5, 0.5, 4, 0.06), steel, 0, 0, 0, board);
    put(
      new PlaneGeometry(3.7, 1.16),
      face(sign(labels.channel, INK, "#fff", 1180, 370)),
      -1.08,
      0,
      0.255,
      board,
    );
    const digits = Array.from({ length: 10 }, (_, n) =>
      face(sign(String(n), "#fff", INK, 260, 370)),
    );
    const wheel = new PlaneGeometry(0.82, 1.16);
    const wheels = [0, 1].map((n) =>
      put(wheel, digits[0] ?? enamel, 1.36 + n * 0.92, 0, 0.255, board),
    );
    for (const s of [-1, 1])
      put(new BoxGeometry(0.16, 4.2, 0.16), dull, s * 2.6, FLOOR + 2.1, -1.25);

    const capsule = capsuleMaker(hall);
    const small = Array.from({ length: TAKERS * 2 }, (_, n) => {
      const one = capsule();
      one.scale.setScalar(1.02);
      one.paint(n >= TAKERS);
      return one;
    });
    const big = [capsule(), capsule()];
    const card = cardMaker(hall);
    const cards = [
      card(labels.opened.title, labels.opened.subject),
      card(labels.resolved.title, labels.resolved.subject, false),
    ];
    const HOME = [-2.75, 2.75] as const;
    const each = (n: number) => 0.35 + n * 0.115;

    const wide = { x: 0, y: FLOOR + 2.55, w: long + 1, h: 6.2 };

    return {
      long: 5,
      paint(t, state, before) {
        const time = state > before || state === 0 ? t : 99;

        let lying = 0;
        small.forEach((one, n) => {
          const down = fall(clamp((time - each(n)) / 0.5));
          const row = n < TAKERS ? 1 : 0;
          const x = ((n % TAKERS) - (TAKERS - 1) / 2) * GAP;
          one.position.set(
            x + (row ? 0 : 0.12),
            TOP + (state === 0 ? (1 - down) * 6 : 0),
            row ? 0.45 : -0.5,
          );
          one.rotation.z = 0;
          one.visible = state === 0 ? time > each(n) : state === 1 && time < 1;
          if (state === 0 && time > each(n) + 0.25) lying += 1;
          if (state === 1) {
            const gone = clamp((time - 0.15 - (n % 4) * 0.03) / 0.7);
            one.position.y = TOP - gone * gone * 7;
            one.rotation.z = gone * (n % 2 ? 0.7 : -0.5);
          }
        });

        /* The floor opens, and closes again. */
        const open =
          state === 1 ? ramp(time, 0, 0.3) * (1 - ramp(time, 0.85, 1.15)) : 0;
        for (const { hinge, side } of flaps)
          hinge.rotation.z = side * -1.35 * -open;

        big.forEach((one, n) => {
          const from = n === 0 ? 1.15 : 0.25;
          const since = state === n + 1 ? time - from : state > n + 1 ? 99 : -1;
          const down = fall(clamp(since / 0.55));
          const home = HOME[n] ?? 0;
          one.visible = since > 0;
          one.scale.setScalar(1.9);
          one.position.set(home - 1.75, TOP + 0.5 + (1 - down) * 6, 0.2);
          const paper = cards[n];
          if (!paper) return;
          const up = glide(clamp((since - 0.6) / 0.6));
          paper.visible = up > 0.01;
          paper.scale.setScalar(Math.max(0.01, 0.35 + up));
          paper.position.set(
            home - 1.75 + up * 2.62,
            TOP + 0.5 + up * 0.28,
            0.35 + up * 0.3,
          );
        });

        const count =
          state === 0
            ? lying
            : state === 1
              ? time > 1.4
                ? 1
                : 0
              : time > 0.5
                ? 2
                : 1;
        wheels.forEach((one, n) => {
          const digit = n === 0 ? Math.floor(count / 10) : count % 10;
          one.material = (digits[digit] ?? enamel) as typeof one.material;
        });

        /* The picture jumps when something lands. */
        const hits =
          state === 0
            ? small.map((_, n) => each(n) + 0.28)
            : state === 1
              ? [1.45]
              : [0.55];
        const hard = state === 0 ? 0.012 : 0.05;
        let jolt = 0;
        for (const at of hits) {
          const since = time - at;
          if (since > 0 && since < 0.35)
            jolt += Math.sin(since * 75) * Math.exp(-since * 12) * hard;
        }

        const tall = Math.max(wide.h, wide.w / hall.camera.aspect);
        hall.aim(wide.x, wide.y - tall / 2, tall, jolt);
      },
    };
  });
}

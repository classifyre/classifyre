import {
  BoxGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  Shape,
  TorusGeometry,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import { FLOOR, glide, ramp, sign } from "@site/src/components/poster/factory";
import {
  createMachine,
  type MachineOptions,
} from "@site/src/components/poster/machine";
import { ACCENT, INK } from "@site/src/components/poster/tin-scene";

/**
 * A key, cut to fit one company: every need takes its own notch out of the
 * blank, and at the end the key goes into the lock and turns.
 */

export interface KeyLabels {
  /** What each cut is for: one word, for the machine and the bench. */
  cuts: readonly string[];
  lock: string;
  fits: string;
}

const LONG = 4.2;
const HALF = 0.4;
/** Where the key starts to be a blade. */
const NECK = -2.35;
const NOTCHES = [
  { at: 0.72, deep: 0.36 },
  { at: 1.5, deep: 0.5 },
  { at: 2.28, deep: 0.3 },
  { at: 3.06, deep: 0.44 },
];
const TOP = 0.29;
const LOW = 0.11;
const THICK = 0.24;
const BEVEL = {
  depth: THICK,
  bevelEnabled: true,
  bevelSize: 0.018,
  bevelThickness: 0.018,
  bevelSegments: 2,
  curveSegments: 40,
};

export function createKey(
  canvas: HTMLCanvasElement,
  labels: KeyLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, dull, enamel, glow, off, put, face, group, keep } =
      hall;
    const cuts = labels.cuts.length;
    const keyY = FLOOR + 2.42;

    /* The bench, with a plate for each cut. */
    put(new BoxGeometry(9.4, 1.3, 2.2), enamel, 0.9, FLOOR + 0.65, 0);
    put(new BoxGeometry(9.5, 0.1, 2.3), steel, 0.9, FLOOR + 1.33, 0);
    put(new BoxGeometry(9.4, 0.05, 0.05), glow, 0.9, FLOOR + 0.12, 1.12);
    hall.pool(12, 4);
    const plates = labels.cuts.map((name, n) => {
      const x = -2.9 + n * 1.62;
      put(
        new RoundedBoxGeometry(1.54, 0.66, 0.08, 3, 0.03),
        steel,
        x,
        FLOOR + 0.72,
        1.12,
      );
      return {
        mesh: put(
          new PlaneGeometry(1.46, 0.58),
          face(sign(name, "#fff", INK, 640, 254)),
          x,
          FLOOR + 0.72,
          1.165,
        ),
        plain: face(sign(name, "#fff", INK, 640, 254)),
        done: face(sign(name, ACCENT, INK, 640, 254)),
      };
    });

    /* What holds the key. */
    put(new BoxGeometry(3.7, 0.5, 0.7), dull, -0.35, FLOOR + 1.62, 0);
    for (const x of [-1.9, 1.2])
      put(
        new CylinderGeometry(0.13, 0.13, 0.12, 6),
        steel,
        x,
        FLOOR + 1.62,
        0.4,
      ).rotation.x = Math.PI / 2;

    /* Flat steel only shows what is in front of it. This is brushed. */
    const brushed = keep(
      new MeshStandardMaterial({
        color: "#efede7",
        metalness: 0.72,
        roughness: 0.42,
      }),
    );

    /* The key. */
    const key = group(0, keyY, 0);
    const bow = new Shape();
    bow.absarc(NECK - 0.78, 0, 0.98, 0, Math.PI * 2, false);
    const eye = new Path();
    eye.absarc(NECK - 1.02, 0, 0.42, 0, Math.PI * 2, true);
    bow.holes.push(eye);
    put(new ExtrudeGeometry(bow, BEVEL), brushed, 0, 0, -THICK / 2, key);
    const collar = put(
      new BoxGeometry(0.2, HALF * 2 + 0.26, THICK + 0.12),
      brushed,
      NECK + 0.22,
      0,
      0.018,
      key,
    );
    collar.name = "collar";

    const blade = new Shape();
    blade.moveTo(NECK, -HALF);
    blade.lineTo(NECK + LONG - 0.3, -HALF);
    blade.lineTo(NECK + LONG, -0.08);
    blade.lineTo(NECK + LONG - 0.36, HALF);
    for (const { at, deep } of [...NOTCHES].reverse()) {
      const x = NECK + at;
      blade.lineTo(x + TOP, HALF);
      blade.lineTo(x + LOW, HALF - deep);
      blade.lineTo(x - LOW, HALF - deep);
      blade.lineTo(x - TOP, HALF);
    }
    blade.lineTo(NECK, HALF);
    put(new ExtrudeGeometry(blade, BEVEL), brushed, 0, 0, -THICK / 2, key);
    put(
      new BoxGeometry(LONG - 0.7, 0.09, 0.02),
      dull,
      NECK + LONG / 2 + 0.1,
      -0.24,
      THICK / 2 + 0.022,
      key,
    );

    /* What is still in the notches, until it is cut out. */
    const chips = NOTCHES.map(({ at, deep }) => {
      const piece = new Shape();
      piece.moveTo(-TOP, 0);
      piece.lineTo(-LOW, -deep);
      piece.lineTo(LOW, -deep);
      piece.lineTo(TOP, 0);
      const all = group(NECK + at, HALF, 0, key);
      put(new ExtrudeGeometry(piece, BEVEL), brushed, 0, 0, -THICK / 2, all);
      return all;
    });

    /* The cutter: a head on a rail, and a wheel that goes down. */
    const railY = FLOOR + 5.75;
    put(new BoxGeometry(12, 0.16, 0.3), steel, 0.5, railY, -0.5);
    put(new BoxGeometry(12, 0.05, 0.05), glow, 0.5, railY - 0.16, -0.36);
    const head = group(0, railY - 0.62, 0);
    put(new RoundedBoxGeometry(2.5, 0.92, 0.9, 4, 0.06), enamel, 0, 0, 0, head);
    const names = labels.cuts.map((name) =>
      face(sign(name, "#fff", INK, 960, 290)),
    );
    const nameplate = put(
      new PlaneGeometry(2.2, 0.66),
      names[0]!,
      0,
      0,
      0.46,
      head,
    );
    const tool = group(0, 0, 0, head);
    put(new CylinderGeometry(0.13, 0.13, 2.2, 20), steel, 0, 0.2, 0, tool);
    put(
      new RoundedBoxGeometry(0.4, 0.4, 0.5, 3, 0.05),
      plate,
      0,
      -0.95,
      0,
      tool,
    );
    const wheel = group(0, -1.12, 0.05, tool);
    const disc = put(
      new CylinderGeometry(0.44, 0.44, 0.12, 40),
      brushed,
      0,
      0,
      0,
      wheel,
    );
    disc.rotation.x = Math.PI / 2;
    put(
      new CylinderGeometry(0.13, 0.13, 0.2, 6),
      dull,
      0,
      0,
      0,
      wheel,
    ).rotation.x = Math.PI / 2;
    const tooth = new BoxGeometry(0.1, 0.12, 0.13);
    for (let n = 0; n < 20; n += 1) {
      const turn = (n / 20) * Math.PI * 2;
      const one = put(
        tooth,
        steel,
        Math.cos(turn) * 0.45,
        Math.sin(turn) * 0.45,
        0,
        wheel,
      );
      one.rotation.z = turn + 0.5;
    }

    /* Sparks fly where it cuts. Each one always flies the same way. */
    const spark = new BoxGeometry(0.15, 0.035, 0.035);
    const white = keep(new MeshBasicMaterial({ color: "#fff" }));
    const sparks = Array.from({ length: 34 }, (_, n) => ({
      mesh: put(spark, n % 3 ? glow : white, 0, 0, 0.3),
      from: (n * 0.618) % 1,
      up: 1.1 + ((n * 0.37) % 1) * 2.4,
      side: -1.2 - ((n * 0.71) % 1) * 2.6,
    }));

    /* The lock. */
    const lock = group(4.15, keyY, 0);
    put(new RoundedBoxGeometry(2.9, 2.2, 1.3, 5, 0.14), steel, 0, 0, 0, lock);
    put(
      new RoundedBoxGeometry(2.62, 1.3, 0.1, 3, 0.04),
      enamel,
      0,
      0,
      0.64,
      lock,
    );
    const closed = face(sign(labels.lock, "#fff", INK, 960, 452));
    const open = face(sign(labels.fits, ACCENT, INK, 960, 452));
    const board = put(new PlaneGeometry(2.5, 1.18), closed, 0, 0, 0.695, lock);
    const lamp = put(
      new BoxGeometry(2.6, 0.08, 0.05),
      off,
      0,
      -0.86,
      0.66,
      lock,
    );
    const shackle = group(0, 1.05, 0, lock);
    put(
      new TorusGeometry(0.86, 0.19, 20, 48, Math.PI),
      steel,
      0,
      0.5,
      0,
      shackle,
    );
    for (const side of [-1, 1])
      put(
        new CylinderGeometry(0.19, 0.19, 1.3, 24),
        steel,
        side * 0.86,
        -0.14,
        0,
        shackle,
      );

    return {
      long: 2.7,
      paint(t, state, before) {
        const time = state > before ? t : 99;
        const last = state >= cuts;
        const place = (n: number) => NECK + NOTCHES[Math.min(n, 3)]!.at;

        // The head goes to its notch, down, and up again.
        const from = place(Math.max(0, Math.min(state - 1, cuts - 1)));
        const to = last ? from : place(state);
        const start = state === 0 ? to - 1.6 : from;
        head.position.x = start + (to - start) * glide(ramp(time, 0, 0.65));
        const away = last ? ramp(time, 0, 0.5) : 0;
        head.position.y = railY - 0.62 + away * 5;
        head.visible = away < 1;
        nameplate.material = names[Math.min(state, cuts - 1)]!;
        const down = last ? 0 : ramp(time, 0.65, 1) - ramp(time, 1.6, 1.95);
        const depth = NOTCHES[Math.min(state, 3)]!.deep;
        const touch = railY - 0.62 - 1.12 - 0.44 - keyY;
        tool.position.y = -down * (touch - HALF + depth);
        const cutting = !last && time > 0.85 && time < 1.62;
        wheel.rotation.z = Math.min(time, 2.2) * 21;

        chips.forEach((chip, n) => {
          const gone = n < state;
          const falls = n === state && time > 0.98;
          chip.visible = !gone && !(falls && time > 1.9);
          const f = falls ? Math.min(1, (time - 0.98) / 0.9) : 0;
          chip.position.set(
            NECK + NOTCHES[n]!.at - f * 0.9,
            HALF + f * 0.75 - f * f * 3.2,
            f * 1.7,
          );
          chip.rotation.z = f * 5;
        });
        plates.forEach(({ mesh, plain, done }, n) => {
          mesh.material =
            n < state || (n === state && time > 1.2) ? done : plain;
        });
        sparks.forEach(({ mesh, from: phase, up, side }) => {
          mesh.visible = cutting;
          if (!cutting) return;
          const f = (time * 2.4 + phase) % 1;
          mesh.position.set(
            to + side * f,
            keyY + HALF - depth / 2 + up * f - 3.2 * f * f,
            0.32 + phase * 0.5,
          );
          mesh.rotation.z = Math.atan2(up - 6.4 * f, side);
          mesh.scale.x = 1.4 - f;
        });

        // Into the lock, and round.
        const slide = last ? glide(ramp(time, 0.35, 1.45)) : 0;
        key.position.x = slide * 2.95;
        key.rotation.x = last ? -0.8 * ramp(time, 1.55, 1.95) : 0;
        const opened = last && time > 1.95;
        board.material = opened ? open : closed;
        lamp.material = (opened ? glow : off) as typeof lamp.material;
        shackle.position.y = 1.05 + (last ? ramp(time, 1.95, 2.2) * 0.42 : 0);

        const jolt = cutting ? Math.sin(time * 90) * 0.012 : 0;
        const go = last ? glide(ramp(time, 0.25, 1.5)) : 0;
        const wide = 7.3;
        const tall = Math.max(6.5, wide / hall.camera.aspect);
        hall.aim(-0.62 + go * 2.62, FLOOR - 0.12, tall, jolt);
      },
    };
  });
}

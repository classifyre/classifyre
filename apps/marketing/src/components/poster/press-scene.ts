import { BoxGeometry, CylinderGeometry, PlaneGeometry } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import { FLOOR, HERO, print, ramp } from "@site/src/components/poster/factory";
import {
  createMachine,
  type MachineOptions,
} from "@site/src/components/poster/machine";
import { containerMaker, drawLogo } from "@site/src/components/poster/props";
import { ACCENT, fit, INK } from "@site/src/components/poster/tin-scene";

/**
 * A container in a press. For each question the press comes down, and leaves
 * a plate with the answer on it.
 */

export interface PressLabels {
  logo: HTMLImageElement;
  plates: readonly (readonly string[])[];
}

const W = 9.6;
const H = 3.5;
const D = 2.4;

export function createPress(
  canvas: HTMLCanvasElement,
  labels: PressLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, enamel, rubber, glow, off, put, face, group } = hall;
    const count = labels.plates.length;
    const step = W / count;
    const slot = (n: number) => (n - (count - 1) / 2) * step * 0.965;
    const front = D / 2 + 0.06;

    put(new BoxGeometry(60, 0.5, 5), rubber, 0, FLOOR - 0.25, 0.2);
    put(new BoxGeometry(60, 0.045, 0.05), glow, 0, FLOOR - 0.08, 2.72);

    const box = containerMaker(hall, { w: W, h: H, d: D })(enamel, 0, FLOOR, 0);
    const pool = hall.pool(W + 2, D + 2);
    pool.position.y = FLOOR + 0.02;
    /* Its name, on a sheet over the ribs. */
    put(
      new PlaneGeometry(W - 0.5, 1.22),
      face(
        print(2000, 268, (c) => {
          c.fillStyle = "#fff";
          c.fillRect(0, 0, 2000, 268);
          c.fillStyle = INK;
          drawLogo(c, labels.logo, 170, 134, 210);
          c.textBaseline = "middle";
          fit(c, "CLASSIFYRE", 262, 1100, HERO);
          c.fillText("CLASSIFYRE", 310, 146);
          c.textAlign = "right";
          fit(c, "OPENSHIFT", 262, 640, HERO);
          c.fillText("OPENSHIFT", 1950, 146);
        }),
      ),
      0,
      H - 0.86,
      front + 0.01,
      box,
    );

    const size = { w: step * 0.88, h: 1.5 };
    const low = 0.98;
    const plates = labels.plates.map(([top = "", bottom = ""], n) => {
      const one = group(slot(n), low, front + 0.05, box);
      put(
        new RoundedBoxGeometry(size.w + 0.06, size.h + 0.06, 0.09, 3, 0.03),
        steel,
        0,
        0,
        0,
        one,
      );
      const paper = (fresh: boolean) =>
        face(
          print(640, 455, (c) => {
            c.fillStyle = fresh ? ACCENT : "#fff";
            c.fillRect(0, 0, 640, 455);
            c.strokeStyle = INK;
            c.lineWidth = 34;
            c.beginPath();
            c.moveTo(44, 108);
            c.lineTo(88, 152);
            c.lineTo(172, 48);
            c.stroke();
            c.fillStyle = INK;
            fit(c, top.toUpperCase(), 150, 566, HERO);
            c.fillText(top.toUpperCase(), 38, 296);
            fit(c, bottom.toUpperCase(), 118, 566, HERO);
            c.fillText(bottom.toUpperCase(), 38, 412);
          }),
        );
      const fresh = paper(true);
      const calm = paper(false);
      const mesh = put(
        new PlaneGeometry(size.w, size.h),
        calm,
        0,
        0,
        0.05,
        one,
      );
      return { one, mesh, fresh, calm };
    });
    // An empty frame where a plate will be.
    const holes = labels.plates.map((_, n) =>
      put(new PlaneGeometry(size.w, size.h), off, slot(n), low, front, box),
    );

    /* The press: a head on two pistons. */
    const head = group();
    put(
      new RoundedBoxGeometry(size.w + 0.24, size.h + 0.24, 0.7, 4, 0.08),
      plate,
      0,
      0,
      0,
      head,
    );
    put(new BoxGeometry(size.w + 0.28, 0.12, 0.74), enamel, 0, 0.4, 0, head);
    put(new BoxGeometry(size.w + 0.3, 0.05, 0.76), glow, 0, -0.5, 0, head);
    for (const side of [-1, 1])
      put(
        new CylinderGeometry(0.13, 0.13, 9, 24),
        steel,
        side * 0.55,
        5,
        0,
        head,
      );

    return {
      long: 2.6,
      paint(t, state, before) {
        const plays = state !== before;
        const time = plays ? t : 99;
        // Down in front of the container, a push, and up again.
        const down = ramp(time, 0.12, 0.5);
        const push = ramp(time, 0.5, 0.62) * (1 - ramp(time, 0.74, 0.9));
        const up = ramp(time, 0.88, 1.5);
        head.position.set(
          slot(state),
          FLOOR + low + (1 - down) * 6 + up * 6,
          front + 1.15 - push * 0.62,
        );
        head.visible = up < 1;
        const struck = time > 0.62;
        plates.forEach(({ one, mesh, fresh, calm }, n) => {
          one.visible = n < state || (n === state && struck);
          mesh.material = n === state ? fresh : calm;
          holes[n]!.visible = !one.visible;
        });
        const hit = time - 0.6;
        const jolt =
          hit > 0 && hit < 0.4
            ? Math.sin(hit * 72) * Math.exp(-hit * 11) * 0.07
            : 0;
        // From the whole container to the plate that is new.
        const near = ramp(time, 0.1, 1);
        const all = Math.max(4.7, 7 / hall.camera.aspect);
        const room = Math.max(0, W / 2 + 0.35 - (all * hall.camera.aspect) / 2);
        const x = slot(state) * 0.42;
        const old = before < 0 ? x : slot(before) * 0.42;
        const goal = room ? Math.max(-room, Math.min(room, slot(state))) : x;
        const from = room
          ? Math.max(
              -room,
              Math.min(room, before < 0 ? slot(state) : slot(before)),
            )
          : old;
        hall.aim(from + (goal - from) * near, FLOOR - 0.42, all, jolt);
      },
    };
  });
}

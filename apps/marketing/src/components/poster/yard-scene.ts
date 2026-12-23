import { BoxGeometry, PlaneGeometry } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import {
  FLOOR,
  glide,
  HERO,
  print,
  ramp,
} from "@site/src/components/poster/factory";
import {
  createMachine,
  type MachineOptions,
} from "@site/src/components/poster/machine";
import { containerMaker } from "@site/src/components/poster/props";
import { ACCENT, fit, INK } from "@site/src/components/poster/tin-scene";

/**
 * A cluster on a working day: one rack per part of Classifyre, with a place
 * for every copy it may have. Containers come when there is work and go when
 * there is none. New ones are green, the ones that were there are white.
 */

export interface YardLabels {
  bays: readonly { name: string; max: number }[];
  of: string;
  loads: readonly { count: readonly number[]; fails?: boolean }[];
}

const BOX = { w: 1.62, h: 0.66, d: 1.15 };
const SHELF = BOX.h + 0.14;
const COL = BOX.w + 0.1;
const ROWS = 5;
const GAP = 0.85;

export function createYard(
  canvas: HTMLCanvasElement,
  labels: YardLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, dull, rubber, enamel, glow, put, face, group, keep } = hall;
    const container = containerMaker(hall, BOX);
    const white = keep(steel.clone());
    white.color.set("#f1efe9");
    white.metalness = 0.1;
    white.roughness = 0.55;
    white.emissive.set("#f1efe9");
    white.emissiveIntensity = 0.34;
    const green = keep(white.clone());
    green.color.set(ACCENT);
    green.emissive.set(ACCENT);
    green.emissiveIntensity = 0.28;
    const red = keep(white.clone());
    red.color.set("#e5202a");
    red.emissive.set("#e5202a");
    red.emissiveIntensity = 0.3;

    put(new BoxGeometry(90, 0.5, 5), rubber, 0, FLOOR - 0.25, 0.4);
    put(new BoxGeometry(90, 0.045, 0.05), glow, 0, FLOOR - 0.08, 2.92);

    const widths = labels.bays.map(({ max }) => Math.ceil(max / ROWS) * COL);
    const total =
      widths.reduce((sum, w) => sum + w, 0) + GAP * (widths.length - 1);
    let left = -total / 2;

    const bays = labels.bays.map((bay, b) => {
      const w = widths[b]!;
      const cols = Math.ceil(bay.max / ROWS);
      const x = left + w / 2;
      left += w + GAP;
      const all = group(x, FLOOR, 0);
      const tall = ROWS * SHELF + 0.12;
      for (const side of [-1, 1])
        for (const f of [-1, 1])
          put(
            new BoxGeometry(0.09, tall, 0.09),
            steel,
            side * (w / 2 + 0.06),
            tall / 2,
            f * (BOX.d / 2 - 0.02),
            all,
          );
      const board = new BoxGeometry(w + 0.12, 0.06, BOX.d);
      for (let r = 0; r <= ROWS; r += 1)
        put(board, r ? dull : steel, 0, r * SHELF + 0.05, 0, all);
      put(new BoxGeometry(w, tall, 0.05), enamel, 0, tall / 2, -BOX.d / 2, all);

      /* The sign: how many there are now. */
      const signW = Math.max(w + 0.12, 2.5);
      put(
        new RoundedBoxGeometry(signW, 0.92, 0.14, 3, 0.04),
        steel,
        0,
        tall + 0.6,
        BOX.d / 2 - 0.1,
        all,
      );
      const signs = new Map<string, ReturnType<typeof face>>();
      const signFor = (count: number, hot: boolean) => {
        const key = `${count}${hot}`;
        const made = signs.get(key);
        if (made) return made;
        const px = 300;
        const cw = Math.round((signW - 0.12) * px);
        const next = face(
          print(cw, 240, (c) => {
            c.fillStyle = hot ? ACCENT : "#fff";
            c.fillRect(0, 0, cw, 240);
            c.fillStyle = INK;
            c.textBaseline = "middle";
            c.font = `220px ${HERO}`;
            const many = String(count);
            c.textAlign = "right";
            c.fillText(many, cw - 28, 132);
            const room = cw - 90 - c.measureText(many).width;
            c.textAlign = "left";
            fit(c, bay.name.toUpperCase(), 128, room, HERO);
            c.fillText(bay.name.toUpperCase(), 28, 84);
            c.fillStyle = "#565656";
            fit(c, `${labels.of} ${bay.max}`, 74, room, HERO);
            c.fillText(`${labels.of} ${bay.max}`.toUpperCase(), 30, 186);
          }),
        );
        signs.set(key, next);
        return next;
      };
      const front = put(
        new PlaneGeometry(signW - 0.12, 0.8),
        signFor(labels.loads[0]?.count[b] ?? 0, false),
        0,
        tall + 0.6,
        BOX.d / 2 - 0.02,
        all,
      );

      const boxes = Array.from({ length: bay.max }, (_, n) => {
        const at = {
          x: ((n % cols) - (cols - 1) / 2) * COL,
          y: Math.floor(n / cols) * SHELF + 0.08,
        };
        // Three coats of the same container; one of them is shown.
        const coats = [white, green, red].map((coat) =>
          container(coat, 0, 0, 0, all),
        );
        return { at, coats };
      });
      return { x, w, front, boxes, signFor };
    });

    return {
      long: 3.3,
      paint(t, state, before) {
        const load = labels.loads[state];
        const was = labels.loads[before];
        bays.forEach(({ front, boxes, signFor }, b) => {
          const now = load?.count[b] ?? 0;
          const old = was ? (was.count[b] ?? 0) : 0;
          let shown = 0;
          let moving = false;
          boxes.forEach(({ at, coats }, n) => {
            // The one that fails is the second copy of the API.
            const fails = Boolean(load?.fails) && b === 1 && n === 1;
            let coat = 0;
            let away = 1;
            if (n < now && (n >= old || before < 0)) {
              const start = (before < 0 ? 0.1 : 0.35) + (n - old) * 0.17;
              away = 1 - glide(ramp(t, start, start + 0.75));
              coat = before < 0 ? 0 : t < start + 2.4 ? 1 : 0;
              if (away > 0 && away < 1) moving = true;
            } else if (n < now) {
              away = 0;
            } else if (n < old) {
              const start = (old - 1 - n) * 0.09;
              away = glide(ramp(t, start, start + 0.6));
            }
            let drop = 0;
            if (fails) {
              if (t < 1.5) {
                away = 0;
                coat = t > 0.45 ? 2 : 0;
                drop = ramp(t, 0.95, 1.5);
              } else {
                away = 1 - glide(ramp(t, 1.6, 2.4));
                coat = 1;
              }
            }
            if (away < 0.5 && drop < 0.5) shown += 1;
            coats.forEach((one, k) => {
              one.visible = k === coat && away < 1 && drop < 1;
              one.position.set(
                at.x,
                at.y + away * 0.5 - drop * drop * (at.y + 2.5),
                away * 9 + drop * 2.6,
              );
              one.rotation.x = drop * 1.5;
              one.scale.setScalar(1);
            });
          });
          front.material = signFor(
            shown,
            (moving || now > old) && before >= 0 && t < 3.2,
          );
        });

        const tall = Math.max(5.85, 8.6 / hall.camera.aspect);
        // Too narrow for all of it: go where something is happening.
        const room = Math.max(
          0,
          total / 2 + 0.35 - (tall * hall.camera.aspect) / 2,
        );
        const spot = (n: number) => {
          const next = labels.loads[n];
          if (!next || !room) return 0;
          if (next.fails) return bays[1]!.x;
          let best = 0;
          next.count.forEach((c, b) => {
            if (c > (next.count[best] ?? 0)) best = b;
          });
          return n === 0 ? bays[0]!.x : bays[best]!.x;
        };
        const from = before < 0 ? spot(state) : spot(before);
        const x = from + (spot(state) - from) * glide(ramp(t, 0, 0.9));
        hall.aim(Math.max(-room, Math.min(room, x)), FLOOR - 0.4, tall);
      },
    };
  });
}

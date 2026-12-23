import { BoxGeometry, CylinderGeometry, PlaneGeometry } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import {
  FLOOR,
  HERO,
  print,
  ramp,
  sign,
} from "@site/src/components/poster/factory";
import {
  createMachine,
  type MachineOptions,
} from "@site/src/components/poster/machine";
import { ACCENT, fit, INK } from "@site/src/components/poster/tin-scene";

/**
 * A support case on a stand. A bar of light goes down over it, and wherever
 * it passes a number, an address or a password, a plate snaps on that says
 * what was there. Back in Salesforce the case is as it was typed.
 */

export interface CaseText {
  field: string;
  parts: readonly (string | { value: string; tag: string })[];
}

const W = 6.4;
const PX = 170;
const SANS = '"IBM Plex Sans", sans-serif';
const LINE = 104;
const SIDE = 62;

export function createCaseText(
  canvas: HTMLCanvasElement,
  labels: CaseText,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, dull, glow, off, put, face, group } = hall;

    /* Set the text first: every hidden value stays on one line. */
    const pen = document.createElement("canvas").getContext("2d");
    if (!pen) throw new Error("no canvas");
    const font = `500 58px ${SANS}`;
    pen.font = font;
    const width = W * PX - SIDE * 2;
    const space = pen.measureText(" ").width;
    const words: { text: string; x: number; line: number }[] = [];
    const spots: { tag: string; x: number; line: number; w: number }[] = [];
    let x = 0;
    let line = 0;
    let glued = true;
    const set = (text: string) => {
      const w = pen.measureText(text).width;
      if (!glued) x += space;
      if (x + w > width) {
        x = 0;
        line += 1;
      }
      const at = { text, x, line };
      words.push(at);
      x += w;
      glued = false;
      return { ...at, w };
    };
    for (const part of labels.parts) {
      if (typeof part === "string") {
        // A full stop belongs to the word before it.
        glued = !part.startsWith(" ");
        part.split(" ").filter(Boolean).forEach(set);
        glued = !part.endsWith(" ");
      } else spots.push({ tag: part.tag, ...set(part.value) });
    }
    const H = ((line + 1) * LINE + 190) / PX;
    const paper = face(
      print(W * PX, H * PX, (c) => {
        c.fillStyle = "#fff";
        c.fillRect(0, 0, W * PX, H * PX);
        c.fillStyle = INK;
        c.font = font;
        for (const word of words)
          c.fillText(word.text, SIDE + word.x, 126 + word.line * LINE);
      }),
    );

    const base = FLOOR + 0.5;
    put(new BoxGeometry(W * 0.8, 0.3, 1.2), plate, 0, FLOOR + 0.15, -0.1);
    put(new BoxGeometry(0.5, 0.5, 0.3), dull, 0, FLOOR + 0.4, -0.2);
    hall.pool(W + 2, 2.8);
    const stand = group(0, base, 0);
    put(
      new RoundedBoxGeometry(W + 0.26, H + 1.02, 0.22, 4, 0.06),
      steel,
      0,
      H / 2 + 0.38,
      -0.13,
      stand,
    );
    put(new PlaneGeometry(W, H), paper, 0, H / 2, 0, stand);
    put(
      new PlaneGeometry(W, 0.66),
      face(
        print(W * PX, 112, (c) => {
          c.fillStyle = INK;
          c.fillRect(0, 0, W * PX, 112);
          c.fillStyle = "#fff";
          fit(c, labels.field.toUpperCase(), 78, W * PX - 100, HERO);
          c.fillText(labels.field.toUpperCase(), SIDE, 84);
        }),
      ),
      0,
      H + 0.37,
      0,
      stand,
    );

    const plates = spots.map((spot) => {
      const w = (spot.w + 8) / PX;
      const all = group(
        (SIDE + spot.x + spot.w / 2) / PX - W / 2,
        H - (126 - 20 + spot.line * LINE) / PX,
        0.06,
        stand,
      );
      put(new RoundedBoxGeometry(w, 0.54, 0.16, 3, 0.03), glow, 0, 0, 0, all);
      put(
        new PlaneGeometry(w - 0.02, 0.52),
        face(sign(spot.tag, ACCENT, INK, Math.round(w * 220), 114)),
        0,
        0,
        0.085,
        all,
      );
      return all;
    });

    /* The bar, on two rods. */
    for (const side of [-1, 1])
      put(
        new CylinderGeometry(0.07, 0.07, H + 1.5, 20),
        steel,
        side * (W / 2 + 0.36),
        H / 2 + 0.4,
        0.2,
        stand,
      );
    const bar = group(0, 0, 0.42, stand);
    put(
      new RoundedBoxGeometry(W + 1.05, 0.3, 0.32, 4, 0.06),
      steel,
      0,
      0,
      0,
      bar,
    );
    const light = new BoxGeometry(W + 0.1, 0.09, 0.06);
    const tube = put(light, off, 0, -0.16, 0.1, bar);

    const upper = H + 0.92;
    const lower = -0.12;
    return {
      long: 2.6,
      paint(t, state, before) {
        const on = state === 1;
        const from = before < 0 ? 0 : before;
        const moved = ramp(t, 0.35, 1.95);
        const y = on
          ? upper + (lower - upper) * moved
          : from === 1
            ? lower + (upper - lower) * ramp(t, 0.15, 0.95)
            : upper;
        bar.position.y = y;
        tube.material = (
          t < 2 && y < upper - 0.02 && y > lower + 0.02 ? glow : off
        ) as typeof tube.material;
        plates.forEach((item) => {
          // How long ago the bar went by.
          const past = on
            ? (item.position.y - y) * 0.9
            : (item.position.y - y) * 2;
          const size = Math.max(0, Math.min(1, past));
          item.visible = size > 0;
          const over = size < 1 ? 1 + Math.sin(size * Math.PI) * 0.22 : 1;
          item.scale.set(on ? over : 1, size * over, 1);
          item.position.z = 0.06 + (1 - size) * 0.25;
        });
        const tall = Math.max(H + 2.5, (W + 1.5) / hall.camera.aspect);
        hall.aim(0, FLOOR - 0.35, tall);
      },
    };
  });
}

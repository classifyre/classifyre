import {
  BoxGeometry,
  CylinderGeometry,
  PlaneGeometry,
  TorusGeometry,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import {
  fall,
  FLOOR,
  glide,
  HERO,
  print,
  ramp,
  sign,
} from "@site/src/components/poster/factory";
import {
  createMachine,
  type MachineOptions,
} from "@site/src/components/poster/machine";
import { drumMaker } from "@site/src/components/poster/props";
import { ACCENT, fit, INK } from "@site/src/components/poster/tin-scene";

/**
 * A safe that hides nothing: where it stands, what lies in it, what a card
 * lets its owner see, what it writes down, and what happens to the card of
 * somebody who has left.
 */

export interface SafeLabels {
  place: string;
  /** On the shelves, from top to bottom. */
  stored: readonly string[];
  /** Stays outside. */
  outside: string;
  cards: readonly { who: string; sees: string; full?: boolean }[];
  column: string;
  log: readonly (readonly [string, string, string])[];
  left: { who: string; stamp: string; sees: string };
}

const RED = "#e5202a";
const W = 3.7;
const H = 4.3;
const D = 1.9;
const WALL = 0.24;

export function createSafe(
  canvas: HTMLCanvasElement,
  labels: SafeLabels,
  table: HTMLImageElement,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, dull, enamel, glow, off, rubber, put, face, group } =
      hall;
    const base = FLOOR + 0.24;
    const mid = base + H / 2;

    put(new BoxGeometry(40, 0.3, 6), rubber, 0, FLOOR - 0.15, 0);
    hall.pool(W + 2.4, 3.6);
    for (const x of [-1, 1])
      put(
        new CylinderGeometry(0.2, 0.26, 0.26, 24),
        steel,
        x * (W / 2 - 0.4),
        FLOOR + 0.12,
        0.5,
      );

    /* The body: five walls, and shelves. */
    put(new BoxGeometry(W, WALL, D), enamel, 0, base + WALL / 2, 0);
    put(new BoxGeometry(W, WALL, D), enamel, 0, base + H - WALL / 2, 0);
    for (const s of [-1, 1])
      put(new BoxGeometry(WALL, H, D), enamel, s * (W / 2 - WALL / 2), mid, 0);
    put(new BoxGeometry(W, H, 0.1), dull, 0, mid, -D / 2 + 0.05);
    const count = labels.stored.length;
    const inner = H - WALL * 2;
    labels.stored.forEach((name, n) => {
      const y = base + WALL + (inner / count) * (count - 1 - n);
      if (n < count - 1)
        put(new BoxGeometry(W - WALL * 2, 0.07, D - 0.3), steel, 0, y, 0);
      const box = group(0, y + 0.5, 0.1);
      put(new RoundedBoxGeometry(2.7, 0.88, 1, 3, 0.05), steel, 0, 0, 0, box);
      put(
        new PlaneGeometry(2.5, 0.68),
        face(sign(name, "#fff", INK, 1100, 300)),
        0,
        0,
        0.51,
        box,
      );
    });

    /* The door, on its hinge on the left. */
    const hinge = group(-W / 2 + 0.05, mid, D / 2 + 0.02);
    const door = group(W / 2 - 0.05, 0, 0.14, hinge);
    put(
      new RoundedBoxGeometry(W - 0.06, H - 0.06, 0.3, 4, 0.07),
      steel,
      0,
      0,
      0,
      door,
    );
    put(
      new RoundedBoxGeometry(W - 0.44, H - 0.44, 0.08, 3, 0.03),
      enamel,
      0,
      0,
      0.14,
      door,
    );
    put(new BoxGeometry(W - 0.6, H - 0.6, 0.14), plate, 0, 0, -0.2, door);
    for (const y of [-1.3, 0, 1.3]) {
      const bolt = put(
        new CylinderGeometry(0.12, 0.12, 0.5, 20),
        steel,
        W / 2 - 0.22,
        y,
        -0.16,
        door,
      );
      bolt.rotation.z = Math.PI / 2;
      put(
        new CylinderGeometry(0.11, 0.11, 0.7, 20),
        steel,
        -W / 2 + 0.03,
        y,
        0.16,
        door,
      );
    }

    /* The screen: what whoever put in a card gets to see. */
    const screenY = 1.12;
    const screen = (value: string, ground: string, ink: string) =>
      face(
        print(900, 380, (c) => {
          c.fillStyle = "#000";
          c.fillRect(0, 0, 900, 380);
          c.textBaseline = "middle";
          if (labels.column) {
            c.fillStyle = "#fff";
            fit(c, labels.column.toUpperCase(), 92, 800, HERO);
            c.fillText(labels.column.toUpperCase(), 44, 82);
          }
          c.fillStyle = ground;
          c.fillRect(44, 150, 812, 186);
          c.fillStyle = ink;
          fit(c, value.toUpperCase(), 158, 740, HERO);
          c.fillText(value.toUpperCase(), 80, 252);
        }),
      );
    const blank = face(
      print(900, 380, (c) => {
        c.fillStyle = "#000";
        c.fillRect(0, 0, 900, 380);
        c.fillStyle = "#3b3b38";
        c.fillRect(44, 150, 812, 186);
        c.fillRect(44, 48, 300, 62);
      }),
    );
    const views = labels.cards.map((card) =>
      screen(card.sees, card.full ? "#fff" : ACCENT, INK),
    );
    const refused = screen(labels.left.sees, RED, "#fff");
    put(
      new RoundedBoxGeometry(2.84, 1.26, 0.12, 3, 0.05),
      steel,
      0,
      screenY,
      0.18,
      door,
    );
    const glass = put(
      new PlaneGeometry(2.7, 1.14),
      blank,
      0,
      screenY,
      0.245,
      door,
    );
    const lamp = put(
      new BoxGeometry(2.7, 0.07, 0.05),
      off,
      0,
      screenY - 0.76,
      0.2,
      door,
    );

    /* The slot for cards and paper. */
    const slotY = 0.12;
    put(
      new RoundedBoxGeometry(2.84, 0.24, 0.2, 3, 0.05),
      steel,
      0,
      slotY,
      0.2,
      door,
    );
    put(new BoxGeometry(2.5, 0.07, 0.03), rubber, 0, slotY, 0.31, door);

    /* The wheel that opens it. */
    const wheel = group(0, -1.12, 0.34, door);
    put(new TorusGeometry(0.62, 0.075, 16, 48), steel, 0, 0, 0.1, wheel);
    const hub = put(
      new CylinderGeometry(0.2, 0.24, 0.36, 32),
      steel,
      0,
      0,
      0,
      wheel,
    );
    hub.rotation.x = Math.PI / 2;
    for (let n = 0; n < 3; n += 1) {
      const spoke = put(
        new CylinderGeometry(0.05, 0.05, 1.24, 12),
        steel,
        0,
        0,
        0.1,
        wheel,
      );
      spoke.rotation.z = (n * Math.PI) / 3;
    }

    /* Cards. */
    const card = (who: string) => {
      const all = group(0, 0, 1.95);
      put(
        new RoundedBoxGeometry(2.1, 1.36, 0.06, 3, 0.03),
        steel,
        0,
        0,
        0,
        all,
      );
      put(
        new PlaneGeometry(2.02, 1.28),
        face(
          print(808, 512, (c) => {
            c.fillStyle = "#fff";
            c.fillRect(0, 0, 808, 512);
            c.fillStyle = INK;
            c.fillRect(0, 0, 808, 96);
            c.beginPath();
            c.arc(150, 268, 62, 0, 7);
            c.fill();
            c.fillRect(50, 350, 200, 110);
            fit(c, who.toUpperCase(), 190, 470, HERO);
            c.fillText(who.toUpperCase(), 292, 360);
            c.fillStyle = "#bdbbb5";
            c.fillRect(292, 408, 380, 26);
          }),
        ),
        0,
        0,
        0.035,
        all,
      );
      return all;
    };
    const cards = labels.cards.map((one) => card(one.who));
    const leaver = card(labels.left.who);
    const stamp = put(
      new PlaneGeometry(1.7, 0.56),
      face(sign(labels.left.stamp, RED, "#fff", 800, 264)),
      0.1,
      -0.12,
      0.06,
      leaver,
    );
    stamp.rotation.z = 0.16;

    /* The paper it writes on: it comes out of the slot line by line. */
    const rows = labels.log.length;
    const PAPER = 2.3;
    const paperTall = 2.5;
    const paperMap = print(920, 1000, (c) => {
      c.fillStyle = "#fff";
      c.fillRect(0, 0, 920, 1000);
      labels.log.forEach(([who, what, how], n) => {
        const y = (n / rows) * 1000;
        c.fillStyle = INK;
        c.fillRect(36, y + 4, 848, 6);
        fit(c, who.toUpperCase(), 118, 420, HERO);
        c.fillText(who.toUpperCase(), 36, y + 132);
        c.textAlign = "right";
        fit(c, how.toUpperCase(), 118, 400, HERO);
        c.fillText(how.toUpperCase(), 884, y + 132);
        c.textAlign = "left";
        c.fillStyle = ACCENT;
        c.font = `92px ${HERO}`;
        const wide = c.measureText(what.toUpperCase()).width;
        c.fillRect(36, y + 158, wide + 40, 112);
        c.fillStyle = INK;
        c.fillText(what.toUpperCase(), 56, y + 248);
      });
    });
    const paper = put(
      new PlaneGeometry(PAPER, paperTall),
      face(paperMap),
      0,
      0,
      0.62,
      door,
    );

    /* Where it stands. */
    const place = group(0, 0, 0.3);
    put(new RoundedBoxGeometry(4.5, 1.02, 0.3, 4, 0.06), steel, 0, 0, 0, place);
    put(
      new PlaneGeometry(4.32, 0.84),
      face(sign(labels.place, "#fff", INK, 1500, 292)),
      0,
      0,
      0.155,
      place,
    );

    const drum = drumMaker(hall)(
      { name: labels.outside, logo: table },
      3.15,
      FLOOR + 1.35 * 0.78,
      0.6,
    );
    drum.scale.setScalar(0.78);

    return {
      long: 3.2,
      paint(t, state, before) {
        const time = state === before ? 99 : t;

        /* The sign lands on top and stays. */
        const land =
          state === 0 && before < 0
            ? fall(Math.max(0, Math.min(1, (time - 0.25) / 0.7)))
            : 1;
        place.position.y = base + H + 0.53 + (1 - land) * 3;
        const hit = time - 0.62;
        const jolt =
          land < 1 && hit > 0
            ? Math.sin(hit * 75) * Math.exp(-hit * 12) * 0.05
            : 0;

        /* The door. */
        const was = before === 1 ? 1 : 0;
        const wants = state === 1 ? 1 : 0;
        const swing =
          wants > was
            ? glide(ramp(time, 0.55, 1.75))
            : wants < was
              ? 1 - glide(ramp(time, 0, 0.75))
              : wants;
        hinge.rotation.y = -1.98 * swing;
        wheel.rotation.z =
          state === 1 ? -ramp(time, 0, 0.7) * 3.4 : -swing * 3.4;

        /* The drum rolls in beside it, and never goes inside. */
        const near = state === 1 ? 1 - glide(ramp(time, 0.5, 1.5)) : 1;
        drum.visible = state === 1;
        drum.position.x = 3.15 + near * 4;
        drum.rotation.y = -near * 4;

        /* Cards, one after the other. */
        const wait = was ? 0.6 : 0.15;
        const each = 1.45;
        const slotAt = mid + slotY - 0.62;
        let shown = blank;
        let light = off;
        cards.forEach((one, n) => {
          const from = wait + n * each;
          const into = ramp(time, from, from + 0.45);
          const next = n < cards.length - 1;
          const out = next ? ramp(time, from + each - 0.3, from + each) : 0;
          one.visible = state === 2 && time > from && out < 1;
          one.position.set(out * -5, slotAt - (1 - into) * 3.6, 1.95);
          if (state === 2 && time > from + 0.45) {
            shown = views[n]!;
            light = glow;
          }
        });

        /* The paper grows out of the slot. */
        const out = state === 3 ? ramp(time, wait, wait + 1.9) : 0;
        // Line by line, as a printer does.
        const printed = Math.min(1, Math.ceil(out * rows * 2) / (rows * 2));
        paper.visible = printed > 0;
        paper.scale.y = Math.max(0.001, printed);
        paperMap.repeat.y = Math.max(0.001, printed);
        paperMap.offset.y = 0;
        paper.position.y = slotY - (paperTall * printed) / 2;

        /* The card of somebody who has left. */
        const drop = state === 4 ? ramp(time, wait, wait + 0.45) : 0;
        leaver.visible = drop > 0;
        const no = state === 4 && time > wait + 0.95;
        const push = no ? ramp(time, wait + 1.1, wait + 1.5) : 0;
        leaver.position.set(0, slotAt - (1 - drop) * 3.6 - push * 0.62, 1.95);
        leaver.rotation.z = push * -0.07;
        stamp.visible = no;
        if (no) shown = refused;
        glass.material = shown;
        lamp.material = light as typeof lamp.material;

        const wide =
          5.4 + (state === 1 ? glide(ramp(time, 0.3, 1.4)) : 0) * 2.2;
        const tall = Math.max(6.3, wide / hall.camera.aspect);
        const shift = state === 1 ? glide(ramp(time, 0.3, 1.4)) * 0.75 : 0;
        hall.aim(shift, FLOOR - 0.38, tall, jolt);
      },
    };
  });
}

import {
  BoxGeometry,
  CylinderGeometry,
  MeshBasicMaterial,
  PlaneGeometry,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import {
  fall,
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
import { fit, INK } from "@site/src/components/poster/tin-scene";

/**
 * A steel cabinet with one table in it. A group puts in its key card, and the
 * cabinet opens only what that group may read: shutters roll down over whole
 * rows, slabs slide across the masked columns.
 */

export interface AccessLabels {
  table: string;
  rows: readonly { name: string; iban: string; city: string }[];
  groups: readonly {
    name: string;
    rows: readonly boolean[];
    masked: boolean;
  }[];
}

const W = 6.5;
const ROW = 0.86;
const GAP = 0.11;

export function createAccess(
  canvas: HTMLCanvasElement,
  labels: AccessLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, dull, enamel, glow, off, put, face, group, keep } =
      hall;
    const count = labels.rows.length;
    const high = count * (ROW + GAP) + GAP;
    const base = FLOOR + 0.42;
    const top = base + high;

    put(new BoxGeometry(W + 0.1, 0.42, 1.7), dull, 0, FLOOR + 0.2, -0.3);
    hall.pool(W + 3, 3.4).position.z = 0.2;
    put(
      new RoundedBoxGeometry(W + 0.5, high + 0.24, 1.2, 4, 0.08),
      steel,
      0,
      base + high / 2,
      -0.75,
    );
    put(
      new BoxGeometry(W + 0.08, high, 0.1),
      enamel,
      0,
      base + high / 2,
      -0.13,
    );
    for (const side of [-1, 1])
      put(
        new BoxGeometry(0.16, high + 0.1, 0.34),
        plate,
        side * (W / 2 + 0.12),
        base + high / 2,
        -0.02,
      );

    /* The head of the cabinet: the name of the table and the card slot. */
    const headY = top + 0.5;
    put(
      new RoundedBoxGeometry(W + 0.5, 0.92, 1.2, 4, 0.08),
      plate,
      0,
      headY,
      -0.75,
    );
    put(
      new PlaneGeometry(2.5, 0.62),
      face(sign(labels.table, INK, "#fff", 1024, 254)),
      -W / 2 + 1.35,
      headY,
      -0.14,
    );
    const lamps = [0, 1, 2].map((n) => {
      const bulb = new CylinderGeometry(0.1, 0.1, 0.1, 24);
      bulb.rotateX(Math.PI / 2);
      return put<MeshBasicMaterial>(
        bulb,
        off as MeshBasicMaterial,
        W / 2 - 0.25 - n * 0.32,
        headY,
        -0.12,
      );
    });
    put(new BoxGeometry(3.3, 0.1, 0.5), enamel, 0.62, headY + 0.47, -0.42);

    /* The key cards: one is in the slot, the last one is on its way out. */
    const cards = labels.groups.map((item) => {
      const all = group(0.62, 0, -0.42);
      put(new RoundedBoxGeometry(3.1, 1.5, 0.08, 3, 0.03), steel, 0, 0, 0, all);
      put(
        new PlaneGeometry(3, 1.4),
        face(
          print(960, 448, (c) => {
            c.fillStyle = "#b7ff00";
            c.fillRect(0, 0, 960, 448);
            c.fillStyle = INK;
            // Up to two lines, as large as they go.
            const words = item.name.toUpperCase().split(" ");
            const half =
              words.length > 2 ? Math.ceil(words.length / 2) : words.length;
            const parts = [
              words.slice(0, half).join(" "),
              words.slice(half).join(" "),
            ].filter(Boolean);
            parts.forEach((part, n) => {
              fit(c, part, parts.length > 1 ? 128 : 190, 860, HERO);
              c.fillText(part, 50, parts.length > 1 ? 140 + n * 128 : 200);
            });
          }),
        ),
        0,
        0,
        0.045,
        all,
      );
      return all;
    });

    /* The rows. */
    const shutterFace = face(
      print(64, 256, (c) => {
        for (let n = 0; n < 8; n += 1) {
          const shade = c.createLinearGradient(0, n * 32, 0, n * 32 + 32);
          shade.addColorStop(0, "#5d5b56");
          shade.addColorStop(0.25, "#c9c7c0");
          shade.addColorStop(0.8, "#8b8983");
          shade.addColorStop(1, "#2d2c2a");
          c.fillStyle = shade;
          c.fillRect(0, n * 32, 64, 32);
        }
      }),
    );
    const cells = [
      { key: "name", x: 0, w: 2.35 },
      { key: "iban", x: 2.4, w: 2.5 },
      { key: "city", x: 4.95, w: 1.55 },
    ] as const;
    const rows = labels.rows.map((row, n) => {
      const y = top - GAP - ROW / 2 - n * (ROW + GAP);
      const all = group(-W / 2, y, 0);
      const slabs = cells.map((cell) => {
        put(
          new PlaneGeometry(cell.w, ROW),
          face(
            print(Math.round(cell.w * 200), Math.round(ROW * 200), (c) => {
              c.fillStyle = "#fff";
              c.fillRect(0, 0, cell.w * 200, ROW * 200);
              c.fillStyle = INK;
              const text = row[cell.key].toUpperCase();
              fit(c, text, 118, cell.w * 200 - 40, HERO);
              c.fillText(text, 20, 128);
            }),
          ),
          cell.x + cell.w / 2,
          0,
          -0.06,
          all,
        );
        if (cell.key === "city") return null;
        // The last four digits of an account stay in sight.
        const long = cell.key === "iban" ? cell.w * 0.72 : cell.w - 0.12;
        const pivot = group(cell.x + 0.06, 0, 0.04, all);
        put(
          new RoundedBoxGeometry(long, ROW * 0.72, 0.2, 3, 0.03),
          enamel,
          long / 2,
          0,
          0,
          pivot,
        );
        return pivot;
      });
      const shutter = group(W / 2, ROW / 2 + 0.03, 0.2, all);
      put(
        new BoxGeometry(W + 0.06, ROW + 0.06, 0.05),
        shutterFace,
        0,
        -ROW / 2 - 0.03,
        0,
        shutter,
      );
      put(
        new BoxGeometry(W + 0.06, 0.08, 0.12),
        steel,
        0,
        -ROW - 0.04,
        0.02,
        shutter,
      );
      return { slabs: slabs.filter((slab) => slab !== null), shutter };
    });
    keep(shutterFace);

    /** How far a thing is shut at `t`, coming from `was`. */
    const shut = (was: boolean, is: boolean, t: number, at: number) =>
      was === is
        ? Number(is)
        : is
          ? fall(Math.max(0, Math.min(1, (t - at) / 0.42)))
          : 1 - ramp(t, at, at + 0.4);

    return {
      long: 2.4,
      paint(t, state, before) {
        const now = labels.groups[state];
        const old = labels.groups[before];
        const inserted = fall(Math.max(0, Math.min(1, (t - 0.18) / 0.5)));
        cards.forEach((card, n) => {
          card.visible = n === state || (n === before && t < 0.35);
          card.position.y =
            headY +
            (n === state
              ? 0.98 + (1 - inserted) * 5
              : 0.98 + ramp(t, 0, 0.35) * 5);
        });
        lamps.forEach((lamp, n) => {
          lamp.material = (
            t > 0.62 + n * 0.09 ? glow : off
          ) as MeshBasicMaterial;
        });
        rows.forEach(({ slabs, shutter }, n) => {
          const at = 0.75 + n * 0.12;
          const closed = shut(old ? !old.rows[n] : true, !now?.rows[n], t, at);
          shutter.scale.y = Math.max(0.05, closed);
          slabs.forEach((slab, c) => {
            const over = shut(
              old?.masked ?? true,
              now?.masked ?? true,
              t,
              at + 0.12 + c * 0.08,
            );
            slab.scale.x = Math.max(0.001, over);
            slab.visible = over > 0.01;
          });
        });
        const hit = t - 0.43;
        const jolt =
          hit > 0 && hit < 0.3
            ? Math.sin(hit * 80) * Math.exp(-hit * 14) * 0.03
            : 0;
        const tall = Math.max(high + 3.05, (W + 0.9) / hall.camera.aspect);
        hall.aim(0, FLOOR - 0.32, tall, jolt);
      },
    };
  });
}

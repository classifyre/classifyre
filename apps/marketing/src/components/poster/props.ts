import {
  BoxGeometry,
  CylinderGeometry,
  LatheGeometry,
  MeshBasicMaterial,
  PlaneGeometry,
  RepeatWrapping,
  type Group,
  type Object3D,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import {
  type Draw,
  HERO,
  print,
  sign,
} from "@site/src/components/poster/factory";
import type { Hall } from "@site/src/components/poster/machine";
import {
  ACCENT,
  fit,
  INK,
  LABEL_BOTTOM,
  LABEL_TOP,
  printShade,
  profile,
} from "@site/src/components/poster/tin-scene";

/** Things several scenes put into the hall: drums, plates, flags and lamps. */

/** The logo in the middle of `box`, as large as it fits. */
export function drawLogo(
  c: CanvasRenderingContext2D,
  logo: HTMLImageElement,
  x: number,
  y: number,
  size: number,
) {
  const scale = size / Math.max(logo.width, logo.height, 1);
  const w = logo.width * scale;
  const h = logo.height * scale;
  c.drawImage(logo, x - w / 2, y - h / 2, w, h);
}

/** Drums that carry the logo of a system. */
export function drumMaker(hall: Hall) {
  const { steel, put, face, group, keep } = hall;
  const body = new LatheGeometry(profile(), 72);
  const height = LABEL_TOP - LABEL_BOTTOM;
  const middle = (LABEL_TOP + LABEL_BOTTOM) / 2;
  const around = new CylinderGeometry(1.006, 1.006, height, 72, 1, true);
  const over = new CylinderGeometry(
    1.01,
    1.01,
    height,
    48,
    1,
    true,
    -Math.PI / 2,
    Math.PI,
  );
  const dusk = keep(
    new MeshBasicMaterial({
      map: keep(print(512, 1, (c) => c.drawImage(printShade(), 0, 0))),
      transparent: true,
      depthWrite: false,
    }),
  );
  return (
    drum: { name: string; logo: HTMLImageElement; band?: string },
    x = 0,
    y = 0,
    z = 0,
    parent?: Object3D,
  ) => {
    const one = group(x, y, z, parent);
    put(body, steel, 0, 0, 0, one);
    const paper = print(560, 670, (c) => {
      c.fillStyle = "#fff";
      c.fillRect(0, 0, 560, 670);
      c.fillStyle = drum.band ?? "#dedcd6";
      c.fillRect(0, 0, 560, 74);
      drawLogo(c, drum.logo, 280, 270, 270);
      c.fillStyle = INK;
      c.textAlign = "center";
      fit(c, drum.name.toUpperCase(), 118, 440, HERO);
      c.fillText(drum.name.toUpperCase(), 280, 560);
    });
    paper.wrapS = RepeatWrapping;
    paper.repeat.x = 4;
    const label = put(around, face(paper), 0, middle, 0, one);
    label.rotation.y = -Math.PI / 4;
    put(over, dusk, 0, middle, 0, one).renderOrder = 2;
    return one;
  };
}

/** A steel plate with something printed on its front. */
export function plateMaker(hall: Hall) {
  const { steel, put, face, group } = hall;
  return (
    w: number,
    h: number,
    draw: Draw | ReturnType<typeof face>,
    at: { x?: number; y?: number; z?: number; parent?: Object3D } = {},
    px = 220,
  ): Group & { front: ReturnType<typeof face> } => {
    const all = group(at.x ?? 0, at.y ?? 0, at.z ?? 0, at.parent);
    put(
      new RoundedBoxGeometry(w + 0.08, h + 0.08, 0.1, 3, 0.03),
      steel,
      0,
      0,
      0,
      all,
    );
    const front =
      typeof draw === "function"
        ? face(print(Math.round(w * px), Math.round(h * px), draw))
        : draw;
    put(new PlaneGeometry(w, h), front, 0, 0, 0.056, all);
    return Object.assign(all, { front });
  };
}

/** A flag on a rod: green for yes, white for partly. */
export function flagMaker(hall: Hall) {
  const { steel, put, face, group } = hall;
  const rod = new CylinderGeometry(0.045, 0.045, 1.4, 12);
  const back = new RoundedBoxGeometry(2.14, 0.58, 0.1, 3, 0.03);
  const front = new PlaneGeometry(2.06, 0.5);
  return (text: string, yes: boolean, parent?: Object3D) => {
    const flag = group(0, 0, -0.2, parent);
    put(rod, steel, 0, -0.75, 0, flag);
    put(back, steel, 0, 0, 0, flag);
    put(
      front,
      face(sign(text, yes ? ACCENT : "#fff", INK, 770, 187)),
      0,
      0,
      0.055,
      flag,
    );
    return flag;
  };
}

/** Light falling from a lamp. */
export function lightCone(hall: Hall, strength = 0.6) {
  return hall.keep(
    new MeshBasicMaterial({
      map: hall.keep(
        print(8, 64, (c) => {
          const fade = c.createLinearGradient(0, 0, 0, 64);
          fade.addColorStop(0, `rgb(183 255 0 / ${strength})`);
          fade.addColorStop(1, "rgb(183 255 0 / 0.02)");
          c.fillStyle = fade;
          c.fillRect(0, 0, 8, 64);
        }),
      ),
      transparent: true,
      depthWrite: false,
    }),
  );
}

/** A shipping container with ribbed sides. Its origin is under its middle. */
export function containerMaker(
  hall: Hall,
  size: { w: number; h: number; d: number },
) {
  const { put, group, steel } = hall;
  const { w, h, d } = size;
  const beam = 0.05 * h + 0.03;
  const box = new BoxGeometry(w - beam, h - beam, d - beam * 2.2);
  const count = Math.round(w / (h * 0.13));
  const rib = new BoxGeometry((w / count) * 0.52, h - beam * 1.6, 0.045 * h);
  const long = new BoxGeometry(w, beam, beam);
  const high = new BoxGeometry(beam, h, beam);
  const deep = new BoxGeometry(beam, beam, d);
  return (
    paint: Parameters<typeof put>[1],
    x = 0,
    y = 0,
    z = 0,
    parent?: Object3D,
  ) => {
    const all = group(x, y, z, parent);
    put(box, paint, 0, h / 2, 0, all);
    for (let n = 0; n < count; n += 1)
      put(
        rib,
        paint,
        ((n + 0.5) / count - 0.5) * (w - beam),
        h / 2,
        d / 2 - beam,
        all,
      );
    for (const s of [-1, 1]) {
      for (const top of [beam / 2, h - beam / 2]) {
        put(long, steel, 0, top, (s * (d - beam)) / 2, all);
        put(deep, steel, (s * (w - beam)) / 2, top, 0, all);
      }
      for (const f of [-1, 1])
        put(
          high,
          steel,
          (s * (w - beam)) / 2,
          h / 2,
          (f * (d - beam)) / 2,
          all,
        );
    }
    return all;
  };
}

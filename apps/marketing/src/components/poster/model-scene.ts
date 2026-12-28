import {
  CatmullRomCurve3,
  CylinderGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type Group,
  type Mesh,
  type MeshBasicMaterial,
} from "three";

import {
  fall,
  FLOOR,
  HERO,
  print,
  ramp,
} from "@site/src/components/poster/factory";
import {
  createMachine,
  type MachineOptions,
} from "@site/src/components/poster/machine";
import { drumMaker, plateMaker } from "@site/src/components/poster/props";
import { ACCENT, fit, INK } from "@site/src/components/poster/tin-scene";

/**
 * An ontology as a thing to look at: three steel discs joined by rods, with
 * the systems that hold them below. The word "Austria" is hung on the one or
 * on the other, and the answer follows from where it hangs.
 */

export interface ModelLabels {
  objects: {
    customer: string;
    order: string;
    shop: string;
    placed: string;
    sold: string;
    place: string;
  };
  amounts: readonly string[];
  systems: readonly { name: string; logo: HTMLImageElement }[];
}

const APART = 4.25;
const HIGH = 1.62;
const R = 1.16;

export function createModel(
  canvas: HTMLCanvasElement,
  labels: ModelLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, dull, glow, put, face, group } = hall;
    hall.belt(-28, 28);
    const plated = plateMaker(hall);
    const drum = drumMaker(hall);

    const disc = (text: string, ground: string) =>
      face(
        print(600, 600, (c) => {
          c.fillStyle = ground;
          c.fillRect(0, 0, 600, 600);
          c.fillStyle = INK;
          c.textAlign = "center";
          c.textBaseline = "middle";
          fit(c, text.toUpperCase(), 230, 500, HERO);
          c.fillText(text.toUpperCase(), 300, 318);
        }),
      );
    const body = new CylinderGeometry(R, R, 0.42, 96);
    body.rotateX(Math.PI / 2);
    const lip = new TorusGeometry(R - 0.02, 0.09, 20, 96);

    const names = [
      labels.objects.customer,
      labels.objects.order,
      labels.objects.shop,
    ];
    const things = names.map((name, n) => {
      const all = group((n - 1) * APART, HIGH, 0);
      put(new CylinderGeometry(0.05, 0.05, 6, 12), dull, 0, 3.6, -0.1, all);
      put(body, steel, 0, 0, 0, all);
      put(lip, steel, 0, 0, 0.21, all);
      const plain = disc(name, "#fff");
      const lit = disc(name, ACCENT);
      // A circle cut out of the print: the face of the disc.
      const shape = new CylinderGeometry(R - 0.1, R - 0.1, 0.03, 96);
      shape.rotateX(Math.PI / 2);
      const uv = shape.attributes.uv;
      const at = shape.attributes.position;
      if (uv && at)
        for (let i = 0; i < uv.count; i += 1)
          uv.setXY(
            i,
            at.getX(i) / (2 * (R - 0.1)) + 0.5,
            at.getY(i) / (2 * (R - 0.1)) + 0.5,
          );
      const seen = put<MeshBasicMaterial>(shape, plain, 0, 0, 0.23, all);
      return { all, seen, plain, lit };
    });

    const rods = [labels.objects.placed, labels.objects.sold].map((verb, n) => {
      const x = (n - 0.5) * APART;
      const long = APART - R * 2 + 0.2;
      const shape = new CylinderGeometry(0.13, 0.13, long, 32);
      shape.rotateZ(Math.PI / 2);
      const all = group(x, HIGH, 0);
      const bar: Mesh = put(shape, steel, 0, 0, 0, all);
      const print2 = (ground: string) =>
        face(
          print(560, 170, (c) => {
            c.fillStyle = ground;
            c.fillRect(0, 0, 560, 170);
            c.fillStyle = ground === INK ? "#fff" : INK;
            c.textAlign = "center";
            c.textBaseline = "middle";
            fit(c, verb.toUpperCase(), 136, 510, HERO);
            c.fillText(verb.toUpperCase(), 280, 94);
          }),
        );
      const plain = print2(INK);
      const lit = print2(ACCENT);
      const tag = plated(1.62, 0.49, plain, { z: 0.3, parent: all });
      const shown = tag.children.at(-1) as Mesh;
      return { all, bar, shown, plain, lit };
    });

    /* The systems that hold them. */
    const holders = labels.systems.map((system, n) => {
      const x = (n - 1) * APART;
      const all: Group = group(x, 0, 0);
      const one = drum(system, 0, 0, 0, all);
      one.scale.setScalar(0.66);
      one.position.y = FLOOR * (1 - 0.66);
      hall.pool(2.4, 2.2, all);
      const top = FLOOR + 2.7 * 0.66;
      const cable = new TubeGeometry(
        new CatmullRomCurve3([
          new Vector3(0, top - 0.05, 0),
          new Vector3(0.06, top + 0.12, 0),
          new Vector3(-0.05, HIGH - R - 0.14, 0),
          new Vector3(0, HIGH - R + 0.06, 0),
        ]),
        24,
        0.085,
        12,
      );
      put(cable, glow, x, 0, 0);
      return { all, cable };
    });

    /* Where the country hangs, and what comes out. */
    const place = group();
    for (const x of [-0.7, 0.7])
      put(
        new CylinderGeometry(0.03, 0.03, 0.5, 8),
        steel,
        x,
        0.42,
        -0.02,
        place,
      );
    plated(
      2.1,
      0.66,
      (c) => {
        c.fillStyle = INK;
        c.fillRect(0, 0, 462, 145);
        c.fillStyle = "#fff";
        c.textAlign = "center";
        c.textBaseline = "middle";
        fit(c, labels.objects.place.toUpperCase(), 122, 420, HERO);
        c.fillText(labels.objects.place.toUpperCase(), 231, 80);
      },
      { parent: place },
    );
    const answers = labels.amounts.map((text) => {
      const all = group(0, 0, 1.5);
      plated(
        3.6,
        1.5,
        (c) => {
          c.fillStyle = ACCENT;
          c.fillRect(0, 0, 792, 330);
          c.fillStyle = INK;
          c.textAlign = "center";
          c.textBaseline = "middle";
          fit(c, text, 290, 720, HERO);
          c.fillText(text, 396, 184);
        },
        { parent: all },
      );
      return all;
    });

    return {
      long: 2.8,
      paint(t, state, was) {
        const time = state > was ? t : 99;
        things.forEach(({ all, seen, plain, lit }, n) => {
          const come =
            state === 0
              ? fall(Math.max(0, Math.min(1, (time - n * 0.16) / 0.7)))
              : 1;
          all.position.y = HIGH + (1 - come) * 5;
          const path =
            (state === 2 && n < 2 && time > 0.75 + n * 0.45) ||
            (state === 3 && n > 0 && time > 0.75 + (2 - n) * 0.45);
          seen.material = path ? lit : plain;
        });
        rods.forEach(({ all, bar, shown, plain, lit }, n) => {
          const come =
            state === 0 ? ramp(time, 0.95 + n * 0.2, 1.4 + n * 0.2) : 1;
          all.visible = come > 0;
          all.scale.x = Math.max(0.01, come);
          const on =
            time > 1 && ((state === 2 && n === 0) || (state === 3 && n === 1));
          bar.material = on ? glow : steel;
          shown.material = on ? lit : plain;
        });
        holders.forEach(({ all, cable }, n) => {
          const come =
            state === 0
              ? 0
              : state === 1
                ? ramp(time, n * 0.14, 0.7 + n * 0.14)
                : 1;
          all.visible = come > 0;
          all.position.z = (1 - come) * -9;
          all.position.x = (n - 1) * APART * (1 + (1 - come) * 1.6);
          const plug =
            state === 0
              ? 0
              : state === 1
                ? ramp(time, 0.9 + n * 0.2, 1.4 + n * 0.2)
                : 1;
          cable.setDrawRange(
            0,
            Math.floor(((cable.index?.count ?? 0) * plug) / 72) * 72,
          );
        });

        // From the one to the other it is carried, not made anew.
        place.visible = state > 1;
        const move = state === 3 ? (was === 2 ? ramp(time, 0, 0.7) : 1) : 0;
        const hang =
          state === 2 ? fall(Math.max(0, Math.min(1, time / 0.65))) : 1;
        place.position.set(
          -APART + move * APART * 2,
          HIGH + R + 0.52 + (1 - hang) * 3.4 + Math.sin(move * Math.PI) * 0.5,
          0.36,
        );
        answers.forEach((all, n) => {
          const come =
            state === n + 2
              ? fall(Math.max(0, Math.min(1, (time - 1.45) / 0.6)))
              : 0;
          all.visible = come > 0;
          all.position.y = -0.3 + (1 - come) * 4.6;
        });

        const tall = Math.max(6.15, 12.4 / hall.camera.aspect);
        hall.aim(0, FLOOR - 0.5 - Math.max(0, tall - 6.15) * 0.35, tall);
      },
    };
  });
}

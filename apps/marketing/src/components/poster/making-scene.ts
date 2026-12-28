import {
  BoxGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  PlaneGeometry,
  TubeGeometry,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import {
  fall,
  FLOOR,
  HERO,
  print,
  ramp,
} from "@site/src/components/poster/factory";
import { growingTin } from "@site/src/components/poster/growing-tin";
import { screen } from "@site/src/components/poster/line-scene";
import {
  createMachine,
  type MachineOptions,
} from "@site/src/components/poster/machine";
import { flagMaker } from "@site/src/components/poster/props";
import {
  ACCENT,
  fit,
  INK,
  TALL,
  type TinSide,
} from "@site/src/components/poster/tin-scene";

/**
 * The life of a Data Product: first a frame of light, the wish; then two
 * tables slide in and steel grows up inside it; the bell seals it; the tools
 * plug in. A new version comes to stand beside it, and the old one leaves
 * with a date and the name of its successor.
 */

export interface MakingLabels {
  name: string;
  proposal: string;
  tables: readonly { name: string; source: string }[];
  agreed: string;
  /** The label before and after the seal. */
  sides: readonly [TinSide, TinSide];
  seal: string;
  screens: { bi: string; sql: string; ai: string };
  question: string;
  /** What the flags over the two versions say. */
  versions: { old: string; next: string; ends: string };
}

/** How high and how wide the picture has to be at each step. */
const VIEWS = [
  [4.2, 3.8],
  [4.4, 8],
  [4.2, 3.8],
  [6.1, 8.1],
  [5.1, 6.9],
  [6.1, 8.1],
];

/** How far the two versions stand from the middle. */
const APART = 1.75;

export function createMaking(
  canvas: HTMLCanvasElement,
  labels: MakingLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, enamel, glow, put, face, group } = hall;
    hall.belt(-24, 24);
    const rail = FLOOR + 5.27;
    put(new BoxGeometry(48, 0.34, 0.5), plate, 0, rail, 1.2);
    put(new BoxGeometry(48, 0.05, 0.05), glow, 0, rail - 0.2, 1.46);

    /* The wish, a tin made of light, and the steel that grows inside it. */
    const grower = growingTin(hall, labels);
    const { cage, tin, bottom } = grower;
    const wish = group(0, 0, 1.25);
    put(new RoundedBoxGeometry(2.7, 1.34, 0.1, 3, 0.03), steel, 0, 0, 0, wish);
    put(
      new PlaneGeometry(2.6, 1.24),
      face(
        print(910, 434, (c) => {
          c.fillStyle = "#fff";
          c.fillRect(0, 0, 910, 434);
          c.fillStyle = INK;
          fit(c, labels.name.toUpperCase(), 200, 820, HERO);
          c.fillText(labels.name.toUpperCase(), 44, 214);
          fit(c, labels.proposal, 100, 820, HERO);
          c.fillText(labels.proposal, 44, 366);
        }),
      ),
      0,
      0,
      0.055,
      wish,
    );

    hall.pool(3.2, 2.9, tin);

    /* The next version, and a flag over each of the two. */
    const next = growingTin(hall, labels);
    next.grow(1);
    next.seal(true);
    hall.pool(3.2, 2.9, next.tin);
    const flag = flagMaker(hall);
    const flags = {
      old: flag(labels.versions.old, false, tin),
      ends: flag(labels.versions.ends, false, tin),
      next: flag(labels.versions.next, true, next.tin),
    };
    for (const one of Object.values(flags)) one.position.y = 2.34;

    /* The tables it is built from, each with a yes from its owner. */
    const tables = labels.tables.map((table, n) => {
      const all = group(0, FLOOR + 1.35, 0.2);
      put(new RoundedBoxGeometry(2.5, 1.5, 0.12, 3, 0.04), steel, 0, 0, 0, all);
      put(new CylinderGeometry(0.07, 0.07, 0.7, 12), steel, 0, -1, 0, all);
      put(new BoxGeometry(1.1, 0.1, 0.6), enamel, 0, -1.3, 0, all);
      put(
        new PlaneGeometry(2.4, 1.4),
        face(
          print(840, 490, (c) => {
            c.fillStyle = "#fff";
            c.fillRect(0, 0, 840, 490);
            c.fillStyle = INK;
            fit(c, table.name.toUpperCase(), 150, 760, HERO);
            c.fillText(table.name.toUpperCase(), 40, 166);
            fit(c, table.source, 84, 760, HERO);
            c.fillText(table.source, 40, 268);
            c.fillStyle = ACCENT;
            c.fillRect(0, 336, 840, 154);
            c.fillStyle = INK;
            fit(c, labels.agreed.toUpperCase(), 108, 640, HERO);
            c.fillText(labels.agreed.toUpperCase(), 150, 450);
            c.lineWidth = 24;
            c.beginPath();
            c.moveTo(44, 414);
            c.lineTo(74, 446);
            c.lineTo(122, 380);
            c.stroke();
          }),
        ),
        0,
        0,
        0.065,
        all,
      );
      return { all, side: n ? 1 : -1 };
    });

    /* The bell. */
    const bell = group();
    put(
      new CylinderGeometry(1.24, 1.24, 2.85, 72, 1, true),
      plate,
      0,
      0,
      0,
      bell,
    );
    put(new CylinderGeometry(0.5, 1.24, 0.42, 72), steel, 0, 1.62, 0, bell);
    put(
      new CylinderGeometry(1.32, 1.32, 0.16, 72, 1, true),
      steel,
      0,
      -1.34,
      0,
      bell,
    );
    put(
      new CylinderGeometry(1.255, 1.255, 0.2, 72, 1, true),
      glow,
      0,
      -0.95,
      0,
      bell,
    );
    put(new CylinderGeometry(0.2, 0.2, 5, 32), steel, 0, 4.2, 0, bell);

    /* The tools. */
    const tools = group();
    const cables: TubeGeometry[] = [];
    const views = (["bi", "sql", "ai"] as const).map((kind, n) => {
      const side = n - 1;
      const stand = group(
        side * 2.62,
        2.7,
        -0.9 + Math.abs(side) * 0.35,
        tools,
      );
      stand.rotation.y = -side * 0.16;
      put(new BoxGeometry(2.4, 1.74, 0.16), steel, 0, 0, 0, stand);
      put(new CylinderGeometry(0.06, 0.06, 1.6, 12), steel, 0, 1.4, 0, stand);
      const dark = face(
        screen(kind, labels.screens[kind], labels.question, false),
      );
      const lit = face(
        screen(kind, labels.screens[kind], labels.question, true),
      );
      const cable = new TubeGeometry(
        new CatmullRomCurve3([
          new Vector3(side * 2.5, 1.8, -0.7),
          new Vector3(side * 2.35, 1.45, -0.25),
          new Vector3(side * 0.8, 1.68 - Math.abs(side) * 0.08, 0.05),
          new Vector3(side * 0.5, TALL / 2 - 0.05, 0.1),
        ]),
        48,
        0.075,
        12,
      );
      cables.push(cable);
      put(cable, glow, 0, 0, 0, tools);
      return {
        dark,
        lit,
        mesh: put(new PlaneGeometry(2.22, 1.56), dark, 0, 0, 0.085, stand),
      };
    });

    return {
      long: 3.6,
      paint(t, state, was) {
        // Backwards nothing is taken apart: it stands as it was then.
        const time = state > was ? t : 99;
        const grow = state === 0 ? 0 : state === 1 ? ramp(time, 0.75, 1.9) : 1;
        grower.grow(grow);
        const drawn = state === 0 ? ramp(time, 0.1, 1) : 1;
        cage.scale.y = Math.max(0.01, drawn);
        cage.position.y = bottom * (1 - drawn);
        tin.visible = state > 0;
        const wishAt =
          state === 0
            ? fall(Math.max(0, Math.min(1, (time - 0.75) / 0.55)))
            : 1 - ramp(time, 0.1, 0.5);
        wish.visible = state < 2 && wishAt > 0;
        wish.position.y = (1 - wishAt) * 5.5;

        const slide =
          state === 1
            ? ramp(time, 0.15, 0.75)
            : state === 2
              ? 1 - ramp(time, 0, 0.4)
              : 0;
        for (const { all, side } of tables) {
          all.visible = slide > 0;
          all.position.x = side * (2.65 + (1 - slide) * 9);
        }

        const down =
          state === 2 ? ramp(time, 0.25, 0.7) ** 2 - ramp(time, 1.05, 1.7) : 0;
        bell.visible = state === 2 && time < 2;
        bell.position.y = 6.2 - down * 6.13;
        const sealed = state > 2 || (state === 2 && time > 0.8);
        grower.seal(sealed);

        /* The versions change places: beside each other, then one goes. */
        const beside = state === 4 ? ramp(time, 0.25, 1.05) : 0;
        const gone = state === 5 ? ramp(time, 0.9, 1.9) ** 2 : 0;
        const middle = state === 5 ? ramp(time, 1.3, 2.1) : 0;
        tin.position.x = state === 5 ? -APART - gone * 9 : -APART * beside;
        if (state === 5) tin.visible = gone < 1;
        next.tin.visible = state > 3;
        next.tin.position.x =
          state === 5 ? APART * (1 - middle) : 10 - (10 - APART) * beside;
        flags.old.visible = state === 4 || (state === 5 && time < 0.35);
        flags.ends.visible = state === 5 && time >= 0.35;
        flags.next.visible = state > 3;
        const rise = state === 4 ? ramp(time, 0.95, 1.4) : 1;
        const lift = 1.5 + 0.84 * rise;
        flags.old.position.y = flags.next.position.y = lift;
        // With the tools plugged in, the flag would stand in the cables.
        if (state === 5) flags.next.visible = time < 2;

        const from3 = state === 3 ? time : time - 2;
        const come =
          state === 3 || state === 5
            ? fall(Math.max(0, Math.min(1, from3 / 0.6)))
            : 0;
        tools.visible = come > 0;
        tools.position.y = (1 - come) * 4;
        const plug = come > 0 ? ramp(from3, 0.6, 1.2) : 0;
        for (const cable of cables)
          cable.setDrawRange(
            0,
            Math.floor(((cable.index?.count ?? 0) * plug) / 72) * 72,
          );
        views.forEach(({ mesh, dark, lit }, n) => {
          mesh.material = come > 0 && from3 > 1.2 + n * 0.16 ? lit : dark;
        });

        const hit = time - 0.7;
        const jolt =
          state === 2 && hit > 0 && hit < 0.4
            ? Math.sin(hit * 75) * Math.exp(-hit * 11) * 0.07
            : 0;
        // Close to the work, and back to see all three tools.
        const view = (step: number) => {
          const [high = 6.1, wide = 8.1] = VIEWS[step] ?? [];
          return Math.max(high, wide / hall.camera.aspect);
        };
        const from = view(was < 0 ? state : was);
        const tall = from + (view(state) - from) * ramp(t, 0, 0.6);
        hall.aim(
          0,
          FLOOR - 0.66 + (6.1 - Math.min(6.1, tall)) * 0.12,
          tall,
          jolt,
        );
      },
    };
  });
}

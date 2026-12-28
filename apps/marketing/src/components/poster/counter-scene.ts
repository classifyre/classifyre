import {
  BoxGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  MeshPhysicalMaterial,
  PlaneGeometry,
  TubeGeometry,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import {
  fall,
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
import {
  drumMaker,
  flagMaker,
  plateMaker,
} from "@site/src/components/poster/props";
import { ACCENT, fit, INK } from "@site/src/components/poster/tin-scene";

/**
 * One question, two mechanical counters, two answers. A card with the
 * definition comes down between them, and the wrong one rolls to the right
 * number. For somebody who may not see the amounts a shutter closes. At the
 * end the card leaves for other tools.
 */

export interface CounterLabels {
  question: string;
  askers: readonly [string, string];
  /** What the two show before they share a definition, in tenths. */
  before: readonly [number, number];
  separator: string;
  card: { title: string; formula: string; rule: string; owner: string };
  masked: { title: string; why: string };
  file: string;
  format: string;
  tools: readonly { name: string; logo: HTMLImageElement; say: string }[];
}

const APART = 4.05;
const HOUSE = { w: 4.3, h: 2.35, y: 0.42 };
const WHEEL = 1.02;

const VIEWS = [
  [5.1, 12.9],
  [5.1, 12.9],
  [5.1, 12.9],
  [5.1, 12.9],
];

export function createCounters(
  canvas: HTMLCanvasElement,
  labels: CounterLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, dull, enamel, glow, off } = hall;
    const { put, face, group, keep } = hall;
    hall.belt(-28, 28);
    const plated = plateMaker(hall);

    /* The digits, round the wheels. */
    const wheel = (ink: string, ground: string, blank: boolean) => {
      const cell = 240;
      const texture = keep(
        print(cell * 10, 300, (c) => {
          c.fillStyle = ground;
          c.fillRect(0, 0, cell * 10, 300);
          c.fillStyle = ink;
          c.textAlign = "center";
          c.textBaseline = "middle";
          c.font = `268px ${HERO}`;
          for (let n = 0; n < 10; n += 1) {
            if (n || !blank) {
              c.save();
              c.translate((n + 0.5) * cell, 150);
              c.rotate(Math.PI / 2);
              c.fillText(String(n), 0, 14);
              c.restore();
            }
          }
        }),
      );
      return keep(
        new MeshPhysicalMaterial({
          map: texture,
          roughness: 0.36,
          clearcoat: 0.5,
          clearcoatRoughness: 0.2,
        }),
      );
    };
    const white = wheel(INK, "#f4f2ec", true);
    const units = wheel(INK, "#f4f2ec", false);
    const green = wheel(INK, ACCENT, false);
    const round = new CylinderGeometry(WHEEL, WHEEL, 0.94, 96, 1, true);
    round.rotateZ(Math.PI / 2);
    const rim = new CylinderGeometry(WHEEL + 0.03, WHEEL + 0.03, 0.05, 96);
    rim.rotateZ(Math.PI / 2);

    /** Turned so that `digit` looks at us. */
    const turn = (digit: number) => ((digit + 0.5) / 10) * Math.PI * 2;

    const counter = (side: -1 | 1, asker: string) => {
      const all = group(side * APART, 0, 0);
      const house = group(0, HOUSE.y, 0, all);
      put(
        new BoxGeometry(HOUSE.w - 0.2, HOUSE.h - 0.2, 1.6),
        off,
        0,
        0,
        -0.5,
        house,
      );
      // The frame round the window: four bars, so that the wheels are free.
      const bar = 0.36;
      for (const y of [-1, 1])
        put(
          new RoundedBoxGeometry(HOUSE.w, bar, 1.9, 4, 0.08),
          enamel,
          0,
          (y * (HOUSE.h - bar)) / 2,
          0.42,
          house,
        );
      for (const x of [-1, 1])
        put(
          new RoundedBoxGeometry(bar, HOUSE.h, 1.9, 4, 0.08),
          enamel,
          (x * (HOUSE.w - bar)) / 2,
          0,
          0.42,
          house,
        );
      for (const y of [-1, 1])
        put(
          new BoxGeometry(HOUSE.w - bar * 2, 0.045, 0.05),
          steel,
          0,
          y * (HOUSE.h / 2 - bar),
          1.35,
          house,
        );
      const bolt = new CylinderGeometry(0.075, 0.075, 0.07, 6);
      bolt.rotateX(Math.PI / 2);
      for (const x of [-1, 1])
        for (const y of [-1, 1])
          put(
            bolt,
            steel,
            x * (HOUSE.w / 2 - bar / 2),
            y * (HOUSE.h / 2 - bar / 2),
            1.39,
            house,
          );
      const wheels = [white, units, green].map((paint, n) => {
        const x = [-1.28, -0.28, 0.9][n] ?? 0;
        const spin = group(x, 0, 0.22, house);
        put(round, paint, 0, 0, 0, spin);
        for (const edge of [-0.49, 0.49]) put(rim, steel, edge, 0, 0, spin);
        return spin;
      });
      // The point or comma stands still between the wheels.
      put(
        new PlaneGeometry(0.2, 1.5),
        face(
          print(80, 600, (c) => {
            c.fillStyle = INK;
            c.fillRect(0, 0, 80, 600);
            c.fillStyle = "#fff";
            c.textAlign = "center";
            c.font = `300px ${HERO}`;
            c.fillText(labels.separator, 40, 430);
          }),
        ),
        0.31,
        0,
        1.27,
        house,
      );
      put(
        new PlaneGeometry(0.42, 1.1),
        face(
          print(150, 400, (c) => {
            c.fillStyle = INK;
            c.fillRect(0, 0, 150, 400);
            c.fillStyle = "#fff";
            c.textAlign = "center";
            fit(c, "%", 230, 140, HERO);
            c.fillText("%", 75, 270);
          }),
        ),
        1.59,
        0,
        1.27,
        house,
      );
      // A lamp that is on when the number is the agreed one.
      const lamp = put(
        new CylinderGeometry(0.2, 0.26, 0.24, 32),
        off,
        HOUSE.w / 2 - 0.5,
        HOUSE.h / 2 + 0.12,
        0.4,
        house,
      );
      // It stands on a steel foot, with the name of who asks.
      put(new BoxGeometry(2.7, 0.62, 1.2), plate, 0, FLOOR + 0.31, 0, all);
      hall.pool(6, 4, all);
      plated(
        2.55,
        0.5,
        (c) => {
          c.fillStyle = "#fff";
          c.fillRect(0, 0, 561, 110);
          c.fillStyle = INK;
          c.textAlign = "center";
          c.textBaseline = "middle";
          fit(c, asker.toUpperCase(), 92, 520, HERO);
          c.fillText(asker.toUpperCase(), 280, 61);
        },
        { y: FLOOR + 0.33, z: 0.72, parent: all },
      );
      return { all, house, wheels, lamp };
    };
    const [left, right] = [
      counter(-1, labels.askers[0]),
      counter(1, labels.askers[1]),
    ];

    /* The question over them, and the card that ends it. */
    const asked = group();
    put(new CylinderGeometry(0.05, 0.05, 6, 12), steel, 0, 3.4, 0, asked);
    plated(
      3.1,
      1.02,
      (c) => {
        c.fillStyle = ACCENT;
        c.fillRect(0, 0, 682, 224);
        c.fillStyle = INK;
        c.textAlign = "center";
        c.textBaseline = "middle";
        fit(c, labels.question.toUpperCase(), 180, 630, HERO);
        c.fillText(labels.question.toUpperCase(), 341, 124);
      },
      { parent: asked },
    );

    const card = group();
    for (const x of [-1, 1])
      put(new CylinderGeometry(0.04, 0.04, 6, 12), steel, x, 4.2, -0.05, card);
    plated(
      3.05,
      2.72,
      (c) => {
        const text = (words: string, size: number, y: number, upper = true) => {
          const say = upper ? words.toUpperCase() : words;
          fit(c, say, size, 740, HERO);
          c.fillText(say, 48, y);
        };
        c.fillStyle = "#fff";
        c.fillRect(0, 0, 840, 748);
        c.fillStyle = ACCENT;
        c.fillRect(0, 0, 840, 210);
        c.fillStyle = INK;
        c.fillRect(0, 210, 840, 10);
        text(labels.card.title, 178, 172);
        text(labels.card.formula, 128, 366);
        text(labels.card.rule, 108, 512);
        c.fillRect(48, 566, 744, 8);
        text(labels.card.owner, 96, 684);
      },
      { parent: card },
      275.4,
    );

    /* From the card to both counters. */
    const cables = ([-1, 1] as const).map((side) => {
      const shape = new TubeGeometry(
        new CatmullRomCurve3([
          new Vector3(side * 1.5, 0.1, 0.1),
          new Vector3(side * 1.72, -0.12, 0.25),
          new Vector3(side * 1.95, 0.32, 0.2),
          new Vector3(side * (APART - HOUSE.w / 2 + 0.1), 0.3, 0.1),
        ]),
        36,
        0.085,
        12,
      );
      put(shape, glow);
      return shape;
    });

    /* The shutter, and the reason on it. */
    const shutter = group(0, 0, 1.36, right.house);
    const slat = new RoundedBoxGeometry(HOUSE.w - 0.62, 0.27, 0.09, 3, 0.04);
    for (let n = 0; n < 6; n += 1)
      put(slat, n % 2 ? plate : dull, 0, 0.7 - n * 0.28, 0, shutter);
    plated(
      3.3,
      1.12,
      (c) => {
        c.fillStyle = INK;
        c.fillRect(0, 0, 990, 336);
        c.textAlign = "center";
        c.fillStyle = "#fff";
        fit(c, labels.masked.title.toUpperCase(), 176, 900, HERO);
        c.fillText(labels.masked.title.toUpperCase(), 495, 172);
        c.fillStyle = ACCENT;
        fit(c, labels.masked.why, 100, 900, HERO);
        c.fillText(labels.masked.why, 495, 290);
      },
      { z: 0.1, parent: shutter },
      300,
    );

    /* The card as a file, and the tools it goes to. */
    const away = group();
    const file = group(-4.6, 0.5, 0, away);
    put(new CylinderGeometry(0.08, 0.08, 1.2, 12), steel, 0, -1.4, -0.1, file);
    put(new BoxGeometry(1.5, 0.1, 0.8), enamel, 0, -1.8, 0, file);
    plated(
      2.5,
      2.3,
      (c) => {
        c.fillStyle = ACCENT;
        c.fillRect(0, 0, 750, 690);
        c.fillStyle = INK;
        fit(c, labels.file.toUpperCase(), 150, 660, HERO);
        c.fillText(labels.file.toUpperCase(), 45, 170);
        c.font = "600 50px ui-monospace, Menlo, monospace";
        ["metrics:", "  - refund_rate", "ontology:", "mapping:"].forEach(
          (line, n) => c.fillText(line, 45, 270 + n * 68),
        );
        c.fillRect(0, 540, 750, 150);
        c.fillStyle = "#fff";
        fit(c, labels.format.toUpperCase(), 116, 660, HERO);
        c.fillText(labels.format.toUpperCase(), 45, 658);
      },
      { parent: file },
      300,
    );
    const drum = drumMaker(hall);
    const flag = flagMaker(hall);
    const goals = labels.tools.map((tool, n) => {
      const x = -0.95 + n * 2.85;
      const one = drum(tool, x, 0, 0, away);
      one.scale.setScalar(0.9);
      one.position.y = -0.135;
      hall.pool(3.2, 2.9, one);
      const wave = flag(tool.say, n === 0, one);
      const high = 1.5 + n * 0.22;
      const shape = new TubeGeometry(
        new CatmullRomCurve3([
          new Vector3(-3.35, 0.4 + n * 0.28, 0),
          new Vector3(-2.75, 0.6 + n * 0.3, 0),
          new Vector3(x - 1.25 - (n ? 0.2 : 0), high, -0.3),
          new Vector3(x - 0.35, 1.52, -0.1),
          new Vector3(x - 0.2, 1.02, 0),
        ]),
        72,
        0.07,
        12,
      );
      put(shape, glow, 0, 0, 0, away);
      return { wave, shape };
    });

    const digits = (tenths: number) => {
      const units10 = tenths / 10;
      const whole = Math.floor(units10);
      return [Math.floor(whole / 10), whole % 10, tenths % 10];
    };
    const agreed = labels.before[1];

    return {
      long: 3.2,
      paint(t, state, was) {
        const time = state > was ? t : 99;
        // Coming back from the last picture, everything stands again.
        const here = state < 3;
        const arrive = was < 0 ? 1 : was === 3 ? ramp(t, 0.2, 0.9) : 1;
        const leave = state === 3 ? ramp(t, 0, 0.6) ** 2 : 0;
        for (const { all } of [left, right]) {
          all.visible = here || leave < 1;
          all.position.y = here ? 0 : 0;
        }
        left.all.position.x = -APART - (here ? (1 - arrive) * 11 : leave * 11);
        right.all.position.x = APART + (here ? (1 - arrive) * 11 : leave * 11);

        const down =
          state === 0
            ? 0
            : state === 1
              ? fall(Math.max(0, Math.min(1, (time - 0.1) / 0.75)))
              : state === 2
                ? 1
                : 1 - ramp(t, 0, 0.5);
        card.visible = down > 0;
        card.position.y = 0.28 + (1 - down) * 5.5;
        const ask = state === 0 ? (was < 0 ? 1 : ramp(t, 0.3, 0.9)) : 0;
        const gone = state === 1 ? 1 - ramp(time, 0, 0.35) : ask;
        asked.visible = gone > 0;
        asked.position.y = 1.72 + (1 - gone) * 3;

        const plug = state === 1 ? ramp(time, 0.85, 1.25) : state === 2 ? 1 : 0;
        for (const cable of cables)
          cable.setDrawRange(
            0,
            Math.floor(((cable.index?.count ?? 0) * plug) / 72) * 72,
          );

        // The wheels: slowly at first, and the small one furthest.
        const roll =
          state === 0 ? 0 : state === 1 ? glide(ramp(time, 1.2, 2.5)) : 1;
        [left, right].forEach(({ wheels, lamp }, n) => {
          const from = digits(labels.before[n] ?? 0);
          const to = digits(agreed);
          const spinning = n === 0 ? roll : 1;
          wheels.forEach((spin, w) => {
            const start = turn(from[w] ?? 0);
            const end = turn(to[w] ?? 0) - Math.PI * 2 * (w + 1);
            const idle =
              state === 0 && w === 2 && n === 0
                ? Math.sin(Math.min(t, 60) * 2.1) * 0.03
                : 0;
            spin.rotation.x = start + (end - start) * spinning + idle;
          });
          lamp.material =
            state > 0 && (state > 1 || time > 2.45) && !(n === 1 && state === 2)
              ? glow
              : off;
        });

        const close =
          state === 2 ? fall(Math.max(0, Math.min(1, (time - 0.35) / 0.8))) : 0;
        shutter.visible = close > 0;
        shutter.position.y = (1 - close) * 2.1;
        // It comes out of the housing, not out of the air.
        shutter.scale.y = Math.max(0.02, close);

        const out = state === 3 ? ramp(t, 0.35, 1.05) : 0;
        away.visible = out > 0;
        away.position.x = (1 - out) * -15;
        goals.forEach(({ wave, shape }, n) => {
          const sent =
            state === 3 ? ramp(t, 1.1 + n * 0.25, 1.9 + n * 0.25) : 0;
          shape.setDrawRange(
            0,
            Math.floor(((shape.index?.count ?? 0) * sent) / 72) * 72,
          );
          const rise =
            state === 3 ? ramp(t, 1.8 + n * 0.25, 2.2 + n * 0.25) : 0;
          wave.visible = rise > 0;
          wave.position.y = 1.1 + rise * 1.2;
        });

        const view = (step: number) => {
          const [high = 5.1, wide = 12.9] = VIEWS[step] ?? [];
          return Math.max(high, wide / hall.camera.aspect);
        };
        const tall = view(state);
        const hit = time - 0.52;
        const jolt =
          state === 1 && hit > 0 && hit < 0.4
            ? Math.sin(hit * 75) * Math.exp(-hit * 11) * 0.05
            : 0;
        hall.aim(0, FLOOR - 0.55 - Math.max(0, tall - 5.1) * 0.35, tall, jolt);
      },
    };
  });
}

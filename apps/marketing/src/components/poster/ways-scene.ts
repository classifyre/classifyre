import {
  BoxGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  LineCurve3,
  CurvePath,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  PlaneGeometry,
  QuadraticBezierCurve3,
  Shape,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type Group,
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
import {
  createMachine,
  type Hall,
  type MachineOptions,
} from "@site/src/components/poster/machine";
import {
  containerMaker,
  drawLogo,
  drumMaker,
  plateMaker,
} from "@site/src/components/poster/props";
import {
  ACCENT,
  fit,
  INK,
  TALL,
  type TinSide,
} from "@site/src/components/poster/tin-scene";

/**
 * Four ways to fill the same tin. A live query pulls it full through cables
 * each time somebody reads, and keeps nothing. A workflow is a machine that
 * pushes it out. On Spark, the same machine runs on plugs that fire. And one
 * built elsewhere arrives in a container and only gets its label here.
 */

export interface WaysLabels {
  name: string;
  sides: readonly [TinSide, TinSide];
  seal: string;
  /** What the live query joins. */
  sources: readonly { name: string; logo: HTMLImageElement }[];
  /** On the sign over the tin: how fresh it is, for each way. */
  fresh: readonly string[];
  workflow: { title: string; logo: HTMLImageElement };
  spark: { title: string; logo: HTMLImageElement };
  /** Who builds the table that comes from outside. */
  pipelines: readonly { name: string; logo?: HTMLImageElement }[];
  pipeline: string;
}

const TIN = 3.35;
/** Where the machine and the container stand. */
const BOX = -2.35;
const WIDE = 5.2;
const HIGH = 3.25;
const DEEP = 2.7;

/** How high and how wide the picture has to be for each way. */
const VIEWS = [
  [5.05, 11.4],
  [5.05, 10.6],
  [5.85, 10.6],
  [5.05, 10.6],
];

const CODE = [
  "orders = read('shop.orders')",
  "for week in range(13):",
  "    cash += plan(orders, week)",
  "risk = share(cash < 0)",
  "write('cash_plan', risk)",
];

export function createWays(
  canvas: HTMLCanvasElement,
  labels: WaysLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, dull, enamel, rubber, glow, off } = hall;
    const { put, face, group, keep } = hall;
    hall.belt(-26, 26);
    const plated = plateMaker(hall);

    /* The tin, and the sign over it. */
    const grower = growingTin(hall, labels);
    const { tin, cage, sleeve } = grower;
    hall.pool(3.2, 2.9, tin);
    const ring = put(new TorusGeometry(1.32, 0.045, 12, 96), glow, TIN);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = FLOOR + 0.05;
    const board = group(TIN, 0, 1.25);
    put(new CylinderGeometry(0.05, 0.05, 5, 12), steel, 0, 2.85, -0.1, board);
    const signs = labels.fresh.map((text) =>
      face(
        print(900, 210, (c) => {
          c.fillStyle = ACCENT;
          c.fillRect(0, 0, 900, 210);
          c.fillStyle = INK;
          c.textAlign = "center";
          c.textBaseline = "middle";
          fit(c, text.toUpperCase(), 168, 830, HERO);
          c.fillText(text.toUpperCase(), 450, 116);
        }),
      ),
    );
    const sign = plated(3.3, 0.77, signs[0] ?? off, { parent: board });
    const signFace = sign.children.at(-1) as unknown as {
      material: MeshBasicMaterial;
    };

    /* 1 · Live query: three systems, wired to the tin. */
    const live = group();
    const drum = drumMaker(hall);
    const quiet = keep(new MeshBasicMaterial({ color: "#4a4a46" }));
    const wires = labels.sources.map((source, n) => {
      const x = -5.05 + n * 2.65;
      const one = drum(source, x, 0, 0, live);
      hall.pool(3.2, 2.9, one);
      const high = 2.02 + (2 - n) * 0.24;
      const path = new CatmullRomCurve3([
        new Vector3(x, TALL / 2 - 0.06, 0),
        new Vector3(x + 0.12, 1.75, 0),
        new Vector3(x + 0.9, high, 0),
        new Vector3(TIN - 1.35, high, 0),
        new Vector3(TIN - 0.35 + n * 0.28, 1.75, 0),
        new Vector3(TIN - 0.25 + n * 0.25, TALL / 2 - 0.06, 0),
      ]);
      put(new TubeGeometry(path, 96, 0.062, 12), quiet, 0, 0, 0, live);
      const pulse = new TubeGeometry(path, 96, 0.082, 12);
      const lit = put(pulse, glow, 0, 0, 0, live);
      return { pulse, lit };
    });

    /* 2 and 3 · The machine that a workflow is. */
    const works = group();
    const box = group(BOX, FLOOR + HIGH / 2, 0, works);
    put(
      new RoundedBoxGeometry(WIDE, HIGH, DEEP, 5, 0.12),
      enamel,
      0,
      0,
      0,
      box,
    );
    for (const y of [-1, 1])
      put(
        new RoundedBoxGeometry(WIDE + 0.16, 0.2, DEEP + 0.16, 3, 0.05),
        steel,
        0,
        y * (HIGH / 2 - 0.02),
        0,
        box,
      );
    const bolt = new CylinderGeometry(0.075, 0.075, 0.08, 6);
    bolt.rotateX(Math.PI / 2);
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        put(bolt, steel, x * 2.4, y * 1.32, DEEP / 2 + 0.02, box);
    hall.pool(WIDE + 2, 4.4, works).position.x = BOX;
    // Where the tin comes out.
    const mouth = put(
      new CylinderGeometry(1.28, 1.28, 0.24, 64, 1, true),
      steel,
      WIDE / 2 + 0.02,
      -0.1,
      0,
      box,
    );
    mouth.rotation.z = Math.PI / 2;

    /* 2 · Its Python, line by line, and the wheel that turns. */
    const python = group(0, 0, DEEP / 2 + 0.02, box);
    const pages = [0, 1, 2, 3, 4, 5].map((done) =>
      face(
        print(1000, 660, (c) => {
          c.fillStyle = "#050505";
          c.fillRect(0, 0, 1000, 660);
          c.fillStyle = "#fff";
          drawLogo(c, labels.workflow.logo, 92, 88, 92);
          fit(c, labels.workflow.title.toUpperCase(), 104, 780, HERO);
          c.fillText(labels.workflow.title.toUpperCase(), 164, 124);
          CODE.forEach((text, n) => {
            const y = 246 + n * 90;
            if (n === done) {
              c.fillStyle = ACCENT;
              c.fillRect(0, y - 58, 1000, 84);
            }
            c.fillStyle = n === done ? INK : n < done ? "#fff" : "#77776f";
            fit(c, CODE[2] ?? "", 54, 900, "ui-monospace, Menlo, monospace");
            c.fillText(text, 44, y);
          });
        }),
      ),
    );
    const screenAt = plated(3.42, 2.26, pages[0] ?? off, {
      x: -0.66,
      y: 0.02,
      parent: python,
    });
    const page = screenAt.children.at(-1) as unknown as {
      material: MeshBasicMaterial;
    };
    const wheel = group(1.82, -0.42, 0.12, python);
    put(new TorusGeometry(0.56, 0.1, 20, 64), steel, 0, 0, 0, wheel);
    const spoke = new BoxGeometry(1.06, 0.11, 0.07);
    for (const turn of [0, 1, 2])
      put(spoke, steel, 0, 0, 0, wheel).rotation.z = (turn * Math.PI) / 3;
    const hub = new CylinderGeometry(0.17, 0.17, 0.2, 32);
    hub.rotateX(Math.PI / 2);
    put(hub, dull, 0, 0, 0.02, wheel);
    const lampShape = new CylinderGeometry(0.11, 0.11, 0.09, 32);
    lampShape.rotateX(Math.PI / 2);
    const lamps = [0, 1, 2].map((n) =>
      put(lampShape, off, 1.46 + n * 0.36, 0.86, 0.04, python),
    );

    /* 3 · The same machine on Spark: three plugs, firing in turn. */
    const spark = group(0, 0, DEEP / 2, box);
    const well = face(
      print(8, 256, (c) => {
        const deep = c.createLinearGradient(0, 0, 0, 256);
        deep.addColorStop(0, "#020202");
        deep.addColorStop(1, "#24241f");
        c.fillStyle = deep;
        c.fillRect(0, 0, 8, 256);
      }),
    );
    put(new BoxGeometry(WIDE - 0.3, 0.34, 0.9), steel, 0, 1.2, 0.3, spark);
    const plugOf = plugMaker(hall);
    const flash = keep(
      new MeshBasicMaterial({
        map: keep(print(512, 512, drawBurst)),
        transparent: true,
        depthWrite: false,
      }),
    );
    const plugs = [-1.55, 0, 1.55].map((x) => {
      put(new PlaneGeometry(1.32, 1.72), well, x, 0.16, 0.012, spark);
      const frame = put(
        new RoundedBoxGeometry(1.46, 0.09, 0.12, 2, 0.03),
        steel,
        x,
        -0.73,
        0.03,
        spark,
      );
      const plug = plugOf(spark);
      plug.scale.setScalar(0.42);
      const burst = put(
        new PlaneGeometry(1.75, 1.75),
        flash,
        x,
        -0.12,
        0.78,
        spark,
      );
      burst.renderOrder = 4;
      return { plug, burst, x, frame };
    });
    const named = plated(
      2.7,
      0.52,
      (c) => {
        c.fillStyle = "#fff";
        c.fillRect(0, 0, 594, 115);
        drawLogo(c, labels.spark.logo, 66, 58, 92);
        c.fillStyle = INK;
        fit(c, labels.spark.title.toUpperCase(), 92, 440, HERO);
        c.textBaseline = "middle";
        c.fillText(labels.spark.title.toUpperCase(), 128, 64);
      },
      { y: -1.16, z: 0.06, parent: spark },
    );
    named.renderOrder = 1;

    /* 4 · Built elsewhere: it comes in a container. */
    const outside = group();
    const white = keep(
      new MeshPhysicalMaterial({
        color: "#e9e6df",
        roughness: 0.42,
        clearcoat: 0.4,
      }),
    );
    const crate = containerMaker(hall, { w: WIDE + 0.4, h: 3.2, d: 2.8 })(
      white,
      BOX,
      FLOOR,
      0,
      outside,
    );
    hall.pool(WIDE + 2.2, 4.4, outside).position.x = BOX;
    plated(
      4.7,
      2.3,
      (c) => {
        c.fillStyle = "#fff";
        c.fillRect(0, 0, 1034, 506);
        c.fillStyle = INK;
        c.fillRect(0, 0, 1034, 122);
        c.fillStyle = "#fff";
        fit(c, labels.pipeline.toUpperCase(), 104, 940, HERO);
        c.fillText(labels.pipeline.toUpperCase(), 40, 98);
        labels.pipelines.forEach(({ name, logo }, n) => {
          const x = 40 + (n % 2) * 500;
          const y = 236 + Math.floor(n / 2) * 176;
          c.fillStyle = INK;
          if (logo) drawLogo(c, logo, x + 56, y, 108);
          fit(c, name.toUpperCase(), 118, logo ? 320 : 430, HERO);
          c.fillText(name.toUpperCase(), logo ? x + 136 : x, y + 42);
        });
      },
      { y: 1.62, z: 1.46, parent: crate },
    );

    const stages: readonly (Group | null)[] = [live, works, works, outside];
    return {
      long: 3.6,
      paint(t, state, was) {
        const next = stages[state];
        const last = was < 0 ? null : stages[was];
        const same = next === last;
        // The old one leaves over the top, the new one rolls in.
        for (const one of [live, works, outside]) {
          const comes = one === next;
          const goes = one === last && !same;
          const up = goes ? ramp(t, 0, 0.55) ** 2 : 0;
          one.visible = comes || (goes && up < 1);
          one.position.y = up * 8;
          one.position.x =
            comes && !same && was >= 0 ? -13 * (1 - ramp(t, 0.25, 0.95)) : 0;
        }

        /* The plugs go in when the Python makes room, and the other way. */
        const onSpark = state === 2;
        const drop = onSpark ? (same ? 0.15 : 0.95) : 0;
        python.visible = next === works && (!onSpark || (same && t < 0.2));
        spark.visible = onSpark;
        plugs.forEach(({ plug, x }, n) => {
          const at = fall(
            Math.max(0, Math.min(1, (t - drop - n * 0.13) / 0.5)),
          );
          plug.position.set(x, 1.24 + (1 - at) * 5, 0.5);
        });
        const firing = onSpark && t > drop + 0.95;
        const beat = (t - drop) * 3.1;
        plugs.forEach(({ burst }, n) => {
          const mine = Math.floor(beat) % 3 === n;
          const strong = 1 - (beat % 1);
          // At rest one of them is seen firing.
          burst.visible = firing && mine && strong > 0.18;
          burst.scale.setScalar(0.62 + strong * 0.5);
          burst.rotation.z = Math.floor(beat) * 1.3;
        });

        const running = state === 1 ? t - 0.7 : 0;
        const lineAt =
          state === 1 ? Math.max(0, Math.floor(running / 0.32)) : 0;
        page.material = pages[Math.min(5, lineAt)] ?? page.material;
        wheel.rotation.z = -t * 2.4;
        lamps.forEach((lamp, n) => {
          lamp.material = running > 0.4 + n * 0.5 ? glow : off;
        });

        /* The tin: out with the last one, then the way this one is filled. */
        const leave = was >= 0 ? ramp(t, 0, 0.5) ** 2 : 1;
        const isLeaving = leave < 1;
        const out = state === 0 ? 0 : ramp(t, state === 3 ? 1.1 : 1.9, 2.8);
        const hidden = BOX + 0.6;
        const x = isLeaving
          ? TIN + leave * 7
          : state === 0
            ? TIN
            : hidden + (TIN - hidden) * out;
        tin.position.x = cage.position.x = x;
        const steady = t > 90 && t < 99.001;
        // The live one fills while somebody reads, and empties again.
        const read = steady ? 1.7 : (t - 1.1) % 3.6;
        const cycles = steady || t > 1.1;
        const full = !cycles
          ? 0
          : ramp(read, 0.75, 1.35) - ramp(read, 2.7, 3.2);
        grower.grow(isLeaving ? (was === 0 ? 0 : 1) : state === 0 ? full : 1);
        tin.visible = isLeaving ? was !== 0 : state === 0 ? full > 0 : out > 0;
        if (state !== 0 && !isLeaving) cage.visible = false;
        if (isLeaving && was !== 0) cage.visible = false;

        // From outside it comes bare, and is labelled here.
        const put4 = state === 3 && !isLeaving;
        const wear = put4
          ? fall(Math.max(0, Math.min(1, (t - 2.75) / 0.6)))
          : 1;
        sleeve.visible = !put4 || t > 2.7;
        sleeve.position.y = (1 - wear) * 3.4;
        grower.seal(isLeaving || state !== 3 || t > 3.3);

        wires.forEach(({ pulse, lit }, n) => {
          const count = pulse.index?.count ?? 0;
          const run = cycles && state === 0 ? read - n * 0.07 : -1;
          const head = ramp(run, 0, 0.8);
          const tail = ramp(run, 2.3, 3);
          const step = 72;
          const from = Math.floor((count * tail) / step) * step;
          const to = Math.floor((count * head) / step) * step;
          lit.visible = to > from;
          pulse.setDrawRange(from, Math.max(0, to - from));
        });

        const shown = was < 0 || t > 0.45 ? state : was;
        signFace.material = signs[shown] ?? signFace.material;
        const flip = was < 0 ? 0 : 1 - Math.abs(ramp(t, 0.1, 0.8) * 2 - 1);
        board.position.y = 2.42 + flip * 2.4;

        const view = (step: number) => {
          const [high = 5.05, wide = 11] = VIEWS[step] ?? [];
          return Math.max(high, wide / hall.camera.aspect);
        };
        const from = view(was < 0 ? state : was);
        const tall = from + (view(state) - from) * ramp(t, 0.1, 0.9);
        const hit = t - drop - 0.28;
        const jolt =
          onSpark && hit > 0 && hit < 0.4
            ? Math.sin(hit * 75) * Math.exp(-hit * 11) * 0.05
            : 0;
        hall.aim(-0.55, FLOOR - 0.6, tall, jolt);
      },
    };

    function drawBurst(c: CanvasRenderingContext2D) {
      const star = (out: number, inn: number, ink: string) => {
        const reach = [1, 0.62, 0.86, 0.7, 1.05, 0.64, 0.92, 0.72, 1, 0.6];
        c.beginPath();
        reach.forEach((far, i) => {
          const angle = (i / reach.length) * Math.PI * 2;
          const between = angle + Math.PI / reach.length;
          c.lineTo(
            256 + Math.cos(angle) * out * far,
            256 + Math.sin(angle) * out * far,
          );
          c.lineTo(
            256 + Math.cos(between) * inn,
            256 + Math.sin(between) * inn,
          );
        });
        c.closePath();
        c.fillStyle = ink;
        c.fill();
      };
      star(240, 78, ACCENT);
      star(126, 46, "#fff");
    }

    /** A spark plug, from its cap to the hook under it. */
    function plugMaker({ steel: metal, dull: dark }: Hall) {
      const white2 = keep(
        new MeshPhysicalMaterial({
          color: "#f3efe6",
          roughness: 0.18,
          clearcoat: 1,
          clearcoatRoughness: 0.06,
        }),
      );
      const turned = (points: readonly (readonly [number, number])[]) =>
        new LatheGeometry(
          points.map(([r, y]) => new Vector2(r, y)),
          72,
        );
      const ribs: [number, number][] = [
        [0.2, 4],
        [0.42, 3.94],
      ];
      for (let n = 0; n < 5; n += 1) {
        const y = 3.8 - n * 0.3;
        ribs.push([0.5, y], [0.5, y - 0.12], [0.42, y - 0.18]);
      }
      ribs.push(
        [0.5, 2.24],
        [0.56, 2.1],
        [0.56, 0.9],
        [0.66, 0.78],
        [0.66, 0.5],
      );
      const thread: [number, number][] = [];
      for (let y = -0.8; y > -2.55; y -= 0.16)
        thread.push(
          [0.66, y],
          [0.76, y - 0.05],
          [0.76, y - 0.09],
          [0.66, y - 0.14],
        );
      thread.push([0.6, -2.7], [0.48, -2.7], [0.46, -2.5], [0, -2.5]);
      const nut = new Shape();
      for (let n = 0; n < 6; n += 1)
        nut[n ? "lineTo" : "moveTo"](
          Math.cos((n * Math.PI) / 3) * 1.06,
          Math.sin((n * Math.PI) / 3) * 1.06,
        );
      const hex = new ExtrudeGeometry(nut, {
        depth: 0.8,
        bevelEnabled: true,
        bevelSize: 0.06,
        bevelThickness: 0.08,
        bevelSegments: 4,
      });
      const hook = new CurvePath<Vector3>();
      hook.add(
        new LineCurve3(new Vector3(0.56, -2.65, 0), new Vector3(0.56, -3.3, 0)),
      );
      hook.add(
        new QuadraticBezierCurve3(
          new Vector3(0.56, -3.3, 0),
          new Vector3(0.56, -3.66, 0),
          new Vector3(0.2, -3.66, 0),
        ),
      );
      hook.add(
        new LineCurve3(
          new Vector3(0.2, -3.66, 0),
          new Vector3(-0.16, -3.66, 0),
        ),
      );
      const bar = new Shape();
      bar.moveTo(-0.07, -0.17);
      bar.lineTo(0.07, -0.17);
      bar.lineTo(0.07, 0.17);
      bar.lineTo(-0.07, 0.17);
      bar.closePath();
      const shapes = {
        cap: turned([
          [0, 5.1],
          [0.26, 5.1],
          [0.34, 5.02],
          [0.34, 4.72],
          [0.24, 4.62],
          [0.24, 4.5],
          [0.34, 4.42],
          [0.34, 4.18],
          [0.2, 4.1],
          [0.2, 3.9],
        ]),
        ribs: turned(ribs),
        band: new CylinderGeometry(0.57, 0.57, 0.75, 72, 1, true),
        thread: turned(thread),
        tip: turned([
          [0.3, -2.45],
          [0.27, -2.85],
          [0.18, -2.95],
          [0, -2.95],
        ]),
        point: turned([
          [0.12, -2.9],
          [0.12, -3.12],
          [0, -3.12],
        ]),
        hook: new ExtrudeGeometry(bar, {
          steps: 40,
          bevelEnabled: false,
          extrudePath: hook,
        }),
      };
      return (parent: Group) => {
        const all = group(0, 0, 0, parent);
        put(shapes.cap, metal, 0, 0, 0, all);
        put(shapes.ribs, white2, 0, 0, 0, all);
        put(shapes.band, glow, 0, 1.58, 0, all);
        const turn = put(hex, metal, 0, -0.36, 0, all);
        turn.rotation.set(-Math.PI / 2, 0, 0.32);
        put(shapes.thread, metal, 0, 0, 0, all);
        put(shapes.tip, white2, 0, 0, 0, all);
        put(shapes.point, dark, 0, 0, 0, all);
        put(shapes.hook, metal, 0, 0, 0, all);
        return all;
      };
    }
  });
}

import {
  BoxGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  LatheGeometry,
  MeshBasicMaterial,
  Plane,
  PlaneGeometry,
  RepeatWrapping,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type MeshStandardMaterial,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import {
  fall,
  FLOOR,
  HERO,
  print,
  ramp,
} from "@site/src/components/poster/factory";
import { screen } from "@site/src/components/poster/line-scene";
import {
  createMachine,
  type MachineOptions,
} from "@site/src/components/poster/machine";
import {
  ACCENT,
  fit,
  INK,
  LABEL_BOTTOM,
  LABEL_TOP,
  printLabel,
  printSeal,
  printShade,
  profile,
  RADIUS,
  TALL,
  type TinSide,
} from "@site/src/components/poster/tin-scene";

/**
 * How a Data Product is made: first a frame of light, the wish; then two
 * tables slide in and steel grows up inside it; the bell seals it; and the
 * tools plug in.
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
}

/** How high and how wide the picture has to be at each step. */
const VIEWS = [
  [4.2, 3.8],
  [4.4, 8],
  [4.2, 3.8],
  [6.1, 8.1],
];

export function createMaking(
  canvas: HTMLCanvasElement,
  labels: MakingLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, enamel, glow, put, face, group, keep } = hall;
    hall.renderer.localClippingEnabled = true;
    hall.belt(-24, 24);
    const rail = FLOOR + 5.27;
    put(new BoxGeometry(48, 0.34, 0.5), plate, 0, rail, 1.2);
    put(new BoxGeometry(48, 0.05, 0.05), glow, 0, rail - 0.2, 1.46);

    /* The wish: a tin made of light. */
    const cage = group();
    const below = new Plane(new Vector3(0, 1, 0), 0);
    const above = new Plane(new Vector3(0, -1, 0), 0);
    const line = keep(
      new MeshBasicMaterial({ color: ACCENT, clippingPlanes: [below] }),
    );
    const hoop = new TorusGeometry(RADIUS, 0.028, 10, 72);
    hoop.rotateX(Math.PI / 2);
    for (const y of [-1.32, -0.96, -0.02, 0.92, 1.32])
      put(hoop, line, 0, y, 0, cage);
    const rod = new CylinderGeometry(0.02, 0.02, TALL - 0.06, 8);
    for (let n = 0; n < 14; n += 1) {
      const angle = (n / 14) * Math.PI * 2;
      put(rod, line, Math.cos(angle), 0, Math.sin(angle), cage);
    }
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

    /* The tin: the same steel, cut off at the height it has grown to. */
    const grown = keep((steel as MeshStandardMaterial).clone());
    grown.clippingPlanes = [above];
    const tin = group();
    put(new LatheGeometry(profile(), 80), grown, 0, 0, 0, tin);
    const height = LABEL_TOP - LABEL_BOTTOM;
    const mid = (LABEL_TOP + LABEL_BOTTOM) / 2;
    const around = new CylinderGeometry(1.006, 1.006, height, 80, 1, true);
    const [before, after] = labels.sides.map((side, n) => {
      const texture = keep(print(8, 8, () => undefined));
      texture.image = printLabel(
        {
          name: labels.name,
          seal: "",
          type: 118,
          band: n ? undefined : "#fff",
          sides: [side],
          room: n === 1,
        },
        0.7,
      );
      texture.wrapS = RepeatWrapping;
      texture.repeat.x = 4;
      texture.needsUpdate = true;
      return keep(
        new MeshBasicMaterial({ map: texture, clippingPlanes: [above] }),
      );
    });
    if (!before || !after) throw new Error("two labels are needed");
    const paper = put<MeshBasicMaterial>(around, before, 0, mid, 0, tin);
    paper.rotation.y = -Math.PI / 4;
    const dusk = put(
      new CylinderGeometry(
        1.01,
        1.01,
        height,
        64,
        1,
        true,
        -Math.PI / 2,
        Math.PI,
      ),
      keep(
        new MeshBasicMaterial({
          map: keep(print(512, 1, (c) => c.drawImage(printShade(), 0, 0))),
          transparent: true,
          depthWrite: false,
          clippingPlanes: [above],
        }),
      ),
      0,
      mid,
      0,
      tin,
    );
    dusk.renderOrder = 2;
    const size = 0.68;
    const badge = put(
      new CylinderGeometry(
        1.018,
        1.018,
        size,
        24,
        1,
        true,
        0.18 - size / 2,
        size,
      ),
      face(
        print(512, 512, (c) => c.drawImage(printSeal(labels.seal), 0, 0)),
        true,
      ),
      0,
      -0.6,
      0,
      tin,
    );
    badge.renderOrder = 3;
    hall.pool(3.2, 2.9);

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

    const bottom = -TALL / 2 - 0.05;
    return {
      long: 2.6,
      paint(t, state, was) {
        // Backwards nothing is taken apart: it stands as it was then.
        const time = state > was ? t : 99;
        const grow = state === 0 ? 0 : state === 1 ? ramp(time, 0.75, 1.9) : 1;
        const level = bottom + grow * (TALL + 0.1);
        below.constant = -level;
        above.constant = level;
        cage.visible = grow < 1;
        const drawn = state === 0 ? ramp(time, 0.1, 1) : 1;
        if (state === 0) above.constant = bottom - 1;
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
        paper.material = sealed ? after : before;
        badge.visible = sealed;

        const come =
          state === 3 ? fall(Math.max(0, Math.min(1, time / 0.6))) : 0;
        tools.visible = state === 3;
        tools.position.y = (1 - come) * 4;
        const plug = state === 3 ? ramp(time, 0.6, 1.2) : 0;
        for (const cable of cables)
          cable.setDrawRange(
            0,
            Math.floor(((cable.index?.count ?? 0) * plug) / 72) * 72,
          );
        views.forEach(({ mesh, dark, lit }, n) => {
          mesh.material = state === 3 && time > 1.2 + n * 0.16 ? lit : dark;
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

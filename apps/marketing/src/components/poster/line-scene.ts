import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  LatheGeometry,
  MeshBasicMaterial,
  Plane,
  PlaneGeometry,
  Points,
  PointsMaterial,
  RepeatWrapping,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type Group,
  type Mesh,
} from "three";

import {
  FLOOR,
  glide,
  HERO,
  openFactory,
  print,
  ramp,
  sign,
  type Playable,
} from "@site/src/components/poster/factory";
import { drawLogo } from "@site/src/components/poster/props";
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
 * The production line. Tins ride a belt past five stations, one table on each
 * tin, and all of them are worked on at once: a ring of light reads one while
 * a roller labels the next and a bell seals the one after. The camera stays
 * with one tin; after the last station it runs back to meet the next.
 *
 * Everything follows from three numbers: how far the belt has come, where the
 * camera is, and how long the belt has been standing.
 */

export interface LineTable {
  name: string;
  source: string;
  /** Its connector, for the logo. */
  type: string;
  /** Its label as it leaves station 0, 1, 2 and 3. */
  labels: readonly TinSide[];
}

export interface LineLabels {
  /** The camera follows these, one after the other. */
  tables: readonly LineTable[];
  /** And these ride in between. */
  others: readonly LineTable[];
  machines: readonly string[];
  seal: string;
  screens: { bi: string; sql: string; ai: string };
  question: string;
  /** The logo of a connector, in black. */
  logos: Readonly<Record<string, HTMLImageElement>>;
}

export interface Line extends Playable {
  /** Follow the tin of `lap` to a station, 0 to 4. */
  go(lap: number, station: number): void;
}

const STEP = 6.7;
/** Seconds a station works once the belt stands. */
const WORK = 1.4;
/** How much of the picture is left when the camera has moved in to read. */
const CLOSE = [1, 0.46, 0.46, 0.5, 1];
const BOTTOM = FLOOR - 0.66;
const HIGH = 6.1;
/** The rail everything hangs from: it closes the picture at the top. */
const RAIL = BOTTOM + HIGH - 0.17;

/** What the three tools show: a chart, a result, an answer. */
export function screen(
  kind: "bi" | "sql" | "ai",
  title: string,
  question: string,
  lit: boolean,
) {
  return print(640, 460, (c) => {
    c.fillStyle = lit && kind === "bi" ? "#fff" : INK;
    c.fillRect(0, 0, 640, 460);
    c.fillStyle = lit ? (kind === "bi" ? INK : "#fff") : "#6d6d68";
    fit(c, title.toUpperCase(), 104, 560, HERO);
    c.fillText(title.toUpperCase(), 40, 122);
    if (!lit) return;
    if (kind === "bi") {
      [190, 120, 235, 90, 160].forEach((high, n) => {
        c.fillStyle = n === 2 ? ACCENT : INK;
        c.fillRect(40 + n * 114, 420 - high, 92, high);
      });
    } else if (kind === "sql") {
      c.font = "600 42px ui-monospace, Menlo, monospace";
      c.fillStyle = ACCENT;
      c.fillText("SELECT *", 40, 208);
      c.fillText("FROM products", 40, 262);
      c.fillStyle = "#fff";
      for (let n = 0; n < 3; n += 1) {
        c.fillRect(40, 302 + n * 44, 250 - n * 40, 22);
        c.fillRect(400, 302 + n * 44, 190 - n * 30, 22);
      }
    } else {
      c.fillStyle = "#fff";
      c.fillRect(150, 160, 450, 96);
      c.fillStyle = INK;
      fit(c, question, 62, 400, HERO);
      c.fillText(question, 176, 228);
      c.fillStyle = ACCENT;
      c.fillRect(40, 290, 420, 128);
      c.fillStyle = INK;
      c.fillRect(70, 320, 330, 20);
      c.fillRect(70, 358, 240, 20);
    }
  });
}

/** Throws when WebGL is not there: the caller keeps the words. */
export async function createLine(
  canvas: HTMLCanvasElement,
  labels: LineLabels,
  options: { still: boolean; lap: number; station: number },
): Promise<Line> {
  const hall = await openFactory(canvas);
  const { steel, plate, enamel, glow, off, put, face, group, keep } = hall;
  hall.renderer.localClippingEnabled = true;

  const first = -STEP * 2.6;
  const end = STEP * 6.6;
  const belt = hall.belt(first, end);
  const middle = (first + end) / 2;

  /* Nothing behind: only the rail everything hangs from. */
  put(new BoxGeometry(end - first, 0.34, 0.5), plate, middle, RAIL, 1.2);
  put(new BoxGeometry(end - first, 0.05, 0.05), glow, middle, RAIL - 0.2, 1.46);

  /* ── Station 0: the source ─────────────────────────────────── */

  const source = group(-3, 0, -2.2);
  const drum = new CylinderGeometry(1.3, 1.3, 0.86, 72);
  const gap = new CylinderGeometry(1.18, 1.18, 0.14, 72);
  const led = new CylinderGeometry(0.055, 0.055, 0.05, 16);
  led.rotateX(Math.PI / 2);
  const leds: Mesh[] = [];
  for (let n = 0; n < 3; n += 1) {
    const y = FLOOR + 0.55 + n;
    put(drum, steel, 0, y, 0, source);
    put(gap, enamel, 0, y + 0.5, 0, source);
    for (let l = 0; l < 3; l += 1)
      leds.push(
        put(led, off, 0.6 + l * 0.17, y, 1.13 - l * 0.13, source) as Mesh,
      );
  }
  put(
    new CylinderGeometry(1.3, 1.3, 0.1, 72),
    steel,
    0,
    FLOOR + 3.12,
    0,
    source,
  );
  const all = [...labels.tables, ...labels.others];
  const names = all.map((table) =>
    face(
      print(720, 760, (c) => {
        c.fillStyle = "#fff";
        c.fillRect(0, 0, 720, 760);
        const logo = labels.logos[table.type];
        if (logo) drawLogo(c, logo, 360, 300, 430);
        c.fillStyle = INK;
        c.textAlign = "center";
        fit(c, table.source.toUpperCase(), 170, 620, HERO);
        c.fillText(table.source.toUpperCase(), 360, 694);
      }),
    ),
  );
  // A plate with its logo, screwed to the front.
  put(new BoxGeometry(2.16, 2.27, 0.1), steel, 0, FLOOR + 1.58, 1.36, source);
  const board = put(
    new PlaneGeometry(2.02, 2.13),
    names[0] ?? off,
    0,
    FLOOR + 1.58,
    1.42,
    source,
  );

  /* ── The signs of stations 1 to 3 ──────────────────────────── */

  const boards = labels.machines.map((name, n) => {
    const x = STEP * (n + 1);
    // In front of everything that moves up and down behind it.
    put(new BoxGeometry(2.7, 0.8, 0.14), steel, x, RAIL - 0.3, 1.56);
    const at = face(sign(name, ACCENT, INK));
    const rest = face(sign(name, "#d6d4ce", INK));
    return {
      at,
      rest,
      mesh: put(new PlaneGeometry(2.56, 0.66), rest, x, RAIL - 0.3, 1.64),
    };
  });

  /* Station 1: a ring of light reads the tin from top to bottom. */
  const scanX = STEP;
  const ring = group(scanX, 0, 0);
  const hoop = new TorusGeometry(1.36, 0.075, 16, 96);
  hoop.rotateX(Math.PI / 2);
  put(hoop, steel, 0, 0.09, 0, ring);
  const laser = new TorusGeometry(1.24, 0.05, 12, 96);
  laser.rotateX(Math.PI / 2);
  const beam = put(laser, off, 0, 0, 0, ring);
  const haze = keep(
    new MeshBasicMaterial({
      map: keep(
        print(8, 128, (c) => {
          const fade = c.createLinearGradient(0, 0, 0, 128);
          fade.addColorStop(0, "rgb(183 255 0 / 0)");
          fade.addColorStop(1, "rgb(183 255 0 / 0.75)");
          c.fillStyle = fade;
          c.fillRect(0, 0, 8, 128);
        }),
      ),
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  const trail = put(
    new CylinderGeometry(1.05, 1.05, 0.7, 64, 1, true),
    haze,
    0,
    0.35,
    0,
    ring,
  );
  for (const side of [-1, 1])
    put(
      new BoxGeometry(0.62, 0.14, 0.14),
      plate,
      side * 1.62,
      0.09,
      -0.6,
      ring,
    );

  /* Station 2: a roller presses against the spinning tin. */
  const press = group(STEP * 2, 0, 0);
  const roll = keep(
    print(256, 64, (c) => {
      c.fillStyle = "#efefec";
      c.fillRect(0, 0, 256, 64);
      c.fillStyle = INK;
      for (let n = 0; n < 4; n += 1) c.fillRect(n * 64, 0, 26, 64);
    }),
  );
  roll.wrapS = RepeatWrapping;
  const drumRoll = put(
    new CylinderGeometry(0.36, 0.36, 1.9, 40),
    keep(new MeshBasicMaterial({ map: roll })),
    0,
    0,
    0.35,
    press,
  );
  put(new CylinderGeometry(0.42, 0.42, 0.16, 40), steel, 0, 1.03, 0.35, press);
  put(new CylinderGeometry(0.42, 0.42, 0.16, 40), steel, 0, -1.03, 0.35, press);
  put(new CylinderGeometry(0.1, 0.1, 4.2, 20), steel, 0, 2.2, 0.35, press);
  const plateau = put(
    new CylinderGeometry(1.25, 1.3, 0.07, 64),
    steel,
    STEP * 2,
    FLOOR + 0.02,
    0,
  );
  plateau.scale.y = 0.4;

  /* Station 3: a bell comes down over the tin, and lifts off a product. */
  const bell = group(STEP * 3, 0, 0);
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
  const sparks = 46;
  const flying = new BufferGeometry();
  flying.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(sparks * 3), 3),
  );
  const burst = new Points(
    flying,
    keep(new PointsMaterial({ color: ACCENT, size: 0.11, transparent: true })),
  );
  burst.frustumCulled = false;
  burst.visible = false;
  hall.scene.add(burst);

  /* Station 4: three tools, dark until their cable is in. */
  const out = STEP * 4;
  const cables: TubeGeometry[] = [];
  const views = (["bi", "sql", "ai"] as const).map((kind, n) => {
    const side = n - 1;
    const stand = group(out + side * 2.62, 2.8, -0.9 + Math.abs(side) * 0.35);
    stand.rotation.y = -side * 0.16;
    put(new BoxGeometry(2.4, 1.74, 0.16), steel, 0, 0, 0, stand);
    put(new CylinderGeometry(0.06, 0.06, 1.6, 12), steel, 0, 1.4, 0, stand);
    const dark = face(
      screen(kind, labels.screens[kind], labels.question, false),
    );
    const lit = face(screen(kind, labels.screens[kind], labels.question, true));
    const cable = new TubeGeometry(
      new CatmullRomCurve3([
        new Vector3(out + side * 2.5, 1.9, -0.7),
        new Vector3(out + side * 2.35, 1.5, -0.25),
        new Vector3(out + side * 0.8, 1.68 - Math.abs(side) * 0.08, 0.05),
        new Vector3(out + side * 0.5, TALL / 2 - 0.05, 0.1),
      ]),
      48,
      0.075,
      12,
    );
    cables.push(cable);
    put(cable, glow);
    return {
      dark,
      lit,
      mesh: put(new PlaneGeometry(2.22, 1.56), dark, 0, 0, 0.085, stand),
    };
  });

  /* ── The tins ──────────────────────────────────────────────── */

  const body = new LatheGeometry(profile(), 80);
  const height = LABEL_TOP - LABEL_BOTTOM;
  const around = new CylinderGeometry(1.006, 1.006, height, 80, 1, true);
  const over = new CylinderGeometry(
    1.01,
    1.01,
    height,
    64,
    1,
    true,
    -Math.PI / 2,
    Math.PI,
  );
  const papers = all.map((table) =>
    table.labels.map((label, stage) => {
      const texture = keep(print(8, 8, () => undefined));
      texture.image = printLabel(
        {
          name: table.name,
          seal: "",
          type: 118,
          band: stage < 3 ? "#fff" : undefined,
          sides: [label],
          room: stage === 3,
        },
        0.62,
      );
      texture.wrapS = RepeatWrapping;
      texture.repeat.x = 4;
      texture.needsUpdate = true;
      return keep(new MeshBasicMaterial({ map: texture }));
    }),
  );
  const dusk = keep(
    new MeshBasicMaterial({
      map: keep(print(512, 1, (c) => c.drawImage(printShade(), 0, 0))),
      transparent: true,
      depthWrite: false,
    }),
  );
  const size = 0.68;
  const stamp = new CylinderGeometry(
    1.018,
    1.018,
    size,
    24,
    1,
    true,
    0.18 - size / 2,
    size,
  );
  const sealed = face(
    print(512, 512, (c) => c.drawImage(printSeal(labels.seal), 0, 0)),
    true,
  );
  // Above the light the tin has been read, below it not yet.
  const above = new Plane(new Vector3(0, 1, 0), 0);
  const below = new Plane(new Vector3(0, -1, 0), 0);
  const read = keep(new MeshBasicMaterial({ clippingPlanes: [above] }));
  const unread = keep(new MeshBasicMaterial({ clippingPlanes: [below] }));

  const tins = Array.from({ length: 9 }, () => {
    const tin: Group = group();
    put(body, steel, 0, 0, 0, tin);
    const spin = group(0, 0, 0, tin);
    const mid = (LABEL_TOP + LABEL_BOTTOM) / 2;
    const paper = put<MeshBasicMaterial>(around, read, 0, mid, 0, spin);
    const under = put<MeshBasicMaterial>(around, unread, 0, mid, 0, spin);
    // The middle of a side faces us.
    paper.rotation.y = under.rotation.y = -Math.PI / 4;
    const badge = put(stamp, sealed, 0, -0.6, 0, spin);
    badge.renderOrder = 3;
    put(over, dusk, 0, mid, 0, tin).renderOrder = 2;
    hall.pool(3.2, 2.9, tin);
    return { tin, spin, paper, under, badge };
  });

  const mod = (a: number, b: number) => ((a % b) + b) % b;
  /** Which table rides on tin `n`. Every fourth is one we follow. */
  function tableOf(n: number) {
    if (mod(n, 4) === 0) return mod(n / 4, labels.tables.length);
    return labels.tables.length + ((mod(n, 4) - 1) % labels.others.length);
  }

  /* ── Movement ──────────────────────────────────────────────── */

  let far = options.lap * 4 + options.station;
  let look = options.station;
  let trip: {
    far: [number, number];
    look: [number, number];
    at: number;
    long: number;
  } | null = null;
  /** Seconds since the belt stopped; all done when it is past WORK. */
  let since = WORK + 1;
  let rock = 0;
  /** How close the camera is: 1 shows the hall, less than that the label. */
  let lens = CLOSE[options.station] ?? 1;

  function paint() {
    const work = since / WORK;
    belt.move(far * STEP);

    const ringAt = trip ? 0 : ramp(work, 0.05, 0.75);
    const scanning = !trip && work > 0.02 && work < 0.8;
    const ringY = 1.5 - ringAt * 2.72;
    ring.position.y =
      work > 0.8 && !trip ? ringY + ramp(work, 0.85, 1.25) * 2.72 : ringY;
    beam.material = scanning ? glow : off;
    trail.visible = scanning;
    above.constant = -ringY;
    below.constant = ringY;

    const touch = trip ? 0 : ramp(work, 0, 0.16) - ramp(work, 0.84, 1);
    press.position.x = STEP * 2 + 2.1 - touch * 0.73;
    const turned = trip ? 0 : ramp(work, 0.08, 0.92);
    drumRoll.rotation.y = -turned * Math.PI * 11;

    const down = trip ? 0 : ramp(work, 0, 0.3) ** 2 - ramp(work, 0.5, 0.9);
    bell.position.y = 3.02 - down * 2.95;

    const plug = trip ? 0 : ramp(work, 0.1, 0.6);
    const count = (cables[0]?.index?.count ?? 0) * plug;
    for (const cable of cables)
      cable.setDrawRange(0, Math.floor(count / 72) * 72);
    views.forEach(({ mesh, dark, lit }, n) => {
      mesh.material = !trip && work > 0.6 + n * 0.12 ? lit : dark;
    });

    const near = Math.round(far);
    board.material = names[tableOf(near)] ?? board.material;
    leds.forEach((mesh, n) => {
      mesh.material =
        mod(n * 7 + Math.floor(trip ? far * 9 : work * 5), 5) === 0
          ? glow
          : off;
    });
    boards.forEach(({ mesh, at, rest }, n) => {
      mesh.material = Math.abs(look - (n + 1)) < 0.5 ? at : rest;
    });

    const from = Math.floor(far) - 6;
    tins.forEach((parts, slot) => {
      // The tin of this slot that is on the belt now.
      const n = from + mod(slot - from, tins.length);
      const station = far - n;
      const { tin, spin, paper, under, badge } = parts;
      tin.visible = station > -2.2 && station < 6.4;
      if (!tin.visible) return;
      tin.position.x = station * STEP;
      const swing = trip
        ? rock
        : rock * Math.exp(-since * 5) * Math.cos(since * 22);
      tin.rotation.z = swing;
      tin.position.y = Math.abs(Math.sin(swing)) * RADIUS;
      const here = Math.round(station);
      const stands = !trip;
      let stage = Math.floor(station + 0.001);
      let before = stage;
      spin.rotation.y = 0;
      if (stands && here === 1 && work < 0.8) before = 0;
      if (stands && here === 2) {
        spin.rotation.y = turned * Math.PI * 4;
        if (work < 0.5) stage = before = 1;
      }
      if (stands && here === 3 && work < 0.4) stage = before = 2;
      stage = Math.max(0, Math.min(3, stage));
      before = Math.max(0, Math.min(3, before));
      const set = papers[tableOf(n)];
      const now = set?.[stage];
      const old = set?.[before];
      if (!now || !old) return;
      under.visible = before !== stage;
      if (under.visible) {
        read.map = now.map;
        unread.map = old.map;
        paper.material = read;
      } else paper.material = now;
      badge.visible = stage === 3;
    });

    const flown = since - WORK * 0.3;
    burst.visible = !trip && flown > 0 && flown < 0.55;
    if (burst.visible) {
      const spot = flying.getAttribute("position");
      for (let n = 0; n < sparks; n += 1) {
        const angle = n * 2.399;
        const speed = 2.6 + (n % 7) * 0.55;
        spot.setXYZ(
          n,
          STEP * 3 + Math.cos(angle) * (1.3 + speed * flown),
          FLOOR + 0.1 + (2 + (n % 5) * 0.8) * flown - 7 * flown * flown,
          Math.sin(angle) * (1.3 + speed * flown * 0.6),
        );
      }
      spot.needsUpdate = true;
      burst.material.opacity = 1 - flown / 0.55;
    }

    const hit = since - WORK * 0.3;
    const jolt =
      !trip && hit > 0 && hit < 0.4 && Math.abs(look - 3) < 1.2
        ? Math.sin(hit * 75) * Math.exp(-hit * 11) * 0.07
        : 0;
    const wide = Math.max(HIGH, 8.1 / hall.camera.aspect);
    // Close by, the label sits in the middle of the picture.
    const near01 = (1 - lens) / 0.4;
    const middleOf = BOTTOM + wide / 2;
    const label = (LABEL_TOP + LABEL_BOTTOM) / 2 + 0.12;
    const tall = wide * lens;
    // At the source the drums stand to the left of the tin.
    hall.aim(
      look * STEP - Math.max(0, 1 - look) * 1.45,
      middleOf + (label - middleOf) * Math.min(1, near01) - tall / 2,
      tall,
      jolt * lens,
    );
  }

  function step(now: number, passed: number) {
    // Back while the belt runs, in as soon as it slows down.
    const rides = trip && now - trip.at < trip.long * 0.62;
    const goal = rides ? 1 : (CLOSE[Math.round(trip?.look[1] ?? look)] ?? 1);
    lens += (goal - lens) * (1 - Math.exp(-passed * (rides ? 9 : 6.5)));
    if (trip) {
      const t = Math.min(1, (now - trip.at) / trip.long);
      const eased = glide(t);
      const was = far;
      far = trip.far[0] + (trip.far[1] - trip.far[0]) * eased;
      look = trip.look[0] + (trip.look[1] - trip.look[0]) * eased;
      const push = (far - was) / passed;
      rock +=
        (Math.max(-0.07, Math.min(0.07, push * 0.035)) - rock) *
        Math.min(1, passed * 10);
      if (t >= 1) {
        // Backwards, or only the camera moved: nothing to work on again.
        const worked = trip.far[1] > trip.far[0];
        trip = null;
        since = worked ? 0 : WORK + 1;
      }
      return true;
    }
    since += passed;
    return since < WORK * 1.3 || Math.abs(goal - lens) > 0.002;
  }

  hall.open(paint, step);

  return {
    go(lap, station) {
      const to = lap * 4 + station;
      if (
        trip
          ? trip.far[1] === to && trip.look[1] === station
          : far === to && look === station
      )
        return;
      if (options.still || !hall.isRunning()) {
        trip = null;
        far = to;
        look = station;
        lens = CLOSE[station] ?? 1;
        since = WORK + 1;
        rock = 0;
        hall.draw();
        return;
      }
      const way = Math.max(Math.abs(to - far), Math.abs(station - look) * 0.6);
      trip = {
        far: [far, to],
        look: [look, station],
        at: performance.now(),
        long: Math.min(2300, 700 + 260 * way),
      };
      hall.wake();
    },
    run(on) {
      if (!on && trip) {
        far = trip.far[1];
        look = trip.look[1];
        trip = null;
        rock = 0;
      }
      if (!on) {
        since = WORK + 1;
        lens = CLOSE[Math.round(look)] ?? 1;
      }
      hall.run(on);
      if (!on) hall.draw();
    },
    dispose: hall.dispose,
  };
}

import {
  BoxGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  CylinderGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type Group,
  type Object3D,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import {
  fall,
  FLOOR,
  glide,
  HERO,
  lines,
  print,
  ramp,
  sign,
} from "@site/src/components/poster/factory";
import {
  createMachine,
  type Hall,
  type MachineOptions,
} from "@site/src/components/poster/machine";
import { ACCENT, fit, INK } from "@site/src/components/poster/tin-scene";

/**
 * The tube post. Something happens: a card falls into a steel capsule. A press
 * puts a green seal on it. Then it goes up the tube, to every station that
 * asked for it. One station is shut: its capsule comes back, waits under a
 * clock and tries again, until somebody opens.
 */

export interface PostLabels {
  /** What stands on the card: the event, and what it is about. */
  card: { title: string; subject: string };
  seal: string;
  /** Four places it goes to. The third one is shut for a while. */
  stations: readonly string[];
  shut: string;
  /** The waiting times on the clock, one after the other. */
  waits: readonly string[];
}

const RED = "#e5202a";
export const STATION_GAP = 3.15;
const STATION_Y = FLOOR + 5.62;
const TUBE = 0.4;
const CAPSULE = 1.28;
const DESK_Y = FLOOR + 0.72;
const HUB_Y = FLOOR + 2.76;
export const SHUT = 2;

const clamp = (t: number) => Math.max(0, Math.min(1, t));

/** A steel capsule with a window, and the card inside. It stands upright. */
export function capsuleMaker(hall: Hall) {
  const { steel, dull, rubber, put, group, keep } = hall;
  const cap = new CylinderGeometry(0.27, 0.27, 0.24, 40);
  const ring = new TorusGeometry(0.265, 0.035, 12, 40);
  ring.rotateX(Math.PI / 2);
  const glass = new CylinderGeometry(0.235, 0.235, 0.62, 40, 1, true);
  const pane = keep(
    new MeshStandardMaterial({
      color: "#ffffff",
      metalness: 0.2,
      roughness: 0.05,
      transparent: true,
      opacity: 0.22,
    }),
  );
  const paper = new CylinderGeometry(0.16, 0.16, 0.56, 24);
  const white = keep(new MeshBasicMaterial({ color: "#ffffff" }));
  const green = keep(new MeshBasicMaterial({ color: ACCENT }));
  const red = keep(new MeshBasicMaterial({ color: RED }));
  const band = new CylinderGeometry(0.245, 0.245, 0.15, 40);
  return (parent?: Object3D) => {
    const all = group(0, 0, 0, parent);
    all.scale.setScalar(CAPSULE);
    put(paper, white, 0, 0, 0, all);
    const seal = put(band, green, 0, 0, 0, all);
    put(glass, pane, 0, 0, 0, all).renderOrder = 3;
    for (const s of [-1, 1]) {
      put(cap, s > 0 ? steel : dull, 0, s * 0.42, 0, all);
      put(ring, rubber, 0, s * 0.31, 0, all);
    }
    return Object.assign(all, {
      seal,
      /** Green when it is really ours, red when somebody only says so. */
      paint(real: boolean) {
        seal.material = (real ? green : red) as typeof seal.material;
      },
    });
  };
}
export type Capsule = ReturnType<ReturnType<typeof capsuleMaker>>;

/** Where a capsule is in a tube, `t` from 0 to 1, and how it lies there. */
export function ride(capsule: Group, way: CatmullRomCurve3, t: number) {
  const at = clamp(t);
  way.getPointAt(at, capsule.position);
  const along = way.getTangentAt(at);
  capsule.rotation.z = Math.atan2(along.y, along.x) - Math.PI / 2;
}

/** A way along these points, with round corners. */
export function wayAlong(
  points: readonly (readonly [number, number])[],
  round = 0.62,
) {
  const at = points.map(([x, y]) => new Vector3(x, y, 0));
  const path: Vector3[] = [];
  at.forEach((point, n) => {
    const before = at[n - 1];
    const after = at[n + 1];
    if (!before || !after) return path.push(point);
    const reach = (other: Vector3) =>
      point.clone().lerp(other, Math.min(0.5, round / point.distanceTo(other)));
    const [from, to] = [reach(before), reach(after)];
    for (let k = 0; k <= 6; k += 1) {
      const t = k / 6;
      path.push(from.clone().lerp(point, t).lerp(point.clone().lerp(to, t), t));
    }
  });
  return new CatmullRomCurve3(path, false, "centripetal");
}

/** A glass tube on steel rings along a way. */
export function tubeMaker(hall: Hall) {
  const { steel, put, keep } = hall;
  const glass = keep(
    new MeshStandardMaterial({
      color: "#dfe5e2",
      metalness: 0.35,
      roughness: 0.06,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    }),
  );
  const ring = new TorusGeometry(TUBE + 0.02, 0.055, 14, 40);
  ring.rotateY(Math.PI / 2);
  return (way: CatmullRomCurve3, every = 1.2) => {
    put(new TubeGeometry(way, 90, TUBE, 32), glass).renderOrder = 4;
    const count = Math.max(1, Math.round(way.getLength() / every));
    for (let n = 0; n <= count; n += 1) {
      const at = way.getPointAt(n / count);
      const along = way.getTangentAt(n / count);
      put(ring, steel, at.x, at.y, 0).rotation.z = Math.atan2(along.y, along.x);
    }
  };
}

/** A station: a steel box with its name, a lamp and a mouth with a shutter. */
export function stationMaker(hall: Hall) {
  const { steel, plate, enamel, glow, off, put, face, group, keep } = hall;
  const red = keep(new MeshBasicMaterial({ color: RED }));
  const body = new RoundedBoxGeometry(2.72, 1.9, 1, 4, 0.06);
  const mouth = new BoxGeometry(2.2, 0.86, 0.06);
  const slat = new RoundedBoxGeometry(2.28, 0.21, 0.09, 2, 0.02);
  const name = new PlaneGeometry(2.4, 0.56);
  const lamp = new SphereGeometry(0.13, 28, 18);
  const foot = new CylinderGeometry(0.42, 0.42, 0.2, 40);
  return (label: string, x: number, y: number) => {
    const all = group(x, y, 0);
    put(body, steel, 0, 0, 0, all);
    put(mouth, enamel, 0, -0.3, 0.5, all);
    put(foot, plate, 0, -1.02, 0, all);
    put(name, face(sign(label, INK, "#fff", 1030, 240)), 0, 0.54, 0.511, all);
    const light = put(lamp, off, 1.02, 1.03, 0.1, all);
    const shutter = [0, 1, 2, 3].map((n) =>
      put(slat, plate, 0, 0.03 - n * 0.22, 0.56, all),
    );
    return {
      all,
      /** 0 is open, 1 is shut. */
      shut(by: number) {
        shutter.forEach((one, n) => {
          const down = clamp(by * 4 - n);
          one.visible = down > 0;
          one.position.y = 0.03 - n * 0.22 * down;
        });
      },
      lamp(state: "off" | "well" | "wrong") {
        light.material = {
          off,
          well: glow,
          wrong: red,
        }[state] as typeof light.material;
      },
      /** What came in, lying in the mouth. */
      hold(capsule: Group, inside: number) {
        capsule.position.set(
          x - 0.7 * (1 - glide(clamp(inside))),
          y - 0.98 + 0.68 * glide(clamp(inside * 2)),
          0.42 + 0.34 * glide(clamp(inside * 1.6)),
        );
        capsule.rotation.z = (-Math.PI / 2) * glide(clamp(inside * 1.4));
      },
    };
  };
}

/** A clock with one hand. It says how long somebody waits. */
export function clockMaker(hall: Hall) {
  const { steel, enamel, put, face, group, keep } = hall;
  const black = keep(new MeshBasicMaterial({ color: INK }));
  const white = keep(new MeshBasicMaterial({ color: "#ffffff" }));
  const rim = new CylinderGeometry(0.92, 0.92, 0.34, 64);
  rim.rotateX(Math.PI / 2);
  const hub = new CylinderGeometry(0.09, 0.09, 0.1, 24);
  hub.rotateX(Math.PI / 2);
  const hand = new BoxGeometry(0.07, 0.42, 0.04);
  hand.translate(0, 0.17, 0);
  return (waits: readonly string[], x: number, y: number, z: number) => {
    const all = group(x, y, z);
    put(rim, steel, 0, 0, 0, all);
    const faces = waits.map((wait) =>
      face(
        print(560, 560, (c) => {
          c.fillStyle = "#fff";
          c.fillRect(0, 0, 560, 560);
          c.translate(280, 280);
          c.fillStyle = INK;
          for (let n = 0; n < 12; n += 1) {
            c.rotate(Math.PI / 6);
            c.fillRect(-6, -258, 12, n % 3 === 2 ? 52 : 30);
          }
          c.textAlign = "center";
          fit(c, wait.toUpperCase(), 150, 330, HERO);
          c.fillText(wait.toUpperCase(), 0, 168);
        }),
      ),
    );
    const first = faces[0];
    if (!first) throw new Error("a clock needs a time");
    put(new CircleGeometry(0.8, 64), white, 0, 0, 0.176, all);
    const say = put(new CircleGeometry(0.79, 64), first, 0, 0, 0.18, all);
    const pointer = group(0, 0.12, 0.2, all);
    put(hand, black, 0, 0, 0, pointer);
    put(hub, enamel, 0, 0, 0.02, pointer);
    return {
      all,
      show(which: number, turn: number) {
        say.material = faces[
          Math.max(0, Math.min(faces.length - 1, which))
        ] as typeof say.material;
        pointer.rotation.z = -turn * Math.PI * 2;
      },
    };
  };
}

/** The card with the event: what the capsule carries. */
export function cardMaker(hall: Hall) {
  const { steel, put, face, group } = hall;
  return (event: string, subject: string, bad = true) => {
    const all = group();
    put(new RoundedBoxGeometry(2.9, 1.42, 0.09, 3, 0.03), steel, 0, 0, 0, all);
    put(
      new PlaneGeometry(2.8, 1.32),
      face(
        print(1120, 528, (c) => {
          c.fillStyle = "#fff";
          c.fillRect(0, 0, 1120, 528);
          c.fillStyle = bad ? RED : ACCENT;
          c.fillRect(0, 0, 1120, 196);
          c.fillStyle = bad ? "#fff" : INK;
          fit(c, event.toUpperCase(), 158, 1020, HERO);
          c.fillText(event.toUpperCase(), 48, 150);
          c.fillStyle = INK;
          c.font = `112px ${HERO}`;
          lines(c, subject.toUpperCase(), 48, 326, 1030, 130);
        }),
      ),
      0,
      0,
      0.05,
      all,
    );
    return all;
  };
}

export function createPost(
  canvas: HTMLCanvasElement,
  labels: PostLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, dull, glow, put, face, group } = hall;
    const count = labels.stations.length;
    const place = (n: number) => (n - (count - 1) / 2) * STATION_GAP;
    const shutAt = Math.min(SHUT, count - 1);

    /* The desk with the press. */
    put(
      new RoundedBoxGeometry(6.4, 0.36, 2.2, 3, 0.05),
      plate,
      0,
      DESK_Y - 0.86,
      0,
    );
    put(new BoxGeometry(6.4, 0.05, 0.05), glow, 0, DESK_Y - 0.86, 1.12);
    for (const s of [-1, 1])
      put(
        new RoundedBoxGeometry(0.75, 1.15, 1.1, 3, 0.05),
        dull,
        s * 2.72,
        DESK_Y - 0.12,
        0,
      );
    put(new CylinderGeometry(0.5, 0.6, 0.16, 40), steel, 0, DESK_Y - 0.6, 0);

    /* The seal: two jaws take the capsule between them. */
    const jaw = new RoundedBoxGeometry(0.98, 0.56, 0.8, 4, 0.05);
    const rod = new CylinderGeometry(0.12, 0.12, 1.9, 24);
    rod.rotateZ(Math.PI / 2);
    const jaws = [-1, 1].map((side) => {
      const one = group(0, DESK_Y, 0);
      put(jaw, steel, side * 0.8, 0, 0, one);
      put(rod, steel, side * 2.1, 0, 0, one);
      put(
        new PlaneGeometry(0.86, 0.4),
        face(sign(labels.seal, ACCENT, INK, 640, 298)),
        side * 0.8,
        0,
        0.402,
        one,
      );
      return { one, side };
    });

    /* The tubes: one up, one across, and one to every station. */
    const tube = tubeMaker(hall);
    const start = DESK_Y + 0.82;
    const edge = place(count - 1);
    tube(
      wayAlong([
        [0, start],
        [0, HUB_Y - 0.4],
      ]),
      0.6,
    );
    tube(
      wayAlong([
        [-edge, STATION_Y - 1.02],
        [-edge, HUB_Y],
        [edge, HUB_Y],
        [edge, STATION_Y - 1.02],
      ]),
    );
    const joint = new RoundedBoxGeometry(1.1, 0.94, 1.04, 4, 0.08);
    const lampBar = new BoxGeometry(0.6, 0.07, 0.03);
    const joints = [0, ...labels.stations.map((_, n) => place(n)).slice(1, -1)];
    for (const x of joints) {
      put(joint, steel, x, HUB_Y, 0);
      put(lampBar, glow, x, HUB_Y, 0.53);
      if (x)
        tube(
          wayAlong([
            [x, HUB_Y + 0.4],
            [x, STATION_Y - 1.02],
          ]),
          0.5,
        );
    }
    const ways = labels.stations.map((_, n) =>
      wayAlong([
        [0, DESK_Y + 0.08],
        [0, HUB_Y],
        [place(n), HUB_Y],
        [place(n), STATION_Y - 1.05],
      ]),
    );

    const station = stationMaker(hall);
    const stations = labels.stations.map((name, n) =>
      station(name, place(n), STATION_Y),
    );

    /* "Closed", on the shutter. */
    const closed = group(place(shutAt), STATION_Y - 0.32, 0.66);
    put(
      new RoundedBoxGeometry(1.7, 0.52, 0.08, 3, 0.03),
      steel,
      0,
      0,
      0,
      closed,
    );
    put(
      new PlaneGeometry(1.62, 0.44),
      face(sign(labels.shut, RED, "#fff", 920, 250)),
      0,
      0,
      0.045,
      closed,
    );
    closed.rotation.z = -0.05;

    const clock = clockMaker(hall)(
      labels.waits,
      place(shutAt) + 1.6,
      HUB_Y + 1.02,
      0.9,
    );

    const capsule = capsuleMaker(hall);
    const capsules = labels.stations.map(() => capsule());
    const card = cardMaker(hall)(labels.card.title, labels.card.subject);

    const wide = {
      x: 0,
      y: FLOOR + 3.28,
      w: STATION_GAP * count + 0.35,
      h: 7.7,
    };
    const views = [
      { x: 0, y: DESK_Y + 0.92, w: 5, h: 4.2 },
      { x: 0, y: DESK_Y + 0.1, w: 4.4, h: 2.6 },
      wide,
      { x: place(shutAt) + 0.55, y: HUB_Y + 1.5, w: 5, h: 5.3 },
      wide,
    ] as const;

    /** Seconds of the tries: up to the shutter and back, once per wait. */
    const TRY = 1.25;

    return {
      long: 7,
      paint(t, state, before) {
        const time = state > before || state === 0 ? t : 99;

        /* The card falls into the capsule. */
        const drops = state === 0 ? ramp(time, 0.9, 1.5) : 1;
        card.visible = drops < 1;
        card.position.set(0, DESK_Y + 1.95 - drops * 1.5, 0.95 - drops * 0.3);
        card.scale.setScalar(1 - drops * 0.86);

        /* The press. */
        const grip =
          state === 1
            ? fall(clamp((time - 0.35) / 0.4)) * (1 - ramp(time, 1.5, 2.1))
            : 0;
        for (const { one, side } of jaws)
          one.position.x = side * (0.95 - 0.92 * grip);
        const sealed = state > 1 || (state === 1 && time > 0.72);

        /* Where every capsule is. */
        capsules.forEach((one, n) => {
          const way = ways[n];
          const home = stations[n];
          if (!way || !home) return;
          one.seal.visible = sealed;
          one.rotation.z = 0;
          one.visible = state > 1 || n === 0;
          const land = state === 0 ? fall(clamp(time / 0.6)) : 1;
          one.position.set(0, DESK_Y + 0.08 + (1 - land) * 3.4, 0);
          if (state < 2) return;

          const gone = state === 2 ? (time - 0.35 - n * 0.16) / 1.25 : 9;
          if (n !== shutAt) {
            if (gone < 1) {
              if (gone > 0) ride(one, way, glide(clamp(gone)));
            } else home.hold(one, state === 2 ? (gone - 1) * 2.4 : 1);
            return;
          }
          /* The shut one: it knocks, falls back, and waits below the clock. */
          const WAIT =
            1 - (STATION_Y - 1.05 - (HUB_Y + 1.04)) / way.getLength();
          const knock = (p: number) =>
            p < 0.4
              ? WAIT + (1 - WAIT) * glide(p / 0.4)
              : 1 - (1 - WAIT) * fall(clamp((p - 0.4) / 0.6));
          if (state === 2) {
            if (gone <= 0) return;
            ride(
              one,
              way,
              gone < 1
                ? glide(clamp(gone)) * 0.985
                : 0.985 - (0.985 - WAIT) * fall(clamp((gone - 1) * 1.4)),
            );
          } else if (state === 3) {
            const tries = Math.min(labels.waits.length, Math.floor(time / TRY));
            const p = (time - tries * TRY) / TRY;
            const waiting = p < 0.5 || tries >= labels.waits.length;
            ride(one, way, waiting ? WAIT : knock((p - 0.5) * 2) * 0.985);
          } else {
            const last = (time - 0.75) / 0.7;
            if (last < 1)
              ride(one, way, WAIT + (1 - WAIT) * glide(clamp(last)));
            else home.hold(one, (last - 1) * 2);
          }
        });

        /* The stations. */
        stations.forEach((one, n) => {
          const there =
            state > 2 || (state === 2 && time > 0.35 + n * 0.16 + 1.55);
          if (n !== shutAt) {
            one.shut(0);
            one.lamp(there ? "well" : "off");
            return;
          }
          const opens = state === 4 ? glide(clamp((time - 0.2) / 0.6)) : 0;
          one.shut(state < 2 ? 1 : 1 - opens);
          one.lamp(
            state === 4 && time > 1.75 ? "well" : there ? "wrong" : "off",
          );
          closed.visible = opens < 0.2;
        });

        /* The clock. */
        const comes =
          state === 3
            ? fall(clamp(time / 0.5))
            : state === 4
              ? 1 - glide(clamp((time - 0.2) / 0.5))
              : 0;
        clock.all.visible = comes > 0.01;
        clock.all.scale.setScalar(Math.max(0.01, comes));
        clock.show(
          state === 3 ? Math.floor(time / TRY) : labels.waits.length - 1,
          state === 3 ? Math.min(labels.waits.length, time / TRY) : 0,
        );

        /* Steel meets steel: the picture jumps. */
        const hits: number[] = [];
        if (state === 0) hits.push(0.33, 1.5);
        if (state === 1) hits.push(0.57);
        if (state === 2) hits.push(1.6, 1.76, 1.92, 2.08);
        if (state === 3)
          labels.waits.forEach((_, n) => hits.push(n * TRY + TRY * 0.7));
        if (state === 4) hits.push(1.45);
        let jolt = 0;
        for (const at of hits) {
          const since = time - at;
          if (since > 0 && since < 0.35)
            jolt += Math.sin(since * 75) * Math.exp(-since * 12) * 0.035;
        }

        /* Where to look. */
        const to = views[state] ?? wide;
        const from = views[before] ?? to;
        const go = glide(clamp(time / (state === 2 ? 1 : 0.8)));
        const mix = (key: "x" | "y") => from[key] + (to[key] - from[key]) * go;
        const high = (view: { w: number; h: number }) =>
          Math.max(view.h, view.w / hall.camera.aspect);
        const tall = high(from) + (high(to) - high(from)) * go;
        hall.aim(mix("x"), mix("y") - tall / 2, tall, jolt);
      },
    };
  });
}

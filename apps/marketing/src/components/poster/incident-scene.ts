import {
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
  MeshBasicMaterial,
  PlaneGeometry,
  SphereGeometry,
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
import { ACCENT, fit, INK } from "@site/src/components/poster/tin-scene";

/**
 * An incident, from the first failure to the end: three gauges on one pipe,
 * and what stops in the first is missing in the next. One needle after the
 * other drops; a steel board comes down with all three on it; a note names
 * the cause; the needles rise, and the board is stamped.
 */

export interface IncidentLabels {
  /** What the pipe runs through, in its order. */
  gauges: readonly { part: string; name: string }[];
  board: string;
  cause: string;
  done: string;
}

const RED = "#e5202a";
const STEP = 2.5;
const DIAL = 0.98;
/** Where the needle points, in degrees from three o'clock. */
const WELL = 42;
const BROKEN = 203;
const GAUGE_Y = FLOOR + 1.75;
const BOARD_Y = FLOOR + 5.12;
const BOARD = { w: 7.7, h: 3.3 };
const PLATE = { w: 2.06, h: 1.02 };

const clamp = (t: number) => Math.max(0, Math.min(1, t));

export function createIncident(
  canvas: HTMLCanvasElement,
  labels: IncidentLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, dull, enamel, glow, off, put, face, group, keep } =
      hall;
    const red = keep(new MeshBasicMaterial({ color: RED }));
    const count = labels.gauges.length;
    const place = (n: number) => (n - (count - 1) / 2) * STEP;

    /* The pipe, with a window between two gauges: light is what flows. */
    const pipe = new CylinderGeometry(0.24, 0.24, 34, 32);
    pipe.rotateZ(Math.PI / 2);
    put(pipe, plate, 0, GAUGE_Y, -0.42);
    const flange = new CylinderGeometry(0.36, 0.36, 0.13, 32);
    flange.rotateZ(Math.PI / 2);
    // One window before the first gauge, and one behind each of them.
    const windows = Array.from({ length: count + 1 }, (_, n) => {
      const x = place(n) - STEP / 2;
      const edge = n === 0 || n === count;
      const long = edge ? 2.4 : 0.34;
      const middle = n === 0 ? x - 1.1 : n === count ? x + 1.1 : x;
      const pane = put(
        new BoxGeometry(long, 0.13, 0.05),
        glow,
        middle,
        GAUGE_Y,
        -0.17,
      );
      for (const side of [-1, 1])
        put(
          flange,
          steel,
          edge ? x + (n === 0 ? 0.18 : -0.18) : x + side * 0.24,
          GAUGE_Y,
          -0.42,
        );
      return pane;
    });

    const dial = (part: string) =>
      face(
        print(720, 720, (c) => {
          c.fillStyle = "#fff";
          c.fillRect(0, 0, 720, 720);
          const arc = (from: number, to: number, ink: string) => {
            c.beginPath();
            c.strokeStyle = ink;
            c.lineWidth = 62;
            c.arc(
              360,
              360,
              278,
              (-from * Math.PI) / 180,
              (-to * Math.PI) / 180,
            );
            c.stroke();
          };
          arc(222, 158, RED);
          arc(154, 88, "#d9d7d1");
          arc(84, -42, ACCENT);
          c.fillStyle = INK;
          for (let n = 0; n <= 12; n += 1) {
            const a = ((222 - n * 22) * Math.PI) / 180;
            c.save();
            c.translate(360 + Math.cos(a) * 222, 360 - Math.sin(a) * 222);
            c.rotate(-a);
            c.fillRect(n % 3 ? -14 : -34, -4, n % 3 ? 28 : 48, 8);
            c.restore();
          }
          const text = part.toUpperCase();
          c.textAlign = "center";
          fit(c, text, 116, 330, HERO);
          c.fillText(text, 360, 620);
        }),
      );

    const rim = new CylinderGeometry(DIAL + 0.13, DIAL + 0.13, 0.5, 72);
    rim.rotateX(Math.PI / 2);
    const lip = new CylinderGeometry(DIAL + 0.05, DIAL + 0.13, 0.12, 72);
    lip.rotateX(Math.PI / 2);
    const hub = new CylinderGeometry(0.13, 0.15, 0.12, 32);
    hub.rotateX(Math.PI / 2);
    const socket = new CylinderGeometry(0.16, 0.2, 0.16, 32);
    const needle = new BoxGeometry(0.76, 0.06, 0.04);
    needle.translate(0.27, 0, 0);
    const black = keep(new MeshBasicMaterial({ color: INK }));

    const gauges = labels.gauges.map(({ part, name }, n) => {
      const all = group(place(n), GAUGE_Y, 0);
      put(rim, steel, 0, 0, 0, all);
      put(lip, dull, 0, 0, 0.26, all);
      put(new CircleGeometry(DIAL, 72), dial(part), 0, 0, 0.325, all);
      const hand = group(0, 0, 0.37, all);
      put(needle, black, 0, 0, 0, hand);
      put(hub, enamel, 0, 0, 0.39, all);
      put(socket, plate, 0, DIAL + 0.2, 0, all);
      const lamp = put(
        new SphereGeometry(0.16, 32, 20),
        glow,
        0,
        DIAL + 0.32,
        0,
        all,
      );
      // Its name, on a plate below.
      put(
        new RoundedBoxGeometry(2.18, 0.52, 0.14, 3, 0.04),
        steel,
        0,
        -DIAL - 0.42,
        0.12,
        all,
      );
      put(
        new PlaneGeometry(2.06, 0.4),
        face(sign(name, INK, "#fff", 1030, 200)),
        0,
        -DIAL - 0.42,
        0.195,
        all,
      );
      return { hand, lamp };
    });

    /* The board. */
    const board = group();
    put(
      new RoundedBoxGeometry(BOARD.w, BOARD.h, 0.2, 3, 0.05),
      steel,
      0,
      0,
      -0.12,
      board,
    );
    put(
      new PlaneGeometry(BOARD.w - 0.22, BOARD.h - 0.22),
      keep(new MeshBasicMaterial({ color: "#161615" })),
      0,
      0,
      -0.015,
      board,
    );
    for (const side of [-1, 1])
      put(
        new CylinderGeometry(0.06, 0.06, 6, 16),
        steel,
        side * (BOARD.w / 2 - 0.7),
        BOARD.h / 2 + 3,
        -0.12,
        board,
      );
    const bolt = new CylinderGeometry(0.06, 0.06, 0.06, 12);
    bolt.rotateX(Math.PI / 2);
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        put(
          bolt,
          dull,
          x * (BOARD.w / 2 - 0.055),
          y * (BOARD.h / 2 - 0.055),
          0,
          board,
        );
    const top = BOARD.h / 2 - 0.5;
    const open = face(sign(labels.board, RED, "#fff", 1440, 124));
    const over = face(sign(labels.board, ACCENT, INK, 1440, 124));
    const title = put(
      new PlaneGeometry(BOARD.w - 0.5, 0.62),
      open,
      0,
      top,
      0.01,
      board,
    );

    /* What it affects, one plate each, and what feeds what. */
    const rowY = 0.22;
    const plates = labels.gauges.map(({ part, name }, n) => {
      const all = group(place(n), rowY, 0.1, board);
      const edge = put(
        new RoundedBoxGeometry(PLATE.w + 0.1, PLATE.h + 0.1, 0.1, 3, 0.03),
        red,
        0,
        0,
        -0.02,
        all,
      );
      put(
        new PlaneGeometry(PLATE.w, PLATE.h),
        face(
          print(824, 408, (c) => {
            c.fillStyle = "#fff";
            c.fillRect(0, 0, 824, 408);
            c.fillStyle = INK;
            const small = part.toUpperCase();
            fit(c, small, 122, 740, HERO);
            c.fillText(small, 40, 140);
            const big = name.toUpperCase();
            fit(c, big, 236, 744, HERO);
            c.fillText(big, 40, 352);
          }),
        ),
        0,
        0,
        0.04,
        all,
      );
      return { all, edge };
    });
    const gap = STEP - PLATE.w - 0.1;
    const links = plates.slice(1).map((_, n) => {
      const x = place(n) + STEP / 2;
      const line = put(
        new BoxGeometry(gap, 0.09, 0.05),
        red,
        x,
        rowY,
        0.06,
        board,
      );
      const tip = new CylinderGeometry(0, 0.15, 0.2, 3);
      tip.rotateZ(-Math.PI / 2);
      const head = put(tip, red, x + gap / 2 - 0.08, rowY, 0.09, board);
      return [line, head];
    });

    /* The cause, pinned under the first of them. */
    const NOTE = { w: 3.5, h: 0.66 };
    const noteX = place(0) - PLATE.w / 2 + NOTE.w / 2 - 0.05;
    const noteY = -BOARD.h / 2 + 0.56;
    const note = group(noteX, noteY, 0.14, board);
    put(
      new RoundedBoxGeometry(NOTE.w, NOTE.h, 0.1, 3, 0.03),
      steel,
      0,
      0,
      0,
      note,
    );
    put(
      new PlaneGeometry(NOTE.w - 0.1, NOTE.h - 0.1),
      face(sign(labels.cause, "#fff", INK, 1360, 224)),
      0,
      0,
      0.055,
      note,
    );
    const pin = put(
      new BoxGeometry(0.09, 0.5, 0.05),
      red,
      place(0),
      (rowY - PLATE.h / 2 + noteY + NOTE.h / 2) / 2,
      0.05,
      board,
    );

    /* The stamp. */
    const stamp = group(0, 0, 0.5, board);
    put(new RoundedBoxGeometry(3.9, 1.1, 0.2, 4, 0.05), steel, 0, 0, 0, stamp);
    put(
      new PlaneGeometry(3.72, 0.92),
      face(sign(labels.done, ACCENT, INK, 1180, 292)),
      0,
      0,
      0.105,
      stamp,
    );

    /** From one picture to the next: its middle, and what has to fit in. */
    const views = [
      { x: 0, y: GAUGE_Y - 0.1, w: STEP * count + 0.35, h: 4.1 },
      { x: 0, y: FLOOR + 3.28, w: BOARD.w + 0.35, h: 7.35 },
      { x: place(0) + 1.05, y: BOARD_Y - 0.78, w: 4.75, h: 3.1 },
      { x: 0, y: FLOOR + 3.28, w: BOARD.w + 0.35, h: 7.35 },
    ] as const;

    return {
      long: 3,
      paint(t, state, before) {
        // The first step always plays: it begins where the last one ended.
        const time = state > before || state === 0 ? t : 99;
        const again = state === 0 && before > 0;

        /* The needles. */
        gauges.forEach(({ hand, lamp }, n) => {
          const drops = 0.55 + n * 0.62;
          const rises = 0.45 + n * 0.42;
          let down = 1;
          if (state === 0) down = fall(clamp((time - drops) / 0.75));
          if (state === 3) down = 1 - glide(clamp((time - rises) / 0.7));
          // A gauge is never quite still.
          const alive = down < 0.02 ? Math.sin(t * 9 + n * 2) * 0.8 : 0;
          hand.rotation.z =
            ((WELL + (BROKEN - WELL) * down + alive) * Math.PI) / 180;
          lamp.material = (down > 0.5 ? red : glow) as typeof lamp.material;
          const pane = windows[n + 1];
          if (pane)
            pane.material = (down > 0.5 ? off : glow) as typeof pane.material;
        });
        const cut =
          (state === 0 && time > 0.4) ||
          state === 1 ||
          state === 2 ||
          (state === 3 && time < 0.3);
        if (windows[0])
          windows[0].material = (
            cut ? off : glow
          ) as (typeof windows)[0]["material"];

        /* The board comes down, and goes up again when it starts over. */
        const down =
          state === 0
            ? again
              ? 1 - glide(clamp(time / 0.6))
              : 0
            : state === 1
              ? fall(clamp((time - 0.15) / 0.75))
              : 1;
        board.visible = down > 0;
        board.position.y = BOARD_Y + (1 - down) * 6;

        const healed = state === 3 ? time : again ? 99 : -1;
        title.material = healed > 2 ? over : open;
        plates.forEach(({ all, edge }, n) => {
          const on =
            state === 1 ? fall(clamp((time - 0.95 - n * 0.28) / 0.45)) : 1;
          all.visible = on > 0;
          all.position.z = 0.1 + (1 - on) * 2.4;
          all.rotation.z = (1 - on) * (n % 2 ? 0.3 : -0.3);
          edge.material = (
            healed > 0.8 + n * 0.42 ? glow : red
          ) as typeof edge.material;
        });
        links.forEach((parts, n) => {
          for (const part of parts) {
            part.visible = state !== 1 || time > 1.55 + n * 0.28;
            part.material = (
              healed > 1.2 + n * 0.42 ? glow : red
            ) as typeof part.material;
          }
        });

        /* The cause. */
        const said =
          state === 2 ? fall(clamp((time - 0.75) / 0.5)) : state === 1 ? 0 : 1;
        note.visible = said > 0;
        note.position.z = 0.14 + (1 - said) * 2.2;
        note.rotation.z = -0.02 - (1 - said) * 0.25;
        pin.visible = said === 1;
        pin.material = (healed > 0.8 ? glow : red) as typeof pin.material;

        /* The stamp. */
        const land =
          state === 3 ? fall(clamp((time - 1.75) / 0.5)) : again ? 1 : 0;
        stamp.visible = land > 0;
        stamp.position.set(1.72, -0.92, 0.5 + (1 - land) * 5);
        stamp.rotation.z = 0.06 + (1 - land) * 0.3;

        const hits = [
          { at: 0.56, on: state === 1 },
          { at: 1.03, on: state === 2 },
          { at: 2.02, on: state === 3 },
        ];
        let jolt = 0;
        for (const { at, on } of hits) {
          const since = time - at;
          if (on && since > 0 && since < 0.35)
            jolt += Math.sin(since * 75) * Math.exp(-since * 12) * 0.05;
        }

        /* Where to look. */
        const to = views[state] ?? views[0];
        const from = views[before] ?? to;
        const go = glide(clamp(time / (state === 0 ? 0.6 : 0.7)));
        const mix = (key: "x" | "y") => from[key] + (to[key] - from[key]) * go;
        const high = (view: (typeof views)[number]) =>
          Math.max(view.h, view.w / hall.camera.aspect);
        const tall = high(from) + (high(to) - high(from)) * go;
        hall.aim(mix("x"), mix("y") - tall / 2, tall, jolt);
      },
    };
  });
}

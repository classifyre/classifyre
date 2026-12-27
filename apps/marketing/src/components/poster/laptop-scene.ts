import { LETTERS } from "@site/src/components/poster/factory";
import { BoxGeometry, CylinderGeometry, PlaneGeometry } from "three";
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
import { containerMaker, drawLogo } from "@site/src/components/poster/props";
import { ACCENT, fit, INK } from "@site/src/components/poster/tin-scene";
import type { GetCopy } from "@site/src/content/get";

/**
 * Docker on one laptop: the command is typed, a container comes down onto the
 * keyboard, its front goes up and the parts inside start one after another,
 * and the screen shows the app.
 */

const W = 1240;
const H = 860;
const SANS = '"IBM Plex Sans", sans-serif';
const MONO = '"IBM Plex Mono", monospace';

export async function createLaptop(
  canvas: HTMLCanvasElement,
  labels: GetCopy["docker"]["scene"] & { logo: HTMLImageElement },
  options: MachineOptions,
) {
  await Promise.all([
    document.fonts.load(`600 40px ${SANS}`, LETTERS),
    document.fonts.load(`500 40px ${MONO}`, LETTERS),
  ]);
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, dull, enamel, glow, off, put, face, group } = hall;
    const count = labels.parts.length;

    /* The laptop. */
    const wide = 6.3;
    const deep = 3.4;
    const high = (wide - 0.3) * (H / W);
    put(
      new RoundedBoxGeometry(wide, 0.2, deep, 4, 0.08),
      steel,
      0,
      FLOOR + 0.1,
      0,
    );
    put(
      new BoxGeometry(wide - 0.7, 0.02, 1.5),
      enamel,
      0,
      FLOOR + 0.205,
      -0.65,
    );
    hall.pool(wide * 1.25, deep * 1.5);
    const lid = group(0, FLOOR + 0.2, -deep / 2 + 0.05);
    lid.rotation.x = -0.13;
    put(
      new RoundedBoxGeometry(wide, high + 0.3, 0.12, 4, 0.05),
      steel,
      0,
      (high + 0.3) / 2,
      -0.03,
      lid,
    );
    put(
      new PlaneGeometry(wide - 0.12, high + 0.18),
      enamel,
      0,
      (high + 0.3) / 2,
      0.035,
      lid,
    );

    /* What is on its screen. The container covers the lower third. */
    const screens = [0, 1, 2, 3].map(() =>
      print(W, H, (c) => {
        c.fillStyle = INK;
        c.fillRect(0, 0, W, H);
      }),
    );
    const faces = screens.map((screen) => face(screen));
    const pen = (n: number) =>
      (screens[n]!.image as HTMLCanvasElement).getContext("2d")!;

    let typed = -1;
    /** The terminal, with the first `n` letters typed. */
    const type = (n: number) => {
      if (n === typed) return;
      typed = n;
      const c = pen(0);
      c.fillStyle = "#0a0a0a";
      c.fillRect(0, 0, W, H);
      c.font = `500 74px ${MONO}`;
      c.fillStyle = "#8f8f8f";
      c.fillText("$", 70, 190);
      c.fillStyle = "#fff";
      const text = labels.typed.slice(0, n);
      c.fillText(text, 150, 190);
      c.fillStyle = ACCENT;
      c.fillRect(158 + c.measureText(text).width, 128, 40, 78);
      screens[0]!.needsUpdate = true;
    };
    type(labels.typed.length);

    let done = -1;
    /** Getting ready, with `n` parts done. */
    const prepare = (n: number) => {
      if (n === done) return;
      done = n;
      const c = pen(1);
      c.fillStyle = "#0a0a0a";
      c.fillRect(0, 0, W, H);
      c.fillStyle = "#fff";
      fit(c, labels.starting.toUpperCase(), 170, 1100, HERO);
      c.fillText(labels.starting.toUpperCase(), 70, 210);
      labels.ready.forEach((part, k) => {
        const x = 70 + k * 370;
        c.fillStyle = k < n ? ACCENT : "#3b3b38";
        c.fillRect(x, 270, 350, 92);
        c.fillStyle = k < n ? INK : "#bdbdbd";
        fit(c, part.toUpperCase(), 76, 310, HERO);
        c.fillText(part.toUpperCase(), x + 20, 344);
      });
      screens[1]!.needsUpdate = true;
    };
    prepare(labels.ready.length);

    {
      const c = pen(2);
      const { app } = labels;
      c.fillStyle = "#fff";
      c.fillRect(0, 0, W, H);
      c.fillStyle = INK;
      c.fillRect(0, 0, 118, H);
      c.fillStyle = ACCENT;
      c.fillRect(26, 28, 66, 66);
      for (let n = 0; n < 4; n += 1) {
        c.fillStyle = n === 0 ? "#fff" : "#6b6b6b";
        c.fillRect(38, 142 + n * 74, 42, 42);
      }
      c.fillStyle = INK;
      c.font = `120px ${HERO}`;
      c.fillText(app.title.toUpperCase(), 160, 128);
      c.font = `62px ${HERO}`;
      const note = app.note.toUpperCase();
      const long = c.measureText(note).width + 44;
      c.fillStyle = ACCENT;
      c.fillRect(W - 50 - long, 48, long, 84);
      c.fillStyle = INK;
      c.fillText(note, W - 28 - long, 113);
      const cols = [160, 470, 950];
      c.font = `600 40px ${SANS}`;
      app.head.forEach((text, n) => c.fillText(text, cols[n]!, 206));
      app.rows.forEach((row, r) => {
        const y = 226 + r * 92;
        c.fillStyle = "#d9d9d9";
        c.fillRect(160, y, W - 210, 3);
        row.forEach((text, n) => {
          if (n < 2) {
            c.fillStyle = "#e9ffc0";
            c.fillRect(cols[n]! - 12, y + 12, n ? 430 : 230, 70);
          }
          c.fillStyle = INK;
          c.font = `500 46px ${n < 2 ? MONO : SANS}`;
          c.fillText(text, cols[n]!, y + 62);
        });
      });
      screens[2]!.needsUpdate = true;
    }
    const screen = put(
      new PlaneGeometry(wide - 0.3, high),
      faces[0]!,
      0,
      (high + 0.3) / 2,
      0.04,
      lid,
    );

    /* The container, open at the front. */
    const cw = 4.9;
    const ch = 1.42;
    const cd = 1.5;
    const box = containerMaker(hall, { w: cw, h: ch, d: cd })(enamel);
    const cell = (cw - 0.36) / count;
    const lamps = labels.parts.map((part, n) => {
      const x = (n - (count - 1) / 2) * cell;
      put(
        new BoxGeometry(cell - 0.07, ch - 0.3, 0.06),
        plate,
        x,
        ch / 2,
        cd / 2 - 0.02,
        box,
      );
      put(
        new PlaneGeometry(cell - 0.12, 0.44),
        face(sign(part, "#fff", INK, 460, 236)),
        x,
        ch / 2 - 0.16,
        cd / 2 + 0.02,
        box,
      );
      const lamp = put(
        new CylinderGeometry(0.12, 0.12, 0.06, 24),
        off,
        x,
        ch / 2 + 0.3,
        cd / 2 + 0.03,
        box,
      );
      lamp.rotation.x = Math.PI / 2;
      return lamp;
    });

    // Its front: goes up like a garage door when it has landed.
    const door = group(0, ch, cd / 2 + 0.06, box);
    put(
      new BoxGeometry(cw - 0.06, ch - 0.04, 0.05),
      enamel,
      0,
      -ch / 2,
      0,
      door,
    );
    put(
      new PlaneGeometry(cw - 0.1, ch - 0.08),
      face(
        print(1440, 402, (c) => {
          c.fillStyle = INK;
          c.fillRect(0, 0, 1440, 402);
          c.fillStyle = "#1d1d1c";
          for (let x = 0; x < 1440; x += 48) c.fillRect(x, 0, 20, 402);
          drawLogo(c, labels.logo, 230, 201, 270);
          c.fillStyle = "#fff";
          c.textBaseline = "middle";
          fit(c, "CLASSIFYRE", 300, 960, HERO);
          c.fillText("CLASSIFYRE", 420, 216);
        }),
      ),
      0,
      -ch / 2,
      0.03,
      door,
    );

    /* The hook it hangs on. */
    const hook = group();
    put(new RoundedBoxGeometry(2.6, 0.2, 0.5, 3, 0.05), steel, 0, 0, 0, hook);
    for (const side of [-1, 1]) {
      put(
        new CylinderGeometry(0.03, 0.03, 12, 8),
        dull,
        side * 0.5,
        6,
        0,
        hook,
      );
      put(
        new CylinderGeometry(0.035, 0.035, 0.6, 8),
        dull,
        side * 1.2,
        -0.3,
        0,
        hook,
      );
    }

    const rest = FLOOR + 0.2;
    return {
      long: 3.4,
      paint(t, state) {
        // Where it hangs while somebody types: just above the picture.
        const above = 5.6;
        const down = state === 0 ? 0 : state > 1 ? 1 : fall(ramp(t, 0, 0.75));
        box.position.set(0, rest + (1 - down) * above, 0.75);
        box.visible = down > 0;
        const away = state === 0 ? 1 : state > 1 ? 1 : ramp(t, 0.8, 1.5);
        hook.visible = state === 1 && away < 1;
        hook.position.set(
          0,
          box.position.y + ch + 0.55 + away * 6,
          box.position.z,
        );

        const up = state > 1 ? 1 : state === 1 ? glide(ramp(t, 1, 1.6)) : 0;
        door.visible = up < 0.99;
        door.scale.y = 1 - up;

        const lit = state > 1 ? count : state === 1 ? (t - 1.5) / 0.26 : 0;
        lamps.forEach((lamp, n) => {
          lamp.material = (lit > n + 0.5 ? glow : off) as typeof lamp.material;
        });
        if (state === 0)
          type(
            Math.max(0, Math.min(labels.typed.length, Math.floor(t * 17) - 3)),
          );
        else type(labels.typed.length);
        prepare(
          state === 1
            ? Math.max(0, Math.min(3, Math.floor((t - 1.7) / 0.45)))
            : 3,
        );
        screen.material =
          faces[state === 1 && t < 0.7 ? 0 : Math.min(2, state)]!;

        const hit = state === 1 ? t - 0.42 : -1;
        const jolt =
          hit > 0 && hit < 0.4
            ? Math.sin(hit * 70) * Math.exp(-hit * 11) * 0.06
            : 0;
        // Close to the screen at the end: that is where it happens now.
        const near = state === 2 ? ramp(t, 0.1, 1.2) : 0;
        const all = Math.max(5.5, (wide + 0.5) / hall.camera.aspect);
        const tall = all * (1 - near * 0.05);
        hall.aim(0, FLOOR - 0.3 + near * 0.2, tall, jolt);
      },
    };
  });
}

import {
  BoxGeometry,
  CylinderGeometry,
  MeshBasicMaterial,
  PlaneGeometry,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import {
  fall,
  FLOOR,
  glide,
  HERO,
  openFactory,
  print,
  ramp,
  type Playable,
} from "@site/src/components/poster/factory";
import { ACCENT, fit, INK } from "@site/src/components/poster/tin-scene";

/**
 * Three problems on one belt: a sentence with a card number in it, one
 * customer under two spellings, and a file with copies nobody knew of. The
 * belt brings the next one, and what Classifyre does happens in front of you.
 */

export interface CaseLabels {
  /** The support case, line by line; `[..]` is what a slab falls on. */
  note: readonly string[];
  crms: readonly [string, string];
  emails: readonly [string, string];
  code: string;
  same: string;
  files: readonly { name: string; copy: boolean }[];
}

export interface CaseScene extends Playable {
  show(index: number): void;
}

const STEP = 13;
const SANS = '"IBM Plex Sans", sans-serif';

export async function createCases(
  canvas: HTMLCanvasElement,
  labels: CaseLabels,
  options: { still: boolean; index: number },
): Promise<CaseScene> {
  const hall = await openFactory(canvas);
  const { steel, plate, dull, enamel, glow, off, put, face, group, keep } =
    hall;
  hall.belt(-STEP * 1.5, STEP * 3.5);

  /* ── 1. The sentence ───────────────────────────────────────── */

  const note = group(0, 0, 0);
  hall.pool(6.4, 1.8, note);
  const W = 5.6;
  const H = 3.7;
  const px = 200;
  const row = 128;
  const spots: { x: number; y: number; w: number }[] = [];
  const sheet = face(
    print(W * px, H * px, (c) => {
      c.fillStyle = "#fff";
      c.fillRect(0, 0, W * px, H * px);
      c.fillStyle = INK;
      c.font = `500 74px ${SANS}`;
      c.textBaseline = "alphabetic";
      labels.note.forEach((text, n) => {
        let x = 74;
        const y = 150 + n * row;
        for (const part of text.split(/(\[[^\]]+\])/)) {
          const plain = part.replace(/[[\]]/g, "");
          const long = c.measureText(plain).width;
          if (part.startsWith("["))
            spots.push({ x: x + long / 2, y: y - 26, w: long + 14 });
          c.fillText(plain, x, y);
          x += long;
        }
      });
    }),
  );
  const stand = group(0, FLOOR + H / 2 + 0.24, 0, note);
  stand.rotation.x = -0.05;
  put(new BoxGeometry(W + 0.12, H + 0.12, 0.09), steel, 0, 0, -0.05, stand);
  put(new PlaneGeometry(W, H), sheet, 0, 0, 0.005, stand);
  put(new BoxGeometry(W * 0.7, 0.24, 0.9), plate, 0, FLOOR + 0.12, 0, note);
  const slabs = spots.map((spot) =>
    put(
      new RoundedBoxGeometry(spot.w / px, 0.5, 0.3, 3, 0.04),
      enamel,
      spot.x / px - W / 2,
      H / 2 - spot.y / px,
      0.16,
      stand,
    ),
  );

  /* ── 2. Two spellings ──────────────────────────────────────── */

  const pair = group(STEP, 0, 0);
  const tagW = 3.2;
  const tagH = 1.9;
  const tags = [0, 1].map((n) => {
    const all = group(0, FLOOR + 1.75, 0, pair);
    put(new CylinderGeometry(0.07, 0.07, 1.2, 16), steel, 0, -1.2, 0, all);
    put(new CylinderGeometry(0.55, 0.6, 0.14, 40), plate, 0, -1.68, 0, all);
    const turn = group(0, 0.1, 0, all);
    put(
      new RoundedBoxGeometry(tagW, tagH, 0.16, 4, 0.06),
      steel,
      0,
      0,
      0,
      turn,
    );
    const side = (text: string, ground: string, ink: string, mono: boolean) =>
      face(
        print(960, 560, (c) => {
          c.fillStyle = ground;
          c.fillRect(0, 0, 960, 560);
          c.fillStyle = ink;
          c.font = `104px ${HERO}`;
          c.fillText((labels.crms[n] ?? "").toUpperCase(), 58, 150);
          if (mono) fit(c, text, 190, 844, HERO);
          else {
            c.font = `600 80px ${SANS}`;
            const long = c.measureText(text).width;
            if (long > 844)
              c.font = `600 ${Math.floor((80 * 844) / long)}px ${SANS}`;
          }
          c.fillText(text, 58, 390);
        }),
      );
    put(
      new PlaneGeometry(tagW - 0.14, tagH - 0.14),
      side(labels.emails[n] ?? "", "#fff", INK, false),
      0,
      0,
      0.085,
      turn,
    );
    put(
      new PlaneGeometry(tagW - 0.14, tagH - 0.14),
      side(labels.code, INK, "#fff", true),
      0,
      0,
      -0.085,
      turn,
    ).rotation.y = Math.PI;
    return { all, turn };
  });
  const verdict = group(0, 0, 0.1, pair);
  put(new RoundedBoxGeometry(3.7, 0.98, 0.2, 4, 0.06), steel, 0, 0, 0, verdict);
  put(
    new PlaneGeometry(3.54, 0.82),
    face(
      print(1062, 246, (c) => {
        c.fillStyle = ACCENT;
        c.fillRect(0, 0, 1062, 246);
        c.fillStyle = INK;
        c.textAlign = "center";
        fit(c, labels.same.toUpperCase(), 210, 980, HERO);
        c.fillText(labels.same.toUpperCase(), 531, 196);
      }),
    ),
    0,
    0,
    0.105,
    verdict,
  );
  for (const side of [-1, 1])
    put(
      new CylinderGeometry(0.035, 0.035, 4, 12),
      steel,
      side * 1.4,
      2.4,
      0,
      verdict,
    );

  /* ── 3. The copies ─────────────────────────────────────────── */

  const drawer = group(STEP * 2, 0, 0);
  hall.pool(8.6, 2.6, drawer);
  const count = labels.files.length;
  const gapX = 1.3;
  const wide = gapX * count + 0.35;
  put(new BoxGeometry(wide, 1.05, 0.12), plate, 0, FLOOR + 0.53, 0.95, drawer);
  put(new BoxGeometry(wide, 0.12, 2), plate, 0, FLOOR + 0.06, 0, drawer);
  put(new BoxGeometry(wide, 1.5, 0.12), dull, 0, FLOOR + 0.75, -0.95, drawer);
  put(
    new BoxGeometry(wide + 0.1, 0.09, 0.2),
    steel,
    0,
    FLOOR + 1.07,
    0.95,
    drawer,
  );
  for (const side of [-1, 1])
    put(
      new BoxGeometry(0.12, 1.05, 2),
      plate,
      (side * wide) / 2,
      FLOOR + 0.53,
      0,
      drawer,
    );
  const files = labels.files.map((file, n) => {
    const all = group((n - (count - 1) / 2) * gapX, 0, 0.1, drawer);
    put(new RoundedBoxGeometry(1.16, 2.3, 0.1, 2, 0.03), plate, 0, 0, 0, all);
    const paper = (ground: string) =>
      face(
        print(330, 660, (c) => {
          c.fillStyle = ground;
          c.fillRect(0, 0, 330, 660);
          c.fillStyle = INK;
          // Written upwards, as on the spine of a binder.
          c.translate(218, 384);
          c.rotate(-Math.PI / 2);
          fit(c, file.name.toUpperCase(), 118, 350, HERO);
          c.fillText(file.name.toUpperCase(), 0, 0);
        }),
      );
    const rest = paper("#fff");
    const lit = paper(ACCENT);
    return {
      all,
      copy: file.copy,
      rest,
      lit,
      mesh: put(new PlaneGeometry(1.06, 2.12), rest, 0, 0, 0.056, all),
    };
  });
  /* The lamp that goes along them. */
  const probe = group(0, 0, 0, drawer);
  put(
    new RoundedBoxGeometry(0.9, 0.4, 0.7, 3, 0.06),
    enamel,
    0,
    2.95,
    0.5,
    probe,
  );
  put(new CylinderGeometry(0.06, 0.06, 2, 12), steel, 0, 4.1, 0.5, probe);
  const mouth = put(
    new BoxGeometry(0.66, 0.07, 0.4),
    glow,
    0,
    2.73,
    0.5,
    probe,
  );
  const cone = put(
    new CylinderGeometry(0.3, 0.72, 2.7, 32, 1, true),
    keep(
      new MeshBasicMaterial({
        map: keep(
          print(8, 64, (c) => {
            const fade = c.createLinearGradient(0, 0, 0, 64);
            fade.addColorStop(0, "rgb(183 255 0 / 0.75)");
            fade.addColorStop(1, "rgb(183 255 0 / 0.05)");
            c.fillStyle = fade;
            c.fillRect(0, 0, 8, 64);
          }),
        ),
        transparent: true,
        depthWrite: false,
      }),
    ),
    0,
    1.35,
    0.5,
    probe,
  );

  /* ── Movement ──────────────────────────────────────────────── */

  let index = options.index;
  let place = index;
  let trip: { from: number; at: number } | null = null;
  let since = options.still ? 99 : 0;

  function paint() {
    // What stands there while the belt moves has not been worked on yet.
    const t = trip ? 0 : since;

    const hits = slabs.map((slab, n) => {
      const down =
        index === 0 ? fall(Math.max(0, (t - 0.55 - n * 0.42) / 0.5)) : 0;
      slab.position.z = 0.16 + (1 - down) * 5;
      slab.position.y = H / 2 - (spots[n]?.y ?? 0) / px + (1 - down) * 5.4;
      slab.visible = down > 0;
      return t - 0.55 - n * 0.42 - 0.275;
    });
    const thud = hits.reduce(
      (sum, h) =>
        h > 0 && h < 0.35 ? sum + Math.sin(h * 70) * Math.exp(-h * 12) : sum,
      0,
    );
    stand.rotation.x = -0.05 - thud * 0.012;

    const flip = index === 1 ? ramp(t, 0.6, 1.15) : 0;
    const flipB = index === 1 ? ramp(t, 0.78, 1.33) : 0;
    const meet = index === 1 ? ramp(t, 1.65, 1.95) : 0;
    tags.forEach((tag, n) => {
      const side = n ? 1 : -1;
      tag.all.position.x = side * (2.05 - meet * 0.42);
      tag.turn.rotation.y = (n ? flipB : flip) * Math.PI;
    });
    verdict.position.y =
      5.2 - (index === 1 ? fall(Math.max(0, (t - 1.95) / 0.55)) : 0) * 3.42;

    const sweep = index === 2 ? ramp(t, 0.45, 2) : 0;
    const lampX = (sweep - 0.5) * (wide + 0.4);
    probe.position.x = lampX;
    cone.visible = index === 2 && t > 0.4 && t < 2.1;
    mouth.material = cone.visible ? glow : (off as typeof mouth.material);
    files.forEach(({ all, copy, mesh, rest, lit }) => {
      const seen = index === 2 && t > 0.45 && lampX > all.position.x - 0.1;
      const past = Math.max(
        0,
        Math.min(1, (lampX - all.position.x + 0.1) / 0.9),
      );
      all.position.y =
        FLOOR + 1.3 + (copy && index === 2 ? ramp(past, 0, 1) * 0.95 : 0);
      mesh.material = copy && seen ? lit : rest;
    });

    const tall = Math.max(5.5, 8.9 / hall.camera.aspect);
    hall.aim(place * STEP, FLOOR - 0.66, tall, Math.abs(thud) * -0.03);
  }

  hall.open(paint, (now, passed) => {
    if (trip) {
      const t = Math.min(1, (now - trip.at) / 850);
      place = trip.from + (index - trip.from) * glide(t);
      if (t >= 1) {
        trip = null;
        since = 0;
      }
      return true;
    }
    since += passed;
    return since < 3;
  });

  return {
    show(next) {
      if (next === index) return;
      index = next;
      if (options.still || !hall.isRunning()) {
        place = next;
        since = 99;
        trip = null;
        hall.draw();
        return;
      }
      trip = { from: place, at: performance.now() };
      hall.wake();
    },
    run: hall.run,
    dispose: hall.dispose,
  };
}

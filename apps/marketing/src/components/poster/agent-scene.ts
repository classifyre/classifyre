import {
  BoxGeometry,
  CylinderGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  type Group,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import {
  fall,
  FLOOR,
  glide,
  HERO,
  lines,
  openFactory,
  print,
  ramp,
  sign,
  type Playable,
} from "@site/src/components/poster/factory";
import { ACCENT, fit, INK } from "@site/src/components/poster/tin-scene";

/**
 * The agent: a small steel robot at the same belt. A request comes in on a
 * card, it reads it, stamps it, and the card turns round to show the answer.
 */

export interface Card {
  ask: string;
  answer: string;
  note: string;
  /** ok: done. hidden: done, with names under a slab. you: left to a person. */
  kind: "ok" | "hidden" | "you";
}

export interface AgentScene extends Playable {
  /** What is written on its chest. */
  name(text: string): void;
  play(card: Card): void;
}

/** How far a card rides off to be out of the picture. */
const AWAY = 9;
const W = 3.5;
const H = 1.74;
const PIXEL = 280;

function front(card: Card) {
  return print(W * PIXEL, H * PIXEL, (c) => {
    c.fillStyle = "#fff";
    c.fillRect(0, 0, W * PIXEL, H * PIXEL);
    c.fillStyle = INK;
    c.font = `120px ${HERO}`;
    c.textBaseline = "alphabetic";
    lines(c, card.ask.toUpperCase(), 58, 150, W * PIXEL - 116, 128);
  });
}

function back(card: Card) {
  return print(W * PIXEL, H * PIXEL, (c) => {
    const w = W * PIXEL;
    const h = H * PIXEL;
    const done = card.kind === "ok";
    c.fillStyle = done ? INK : "#fff";
    c.fillRect(0, 0, w, h);
    let left = 58;
    if (card.kind === "you") {
      // The stripes of a barrier: it stops here until somebody comes.
      c.save();
      c.beginPath();
      c.rect(0, 0, 96, h);
      c.clip();
      c.fillStyle = INK;
      c.fillRect(0, 0, 96, h);
      c.strokeStyle = ACCENT;
      c.lineWidth = 34;
      for (let y = -60; y < h + 160; y += 88) {
        c.beginPath();
        c.moveTo(-20, y + 60);
        c.lineTo(120, y - 60);
        c.stroke();
      }
      c.restore();
      left = 142;
    }
    let y = 204;
    if (card.kind === "hidden") {
      // The names, each under its slab.
      c.fillStyle = INK;
      [470, 330].forEach((long, n) => c.fillRect(58, 48 + n * 66, long, 48));
      y = 318;
    }
    c.fillStyle = done ? ACCENT : INK;
    fit(
      c,
      card.answer.toUpperCase(),
      card.kind === "hidden" ? 136 : 196,
      w - left - 50,
      HERO,
    );
    c.fillText(card.answer.toUpperCase(), left, y);
    c.fillStyle = done ? "#fff" : INK;
    c.font = '600 46px "IBM Plex Sans", sans-serif';
    lines(c, card.note, left, y + 78, w - left - 50, 56);
  });
}

export async function createAgent(
  canvas: HTMLCanvasElement,
  first: { name: string; card: Card },
  options: { still: boolean; aside: () => boolean },
): Promise<AgentScene> {
  const hall = await openFactory(canvas);
  const { steel, plate, dull, enamel, glow, put, group, keep } = hall;
  const belt = hall.belt(-24, 24);

  const shell = keep(
    new MeshStandardMaterial({
      color: "#f1f0ec",
      metalness: 0.05,
      roughness: 0.28,
    }),
  );

  /* ── The robot ─────────────────────────────────────────────── */

  const robot = group(0, 0, -2.3);
  put(new CylinderGeometry(1.5, 1.7, 0.4, 48), dull, 0, FLOOR + 0.1, 0, robot);
  put(
    new RoundedBoxGeometry(3.1, 2.5, 1.7, 5, 0.22),
    plate,
    0,
    FLOOR + 1.5,
    0,
    robot,
  );
  put(
    new RoundedBoxGeometry(2.5, 0.74, 0.12, 3, 0.05),
    steel,
    0,
    0.78,
    0.86,
    robot,
  );
  const tag = keep(new MeshBasicMaterial());
  put(new PlaneGeometry(2.34, 0.6), tag, 0, 0.93, 0.93, robot);
  const neck = new TorusGeometry(0.42, 0.09, 14, 40);
  neck.rotateX(Math.PI / 2);
  for (let n = 0; n < 3; n += 1) put(neck, dull, 0, 1.48 + n * 0.15, 0, robot);

  const head = group(0, 2.62, 0, robot);
  put(new RoundedBoxGeometry(2.7, 1.62, 1.6, 6, 0.3), shell, 0, 0, 0, head);
  put(new RoundedBoxGeometry(2.3, 1.06, 0.1, 4, 0.05), steel, 0, 0, 0.78, head);
  put(
    new RoundedBoxGeometry(2.16, 0.92, 0.1, 4, 0.05),
    enamel,
    0,
    0,
    0.82,
    head,
  );
  const ear = new CylinderGeometry(0.34, 0.4, 0.26, 32);
  ear.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    put(ear, steel, side * 1.42, 0, 0, head);
    const cap = new CylinderGeometry(0.16, 0.16, 0.3, 24);
    cap.rotateZ(Math.PI / 2);
    put(cap, glow, side * 1.45, 0, 0, head);
  }
  put(new CylinderGeometry(0.045, 0.045, 0.55, 12), steel, 0, 1.05, 0, head);
  const lamp = put(
    new SphereGeometry(0.15, 24, 16),
    keep(new MeshBasicMaterial({ color: ACCENT })),
    0,
    1.38,
    0,
    head,
  );
  const eyes = group(0, 0, 0.9, head);
  const lids = [-1, 1].map((side) =>
    put(
      new RoundedBoxGeometry(0.42, 0.56, 0.06, 3, 0.03),
      glow,
      side * 0.5,
      0,
      0,
      eyes,
    ),
  );

  /* Its arm: a piston that carries a stamp. */
  const arm = group(2.05, 1.1, 0.3, robot);
  put(new SphereGeometry(0.36, 32, 24), steel, -0.25, 0, 0, arm);
  const tube = new CylinderGeometry(0.17, 0.17, 1, 24);
  tube.rotateZ(Math.PI / 2);
  tube.translate(0.5, 0, 0);
  const reach = put(tube, steel, -0.2, 0, 0, arm);
  const hand = group();
  const block = new CylinderGeometry(0.42, 0.5, 0.36, 40);
  block.rotateX(Math.PI / 2);
  put(block, enamel, 0, 0, 0, hand);
  const pad = new CylinderGeometry(0.44, 0.44, 0.08, 40);
  pad.rotateX(Math.PI / 2);
  put(pad, glow, 0, 0, -0.2, hand);
  const grip = new CylinderGeometry(0.16, 0.16, 0.55, 24);
  grip.rotateX(Math.PI / 2);
  put(grip, steel, 0, 0, 0.4, hand);

  /* ── The cards ─────────────────────────────────────────────── */

  function holder() {
    const all: Group = group(AWAY, 0, 0.35);
    put(new BoxGeometry(1.5, 0.16, 0.8), steel, 0, FLOOR + 0.09, 0, all);
    put(new BoxGeometry(0.16, 0.4, 0.16), steel, 0, FLOOR + 0.28, 0, all);
    hall.pool(3.6, 1.8, all);
    const turn = group(0, FLOOR + 0.42 + H / 2, 0, all);
    put(new BoxGeometry(W + 0.1, H + 0.1, 0.07), steel, 0, 0, 0, turn);
    const ask = keep(new MeshBasicMaterial());
    const answer = keep(new MeshBasicMaterial());
    put(new PlaneGeometry(W, H), ask, 0, 0, 0.045, turn);
    put(new PlaneGeometry(W, H), answer, 0, 0, -0.045, turn).rotation.y =
      Math.PI;
    return { all, turn, ask, answer };
  }
  const cards = [holder(), holder()];
  let now = 0;
  let come = 0;

  function dress(slot: number, card: Card) {
    const it = cards[slot];
    if (!it) return;
    it.ask.map?.dispose();
    it.answer.map?.dispose();
    it.ask.map = front(card);
    it.answer.map = back(card);
    it.ask.needsUpdate = it.answer.needsUpdate = true;
  }

  function label(text: string) {
    tag.map?.dispose();
    tag.map = sign(text, INK, "#fff", 1024, 262);
    tag.needsUpdate = true;
  }

  label(first.name);
  dress(0, first.card);
  dress(1, first.card);

  /** Seconds into the current card. */
  let at = options.still ? 99 : 0;
  let clock = 0;

  function paint() {
    const arrive = fall(Math.min(1, Math.max(0, at - 0.15) / 0.75));
    const leave = glide(Math.min(1, at / 0.7));
    const look = ramp(at, 0.55, 0.85) - ramp(at, 1.9, 2.3);
    const strike = ramp(at, 1.4, 1.62) - ramp(at, 1.72, 2.05);
    const flip = ramp(at, 1.85, 2.4);
    belt.move((come + leave) * AWAY);

    const it = cards[now];
    const gone = cards[1 - now];
    if (it) {
      it.all.visible = true;
      it.all.position.set(0, (1 - arrive) * 7, 0.35);
      it.turn.rotation.y = flip * Math.PI;
      it.turn.rotation.z = strike > 0.85 ? -0.02 : 0;
    }
    if (gone) {
      gone.all.position.set(leave * AWAY, 0, 0.35);
      gone.all.visible = come > 0 && at < 0.7;
      gone.turn.rotation.y = Math.PI;
    }

    // It follows the card in, reads it line by line, then looks up again.
    const follow = at < 0.75 ? Math.sin(leave * Math.PI) * 0.55 : 0;
    head.rotation.set(look * 0.2, follow + Math.sin(clock * 1.1) * 0.03, 0);
    head.position.y = 2.62 + Math.sin(clock * 2.2) * 0.018;
    const lineAt = Math.floor(Math.max(0, at - 0.7) * 8);
    eyes.position.x =
      follow * 0.5 + (look > 0.5 ? ((lineAt % 4) - 1.5) * 0.1 : 0);
    eyes.position.y = -look * 0.13;
    const blink = clock % 3.4 < 0.12 ? 0.12 : 1;
    for (const lid of lids) lid.scale.y = blink * (1 - look * 0.32);
    lamp.material.color.set(look > 0.5 && lineAt % 2 ? "#fff" : INK);

    // From its rest beside the body to the corner of the card, and back.
    hand.position.set(
      2.95 - strike * 1.75,
      1.45 - strike * 0.95,
      0.1 + strike * 0.62,
    );
    const from = arm.position;
    const dx = hand.position.x - from.x;
    const dy = hand.position.y - from.y;
    const dz = hand.position.z + 0.35 - (from.z + robot.position.z);
    reach.rotation.set(
      0,
      Math.atan2(-dz, Math.hypot(dx, dy)),
      Math.atan2(dy, dx),
      "ZYX",
    );
    reach.scale.x = Math.hypot(dx, dy, dz);

    const { aspect } = hall.camera;
    const jolt = strike > 0.9 ? -0.03 : 0;
    // Beside the words the robot stands in the right half of a wide picture.
    if (options.aside()) {
      const tall = Math.max(7.5, 13.8 / aspect);
      hall.aim(-tall * aspect * 0.235, FLOOR - 0.62, tall, jolt);
    } else hall.aim(0.25, FLOOR - 0.62, Math.max(6.1, 6.4 / aspect), jolt);
  }

  hall.open(paint, (_, passed) => {
    at += passed;
    clock += passed;
    // It breathes and blinks as long as somebody is looking.
    return !options.still;
  });

  return {
    name(text) {
      label(text);
      hall.draw();
    },
    play(card) {
      if (options.still) {
        dress(now, card);
        at = 99;
        hall.draw();
        return;
      }
      now = 1 - now;
      come += 1;
      dress(now, card);
      at = 0;
      hall.wake();
    },
    run: hall.run,
    dispose() {
      for (const it of cards) {
        it.ask.map?.dispose();
        it.answer.map?.dispose();
      }
      tag.map?.dispose();
      hall.dispose();
    },
  };
}

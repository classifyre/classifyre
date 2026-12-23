import { BoxGeometry, CylinderGeometry, PlaneGeometry } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import {
  fall,
  FLOOR,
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
 * One record from each CRM, on plates that turn over. In front the address,
 * on the back its code. The plates with the same code slide together and are
 * clamped into one person; the other one stays by itself.
 */

export interface MatchLabels {
  records: readonly { crm: string; email: string; code: string }[];
  same: string;
}

const W = 6.4;
const H = 1.06;

export function createMatch(
  canvas: HTMLCanvasElement,
  labels: MatchLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, enamel, put, face, group } = hall;
    const count = labels.records.length;
    const gap = 0.24;
    const base = FLOOR + 0.55;
    const slot = (n: number) => base + H / 2 + (count - 1 - n) * (H + gap);
    const code = labels.records[0]?.code;
    const alike = labels.records.map((record) => record.code === code);
    const high = count * (H + gap);

    put(
      new RoundedBoxGeometry(W + 1.4, 0.36, 1.4, 4, 0.06),
      plate,
      0,
      FLOOR + 0.18,
      -0.2,
    );
    hall.pool(W + 3, 3);
    for (const side of [-1, 1]) {
      put(
        new CylinderGeometry(0.13, 0.13, high + 1.5, 28),
        steel,
        side * (W / 2 + 0.34),
        base + high / 2 + 0.45,
        -0.3,
      );
    }
    put(
      new RoundedBoxGeometry(W + 1.1, 0.26, 0.4, 4, 0.06),
      steel,
      0,
      base + high + 1.2,
      -0.3,
    );

    const side = (name: string, text: string, turned: boolean) =>
      face(
        print(1280, 212, (c) => {
          c.fillStyle = turned ? INK : "#fff";
          c.fillRect(0, 0, 1280, 212);
          c.fillStyle = turned ? "#fff" : INK;
          fit(c, name.toUpperCase(), 104, 400, HERO);
          c.fillText(name.toUpperCase(), 44, 143);
          if (turned) c.fillStyle = ACCENT;
          c.font = `600 68px "IBM Plex Sans", sans-serif`;
          if (turned) fit(c, text, 116, 740, HERO);
          c.fillText(text, 500, turned ? 147 : 130);
        }),
      );
    const plates = labels.records.map((record, n) => {
      const all = group(0, slot(n), 0);
      const turn = group(0, 0, 0, all);
      put(new RoundedBoxGeometry(W, H, 0.16, 4, 0.05), steel, 0, 0, 0, turn);
      put(
        new PlaneGeometry(W - 0.12, H - 0.12),
        side(record.crm, record.email, false),
        0,
        0,
        0.085,
        turn,
      );
      const back = put(
        new PlaneGeometry(W - 0.12, H - 0.12),
        side(record.crm, record.code, true),
        0,
        0,
        -0.085,
        turn,
      );
      back.rotation.x = Math.PI;
      for (const at of [-1, 1])
        put(
          new BoxGeometry(0.4, 0.3, 0.3),
          enamel,
          at * (W / 2 + 0.3),
          0,
          -0.2,
          all,
        );
      return { all, turn };
    });

    /* Where each plate goes when the equal ones come together. */
    const matched = alike.filter(Boolean).length;
    let up = 0;
    const joined = alike.map((is) => {
      if (!is) return slot(count - 1);
      const y = slot(0) - up * (H + 0.02);
      up += 1;
      return y;
    });
    const tallest = matched * (H + 0.02);
    const verdict = group(0, 0, 0.36);
    put(
      new RoundedBoxGeometry(3.9, 0.94, 0.18, 4, 0.06),
      steel,
      0,
      0,
      0,
      verdict,
    );
    put(
      new PlaneGeometry(3.74, 0.78),
      face(sign(labels.same, "#fff", INK, 1024, 214)),
      0,
      0,
      0.095,
      verdict,
    );
    const clamps = [-1, 1].map((at) => {
      const all = group(0, slot(0) - tallest / 2 + H / 2, 0, hall.scene);
      put(
        new BoxGeometry(0.2, tallest + 0.16, 0.5),
        enamel,
        at * (W / 2 + 0.02),
        0,
        0.02,
        all,
      );
      return { all, at };
    });

    return {
      long: 2.2,
      paint(t, state, before) {
        const from = Math.max(0, before);
        /* Turned over in settings 1 and 2, together in 2. */
        plates.forEach(({ all, turn }, n) => {
          const flip =
            state > 0 === from > 0
              ? Number(state > 0)
              : state > 0
                ? ramp(t, 0.15 + n * 0.12, 0.65 + n * 0.12)
                : 1 - ramp(t, 0.15 + n * 0.08, 0.6 + n * 0.08);
          turn.rotation.x = flip * Math.PI;
          const wait = from === 0 && state === 2 ? 0.9 : 0.1;
          const meet =
            (state === 2) === (from === 2)
              ? Number(state === 2)
              : state === 2
                ? ramp(t, wait, wait + 0.55)
                : 1 - ramp(t, 0, 0.45);
          const target = joined[n] ?? slot(n);
          all.position.y = slot(n) + (target - slot(n)) * meet;
          // The odd one steps back to let the others pass.
          all.position.z = alike[n] ? 0 : -Math.sin(meet * Math.PI) * 0.9;
        });
        const done = from === 0 ? 1.45 : 0.65;
        const down =
          state === 2
            ? fall(Math.max(0, Math.min(1, (t - done) / 0.5)))
            : 1 - ramp(t, 0, 0.3);
        const on = state === 2 || from === 2 ? down : 0;
        verdict.visible = on > 0;
        verdict.position.y = base + high + 0.42 + (1 - on) * 3.5;
        for (const { all, at } of clamps) {
          const grip =
            state === 2
              ? ramp(t, done - 0.1, done + 0.15)
              : from === 2
                ? 1 - ramp(t, 0, 0.2)
                : 0;
          all.visible = grip > 0;
          all.position.x = at * (1 - grip) * 0.8;
        }
        const tall = Math.max(high + 2.3, (W + 1.5) / hall.camera.aspect);
        hall.aim(0, FLOOR - 0.35, tall);
      },
    };
  });
}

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
 * A leak, from the alert to the answer: the file that got out drops into the
 * rack above; a lamp goes along the drawer and lifts out its copies; they
 * join it in one case; and a report lands on it that waits for a person.
 */

export interface RackLabels {
  leaked: string;
  tag: string;
  files: readonly { name: string; copy: boolean }[];
  caseName: string;
  draft: string;
}

const CARD = 1.2;
const LONG = 1.75;

export function createRack(
  canvas: HTMLCanvasElement,
  labels: RackLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, dull, enamel, glow, off, put, face, group, keep } =
      hall;
    const count = labels.files.length;
    const step = 1.3;
    const wide = step * count + 0.3;

    /* The drawer. */
    put(new BoxGeometry(wide, 0.95, 0.12), plate, 0, FLOOR + 0.48, 0.95);
    put(new BoxGeometry(wide, 0.12, 2), plate, 0, FLOOR + 0.06, 0);
    put(new BoxGeometry(wide, 1.25, 0.12), dull, 0, FLOOR + 0.62, -0.95);
    put(new BoxGeometry(wide + 0.1, 0.09, 0.2), steel, 0, FLOOR + 0.97, 0.95);
    for (const side of [-1, 1])
      put(
        new BoxGeometry(0.12, 0.95, 2),
        plate,
        (side * wide) / 2,
        FLOOR + 0.48,
        0,
      );
    hall.pool(wide + 2, 3.4);

    const sheet = (name: string, ground: string, ink: string) =>
      face(
        print(360, 525, (c) => {
          c.fillStyle = ground;
          c.fillRect(0, 0, 360, 525);
          c.fillStyle = ink;
          // The name on top, where it shows above the edge of the drawer.
          const [first = "", ...rest] = name.toUpperCase().split(" ");
          fit(c, first, 86, 310, HERO);
          c.fillText(first, 26, 96);
          fit(c, rest.join(" ") || " ", 86, 310, HERO);
          c.fillText(rest.join(" "), 26, 180);
          for (let n = 0; n < 5; n += 1)
            c.fillRect(26, 250 + n * 50, n % 2 ? 210 : 300, 14);
        }),
      );
    const card = () => {
      const all = group();
      put(
        new RoundedBoxGeometry(CARD, LONG, 0.08, 2, 0.03),
        steel,
        0,
        0,
        0,
        all,
      );
      return all;
    };

    /* The rack: a place for the leak, and one for each copy. */
    const copies = labels.files.filter((file) => file.copy).length;
    const slots = copies + 1;
    const rackY = FLOOR + 4.62;
    const rackW = slots * step + 0.35;
    const slotX = (n: number) => (n - (slots - 1) / 2) * step;
    put(
      new BoxGeometry(rackW, 0.14, 0.7),
      steel,
      0,
      rackY - LONG / 2 - 0.13,
      0,
    );
    put(new BoxGeometry(rackW, LONG + 0.66, 0.1), enamel, 0, rackY + 0.2, -0.3);
    for (const side of [-1, 1]) {
      put(
        new BoxGeometry(0.1, LONG + 0.66, 0.7),
        plate,
        (side * rackW) / 2,
        rackY + 0.2,
        0,
      );
      put(
        new CylinderGeometry(0.05, 0.05, 3, 12),
        steel,
        side * (rackW / 2 - 0.4),
        rackY + LONG / 2 + 1.9,
        -0.1,
      );
    }
    const plaque = put(
      new PlaneGeometry(2.4, 0.5),
      face(sign(labels.caseName, ACCENT, INK, 960, 200)),
      0,
      rackY + LONG / 2 + 0.3,
      0.02,
    );

    /* Its edges, in light: black steel on a black page needs them. */
    put(
      new BoxGeometry(rackW + 0.1, 0.06, 0.06),
      glow,
      0,
      rackY - LONG / 2 - 0.13,
      0.37,
    );
    put(new BoxGeometry(wide + 0.1, 0.06, 0.06), glow, 0, FLOOR + 0.97, 1.06);

    const leak = card();
    put(
      new PlaneGeometry(CARD - 0.08, LONG - 0.08),
      sheet(labels.leaked, "#fff", INK),
      0,
      0,
      0.045,
      leak,
    );
    const tag = put(
      new PlaneGeometry(1.24, 0.42),
      face(sign(labels.tag, "#e5202a", "#fff", 720, 244)),
      0.06,
      -0.5,
      0.1,
      leak,
    );
    tag.rotation.z = 0.12;

    let nth = 0;
    const files = labels.files.map((file, n) => {
      const all = card();
      const rest = sheet(file.name, "#fff", INK);
      const lit = sheet(file.name, ACCENT, INK);
      const mesh = put(
        new PlaneGeometry(CARD - 0.08, LONG - 0.08),
        rest,
        0,
        0,
        0.045,
        all,
      );
      if (file.copy) nth += 1;
      return {
        all,
        mesh,
        rest,
        lit,
        copy: file.copy,
        nth,
        x: (n - (count - 1) / 2) * step,
      };
    });

    /* The lamp. */
    const probe = group(0, FLOOR + 3.05, 0.5);
    put(
      new RoundedBoxGeometry(0.9, 0.34, 0.6, 3, 0.06),
      enamel,
      0,
      0,
      0,
      probe,
    );
    const mouth = put(
      new BoxGeometry(0.66, 0.07, 0.4),
      glow,
      0,
      -0.19,
      0,
      probe,
    );
    put(new BoxGeometry(wide + 1, 0.1, 0.1), steel, 0, FLOOR + 3.25, 0.2);
    const cone = put(
      new CylinderGeometry(0.3, 0.7, 1.9, 32, 1, true),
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
      -1.15,
      0,
      probe,
    );

    /* The report. */
    const report = group(0, 0, 0.5);
    put(new RoundedBoxGeometry(5.1, 1, 0.18, 4, 0.05), steel, 0, 0, 0, report);
    put(
      new PlaneGeometry(4.94, 0.84),
      face(sign(labels.draft, ACCENT, INK, 1400, 238)),
      0,
      0,
      0.095,
      report,
    );

    return {
      long: 2.9,
      paint(t, state, before) {
        // Only the way forward is played; backwards it simply stands there.
        const plays = state > before;
        const time = plays ? t : 99;
        const drop =
          state > 0 ? 1 : fall(Math.max(0, Math.min(1, (time - 0.2) / 0.7)));
        leak.position.set(slotX(0), rackY + (1 - drop) * 4.5, 0.1);
        tag.visible = state > 0 || time > 0.95;

        const sweep = state === 1 ? ramp(time, 0.3, 2) : state > 1 ? 1 : 0;
        const lampX = (sweep - 0.5) * (wide + 0.2);
        probe.position.x = lampX;
        cone.visible = state === 1 && time > 0.25 && time < 2.1;
        mouth.material = (cone.visible ? glow : off) as typeof mouth.material;

        files.forEach(({ all, mesh, rest, lit, copy, nth: n, x }) => {
          const seen = copy && (state > 1 || (state === 1 && lampX > x - 0.1));
          mesh.material = seen ? lit : rest;
          const low = FLOOR + 1.02;
          const lift = seen
            ? state > 1
              ? 1
              : ramp(Math.min(1, (lampX - x + 0.1) / 0.9), 0, 1)
            : 0;
          const go =
            !copy || state < 2
              ? 0
              : state > 2
                ? 1
                : glide(
                    Math.max(
                      0,
                      Math.min(1, (time - 0.15 - (n - 1) * 0.28) / 0.8),
                    ),
                  );
          const y = low + lift * 0.62;
          all.position.set(
            x + (slotX(n) - x) * go,
            y + (rackY - y) * go,
            0.1 + Math.sin(go * Math.PI) * 1.4,
          );
          all.rotation.z = Math.sin(go * Math.PI) * -0.12;
        });
        plaque.visible = state > 2 || (state === 2 && time > 1.2);

        const land =
          state === 3 ? fall(Math.max(0, Math.min(1, (time - 0.25) / 0.6))) : 0;
        report.visible = land > 0;
        report.position.y = rackY - 0.42 + (1 - land) * 4;
        report.rotation.z = 0.03;
        const hit = time - 0.55;
        const jolt =
          state === 3 && hit > 0 && hit < 0.35
            ? Math.sin(hit * 75) * Math.exp(-hit * 12) * 0.05
            : 0;
        const tall = Math.max(6.85, (wide + 0.8) / hall.camera.aspect);
        hall.aim(0, FLOOR - 0.35, tall, jolt);
      },
    };
  });
}

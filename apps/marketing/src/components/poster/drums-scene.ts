import {
  BoxGeometry,
  CylinderGeometry,
  LatheGeometry,
  MeshBasicMaterial,
  PlaneGeometry,
  RepeatWrapping,
  type Group,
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
import {
  ACCENT,
  fit,
  INK,
  LABEL_BOTTOM,
  LABEL_TOP,
  printShade,
  profile,
} from "@site/src/components/poster/tin-scene";

/**
 * The systems Classifyre reads, as drums with their logos on. A family rides
 * in, a lamp goes over it, and a flag comes up on each: scanned, or scanned
 * and open for SQL.
 */

export interface DrumLabels {
  families: readonly {
    drums: readonly { name: string; logo: HTMLImageElement; sql: boolean }[];
  }[];
  scan: string;
  sql: string;
}

const STEP = 2.62;
/** Off the picture, on either side. */
const AWAY = 24;

export function createDrums(
  canvas: HTMLCanvasElement,
  labels: DrumLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, enamel, glow, off, put, face, group, keep } = hall;
    const belt = hall.belt(-AWAY * 1.5, AWAY * 1.5);
    const rail = FLOOR + 4.35;
    put(new BoxGeometry(AWAY * 3, 0.26, 0.4), hall.plate, 0, rail, 0.2);

    const body = new LatheGeometry(profile(), 72);
    const height = LABEL_TOP - LABEL_BOTTOM;
    const around = new CylinderGeometry(1.006, 1.006, height, 72, 1, true);
    const over = new CylinderGeometry(
      1.01,
      1.01,
      height,
      48,
      1,
      true,
      -Math.PI / 2,
      Math.PI,
    );
    const dusk = keep(
      new MeshBasicMaterial({
        map: keep(print(512, 1, (c) => c.drawImage(printShade(), 0, 0))),
        transparent: true,
        depthWrite: false,
      }),
    );
    const flags = {
      scan: face(sign(labels.scan, "#fff", INK, 640, 190)),
      sql: face(sign(labels.sql, ACCENT, INK, 640, 190)),
    };

    const families = labels.families.map((family) => {
      const all: Group = group();
      const drums = family.drums.map((drum, n) => {
        const one = group(
          (n - (family.drums.length - 1) / 2) * STEP,
          0,
          0,
          all,
        );
        put(body, steel, 0, 0, 0, one);
        const paper = print(560, 670, (c) => {
          c.fillStyle = "#fff";
          c.fillRect(0, 0, 560, 670);
          c.fillStyle = drum.sql ? ACCENT : "#dedcd6";
          c.fillRect(0, 0, 560, 74);
          const { width, height: tall } = drum.logo;
          const size = 270 / Math.max(width, tall, 1);
          c.drawImage(
            drum.logo,
            280 - (width * size) / 2,
            270 - (tall * size) / 2,
            width * size,
            tall * size,
          );
          c.fillStyle = INK;
          c.textAlign = "center";
          fit(c, drum.name.toUpperCase(), 118, 440, HERO);
          c.fillText(drum.name.toUpperCase(), 280, 560);
        });
        paper.wrapS = RepeatWrapping;
        paper.repeat.x = 4;
        const label = put(
          around,
          face(paper),
          0,
          (LABEL_TOP + LABEL_BOTTOM) / 2,
          0,
          one,
        );
        label.rotation.y = -Math.PI / 4;
        put(over, dusk, 0, (LABEL_TOP + LABEL_BOTTOM) / 2, 0, one).renderOrder =
          2;
        hall.pool(3.2, 2.9, one);
        const flag = group(0, 0, -0.2, one);
        put(
          new CylinderGeometry(0.045, 0.045, 1.4, 12),
          steel,
          0,
          -0.75,
          0,
          flag,
        );
        put(
          new RoundedBoxGeometry(1.8, 0.58, 0.1, 3, 0.03),
          steel,
          0,
          0,
          0,
          flag,
        );
        put(
          new PlaneGeometry(1.72, 0.5),
          drum.sql ? flags.sql : flags.scan,
          0,
          0,
          0.055,
          flag,
        );
        return { one, flag };
      });
      return { all, drums };
    });

    const probe = group(0, rail - 0.36, 0.2);
    put(
      new RoundedBoxGeometry(1.5, 0.42, 0.9, 4, 0.07),
      enamel,
      0,
      0,
      0,
      probe,
    );
    const mouth = put(
      new BoxGeometry(1.2, 0.08, 0.6),
      glow,
      0,
      -0.23,
      0,
      probe,
    );
    const cone = put(
      new CylinderGeometry(0.55, 1.2, 3.4, 40, 1, true),
      keep(
        new MeshBasicMaterial({
          map: keep(
            print(8, 64, (c) => {
              const fade = c.createLinearGradient(0, 0, 0, 64);
              fade.addColorStop(0, "rgb(183 255 0 / 0.6)");
              fade.addColorStop(1, "rgb(183 255 0 / 0.03)");
              c.fillStyle = fade;
              c.fillRect(0, 0, 8, 64);
            }),
          ),
          transparent: true,
          depthWrite: false,
        }),
      ),
      0,
      -1.95,
      0,
      probe,
    );

    let rolled = 0;
    let last = -1;
    return {
      long: 3.1,
      paint(t, state, before) {
        if (state !== last) {
          last = state;
          rolled += AWAY;
        }
        const come = glide(Math.min(1, t / 1.15));
        belt.move(rolled + come * AWAY);
        const size = labels.families[state]?.drums.length ?? 1;
        const reach = ((size - 1) / 2) * STEP + 1.4;
        const sweep = ramp(t, 1.05, 2.3);
        probe.position.x = -reach + sweep * reach * 2;
        cone.visible = t > 1.05 && t < 2.35;
        mouth.material = (cone.visible ? glow : off) as typeof mouth.material;
        families.forEach(({ all, drums }, n) => {
          all.visible = n === state || (n === before && t < 1.15);
          all.position.x = n === state ? (come - 1) * AWAY : come * AWAY;
          drums.forEach(({ one, flag }) => {
            const past = (probe.position.x - one.position.x + 0.2) / 1.2;
            const up = n !== state ? 1 : fall(Math.max(0, Math.min(1, past)));
            flag.visible = up > 0;
            flag.position.y = 0.9 + up * 0.98;
            const swing =
              t < 1.15 && n === state ? Math.sin(come * Math.PI) * -0.06 : 0;
            one.rotation.z = swing;
          });
        });
        // As many drums as the width allows, and never tiny ones.
        const tall = Math.max(5.15, 7.9 / hall.camera.aspect);
        // On a phone the camera goes along with the lamp.
        const room = Math.max(0, reach + 0.1 - (tall * hall.camera.aspect) / 2);
        const at = Math.max(-room, Math.min(room, probe.position.x));
        hall.aim(at, FLOOR - 0.66, tall);
      },
    };
  });
}

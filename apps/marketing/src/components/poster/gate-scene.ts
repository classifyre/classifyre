import {
  BoxGeometry,
  CylinderGeometry,
  MeshBasicMaterial,
  PlaneGeometry,
  SphereGeometry,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import { FLOOR, glide, ramp, sign } from "@site/src/components/poster/factory";
import {
  createMachine,
  type MachineOptions,
} from "@site/src/components/poster/machine";
import { capsuleMaker } from "@site/src/components/poster/post-scene";
import { ACCENT, INK } from "@site/src/components/poster/tin-scene";

/**
 * The gate on the other side. It reads the seal of what comes along the belt.
 * The right one goes through. One that was changed, and one that is an old
 * copy, are pushed off the belt.
 */

export interface GateLabels {
  gate: string;
  /** What the gate says: genuine, changed, too old. */
  verdicts: readonly string[];
}

const RED = "#e5202a";
const clamp = (t: number) => Math.max(0, Math.min(1, t));
const GATE = 1.1;
const STOP = -1.05;
const HIGH = FLOOR + 1.14;

export function createGate(
  canvas: HTMLCanvasElement,
  labels: GateLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, dull, enamel, glow, off, put, face, group, keep } =
      hall;
    const red = keep(new MeshBasicMaterial({ color: RED }));
    const belt = hall.belt(-13, 13);

    /* The gate. */
    const post = new RoundedBoxGeometry(0.7, 3.5, 0.6, 4, 0.05);
    for (const z of [-1.25, 1.25]) put(post, plate, GATE, FLOOR + 1.75, z);
    put(
      new RoundedBoxGeometry(4.6, 1.55, 3.3, 4, 0.07),
      steel,
      GATE,
      FLOOR + 4.1,
      0,
    );
    const title = put(
      new PlaneGeometry(4.2, 0.52),
      face(sign(labels.gate, INK, "#fff", 1500, 186)),
      GATE,
      FLOOR + 4.48,
      1.66,
    );
    title.renderOrder = 1;
    const says = [
      face(sign("", "#101010", "#fff", 1500, 230)),
      ...labels.verdicts.map((verdict, n) =>
        face(sign(verdict, n ? RED : ACCENT, n ? "#fff" : INK, 1500, 230)),
      ),
    ];
    const say = put(
      new PlaneGeometry(4.2, 0.64),
      says[0] ?? enamel,
      GATE,
      FLOOR + 3.82,
      1.66,
    );
    const lamps = [-1, 1].map((s) =>
      put(
        new SphereGeometry(0.17, 28, 18),
        off,
        GATE + s * 1.9,
        FLOOR + 5.02,
        0.9,
      ),
    );

    /* The door, and the light that reads the seal. */
    const door = put(
      new RoundedBoxGeometry(0.16, 2.2, 1.9, 3, 0.03),
      dull,
      GATE + 0.1,
      FLOOR + 1.15,
      0,
    );
    const beam = put(new BoxGeometry(1.5, 0.06, 0.06), glow, STOP, HIGH, 0.8);

    /* The arm behind the belt that pushes things away. */
    const arm = group(STOP, HIGH, -2.2);
    const rod = new CylinderGeometry(0.13, 0.13, 3.4, 24);
    rod.rotateX(Math.PI / 2);
    put(rod, steel, 0, 0, -1.9, arm);
    put(new RoundedBoxGeometry(0.9, 1.1, 0.2, 3, 0.05), steel, 0, 0, -0.2, arm);
    put(
      new RoundedBoxGeometry(1.5, 1.7, 1.2, 4, 0.06),
      plate,
      STOP,
      HIGH,
      -3.4,
    );

    const one = capsuleMaker(hall)();
    one.scale.setScalar(1.75);

    return {
      long: 4.6,
      paint(t, state) {
        const well = state === 0;
        const come = glide(clamp(t / 1.25));
        const read = ramp(t, 1.3, 2.05);
        const told = t > 2.1;
        const pass = well ? glide(clamp((t - 2.5) / 1.5)) : 0;
        const push = well ? 0 : glide(clamp((t - 2.6) / 0.35));
        const drop = well ? 0 : Math.max(0, t - 2.85);

        const x = -8.5 + come * (STOP + 8.5) + pass * 8.2;
        one.paint(state !== 1 || !told);
        one.position.set(
          x,
          HIGH - 0.24 - 9.8 * 0.5 * drop * drop,
          push * 2.1 + drop * 2.6,
        );
        one.rotation.x = drop * 2.4;
        one.visible = x < 8 && one.position.y > FLOOR - 6;
        belt.move(-8.5 + come * (STOP + 8.5) + pass * 8.2);

        door.position.y =
          FLOOR + 1.15 + (well ? 2.2 * glide(clamp((t - 2.15) / 0.4)) : 0);
        beam.visible = read > 0 && read < 1;
        beam.position.y = HIGH - 0.75 + read * 1.5;
        arm.position.z = -2.2 + push * (1 - ramp(t, 3.2, 3.7)) * 2.15;

        say.material = (says[told ? state + 1 : 0] ??
          enamel) as typeof say.material;
        for (const lamp of lamps)
          lamp.material = (
            !told ? off : well ? glow : red
          ) as typeof lamp.material;

        const tall = Math.max(6.4, 7.2 / hall.camera.aspect);
        const since = t - (well ? 2.55 : 2.95);
        hall.aim(
          0.1,
          FLOOR + 2.3 - tall / 2,
          tall,
          since > 0 && since < 0.35
            ? Math.sin(since * 75) * Math.exp(-since * 12) * 0.03
            : 0,
        );
      },
    };
  });
}

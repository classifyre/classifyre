import {
  CylinderGeometry,
  LatheGeometry,
  MeshBasicMaterial,
  Plane,
  RepeatWrapping,
  TorusGeometry,
  Vector3,
  type MeshStandardMaterial,
} from "three";

import { print } from "@site/src/components/poster/factory";
import type { Hall } from "@site/src/components/poster/machine";
import {
  ACCENT,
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
 * A tin that starts as a drawing in light and becomes steel from the ground
 * up. Its label can be plain, green and sealed, or not there yet.
 */
export function growingTin(
  hall: Hall,
  label: {
    name: string;
    /** The label before and after the seal. */
    sides: readonly [TinSide, TinSide];
    seal: string;
  },
) {
  const { steel, put, face, group, keep } = hall;
  hall.renderer.localClippingEnabled = true;

  /* The wish: a tin made of light. */
  const cage = group();
  const below = new Plane(new Vector3(0, 1, 0), 0);
  const above = new Plane(new Vector3(0, -1, 0), 0);
  const line = keep(
    new MeshBasicMaterial({ color: ACCENT, clippingPlanes: [below] }),
  );
  const hoop = new TorusGeometry(RADIUS, 0.028, 10, 72);
  hoop.rotateX(Math.PI / 2);
  for (const y of [-1.32, -0.96, -0.02, 0.92, 1.32])
    put(hoop, line, 0, y, 0, cage);
  const rod = new CylinderGeometry(0.02, 0.02, TALL - 0.06, 8);
  for (let n = 0; n < 14; n += 1) {
    const angle = (n / 14) * Math.PI * 2;
    put(rod, line, Math.cos(angle), 0, Math.sin(angle), cage);
  }

  /* The tin: the same steel, cut off at the height it has grown to. */
  const grown = keep((steel as MeshStandardMaterial).clone());
  grown.clippingPlanes = [above];
  const tin = group();
  put(new LatheGeometry(profile(), 80), grown, 0, 0, 0, tin);
  const height = LABEL_TOP - LABEL_BOTTOM;
  const mid = (LABEL_TOP + LABEL_BOTTOM) / 2;
  const around = new CylinderGeometry(1.006, 1.006, height, 80, 1, true);
  const [before, after] = label.sides.map((side, n) => {
    const texture = keep(print(8, 8, () => undefined));
    texture.image = printLabel(
      {
        name: label.name,
        seal: "",
        type: 118,
        band: n ? undefined : "#fff",
        sides: [side],
        room: n === 1,
      },
      0.7,
    );
    texture.wrapS = RepeatWrapping;
    texture.repeat.x = 4;
    texture.needsUpdate = true;
    return keep(
      new MeshBasicMaterial({ map: texture, clippingPlanes: [above] }),
    );
  });
  if (!before || !after) throw new Error("two labels are needed");
  const sleeve = group(0, 0, 0, tin);
  const paper = put<MeshBasicMaterial>(around, before, 0, mid, 0, sleeve);
  paper.rotation.y = -Math.PI / 4;
  const dusk = put(
    new CylinderGeometry(
      1.01,
      1.01,
      height,
      64,
      1,
      true,
      -Math.PI / 2,
      Math.PI,
    ),
    keep(
      new MeshBasicMaterial({
        map: keep(print(512, 1, (c) => c.drawImage(printShade(), 0, 0))),
        transparent: true,
        depthWrite: false,
        clippingPlanes: [above],
      }),
    ),
    0,
    mid,
    0,
    sleeve,
  );
  dusk.renderOrder = 2;
  const size = 0.68;
  const badge = put(
    new CylinderGeometry(
      1.018,
      1.018,
      size,
      24,
      1,
      true,
      0.18 - size / 2,
      size,
    ),
    face(
      print(512, 512, (c) => c.drawImage(printSeal(label.seal), 0, 0)),
      true,
    ),
    0,
    -0.6,
    0,
    sleeve,
  );
  badge.renderOrder = 3;

  const bottom = -TALL / 2 - 0.05;
  let sealed = false;
  let level = 0;
  return {
    cage,
    tin,
    /** Its label, to put on later. */
    sleeve,
    bottom,
    /** 0 is only light, 1 is all steel. */
    grow(to: number) {
      level = to;
      const height = bottom + to * (TALL + 0.1);
      below.constant = -height;
      above.constant = to > 0 ? height : bottom - 1;
      badge.visible = sealed && level > 0.5;
      cage.visible = to < 1;
    },
    seal(on: boolean) {
      paper.material = on ? after : before;
      sealed = on;
      // The seal is stuck on paper: without it there is nothing to hold it.
      badge.visible = sealed && level > 0.5;
    },
  };
}

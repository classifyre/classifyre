import {
  BoxGeometry,
  CylinderGeometry,
  LatheGeometry,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  type Group,
} from "three";

import {
  FLOOR,
  HERO,
  openFactory,
  print,
} from "@site/src/components/poster/factory";
import {
  ACCENT,
  INK,
  LABEL_BOTTOM,
  LABEL_TOP,
  printSeal,
  printShade,
  profile,
} from "@site/src/components/poster/tin-scene";

/**
 * The production line behind the sign-in page. `render.ts` opens this page and
 * takes the pictures. There is no perspective: the stylesheet tiles and moves
 * them (files/iam/theme/login/resources/css/login.css), and they only fit
 * together when a thing looks the same wherever it stands.
 */

/** Pixels of the page per unit of the scene. Keep in step with login.css. */
const PX = 85;
/** One pixel for each pixel of the page: it is a dim background, not a photo. */
const SHARP = 1;
/** How far the camera looks down. */
const TILT = 0.087;
/** From one tin on the belt to the next, and from slat to slat. */
const PITCH = 430;
const SLAT = 43;

/** Words that are the same in English and in German. */
const TABLES = [
  {
    name: "CRM",
    open: [
      ["Name", "Anna Berger"],
      ["Tel.", "0664 210 88"],
    ],
    masked: ["A••• B•••••", "•••• ••• 88"],
  },
  {
    name: "HR",
    open: [
      ["Name", "Jonas Weber"],
      ["IBAN", "AT61 1904"],
    ],
    masked: ["J•••• W••••", "AT•• ••••"],
  },
  {
    name: "Shop",
    open: [
      ["Name", "Lena Hofer"],
      ["E-Mail", "lena@…"],
    ],
    masked: ["L••• H••••", "••••@…"],
  },
] as const;

async function show() {
  const canvas = document.querySelector("canvas")!;
  const hall = await openFactory(canvas);
  const { renderer, scene, steel, plate, dull, glow, put, face, keep } = hall;
  const camera = new OrthographicCamera();
  camera.near = 1;
  camera.far = 120;
  camera.position.set(0, Math.sin(TILT) * 60, Math.cos(TILT) * 60);
  camera.lookAt(0, 0, 0);
  const all: Group[] = [];
  const part = () => {
    const made = hall.group();
    all.push(made);
    return made;
  };

  /** What `what` looks like between these edges, as a PNG. */
  const shoot = (
    what: Group,
    [left, right, bottom, top]: [number, number, number, number],
  ) => {
    for (const one of all) one.visible = one === what;
    renderer.setPixelRatio(1);
    renderer.setSize(
      Math.round((right - left) * PX * SHARP),
      Math.round((top - bottom) * PX * SHARP),
      false,
    );
    Object.assign(camera, { left, right, bottom, top });
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    return canvas.toDataURL("image/png");
  };

  const middle = (LABEL_TOP + LABEL_BOTTOM) / 2;
  const height = LABEL_TOP - LABEL_BOTTOM;

  /* ── The tins on the belt ──────────────────────────────────── */

  const body = new LatheGeometry(profile(), 96);
  const size = 0.66;
  const riders = [false, true].map((sealed) => {
    const row = part();
    TABLES.forEach((table, n) => {
      const x = ((n - 1) * PITCH) / PX;
      const tin = hall.group(x, 0, 0, row);
      put(body, steel, 0, 0, 0, tin);
      // Half the way round: the middle of the paper is what faces us.
      const paper = face(
        print(1400, 838, (c) => {
          c.fillStyle = "#fff";
          c.fillRect(0, 0, 1400, 838);
          if (sealed) {
            c.fillStyle = ACCENT;
            c.fillRect(0, 0, 1400, 212);
          }
          c.fillStyle = INK;
          c.fillRect(0, 212, 1400, 12);
          c.fillRect(0, 814, 1400, 24);
          c.textAlign = "center";
          c.font = `196px ${HERO}`;
          c.fillText(table.name.toUpperCase(), 700, 182);
          const [from, to] = [370, 1030];
          table.open.forEach(([key, value], r) => {
            const base = 372 + r * 178;
            c.fillStyle = INK;
            if (r) c.fillRect(from, base - 142, to - from, 5);
            c.font = `118px ${HERO}`;
            c.textAlign = "left";
            c.fillText(key, from, base);
            c.textAlign = "right";
            const shown = sealed ? table.masked[r]! : value;
            if (sealed) {
              const wide = c.measureText(shown).width + 44;
              c.fillRect(to - wide, base - 116, wide, 146);
              c.fillStyle = "#fff";
              c.fillText(shown, to - 22, base);
            } else c.fillText(shown, to, base);
          });
        }),
      );
      put(
        new CylinderGeometry(
          1.006,
          1.006,
          height,
          96,
          1,
          true,
          -Math.PI / 2,
          Math.PI,
        ),
        paper,
        0,
        middle,
        0,
        tin,
      );
      put(
        new CylinderGeometry(
          1.01,
          1.01,
          height,
          96,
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
          }),
        ),
        0,
        middle,
        0,
        tin,
      ).renderOrder = 2;
      if (sealed)
        put(
          new CylinderGeometry(
            1.02,
            1.02,
            size,
            32,
            1,
            true,
            -0.36 - size / 2,
            size,
          ),
          face(
            print(512, 512, (c) => c.drawImage(printSeal("OK"), 0, 0)),
            true,
          ),
          0,
          -0.86,
          0,
          tin,
        ).renderOrder = 3;
      hall.pool(3, 2.7, tin);
    });
    return row;
  });

  /* ── The belt ──────────────────────────────────────────────── */

  /** The slats run, everything else stands still: two pictures. */
  const cleat = SLAT / PX;
  const deep = 7.2;
  const slats = part();
  const top = put(
    new PlaneGeometry(cleat, deep),
    face(
      print(60, 90, (c) => {
        const far = c.createLinearGradient(0, 0, 0, 90);
        far.addColorStop(0, "#121211");
        far.addColorStop(1, "#2b2b29");
        c.fillStyle = far;
        c.fillRect(0, 0, 60, 90);
        c.fillStyle = "#4a4a46";
        c.fillRect(0, 0, 4, 90);
        c.fillStyle = "#050505";
        c.fillRect(4, 0, 5, 90);
      }),
    ),
    0,
    FLOOR,
    0,
    slats,
  );
  top.rotation.x = -Math.PI / 2;

  const frame = part();
  const bolts = 140 / PX;
  put(new BoxGeometry(20, 0.42, 0.12), plate, 0, FLOOR - 0.21, 3.6, frame);
  put(new BoxGeometry(20, 0.05, 0.06), glow, 0, FLOOR - 0.3, 3.67, frame);
  const bolt = new CylinderGeometry(0.065, 0.065, 0.06, 20);
  bolt.rotateX(Math.PI / 2);
  const roller = new CylinderGeometry(0.17, 0.17, 0.5, 28);
  roller.rotateX(Math.PI / 2);
  for (let n = -2; n <= 2; n += 1) {
    put(bolt, steel, n * bolts, FLOOR - 0.13, 3.68, frame);
    put(roller, dull, n * bolts, FLOOR - 0.56, 3.3, frame);
  }

  const at = (y: number, z = 0) => y * Math.cos(TILT) - z * Math.sin(TILT);
  const pictures: Record<string, () => string> = {
    "belt-open": () =>
      shoot(riders[0]!, [
        (-1.5 * PITCH) / PX,
        (1.5 * PITCH) / PX,
        at(FLOOR) - 18 / PX,
        at(FLOOR) + 246 / PX,
      ]),
    "belt-sealed": () =>
      shoot(riders[1]!, [
        (-1.5 * PITCH) / PX,
        (1.5 * PITCH) / PX,
        at(FLOOR) - 18 / PX,
        at(FLOOR) + 246 / PX,
      ]),
    "belt-slats": () =>
      shoot(slats, [
        -cleat / 2,
        cleat / 2,
        at(FLOOR) - 27 / PX,
        at(FLOOR) + 27 / PX,
      ]),
    "belt-frame": () =>
      shoot(frame, [
        -bolts / 2,
        bolts / 2,
        at(FLOOR, 3.6) - 68 / PX,
        at(FLOOR, 3.6) + 2 / PX,
      ]),
  };
  Object.assign(window, { pictures });
}

void show();

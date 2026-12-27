import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
} from "three";

import {
  ACCENT,
  fit,
  INK,
  studio,
  TALL,
} from "@site/src/components/poster/tin-scene";

/**
 * The hall all moving scenes of the home page are built in: one steel, one
 * belt, one light, one camera. A scene only draws while something moves.
 */

export const FLOOR = -TALL / 2;
export const HERO = '"League Gothic", sans-serif';
const FAR = 26;

export interface Playable {
  run(on: boolean): void;
  dispose(): void;
}

export type Draw = (c: CanvasRenderingContext2D) => void;

/** A picture for a surface. */
export function print(w: number, h: number, draw: Draw): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("no 2d canvas");
  draw(c);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** One line of capitals in the middle of a board. */
export function sign(
  text: string,
  ground: string,
  ink: string,
  w = 1024,
  h = 300,
) {
  return print(w, h, (c) => {
    c.fillStyle = ground;
    c.fillRect(0, 0, w, h);
    c.fillStyle = ink;
    c.textAlign = "center";
    c.textBaseline = "middle";
    fit(c, text.toUpperCase(), h * 0.86, w * 0.88, HERO);
    c.fillText(text.toUpperCase(), w / 2, h * 0.55);
  });
}

/** Text over several lines; returns where the next line would start. */
export function lines(
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  width: number,
  step: number,
): number {
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && c.measureText(next).width > width) {
      c.fillText(line, x, y);
      y += step;
      line = word;
    } else line = next;
  }
  c.fillText(line, x, y);
  return y + step;
}

/** 0 before `from`, 1 after `to`, and smooth in between. */
export function ramp(at: number, from: number, to: number) {
  const t = Math.max(0, Math.min(1, (at - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** Slow off its rest and slow into the next one. */
export function glide(t: number) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** A thing that falls: it arrives at 1 and bounces twice. */
export function fall(t: number) {
  if (t >= 1) return 1;
  if (t < 0.55) return (t / 0.55) ** 2;
  if (t < 0.83) return 1 - 0.14 * (1 - ((t - 0.69) / 0.14) ** 2);
  return 1 - 0.03 * (1 - ((t - 0.915) / 0.085) ** 2);
}

/**
 * What is drawn does not make the browser fetch its letters. These two stand
 * for the basic file of a font and for the one with the Polish letters, which
 * only the Polish pages have.
 */
export const LETTERS = "Ał";

/** Throws when WebGL is not there: the caller keeps the words. */
export async function openFactory(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  await document.fonts.load('100px "League Gothic"', LETTERS);
  const scene = new Scene();
  const light = studio(renderer);
  scene.environment = light.texture;
  const camera = new PerspectiveCamera(14, 1, 1, 90);
  const extras: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(thing: T): T => {
    extras.push(thing);
    return thing;
  };

  // The wear of a real machine: fine scratches and stains in the shine.
  const worn = keep(
    print(256, 256, (c) => {
      c.fillStyle = "#8a8a8a";
      c.fillRect(0, 0, 256, 256);
      let seed = 7;
      const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let n = 0; n < 260; n += 1) {
        c.fillStyle = `rgb(${next() > 0.5 ? "255 255 255" : "0 0 0"} / ${(next() * 0.16).toFixed(3)})`;
        c.fillRect(next() * 256, next() * 256, next() * 90, 1 + next());
      }
    }),
  );
  worn.wrapS = worn.wrapT = RepeatWrapping;

  const steel = keep(
    new MeshStandardMaterial({
      color: "#cfcdc7",
      metalness: 1,
      roughness: 0.24,
    }),
  );
  const plate = keep(
    new MeshStandardMaterial({
      color: "#b5b3ad",
      metalness: 1,
      roughness: 0.62,
      roughnessMap: worn,
    }),
  );
  const dull = keep(
    new MeshStandardMaterial({
      color: "#77756f",
      metalness: 1,
      roughness: 0.5,
    }),
  );
  const enamel = keep(
    new MeshStandardMaterial({
      color: "#121212",
      metalness: 0.25,
      roughness: 0.3,
    }),
  );
  const rubber = keep(
    new MeshStandardMaterial({
      color: "#1b1b1a",
      metalness: 0,
      roughness: 0.65,
    }),
  );
  const glow = keep(new MeshBasicMaterial({ color: ACCENT }));
  const off = keep(new MeshBasicMaterial({ color: "#3b3b38" }));

  const put = <M extends Material>(
    shape: BufferGeometry,
    material: M,
    x = 0,
    y = 0,
    z = 0,
    parent: Object3D = scene,
  ) => {
    const mesh = new Mesh(shape, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  const face = (texture: Texture, seeThrough = false) =>
    keep(
      new MeshBasicMaterial({ map: keep(texture), transparent: seeThrough }),
    );

  const group = (x = 0, y = 0, z = 0, parent: Object3D = scene) => {
    const made = new Group();
    made.position.set(x, y, z);
    parent.add(made);
    return made;
  };

  /** A soft dark spot: what stands here, stands on something. */
  const soft = face(
    print(128, 128, (c) => {
      const spot = c.createRadialGradient(64, 64, 26, 64, 64, 63);
      spot.addColorStop(0, "rgb(0 0 0 / 0.9)");
      spot.addColorStop(1, "rgb(0 0 0 / 0)");
      c.fillStyle = spot;
      c.fillRect(0, 0, 128, 128);
    }),
    true,
  );
  soft.depthWrite = false;
  const pool = (w: number, d: number, parent: Object3D = scene) => {
    const mesh = put(
      new PlaneGeometry(w, d),
      soft,
      0,
      FLOOR + 0.012,
      0,
      parent,
    );
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  };

  /** The belt, with its rail, rollers and bolts. `move` drives it. */
  function belt(from: number, to: number) {
    const long = to - from;
    const middle = (from + to) / 2;
    const cleat = 1.1;
    const slats = keep(
      print(128, 8, (c) => {
        c.fillStyle = "#1a1a19";
        c.fillRect(0, 0, 128, 8);
        c.fillStyle = "#3a3a38";
        c.fillRect(0, 0, 12, 8);
        c.fillStyle = "#060606";
        c.fillRect(12, 0, 7, 8);
      }),
    );
    slats.wrapS = RepeatWrapping;
    slats.repeat.x = long / cleat;
    const top = keep(new MeshStandardMaterial({ map: slats, roughness: 0.6 }));
    put(new BoxGeometry(long, 0.16, 3), top, middle, FLOOR - 0.08, 0);
    put(new BoxGeometry(long, 0.36, 0.12), plate, middle, FLOOR - 0.24, 1.58);
    put(new BoxGeometry(long, 0.045, 0.05), glow, middle, FLOOR - 0.24, 1.65);
    const bolt = new CylinderGeometry(0.06, 0.06, 0.06, 12);
    bolt.rotateX(Math.PI / 2);
    const roller = new CylinderGeometry(0.15, 0.15, 3, 20);
    roller.rotateX(Math.PI / 2);
    for (let x = from + 0.5; x < to; x += 1.4) {
      put(bolt, steel, x, FLOOR - 0.13, 1.65);
      put(roller, dull, x, FLOOR - 0.52, 0.1);
    }
    return {
      move(by: number) {
        slats.offset.x = -((by / cleat) % 1);
      },
    };
  }

  let x = 0;
  let bottom = FLOOR - 0.62;
  let tall = 6;
  let shake = 0;
  let sway = 0;
  /** What the picture shows: its middle, its lower edge and its height. */
  function aim(nextX: number, nextBottom: number, nextTall: number, jolt = 0) {
    x = nextX;
    bottom = nextBottom;
    tall = nextTall;
    shake = jolt;
  }

  let paint: () => void = () => undefined;
  let step: (now: number, passed: number) => boolean = () => false;
  let running = false;
  let frame = 0;
  let last = 0;
  let gone = false;

  function draw() {
    if (gone) return;
    paint();
    camera.fov = (2 * Math.atan(tall / 2 / FAR) * 180) / Math.PI;
    camera.updateProjectionMatrix();
    camera.position.set(x + sway, 3.4 + shake, FAR);
    camera.lookAt(x, bottom + tall / 2 + shake, 0);
    renderer.render(scene, camera);
  }

  function tick(now: number) {
    const passed = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    const busy = step(now, passed);
    draw();
    frame = running && busy ? requestAnimationFrame(tick) : 0;
  }

  const wake = () => {
    if (!running || frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  const resized = new ResizeObserver(() => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    draw();
  });

  return {
    scene,
    camera,
    renderer,
    steel,
    plate,
    dull,
    enamel,
    rubber,
    glow,
    off,
    keep,
    put,
    face,
    group,
    pool,
    belt,
    aim,
    /** Look from a little further left or right. */
    lean(by: number) {
      sway = by;
    },
    draw,
    wake,
    isRunning: () => running,
    /** Everything is built: size the picture and show it. */
    open(
      onPaint: () => void,
      onStep: (now: number, passed: number) => boolean,
    ) {
      paint = onPaint;
      step = onStep;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      if (w && h) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
      }
      draw();
      resized.observe(canvas);
    },
    run(on: boolean) {
      running = on;
      if (on) wake();
      else {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    },
    dispose() {
      gone = true;
      running = false;
      cancelAnimationFrame(frame);
      resized.disconnect();
      light.dispose();
      for (const thing of extras) thing.dispose();
      scene.traverse((node) => {
        if (node instanceof Mesh) node.geometry.dispose();
      });
      renderer.dispose();
    },
  };
}

export { ACCENT, INK };

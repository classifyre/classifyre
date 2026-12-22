import {
  BackSide,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
} from "three";

/**
 * The tin: a real cylinder with ribs, a rolled lid and a paper label that goes
 * all the way round. The label has four sides, one per question. The seal is a
 * sticker of its own, so it can come off.
 */

export interface TinSide {
  title: string;
  /** `mark`: "ok" sets the value on green, anything else on black. */
  rows: readonly { key: string; value: string; mark?: string }[];
}

export interface TinLabel {
  name: string;
  sides: readonly TinSide[];
  seal: string;
  /** Colour behind the name. Green is for a finished Data Product. */
  band?: string;
  /** Size of the rows' letters: larger where the tin stands further away. */
  type?: number;
  /** Lay out every side with room for the seal, not only its own. */
  room?: boolean;
}

export interface Tin {
  /** Turn to a side, the short way round. */
  show(side: number): void;
  /** Put the seal on, or let it fall. */
  seal(on: boolean): void;
  /** Another product: the tin whirls round and has a new label. */
  relabel(label: TinLabel): void;
  run(on: boolean): void;
  dispose(): void;
}

export const INK = "#0a0a0a";
export const ACCENT = "#b7ff00";
export const RADIUS = 1;
export const TALL = 2.7;
export const LABEL_TOP = 0.92;
export const LABEL_BOTTOM = -0.96;
const QUARTER = Math.PI / 2;
/** The side the seal is stuck on: it has fewer rows, so the seal has room. */
const SEAL_SIDE = 1;
/** How far out the seal sits: just over the paper and its shadow. */
const STUCK = 1.016;
/** Rows a side is laid out for. */
const ROWS = 5;
const TEXTURE = { w: 4096, h: 1226 };

/* ── The paper ──────────────────────────────────────────────────── */

/** Largest size up to `size` at which `text` fits `width`. */
export function fit(
  c: CanvasRenderingContext2D,
  text: string,
  size: number,
  width: number,
  family: string,
) {
  c.font = `${size}px ${family}`;
  const wide = c.measureText(text).width;
  if (wide > width) c.font = `${Math.floor((size * width) / wide)}px ${family}`;
}

export function printLabel(label: TinLabel, scale = 1): HTMLCanvasElement {
  // One side is a quarter of the way round, however many are printed.
  const side = TEXTURE.w / 4;
  const wide = side * label.sides.length;
  const canvas = document.createElement("canvas");
  canvas.width = wide * scale;
  canvas.height = TEXTURE.h * scale;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("no 2d canvas");
  c.scale(scale, scale);
  const hero = '"League Gothic", sans-serif';
  c.fillStyle = "#fff";
  c.fillRect(0, 0, wide, TEXTURE.h);
  c.fillStyle = label.band ?? ACCENT;
  c.fillRect(0, 0, wide, 292);
  c.fillStyle = INK;
  c.fillRect(0, 292, wide, 12);
  c.fillRect(0, TEXTURE.h - 26, wide, 26);
  c.textBaseline = "alphabetic";
  const type = label.type ?? 92;
  label.sides.forEach((panel, index) => {
    const pad = 92;
    const x = index * side + pad;
    const inner = side - pad * 2;
    c.textAlign = "center";
    c.fillStyle = INK;
    const name = label.name.toUpperCase();
    fit(c, name, 268, inner + 60, hero);
    c.fillText(name, x + inner / 2, 244);
    c.textAlign = "left";
    const title = panel.title.toUpperCase();
    fit(c, title, 132, inner, hero);
    c.fillText(title, x, 446);
    const top = 484;
    const step =
      (TEXTURE.h - 76 - top) /
      Math.max(panel.rows.length, label.room || index === SEAL_SIDE ? ROWS : 1);
    panel.rows.forEach((row, n) => {
      const y = top + n * step;
      c.fillStyle = INK;
      c.fillRect(x, y, inner, 5);
      const base = y + step / 2 + type * 0.37;
      c.textAlign = "right";
      fit(c, row.value, type, inner * 0.56, hero);
      const valueWide = c.measureText(row.value).width;
      if (row.mark) {
        c.fillStyle = row.mark === "ok" ? ACCENT : INK;
        c.fillRect(
          x + inner - valueWide - 32,
          y + 16,
          valueWide + 32,
          step - 27,
        );
        c.fillStyle = row.mark === "ok" ? INK : "#fff";
        c.fillText(row.value, x + inner - 16, base);
      } else {
        c.fillText(row.value, x + inner, base);
      }
      c.textAlign = "left";
      c.fillStyle = INK;
      fit(c, row.key, type, inner * 0.42, hero);
      c.fillText(row.key, x, base);
    });
  });
  return canvas;
}

export function printSeal(text: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("no 2d canvas");
  const disc = (radius: number, fill: string) => {
    c.beginPath();
    c.arc(256, 256, radius, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
  };
  disc(254, INK);
  disc(240, ACCENT);
  disc(218, INK);
  disc(210, ACCENT);
  c.strokeStyle = INK;
  c.lineWidth = 38;
  c.beginPath();
  c.moveTo(180, 178);
  c.lineTo(238, 236);
  c.lineTo(344, 112);
  c.stroke();
  c.fillStyle = INK;
  c.textAlign = "center";
  text = text.toUpperCase();
  fit(c, text, 128, 344, '"League Gothic", sans-serif');
  c.fillText(text, 256, 372);
  return canvas;
}

/** Dark at the edges, a thin light left of the middle. */
export function printShade(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 1;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("no 2d canvas");
  const round = c.createLinearGradient(0, 0, 512, 0);
  const stops: [number, number][] = [
    [0, 0.6],
    [0.12, 0.3],
    [0.25, 0.08],
    [0.36, 0],
    [0.6, 0],
    [0.75, 0.1],
    [0.88, 0.32],
    [1, 0.66],
  ];
  for (const [at, dark] of stops)
    round.addColorStop(at, `rgb(0 0 0 / ${dark})`);
  c.fillStyle = round;
  c.fillRect(0, 0, 512, 1);
  return canvas;
}

/* ── The steel ──────────────────────────────────────────────────── */

/** Soft boxes round the tin: steel is only ever as good as what it reflects. */
export function studio(renderer: WebGLRenderer) {
  const room = new Scene();
  const walls = new Mesh(
    new BoxGeometry(12, 12, 12),
    new MeshBasicMaterial({ color: "#161615", side: BackSide }),
  );
  room.add(walls);
  const light = (x: number, z: number, wide: number, power: number) => {
    const box = new Mesh(
      new BoxGeometry(wide, 9, wide),
      new MeshBasicMaterial(),
    );
    box.material.color.setScalar(power);
    box.position.set(x, 0.5, z);
    room.add(box);
  };
  light(-4.6, 2.6, 0.9, 8);
  light(4.9, 1.2, 0.5, 5);
  light(2.4, 5.2, 0.5, 3);
  light(-1.5, -5, 1.6, 4);
  const top = new Mesh(new BoxGeometry(5, 0.4, 5), new MeshBasicMaterial());
  top.material.color.setScalar(1.5);
  top.position.y = 5.6;
  room.add(top);
  const maker = new PMREMGenerator(renderer);
  const map = maker.fromScene(room, 0.03);
  maker.dispose();
  room.traverse((node) => {
    if (node instanceof Mesh) {
      node.geometry.dispose();
      (node.material as MeshBasicMaterial).dispose();
    }
  });
  return map;
}

/** The outline of half a tin, from the middle of its base to that of its lid. */
export function profile(): Vector2[] {
  const half = TALL / 2;
  const points: [number, number][] = [
    [0, -half + 0.05],
    [0.9, -half + 0.05],
    [0.93, -half],
    [1.035, -half],
    [1.045, -half + 0.04],
    [1.035, -half + 0.08],
    [1, -half + 0.1],
  ];
  const ribs = (from: number, count: number) => {
    for (let n = 0; n < count; n += 1)
      for (let s = 0; s <= 8; s += 1)
        points.push([
          1 - 0.017 * (1 - Math.cos((s / 8) * Math.PI * 2)),
          from + (n + s / 8) * 0.068,
        ]);
  };
  ribs(-half + 0.13, 3);
  points.push([RADIUS, LABEL_BOTTOM], [RADIUS, LABEL_TOP]);
  ribs(LABEL_TOP + 0.05, 3);
  points.push(
    [1, half - 0.1],
    [1.035, half - 0.08],
    [1.045, half - 0.04],
    [1.03, half],
    [0.95, half],
    [0.93, half - 0.06],
    [0.8, half - 0.06],
    [0.78, half - 0.04],
    [0.72, half - 0.04],
    [0.7, half - 0.06],
    [0.46, half - 0.06],
    [0.44, half - 0.045],
    [0.4, half - 0.045],
    [0.38, half - 0.06],
    [0, half - 0.06],
  );
  return points.map(([x, y]) => new Vector2(x, y));
}

/* ── The scene ──────────────────────────────────────────────────── */

/** Throws when WebGL is not there: the caller keeps the still picture. */
export async function createTin(
  canvas: HTMLCanvasElement,
  label: TinLabel,
  options: { still: boolean; onSide: (side: number) => void },
): Promise<Tin> {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  await document.fonts.load('100px "League Gothic"');

  const scene = new Scene();
  const light = studio(renderer);
  scene.environment = light.texture;
  const camera = new PerspectiveCamera(24, 1, 0.1, 40);
  camera.position.set(0, 1.75, 8.1);
  camera.lookAt(0, -0.02, 0);

  const tin = new Group();
  scene.add(tin);

  const steel = new MeshStandardMaterial({
    color: "#cfcdc7",
    metalness: 1,
    roughness: 0.24,
  });
  const body = new Mesh(new LatheGeometry(profile(), 120), steel);
  tin.add(body);

  const paper = new CanvasTexture(printLabel(label));
  paper.colorSpace = SRGBColorSpace;
  paper.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const wrap = new Mesh(
    new CylinderGeometry(
      RADIUS + 0.006,
      RADIUS + 0.006,
      LABEL_TOP - LABEL_BOTTOM,
      120,
      1,
      true,
    ),
    // Unlit, so the green on the label is the brand's green.
    new MeshBasicMaterial({ map: paper }),
  );
  wrap.position.y = (LABEL_TOP + LABEL_BOTTOM) / 2;
  tin.add(wrap);

  // The round of the tin: a shadow over the paper that does not turn with it.
  const shadow = new CanvasTexture(printShade());
  const shade = new Mesh(
    new CylinderGeometry(
      RADIUS + 0.01,
      RADIUS + 0.01,
      LABEL_TOP - LABEL_BOTTOM,
      96,
      1,
      true,
      -QUARTER,
      Math.PI,
    ),
    new MeshBasicMaterial({
      map: shadow,
      transparent: true,
      depthWrite: false,
    }),
  );
  shade.position.y = wrap.position.y;
  shade.renderOrder = 2;
  scene.add(shade);

  const sealSize = 0.72;
  const arc = sealSize / RADIUS;
  const sealPaper = new CanvasTexture(printSeal(label.seal));
  sealPaper.colorSpace = SRGBColorSpace;
  sealPaper.anisotropy = paper.anisotropy;
  const sticker = new Mesh(
    new CylinderGeometry(STUCK, STUCK, sealSize, 24, 1, true, -arc / 2, arc),
    new MeshBasicMaterial({ map: sealPaper, transparent: true, side: 2 }),
  );
  // Its own origin is on the paper, so it can tumble round itself.
  sticker.geometry.translate(0, 0, -STUCK);
  const holder = new Group();
  holder.add(sticker);
  tin.add(holder);

  // The label's edge is at the front: half a side back puts side 0 there.
  wrap.rotation.y = -QUARTER / 2;
  holder.rotation.y = SEAL_SIDE * QUARTER;
  const facing = (side: number) => -side * QUARTER;

  let turn = facing(0);
  let goal = turn;
  let speed = 0;
  let side = 0;
  let sealOn = true;
  let fall = 0;
  let drag: {
    id: number;
    x: number;
    from: number;
    last: number;
    at: number;
  } | null = null;
  let running = false;
  let frame = 0;
  let last = 0;
  let gone = false;
  let next: TinLabel | null = null;
  let whirl = 0;

  function placeSeal() {
    const drop = fall * fall;
    sticker.position.set(0.12 * fall, -0.55 - drop * 3.2, STUCK + fall * 0.55);
    sticker.rotation.set(fall * 2.6, fall * 0.8, -0.16 + fall * 1.9);
    sticker.visible = fall < 1;
  }

  function size() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function render() {
    if (gone) return;
    tin.rotation.y = turn + whirl;
    placeSeal();
    renderer.render(scene, camera);
  }

  function tick(now: number) {
    const step = Math.min(0.04, (now - last) / 1000 || 0.016);
    last = now;
    if (!drag) {
      const sway = Math.sin(now / 1500) * 0.075;
      speed += ((goal + sway - turn) * 42 - speed * 8.2) * step;
      turn += speed * step;
    }
    if (whirl > 0) {
      const was = whirl;
      whirl = Math.max(0, whirl - step * 15);
      if (was > Math.PI * 2 && whirl <= Math.PI * 2) reprint();
    }
    const wanted = sealOn ? 0 : 1;
    if (fall !== wanted)
      fall = sealOn
        ? Math.max(0, fall - step * 3.2)
        : Math.min(1, fall + step * 1.15);
    render();
    if (running) frame = requestAnimationFrame(tick);
  }

  function reprint() {
    if (!next) return;
    paper.image = printLabel(next);
    paper.needsUpdate = true;
    next = null;
  }

  /** The turn nearest to where the tin is now that shows `next`. */
  function nearest(next: number) {
    const base = facing(next);
    return base + Math.round((turn - base) / (Math.PI * 2)) * Math.PI * 2;
  }

  const down = (event: PointerEvent) => {
    if (event.button !== 0) return;
    drag = {
      id: event.pointerId,
      x: event.clientX,
      from: turn,
      last: event.clientX,
      at: performance.now(),
    };
    speed = 0;
    canvas.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    const wide = canvas.clientWidth || 1;
    turn = drag.from + ((event.clientX - drag.x) / wide) * 4.2;
    const now = performance.now();
    const passed = Math.max(8, now - drag.at) / 1000;
    speed = (((event.clientX - drag.last) / wide) * 4.2) / passed;
    drag.last = event.clientX;
    drag.at = now;
    if (!running) render();
  };
  const up = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    drag = null;
    speed = Math.max(-9, Math.min(9, speed));
    const landing = turn + speed * 0.16;
    const quarters = Math.round((facing(0) - landing) / QUARTER);
    goal = facing(0) - quarters * QUARTER;
    side = ((quarters % 4) + 4) % 4;
    options.onSide(side);
    if (options.still) {
      turn = goal;
      render();
    }
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);

  const resized = new ResizeObserver(() => {
    size();
    if (!running) render();
  });
  resized.observe(canvas);
  size();
  render();

  return {
    show(to) {
      if (to === side && !drag) return;
      side = to;
      goal = nearest(to);
      if (options.still) {
        turn = goal;
        render();
      }
    },
    relabel(label) {
      next = label;
      if (options.still || !running) {
        reprint();
        render();
      } else whirl = Math.PI * 4;
    },
    seal(on) {
      sealOn = on;
      if (options.still) {
        fall = on ? 0 : 1;
        render();
      }
    },
    run(on) {
      const moves = on && !options.still;
      if (moves === running) return;
      running = moves;
      if (!moves && next) reprint();
      cancelAnimationFrame(frame);
      last = performance.now();
      if (running) frame = requestAnimationFrame(tick);
    },
    dispose() {
      gone = true;
      running = false;
      cancelAnimationFrame(frame);
      resized.disconnect();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      light.dispose();
      paper.dispose();
      sealPaper.dispose();
      shadow.dispose();
      for (const mesh of [body, wrap, shade, sticker]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      renderer.dispose();
    },
  };
}

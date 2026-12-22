/**
 * Mr. Fyre, alive: the ink drawing itself, bent on the GPU.
 *
 * The drawing is a texture on a fine grid. The vertex shader turns the head by
 * sliding the pixels in the middle of the face further than those at its edge,
 * as a turning ball does, and lets him breathe. The fragment shader makes the
 * ink line boil, as if every few frames had been drawn again. No part of him
 * is redrawn or cut out, so he always looks like the drawing.
 */

export type PaperPose =
  | "guard"
  | "present"
  | "stop"
  | "surprised"
  | "lean-in"
  | "think"
  | "wave"
  | "point"
  | "crossed"
  | "check"
  | "run";

/** Face centre, face radius and neck height in the drawings' 1200px square. */
const FACE: Record<
  PaperPose,
  { x: number; y: number; r: number; neck: number }
> = {
  guard: { x: 566, y: 470, r: 140, neck: 610 },
  present: { x: 594, y: 440, r: 130, neck: 565 },
  stop: { x: 596, y: 445, r: 130, neck: 580 },
  surprised: { x: 528, y: 480, r: 150, neck: 620 },
  "lean-in": { x: 762, y: 500, r: 130, neck: 625 },
  think: { x: 598, y: 475, r: 130, neck: 580 },
  wave: { x: 585, y: 470, r: 130, neck: 565 },
  point: { x: 607, y: 480, r: 130, neck: 580 },
  crossed: { x: 588, y: 475, r: 130, neck: 560 },
  check: { x: 580, y: 475, r: 130, neck: 575 },
  run: { x: 764, y: 505, r: 135, neck: 640 },
};

const VERTEX = `#version 300 es
in vec2 at;
uniform vec4 face;
uniform vec2 look;
uniform vec2 squash;
uniform float breath, flip;
out vec2 uv;
void main() {
  uv = at;
  vec2 p = at * 1200.0;
  float across = abs(p.x - face.x) / face.z;
  float head = smoothstep(face.w + 50.0, face.w - 70.0, p.y)
             * (1.0 - smoothstep(1.7, 2.3, across));
  vec2 d = (p - face.xy) / (face.z * 1.2);
  float ball = sqrt(max(0.0, 1.0 - dot(d, d)));
  float up = max(0.0, face.w - p.y);
  float angle = look.x * 0.055 * head;
  vec2 arm = p - vec2(face.x, face.w);
  p += head * (vec2(cos(angle) * arm.x - sin(angle) * arm.y,
                    sin(angle) * arm.x + cos(angle) * arm.y) - arm);
  p += head * vec2(look.x * (7.0 + up * 0.012), look.y * 7.0);
  p += ball * vec2(look.x * 24.0, look.y * 13.0);
  float tall = (1100.0 - p.y) / 920.0;
  p.y -= breath * 5.0 * tall;
  p.x += breath * 3.0 * sin(p.y * 0.006) * (1.0 - head);
  p = vec2(600.0, 1100.0) + (p - vec2(600.0, 1100.0)) * squash;
  vec2 clip = p / 600.0 - 1.0;
  gl_Position = vec4(clip.x * flip, -clip.y, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D ink;
uniform float seed;
out vec4 color;
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 345.45) + seed * 0.137);
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 wobble = vec2(noise(uv * 26.0), noise(uv * 26.0 + 7.3)) - 0.5;
  color = texture(ink, uv + wobble * 0.0042);
}`;

const GRID = 48;
/** Far enough back for any landing to have rung out. */
const LONG_AGO = -1e6;

function shader(gl: WebGL2RenderingContext, type: number, source: string) {
  const made = gl.createShader(type);
  if (!made) throw new Error("no shader");
  gl.shaderSource(made, source);
  gl.compileShader(made);
  if (!gl.getShaderParameter(made, gl.COMPILE_STATUS))
    throw new Error(gl.getShaderInfoLog(made) ?? "shader failed");
  return made;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`could not load ${src}`));
    image.src = src;
  });
}

export interface Puppet {
  /** Swap the drawing. Resolves once it is on screen. */
  pose(name: PaperPose): Promise<void>;
  /** Where he looks, -1 to 1 on both axes, as seen on screen. */
  look(x: number, y: number): void;
  /** Start or stop the loop; a stopped puppet keeps its last frame. */
  run(on: boolean): void;
  dispose(): void;
}

/** Throws when WebGL2 is not there: the caller keeps the still drawing. */
export function createPuppet(
  canvas: HTMLCanvasElement,
  options: { flip: boolean; still: boolean },
): Puppet {
  const context = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
  });
  if (!context) throw new Error("WebGL2 is not available");
  const gl = context;

  const program = gl.createProgram();
  gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error("program failed");
  gl.useProgram(program);

  const points: number[] = [];
  for (let y = 0; y < GRID; y += 1)
    for (let x = 0; x < GRID; x += 1)
      for (const [i, j] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [0, 1],
        [1, 0],
        [1, 1],
      ])
        points.push((x + (i ?? 0)) / GRID, (y + (j ?? 0)) / GRID);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, "at");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const at_ = {
    face: uniform("face"),
    look: uniform("look"),
    squash: uniform("squash"),
    breath: uniform("breath"),
    flip: uniform("flip"),
    seed: uniform("seed"),
  };

  const textures = new Map<PaperPose, Promise<WebGLTexture>>();
  const texture = (name: PaperPose) => {
    const known = textures.get(name);
    if (known) return known;
    const made = loadImage(`/marketing/mascot/paper/${name}.webp`).then(
      (image) => {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          image,
        );
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(
          gl.TEXTURE_2D,
          gl.TEXTURE_MIN_FILTER,
          gl.LINEAR_MIPMAP_LINEAR,
        );
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return tex;
      },
    );
    made.catch(() => textures.delete(name));
    textures.set(name, made);
    return made;
  };

  let current: PaperPose | null = null;
  let wanted: PaperPose | null = null;
  let bound: WebGLTexture | null = null;
  let changedAt = LONG_AGO;
  let frame = 0;
  let running = false;
  let gone = false;
  const eye = { x: 0, y: 0 };
  const goal = { x: 0, y: 0 };

  function draw(now: number) {
    if (!current || !bound || gone) return;
    const size = Math.round(
      canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2),
    );
    if (size && canvas.width !== size) canvas.width = canvas.height = size;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, bound);
    const seconds = now / 1000;
    const since = (now - changedAt) / 1000;
    // A new pose lands with a squash that rings out.
    const ring = options.still
      ? 0
      : Math.exp(-since * 9) * Math.cos(since * 26);
    const face = FACE[current];
    gl.uniform4f(at_.face, face.x, face.y, face.r, face.neck);
    gl.uniform2f(at_.look, options.flip ? -eye.x : eye.x, eye.y);
    gl.uniform2f(at_.squash, 1 + ring * 0.05, 1 - ring * 0.09);
    gl.uniform1f(at_.breath, options.still ? 0 : Math.sin(seconds * 1.9));
    gl.uniform1f(at_.flip, options.flip ? -1 : 1);
    gl.uniform1f(at_.seed, options.still ? 0 : Math.floor(seconds * 6) % 5);
    gl.drawArrays(gl.TRIANGLES, 0, GRID * GRID * 6);
  }

  function tick(now: number) {
    eye.x += (goal.x - eye.x) * 0.12;
    eye.y += (goal.y - eye.y) * 0.12;
    draw(now);
    if (running) frame = requestAnimationFrame(tick);
  }

  const resized = new ResizeObserver(() => {
    if (!running) draw(performance.now());
  });
  resized.observe(canvas);

  return {
    async pose(name) {
      wanted = name;
      const tex = await texture(name);
      if (gone || wanted !== name) return;
      if (current !== name) changedAt = current ? performance.now() : LONG_AGO;
      current = name;
      bound = tex;
      draw(performance.now());
    },
    look(x, y) {
      goal.x = Math.max(-1, Math.min(1, x));
      goal.y = Math.max(-1, Math.min(1, y));
    },
    run(on) {
      const next = on && !options.still;
      if (next === running) return;
      running = next;
      cancelAnimationFrame(frame);
      if (running) frame = requestAnimationFrame(tick);
    },
    dispose() {
      gone = true;
      running = false;
      cancelAnimationFrame(frame);
      resized.disconnect();
      for (const made of textures.values())
        made.then((tex) => gl.deleteTexture(tex)).catch(() => undefined);
      gl.deleteProgram(program);
    },
  };
}

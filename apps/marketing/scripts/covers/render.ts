/**
 * Draws the covers of the showcase workspaces: a still for cards, link
 * previews and search, and a short loop of the same scene.
 *
 *   bun --tsconfig-override=./tsconfig.json scripts/covers/render.ts [slug…] [locale…]
 *       [--stills]          only the stills
 *       [--out <folder>]    default: static/blog/assets/showcase/covers
 *
 * The loops (960 × 540, animated WebP under 2 MB) can be uploaded in the app
 * as the picture of a workspace as they are.
 */

import { isLocale, LOCALES } from "../../src/lib/locale";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

import { COVERS } from "./scenes";

const run = promisify(execFile);
const root = resolve(import.meta.dirname, "../..");
const args = process.argv.slice(2);
const stills = args.includes("--stills");
const outAt = args.indexOf("--out");
const out =
  outAt >= 0
    ? resolve(args[outAt + 1]!)
    : join(root, "static/blog/assets/showcase/covers");
const named = args.filter(
  (arg, n) => !arg.startsWith("--") && (outAt < 0 || n !== outAt + 1),
);
const locales = LOCALES.filter((locale) => named.includes(locale));
const wanted = named.filter((name) => !isLocale(name));
const FPS = 12;

const { chromium } = createRequire(resolve(root, "../e2e/package.json"))(
  "@playwright/test",
);

const work = await mkdtemp(join(tmpdir(), "covers-"));
await run("bun", [
  "build",
  join(import.meta.dirname, "page.tsx"),
  "--outdir",
  work,
  "--tsconfig-override",
  join(root, "tsconfig.json"),
  "--define",
  'process.env.NODE_ENV="production"',
]);

const css = await readFile(join(import.meta.dirname, "page.css"), "utf8");
await writeFile(
  join(work, "index.html"),
  `<!doctype html><meta charset="utf-8"><style>${css}</style>
<h1></h1><canvas></canvas><div id="logos" hidden></div>
<script type="module" src="page.js"></script>`,
);
const types: Record<string, string> = {
  html: "text/html",
  js: "text/javascript",
};
const server = createServer((request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://localhost");
  const file =
    pathname === "/"
      ? join(work, "index.html")
      : pathname === "/page.js"
        ? join(work, "page.js")
        : pathname.startsWith("/fonts/")
          ? join(root, "node_modules/@fontsource", pathname.slice(7))
          : join(root, "static", pathname);
  readFile(file).then(
    (body) => {
      const type = types[file.split(".").pop() ?? ""];
      response.writeHead(200, type ? { "content-type": type } : {}).end(body);
    },
    () => response.writeHead(404).end(),
  );
});
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const { port } = server.address() as AddressInfo;

await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  args: ["--use-angle=metal", "--enable-gpu"],
});
// The cover of the Data Products post is a ray-traced picture made elsewhere, so
// this scene is only drawn when it is asked for by name.
const jobs = COVERS.filter(({ slug }) =>
  wanted.length ? wanted.includes(slug) : slug !== "data-products",
).flatMap((cover) =>
  (locales.length ? locales : LOCALES).map((locale) => ({ ...cover, locale })),
);

async function draw({ slug, locale, seconds, still }: (typeof jobs)[number]) {
  const name = `${slug}-${locale}`;
  const url = `http://127.0.0.1:${port}/?slug=${slug}&locale=${locale}`;
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  page.on("pageerror", (error: Error) => console.error(name, error.message));
  await page.goto(url);
  await page.waitForFunction(() => "at" in window, null, { timeout: 60000 });
  await page.waitForTimeout(150);
  const png = join(work, `${name}.png`);
  await page.screenshot({ path: png });
  await run("cwebp", [
    "-quiet",
    "-q",
    "86",
    png,
    "-o",
    join(out, `${name}.webp`),
  ]);
  if (!stills) {
    await page.setViewportSize({ width: 960, height: 540 });
    await page.waitForTimeout(120);
    const frames = Math.round(seconds * FPS);
    const files: string[] = [];
    for (let n = 0; n < frames; n += 1) {
      // It starts with the picture of the still, so nothing jumps.
      const p = (still + n / frames) % 1;
      await page.evaluate(
        (next: number) =>
          (window as unknown as { at(p: number): void }).at(next),
        p,
      );
      const file = join(work, `${name}-${String(n).padStart(3, "0")}.png`);
      await page.screenshot({ path: file });
      files.push(file);
    }
    await run(
      "img2webp",
      [
        "-loop",
        "0",
        "-lossy",
        "-q",
        "62",
        "-m",
        "4",
        "-d",
        String(Math.round(1000 / FPS)),
        ...files,
        "-o",
        join(out, `${name}-loop.webp`),
      ],
      { maxBuffer: 1 << 26 },
    );
  }
  await page.close();
  console.log(name);
}

// Three at a time: they share one graphics card.
const queue = [...jobs];
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) await draw(job);
  }),
);
await browser.close();
server.close();
server.closeAllConnections();
await rm(work, { recursive: true });

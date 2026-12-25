/**
 * Draws the production line behind the sign-in page: the belt, and the tables
 * that ride past. Run it from apps/marketing:
 *
 *   bun --tsconfig-override=./tsconfig.json scripts/signin/render.ts [out]
 *
 * The pictures go into the identity server's theme, and the chart keeps the
 * theme in a ConfigMap and in Helm's release Secret (1 MiB each, for
 * everything). So they have to stay small: together under 50 KB.
 */

import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const LIMIT = 50_000;
const run = promisify(execFile);
const root = resolve(import.meta.dirname, "../..");
const out = resolve(
  process.argv[2] ??
    join(root, "../../helm/classifyre/files/iam/theme/login/resources/img"),
);
const { chromium } = createRequire(resolve(root, "../e2e/package.json"))(
  "@playwright/test",
);

const work = await mkdtemp(join(tmpdir(), "signin-"));
await run("bun", [
  "build",
  join(import.meta.dirname, "page.ts"),
  "--outdir",
  work,
  "--tsconfig-override",
  join(root, "tsconfig.json"),
  "--define",
  'process.env.NODE_ENV="production"',
]);
const font = join(
  root,
  "node_modules/@fontsource/league-gothic/files/league-gothic-latin-400-normal.woff2",
);
const files: Record<string, [string, () => Promise<string | Buffer>]> = {
  "/": [
    "text/html",
    () =>
      Promise.resolve(
        `<!doctype html><meta charset="utf-8"><style>@font-face{font-family:"League Gothic";src:url(/font.woff2)}</style><canvas></canvas><script type="module" src="/page.js"></script>`,
      ),
  ],
  "/page.js": ["text/javascript", () => readFile(join(work, "page.js"))],
  "/font.woff2": ["font/woff2", () => readFile(font)],
};
const server = createServer((request, response) => {
  const file = files[request.url ?? "/"];
  if (!file) return void response.writeHead(404).end();
  void file[1]().then((body) =>
    response.writeHead(200, { "content-type": file[0] }).end(body),
  );
});
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const { port } = server.address() as AddressInfo;

const browser = await chromium.launch({
  args: ["--use-angle=metal", "--enable-gpu"],
});
const page = await browser.newPage();
page.on("pageerror", (error: Error) => console.error(error.message));
await page.goto(`http://127.0.0.1:${port}/`);
await page.waitForFunction(() => "pictures" in window, null, {
  timeout: 40_000,
});
await mkdir(out, { recursive: true });
type Pictures = { pictures: Record<string, () => string> };
const names: string[] = await page.evaluate(() =>
  Object.keys((window as unknown as Pictures).pictures),
);
let total = 0;
for (const name of names) {
  const url: string = await page.evaluate(
    (key: string) => (window as unknown as Pictures).pictures[key]!(),
    name,
  );
  const png = join(work, `${name}.png`);
  const webp = join(out, `${name}.webp`);
  await writeFile(png, Buffer.from(url.split(",")[1]!, "base64"));
  await run("cwebp", [
    ...["-quiet", "-m", "6", "-q", "78", "-alpha_q", "80", "-sharp_yuv"],
    ...[png, "-o", webp],
  ]);
  const { size } = await stat(webp);
  total += size;
  console.log(name, size);
}
await browser.close();
server.close();
server.closeAllConnections();
await rm(work, { recursive: true });
console.log("total", total);
if (total > LIMIT) {
  console.error(`too big for the chart: ${total} of ${LIMIT} bytes`);
  process.exit(1);
}

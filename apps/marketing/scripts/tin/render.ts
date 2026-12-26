/**
 * Draws the stills of the tin that stand on the page until the scene has
 * loaded, from the same texts as the scene:
 *
 *   bun --tsconfig-override=./tsconfig.json scripts/tin/render.ts [locale…]
 *       [--out <folder>]    default: static/marketing/poster
 */

import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

import { LOCALES } from "../../src/lib/locale";

const run = promisify(execFile);
const root = resolve(import.meta.dirname, "../..");
const args = process.argv.slice(2);
const outAt = args.indexOf("--out");
const out =
  outAt >= 0
    ? resolve(args[outAt + 1]!)
    : join(root, "static/marketing/poster");
const wanted = args.filter((_, n) => outAt < 0 || n < outAt);

const { chromium } = createRequire(resolve(root, "../e2e/package.json"))(
  "@playwright/test",
);

const work = await mkdtemp(join(tmpdir(), "tin-"));
await run("bun", [
  "build",
  join(import.meta.dirname, "page.ts"),
  "--outdir",
  work,
  "--tsconfig-override",
  join(root, "tsconfig.json"),
]);
const script = await readFile(join(work, "page.js"), "utf8");
const font = async (part: string) => {
  const file = `league-gothic-${part}-400-normal.woff2`;
  const bytes = await readFile(
    join(root, "node_modules/@fontsource/league-gothic/files", file),
  );
  return `url(data:font/woff2;base64,${bytes.toString("base64")})`;
};
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: "League Gothic"; src: ${await font("latin")}; }
@font-face { font-family: "League Gothic"; src: ${await font("latin-ext")}; unicode-range: U+0100-024F; }
html, body { margin: 0; background: transparent; }
canvas { position: fixed; inset: 0; width: 100vw; height: 100vh; }
</style><canvas></canvas><script type="module" src="/page.js"></script>`;

await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  args: ["--use-angle=metal", "--enable-gpu"],
});
for (const locale of LOCALES) {
  if (wanted.length > 0 && !wanted.includes(locale)) continue;
  for (const [name, query] of [
    ["tin", ""],
    ["tin-owner", "&owner"],
  ] as const) {
    // The page shows it at most 600 wide.
    const page = await browser.newPage({
      viewport: { width: 600, height: 750 },
      deviceScaleFactor: 1.5,
    });
    page.on("pageerror", (error: Error) => console.error(name, error.message));
    // No server: the page and its script are answered from memory.
    await page.route("http://tin.localhost/**", (route: any) =>
      route.request().url().endsWith("/page.js")
        ? route.fulfill({ contentType: "text/javascript", body: script })
        : route.fulfill({ contentType: "text/html", body: html }),
    );
    await page.goto(`http://tin.localhost/?locale=${locale}${query}`);
    await page.waitForSelector("body[data-ready]", {
      state: "attached",
      timeout: 20000,
    });
    const png = join(work, `${name}-${locale}.png`);
    await page.screenshot({ path: png, omitBackground: true });
    await run("cwebp", [
      "-quiet",
      "-q",
      "88",
      png,
      "-o",
      join(out, `${name}-${locale}.webp`),
    ]);
    await page.close();
    console.log(`${name}-${locale}`);
  }
}
await browser.close();
await rm(work, { recursive: true });

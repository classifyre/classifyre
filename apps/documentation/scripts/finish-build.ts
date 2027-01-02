/**
 * Runs after `docusaurus build` (see the `build` script), once every plugin's
 * postBuild has finished.
 *
 * - @signalwire/docusaurus-plugin-llms-txt writes `<page>.md` from each built
 *   page. The "Copy page" menu (src/plugins/markdown-source-plugin.ts) reads
 *   `<page>/index.md`, so the file is copied there too, and every page gets a
 *   `<link rel="alternate" type="text/markdown">` naming it.
 * - The plugin's llms.txt nests one heading per URL segment, named by the
 *   segment ("## access", "### getting-started") and repeating each page's
 *   description under it. It is rewritten as one list per section, headed by
 *   the section's page title.
 * - In the copy for the web app (base path /docs/), canonical and social URLs,
 *   and the links in llms.txt and the Markdown, name the page on
 *   docs.classifyre.com, so an instance that is reachable
 *   from the internet does not compete with the public docs.
 * - On docs.classifyre.com, `_redirects` gives every moved page a 301.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { REDIRECTS } from "../src/lib/redirects";

const siteDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const buildDir = path.join(siteDir, "build");

// Same rule as docusaurus.config.ts for a production build.
const rawBase =
  process.env.DOCS_BASE_PATH ??
  process.env.NEXT_PUBLIC_DOCS_BASE_PATH ??
  "/docs";
const baseUrl =
  rawBase === "/" || !rawBase ? "/" : `/${rawBase.replace(/^\/+|\/+$/g, "")}/`;

/**
 * Preload the fonts the first screen is set in. They are no longer inlined
 * into the stylesheet, so without this the text first paints in a fallback
 * font and shifts when the web font arrives.
 */
function preloadFonts(
  buildDir: string,
  base: string,
  prefixes: string[],
  /** Only pages whose path (relative to the build) this accepts; all by default. */
  accepts: (relativePath: string) => boolean = () => true,
): number {
  const fontsDir = path.join(buildDir, "assets", "fonts");
  if (!fs.existsSync(fontsDir)) return 0;
  const files = fs
    .readdirSync(fontsDir)
    .filter(
      (name) =>
        name.endsWith(".woff2") &&
        prefixes.some((prefix) => name.startsWith(prefix)),
    );
  const links = files
    .map(
      (name) =>
        `<link rel="preload" href="${base}assets/fonts/${name}" as="font" type="font/woff2" crossorigin>`,
    )
    .join("");
  let pages = 0;
  const visit = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.name.endsWith(".html")) {
        if (!accepts(path.relative(buildDir, full))) continue;
        const html = fs.readFileSync(full, "utf8");
        const head = html.indexOf("</head>");
        if (head < 0 || html.includes(links)) continue;
        fs.writeFileSync(full, html.slice(0, head) + links + html.slice(head));
        pages++;
      }
    }
  };
  visit(buildDir);
  return pages;
}

function* walk(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else yield full;
  }
}

function addAlternateLink(htmlFile: string, href: string): boolean {
  const html = fs.readFileSync(htmlFile, "utf8");
  const head = html.indexOf("</head>");
  if (head < 0 || /<link[^>]+type="?text\/markdown/.test(html.slice(0, head)))
    return false;
  const link = `<link rel="alternate" type="text/markdown" href="${href}">`;
  fs.writeFileSync(htmlFile, html.slice(0, head) + link + html.slice(head));
  return true;
}

const publicOrigin = (
  process.env.DOCS_SITE_URL ??
  process.env.NEXT_PUBLIC_SITE_URL ??
  "https://docs.classifyre.com"
).replace(/\/$/, "");
let canonicalised = 0;
if (baseUrl !== "/") {
  const inApp = `${publicOrigin}${baseUrl}`;
  for (const file of walk(buildDir)) {
    if (!/\.(html|md|txt)$/.test(file)) continue;
    const html = fs.readFileSync(file, "utf8");
    if (!html.includes(inApp)) continue;
    fs.writeFileSync(file, html.split(inApp).join(`${publicOrigin}/`));
    canonicalised++;
  }
  console.log(`finish-build: ${canonicalised} pages point at ${publicOrigin}/`);
}

let copies = 0;
let links = 0;
for (const file of [...walk(buildDir)]) {
  if (!file.endsWith(".md")) continue;
  const rel = path.relative(buildDir, file).split(path.sep).join("/");
  // `index.md` at the root is the home page's own file; elsewhere `<page>.md`.
  const pageRel = rel === "index.md" ? "" : rel.slice(0, -".md".length);
  const pageDir = path.join(buildDir, pageRel);
  const html = path.join(pageDir, "index.html");
  if (!fs.existsSync(html)) continue;
  if (pageRel) {
    fs.copyFileSync(file, path.join(pageDir, "index.md"));
    copies++;
  }
  if (
    addAlternateLink(html, `${baseUrl}${pageRel ? `${pageRel}/` : ""}index.md`)
  )
    links++;
}
console.log(
  `finish-build: ${copies} Markdown copies at <page>/index.md, ${links} alternate links`,
);

// llms.txt. Its links name docs.classifyre.com, so paths start at "/" even
// in the copy for the web app (see above).
const llmsFile = path.join(buildDir, "llms.txt");
const source = fs.readFileSync(llmsFile, "utf8");
const intro = source
  .slice(0, source.search(/^- \[/m))
  .replace(/\n- \[[^\n]*\n/, "")
  .trimEnd();
const entries = [
  ...source.matchAll(/^- \[([^\]]+)\]\(([^)]+)\)(?::\s*(.*))?$/gm),
].map(([, title, url, description]) => ({
  title: title!,
  url: url!,
  description: description ?? "",
}));
const origin = new URL(entries[0]?.url ?? "https://docs.classifyre.com/")
  .origin;
const sectionOf = (url: string) =>
  new URL(url).pathname.slice(1).split("/")[0]!.replace(/\.md$/, "");
const sections = new Map<string, typeof entries>();
for (const entry of entries) {
  const key = sectionOf(entry.url);
  sections.set(key, [...(sections.get(key) ?? []), entry]);
}
const titleOf = (key: string) =>
  entries.find(
    (entry) =>
      sectionOf(entry.url) === key &&
      new URL(entry.url).pathname === `/${key}.md`,
  )?.title ?? key.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());

const lines = [
  intro,
  "",
  `Every page is also available as Markdown: add \`.md\` to its path without the trailing slash (${origin}/deployment/docker.md). All pages in one file: [llms-full.txt](${origin}/llms-full.txt). The product site: [classifyre.com/llms.txt](https://www.classifyre.com/llms.txt).`,
];
for (const [key, items] of sections) {
  lines.push(
    "",
    `## ${key === "index" || key === "" ? "Start" : titleOf(key)}`,
    "",
  );
  for (const item of items) {
    lines.push(
      `- [${item.title}](${item.url})${item.description ? `: ${item.description}` : ""}`,
    );
  }
}
fs.writeFileSync(llmsFile, `${lines.join("\n")}\n`);
console.log(
  `finish-build: llms.txt, ${entries.length} pages in ${sections.size} sections`,
);

// Body text, code, and the headings' face; the home page's hero adds its
// display face.
const preloaded = preloadFonts(buildDir, baseUrl, [
  "ibm-plex-sans-latin-400-normal",
  "ibm-plex-mono-latin-400-normal",
  "archivo-black-latin-400-normal",
]);
preloadFonts(
  buildDir,
  baseUrl,
  ["league-gothic-latin-400-normal"],
  (relativePath) => relativePath === "index.html",
);
console.log(`finish-build: font preloads on ${preloaded} pages`);

// docs.classifyre.com only: inside the web app there is no Cloudflare Pages to
// read the file. Every page used to live under /docs/ there, and is still
// asked for under it.
if (baseUrl === "/") {
  for (const { from, to } of REDIRECTS)
    if (!fs.existsSync(path.join(buildDir, to, "index.html")))
      throw new Error(`finish-build: ${from} redirects to ${to}, no such page`);
  const rules = [
    ...REDIRECTS.flatMap(({ from, to }) => [
      `${from} ${to} 301`,
      `${from}/ ${to} 301`,
    ]),
    "/sitemap-0.xml /sitemap.xml 301",
    "/docs / 301",
    "/docs/* /:splat 301",
  ];
  fs.writeFileSync(path.join(buildDir, "_redirects"), `${rules.join("\n")}\n`);
  console.log(`finish-build: ${rules.length} redirects`);
}

/**
 * Runs after `docusaurus build` (see the `build` script), when every plugin's
 * postBuild has finished, so nothing here races the llms-txt plugin.
 *
 * Replaces the generated llms.txt of each locale with the curated one in
 * `content/llms/`, followed by the current list of articles and case files.
 * The generated llms-full.txt and the per-page Markdown files stay; each page
 * names its Markdown file in its head. robots.txt gets the sitemaps of all
 * languages.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { getSite } from "../src/content/site";
import { llmsTxt, markdownPath, robotsTxt } from "../src/lib/crawler-files";
import { localePrefix, LOCALES } from "../src/lib/locale";
import { scanPosts } from "../src/plugins/marketing-data-plugin";

const siteDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const buildDir = path.join(siteDir, "build");
const origin = "https://www.classifyre.com";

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

for (const locale of LOCALES) {
  const outDir = path.join(buildDir, localePrefix(locale));
  if (!fs.existsSync(path.join(outDir, "index.html"))) {
    console.log(`finish-build: no ${locale} build, skipped`);
    continue;
  }

  const words = getSite(locale).blog;
  const posts = scanPosts(siteDir, locale);
  const sections = (["articles", "cases"] as const).map((section) => {
    const lines = posts
      .filter((post) => post.section === section)
      .map(
        (post) =>
          `- [${post.title}](${origin}${post.route}/): ${post.description}`,
      );
    return `## ${section === "articles" ? words.articles : words.casesSidebar}\n\n${lines.join("\n")}`;
  });

  const curated = fs.readFileSync(
    path.join(siteDir, "content", "llms", `${locale}.md`),
    "utf8",
  );
  const llms = `${llmsTxt(curated, locale, origin).trimEnd()}\n\n${sections.join("\n\n")}\n`;
  fs.writeFileSync(path.join(outDir, "llms.txt"), llms);
  console.log(
    `finish-build: ${locale} llms.txt, ${posts.length} posts (${Math.round(llms.length / 1024)} KB)`,
  );
}

// Body text and the display face of the hero headings. One pass covers every language.
const preloaded = preloadFonts(buildDir, "/", [
  "ibm-plex-sans-latin-400-normal",
  "league-gothic-latin-400-normal",
]);
console.log(`finish-build: font preloads on ${preloaded} pages`);

// Crawlers read robots.txt at the root only; Docusaurus copies it into every language.
fs.writeFileSync(
  path.join(buildDir, "robots.txt"),
  robotsTxt(
    fs.readFileSync(path.join(siteDir, "static", "robots.txt"), "utf8"),
    origin,
  ),
);
for (const locale of LOCALES)
  if (localePrefix(locale))
    fs.rmSync(path.join(buildDir, localePrefix(locale), "robots.txt"), {
      force: true,
    });

/** Tells assistants where the Markdown copy of a page is (llmstxt.org). */
function linkMarkdown(): number {
  let pages = 0;
  for (const entry of fs.readdirSync(buildDir, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (entry.name !== "index.html") continue;
    const relative = path.relative(buildDir, entry.parentPath);
    const markdown = markdownPath(relative ? `/${relative}/` : "/");
    if (!fs.existsSync(path.join(buildDir, markdown))) continue;
    const file = path.join(entry.parentPath, entry.name);
    const html = fs.readFileSync(file, "utf8");
    const link = `<link rel="alternate" type="text/markdown" href="${markdown}">`;
    if (html.includes(link)) continue;
    fs.writeFileSync(
      file,
      html.replace("</head>", () => `${link}</head>`),
    );
    pages++;
  }
  return pages;
}
console.log(`finish-build: Markdown links on ${linkMarkdown()} pages`);

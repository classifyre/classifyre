/**
 * Checks the finished site in `build/`: every page names itself and all its
 * translations, and each of those exists and points back. Every font and
 * picture a stylesheet asks for exists too.
 * Run after a build: `bun scripts/check-build.ts`.
 */
import fs from "node:fs";
import path from "node:path";

import {
  LOCALES,
  localePrefix,
  openGraphLocale,
  pagePath,
  stripLocalePrefix,
} from "../src/lib/locale";

const build = path.resolve(__dirname, "../build");
const origin = "https://www.classifyre.com";
const problems: string[] = [];
const UNLISTED =
  /^\/(?:search|download|404)(?:\/|\.html|$)|\/(?:tags|authors|page)(?:\/|$)/;

function* pages(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* pages(full);
    else if (entry.name === "index.html")
      yield `/${path.relative(build, dir)}/`.replace(/^\/\/$/, "/");
  }
}

const attributes = (tag: string) =>
  Object.fromEntries(
    [...tag.matchAll(/([\w:-]+)=(?:"([^"]*)"|([^\s>]+))/g)].map((m) => [
      m[1]!.toLowerCase(),
      m[2] ?? m[3] ?? "",
    ]),
  );
const tags = (html: string, name: string) =>
  [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "g"))].map((m) =>
    attributes(m[0]),
  );

const listed = new Map<string, string>();
for (const page of pages(build)) {
  const html = fs.readFileSync(path.join(build, page, "index.html"), "utf8");
  if (/http-equiv="?refresh/i.test(html)) continue; // an old address
  if (!UNLISTED.test(stripLocalePrefix(page).rest)) listed.set(page, html);
}

const sitemaps = LOCALES.map((locale) =>
  fs.readFileSync(
    path.join(build, localePrefix(locale), "sitemap.xml"),
    "utf8",
  ),
).join("\n");

for (const [page, html] of listed) {
  const { locale, rest } = stripLocalePrefix(page);
  const say = (what: string) => problems.push(`${page}: ${what}`);
  const links = tags(html, "link");
  const metas = tags(html, "meta");
  const alternates = links.filter((l) => l.rel === "alternate" && l.hreflang);
  const expected: Record<string, string> = {
    "x-default": origin + pagePath("en", rest),
  };
  for (const other of LOCALES) expected[other] = origin + pagePath(other, rest);

  if (tags(html, "html")[0]?.lang !== locale) say("wrong lang on <html>");
  const canonical = links.filter((l) => l.rel === "canonical");
  if (canonical.length !== 1 || canonical[0]!.href !== origin + page)
    say(`canonical is ${canonical.map((l) => l.href).join(", ") || "missing"}`);
  for (const [lang, href] of Object.entries(expected)) {
    const found = alternates.filter((l) => l.hreflang === lang);
    if (found.length !== 1 || found[0]!.href !== href)
      say(
        `hreflang ${lang}: ${found.map((l) => l.href).join(", ") || "missing"}, not ${href}`,
      );
    if (!listed.has(href.slice(origin.length)))
      say(`no page for ${lang}: ${href}`);
  }
  if (alternates.length !== LOCALES.length + 1)
    say(`${alternates.length} hreflang links`);
  const graph = metas
    .filter((m) => m.property === "og:locale")
    .map((m) => m.content);
  if (graph.join() !== openGraphLocale(locale))
    say(`og:locale is ${graph.join() || "missing"}`);
  const image = metas.find((m) => m.property === "og:image")?.content;
  if (!image) say("no og:image");
  else if (
    new URL(image, origin).origin === origin &&
    !fs.existsSync(path.join(build, new URL(image, origin).pathname))
  )
    say(`og:image ${image} does not exist`);
  if (!sitemaps.includes(`<loc>${origin}${page}</loc>`))
    say("not in the sitemap");
  const wrong = [...html.matchAll(/<a\b[^>]*\shref="?(\/[^"\s>]*)/g)]
    .map((m) => m[1]!)
    .filter((href) => !/\.\w+$/.test(href) && /^\/(?:[^/]|$)/.test(href))
    .filter((href) => stripLocalePrefix(href).locale !== locale);
  // The language menu is the one place that leads out of a language.
  const outside = [...new Set(wrong)].filter(
    (href) => href !== pagePath("en", rest),
  );
  if (locale !== "en" && outside.length > 0)
    say(`links to English pages: ${outside.join(", ")}`);
}

for (const locale of LOCALES)
  for (const file of ["llms.txt", "rss.xml", "sitemap.xml"])
    if (!fs.existsSync(path.join(build, localePrefix(locale), file)))
      problems.push(`${localePrefix(locale)}/${file} is missing`);

for (const locale of LOCALES) {
  const styles = path.join(build, localePrefix(locale), "assets", "css");
  for (const file of fs.readdirSync(styles)) {
    if (!file.endsWith(".css")) continue;
    const css = fs.readFileSync(path.join(styles, file), "utf8");
    for (const [, url] of css.matchAll(/url\(["']?(\/[^)"'?#]+)/g))
      if (!url!.startsWith("//") && !fs.existsSync(path.join(build, url!)))
        problems.push(`${locale} ${file}: ${url} does not exist`);
  }
}

console.log(`${listed.size} pages checked, ${problems.length} problem(s)`);
if (problems.length > 0) {
  console.log(problems.join("\n"));
  process.exit(1);
}

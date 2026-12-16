#!/usr/bin/env bun
/**
 * Token-cautious, idempotent migration script: apps/blog -> apps/marketing (Docusaurus 3.10).
 *
 * Migrates all 42 EN/DE MDX blog articles & case studies, ~330 KB of EN/DE marketing copy,
 * 270+ static images/assets, OG fonts, pure React interactive demos, and the 10 EN/DE
 * legal/marketing page views with deterministic codemods.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const srcBlog = path.join(repoRoot, "apps/blog");
const dstMkt = path.join(repoRoot, "apps/marketing");

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function walkFiles(dir, predicate) {
  const results = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await walkFiles(full, predicate)));
    } else if (predicate(full, entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function codemodNextLink(source) {
  if (!source.includes('from "next/link"') && !source.includes("from 'next/link'")) {
    return source;
  }
  let out = source.replace(
    /import\s+Link\s+from\s+["']next\/link["'];?/g,
    'import Link from "@docusaurus/Link";',
  );
  out = out.replace(/<Link\b([\s\S]*?)>/g, (_m, attrs) => {
    return `<Link${attrs.replace(/\bhref=/g, "to=")}>`;
  });
  return out;
}

function codemodTsx(source) {
  let out = source;
  out = out.replace(/^["']use client["'];?\r?\n\r?\n?/, "");
  out = codemodNextLink(out);
  // Rewrite `@/i18n` -> `@site/src/i18n-data` (avoid collision with Docusaurus's top-level `i18n/` folder)
  out = out.replace(/from\s+["']@\/i18n(["'/])/g, 'from "@site/src/i18n-data$1');
  out = out.replace(/from\s+["']@\/([^"']+)["']/g, 'from "@site/src/$1"');
  return out;
}

/**
 * Strip Next.js `Metadata` import, `export const metadata: Metadata = { ... };`,
 * and relative `landing.css` imports when copying EN/DE marketing page views.
 */
function stripNextPageBoilerplate(source) {
  let out = codemodTsx(source);
  out = out.replace(/^import\s+type\s+\{\s*Metadata\s*\}\s+from\s+["']next["'];?\r?\n?/gm, "");
  out = out.replace(/^import\s+["'](?:\.\.\/)+landing\.css["'];?\r?\n?/gm, "");

  // Remove `export const metadata: Metadata = { ... };` (brace-balanced so nested objects work cleanly)
  const metaStart = out.search(/export\s+const\s+metadata\s*:\s*Metadata\s*=\s*\{/);
  if (metaStart !== -1) {
    const openBrace = out.indexOf("{", metaStart);
    let depth = 0;
    let i = openBrace;
    let inString = false;
    let quoteChar = "";
    for (; i < out.length; i++) {
      const ch = out[i];
      const prev = out[i - 1];
      if (inString) {
        if (ch === quoteChar && prev !== "\\") inString = false;
      } else {
        if (ch === '"' || ch === "'" || ch === "`") {
          inString = true;
          quoteChar = ch;
        } else if (ch === "{") {
          depth++;
        } else if (ch === "}") {
          depth--;
          if (depth === 0) {
            i++;
            break;
          }
        }
      }
    }
    while (i < out.length && (out[i] === ";" || out[i] === "\r" || out[i] === "\n")) {
      i++;
    }
    out = out.slice(0, metaStart) + out.slice(i);
  }

  return out;
}

function transformBlogMdx(rawContent, slug) {
  const match = rawContent.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) return rawContent;

  const [, fmRaw, bodyRaw] = match;
  const fm = YAML.parse(fmRaw) ?? {};

  const nextFm = {
    slug: `/${slug}`,
  };
  if (fm.title !== undefined) nextFm.title = fm.title;
  if (fm.description !== undefined) nextFm.description = fm.description;
  if (fm.date !== undefined) {
    const iso = fm.date instanceof Date ? fm.date.toISOString() : String(fm.date);
    nextFm.date = iso;
  }
  if (Array.isArray(fm.tags) && fm.tags.length > 0) nextFm.tags = fm.tags;
  if (fm.image !== undefined) nextFm.image = fm.image;
  if (Array.isArray(fm.keywords) && fm.keywords.length > 0) {
    nextFm.keywords = fm.keywords;
  }
  nextFm.authors = ["classifyre"];

  const serialized = YAML.stringify(nextFm, { lineWidth: 0 }).trimEnd();

  // Add `{/* truncate */}` marker after `<ArticleHero ... />` if not already present
  let body = bodyRaw;
  if (!body.includes("truncate")) {
    const heroMatch = body.match(/<ArticleHero[\s\S]*?\/>/);
    if (heroMatch && heroMatch.index !== undefined) {
      const insertAt = heroMatch.index + heroMatch[0].length;
      body = `${body.slice(0, insertAt)}\n\n{/* truncate */}\n${body.slice(insertAt)}`;
    }
  }

  return `---\n${serialized}\n---\n${body}`;
}

const AUTHORS_YML = `classifyre:
  name: Classifyre Team
  title: Sovereign Data Governance Engineering
  url: https://www.classifyre.com/
  image_url: /clasifyre_icon.png
`;

async function migrateBlogPosts() {
  const mappings = [
    {
      from: path.join(srcBlog, "app/(en)/blog/articles"),
      to: path.join(dstMkt, "content/blog/articles"),
      label: "EN articles",
    },
    {
      from: path.join(srcBlog, "app/(de)/de/blog/articles"),
      to: path.join(dstMkt, "i18n/de/docusaurus-plugin-content-blog-articles"),
      label: "DE articles",
    },
    {
      from: path.join(srcBlog, "app/(en)/blog/cases"),
      to: path.join(dstMkt, "content/blog/cases"),
      label: "EN cases",
    },
    {
      from: path.join(srcBlog, "app/(de)/de/blog/cases"),
      to: path.join(dstMkt, "i18n/de/docusaurus-plugin-content-blog-cases"),
      label: "DE cases",
    },
  ];

  let total = 0;
  for (const { from, to, label } of mappings) {
    await fs.rm(to, { recursive: true, force: true });
    await fs.mkdir(to, { recursive: true });
    await fs.writeFile(path.join(to, "authors.yml"), AUTHORS_YML, "utf8");

    const entries = await fs.readdir(from, { withFileTypes: true });
    let count = 0;
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const mdxPath = path.join(from, entry.name, "page.mdx");
      if (!(await exists(mdxPath))) continue;

      const raw = await fs.readFile(mdxPath, "utf8");
      const transformed = transformBlogMdx(raw, entry.name);
      const destDir = path.join(to, entry.name);
      await fs.mkdir(destDir, { recursive: true });
      await fs.writeFile(path.join(destDir, "index.mdx"), transformed, "utf8");
      count++;
      total++;
    }
    console.log(`Migrated ${count} ${label} -> ${path.relative(repoRoot, to)}`);
  }
  console.log(`Total blog MDX posts migrated: ${total}`);
}

async function copyContentLibAndAssets() {
  // 1. Copy content/ (~330 KB of EN/DE copy) with codemod
  const srcContent = path.join(srcBlog, "content");
  const dstContent = path.join(dstMkt, "src/content");
  await fs.rm(dstContent, { recursive: true, force: true });
  for (const file of await walkFiles(srcContent, () => true)) {
    const rel = path.relative(srcContent, file);
    const dest = path.join(dstContent, rel);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    if (file.endsWith(".ts") || file.endsWith(".tsx")) {
      const raw = await fs.readFile(file, "utf8");
      await fs.writeFile(dest, codemodTsx(raw), "utf8");
    } else {
      await fs.cp(file, dest);
    }
  }

  // 2. Copy i18n/ -> src/i18n-data/
  const srcI18n = path.join(srcBlog, "i18n");
  const dstI18n = path.join(dstMkt, "src/i18n-data");
  await fs.rm(dstI18n, { recursive: true, force: true });
  for (const file of await walkFiles(srcI18n, () => true)) {
    const rel = path.relative(srcI18n, file);
    const dest = path.join(dstI18n, rel);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    if (file.endsWith(".ts") || file.endsWith(".tsx")) {
      const raw = await fs.readFile(file, "utf8");
      await fs.writeFile(dest, codemodTsx(raw), "utf8");
    } else {
      await fs.cp(file, dest);
    }
  }

  // 3. Copy selected lib/ files (exclude og.tsx, posts.ts, topic-metadata.ts, changelog.ts which get Docusaurus-native versions)
  const libFiles = ["topic-slugs.json", "site.ts", "locale.ts", "og-image.ts", "seo.tsx"];
  const dstLib = path.join(dstMkt, "src/lib");
  await fs.mkdir(dstLib, { recursive: true });
  for (const name of libFiles) {
    const src = path.join(srcBlog, "lib", name);
    const dest = path.join(dstLib, name);
    if (name.endsWith(".ts") || name.endsWith(".tsx")) {
      const raw = await fs.readFile(src, "utf8");
      await fs.writeFile(dest, codemodTsx(raw), "utf8");
    } else {
      await fs.cp(src, dest);
    }
  }

  // 4. Copy OG build fonts & badge -> assets/og
  await fs.cp(path.join(srcBlog, "assets/og"), path.join(dstMkt, "assets/og"), {
    recursive: true,
  });

  // 5. Copy static assets -> static/
  const staticDir = path.join(dstMkt, "static");
  await fs.mkdir(staticDir, { recursive: true });
  await fs.cp(
    path.join(srcBlog, "public/blog/assets/images"),
    path.join(staticDir, "blog/assets/images"),
    { recursive: true },
  );
  await fs.cp(
    path.join(srcBlog, "public/marketing"),
    path.join(staticDir, "marketing"),
    { recursive: true },
  );

  // Copy existing og cards (excluding stale *-editions.png)
  const ogSrc = path.join(srcBlog, "public/og");
  const ogDst = path.join(staticDir, "og");
  await fs.mkdir(ogDst, { recursive: true });
  for (const file of await fs.readdir(ogSrc)) {
    if (file.includes("editions")) continue;
    await fs.cp(path.join(ogSrc, file), path.join(ogDst, file));
  }

  for (const pubFile of [
    "_headers",
    "clasifyre_icon.png",
    "web-app-manifest-192x192.png",
    "web-app-manifest-512x512.png",
  ]) {
    const p = path.join(srcBlog, "public", pubFile);
    if (await exists(p)) await fs.cp(p, path.join(staticDir, pubFile));
  }

  for (const appIcon of [
    "favicon.ico",
    "apple-icon.png",
    "icon0.svg",
    "icon1.png",
    "manifest.json",
  ]) {
    const p = path.join(srcBlog, "app", appIcon);
    if (await exists(p)) await fs.cp(p, path.join(staticDir, appIcon));
  }

  // 6. Copy landing.css
  await fs.mkdir(path.join(dstMkt, "src/css"), { recursive: true });
  await fs.cp(
    path.join(srcBlog, "app/landing.css"),
    path.join(dstMkt, "src/css/landing.css"),
  );

  console.log("Copied content, i18n-data, lib, OG assets, landing.css, and 270+ static assets");
}

async function copyComponentsAndPageViews() {
  // Components we replace with Docusaurus-native implementations
  const skipComponents = new Set([
    "blog-fonts.ts",
    "locale-switcher.tsx",
    "locale-redirect.tsx",
    "related-case-posts.tsx",
    "release-notes.tsx",
    "site-nav.tsx",
  ]);

  const srcComp = path.join(srcBlog, "components");
  const dstComp = path.join(dstMkt, "src/components");
  await fs.mkdir(dstComp, { recursive: true });

  let compCount = 0;
  for (const file of await walkFiles(srcComp, () => true)) {
    const rel = path.relative(srcComp, file);
    if (skipComponents.has(rel)) continue;
    const dest = path.join(dstComp, rel);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    if (file.endsWith(".ts") || file.endsWith(".tsx")) {
      const raw = await fs.readFile(file, "utf8");
      await fs.writeFile(dest, codemodTsx(raw), "utf8");
    } else {
      await fs.cp(file, dest);
    }
    compCount++;
  }

  // Copy 10 EN/DE static marketing/legal page views verbatim (stripping Next.js Metadata export)
  const viewSlugs = ["security", "support", "made-in-europe", "privacy", "impressum"];
  for (const locale of ["en", "de"]) {
    const dstViewDir = path.join(dstMkt, "src/views", locale);
    await fs.mkdir(dstViewDir, { recursive: true });
    for (const slug of viewSlugs) {
      const srcFile =
        locale === "en"
          ? path.join(srcBlog, "app/(en)", slug, "page.tsx")
          : path.join(srcBlog, "app/(de)/de", slug, "page.tsx");
      const raw = await fs.readFile(srcFile, "utf8");
      const transformed = stripNextPageBoilerplate(raw);
      await fs.writeFile(path.join(dstViewDir, `${slug}.tsx`), transformed, "utf8");
    }
  }

  console.log(`Copied & codemodded ${compCount} components and 10 EN/DE marketing/legal page views`);
}

async function main() {
  await migrateBlogPosts();
  await copyContentLibAndAssets();
  await copyComponentsAndPageViews();
  console.log("Done migrating apps/blog -> apps/marketing");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

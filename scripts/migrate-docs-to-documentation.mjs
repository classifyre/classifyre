#!/usr/bin/env bun
/**
 * Token-cautious, idempotent migration script: apps/docs -> apps/documentation (Docusaurus 3.10).
 *
 * Copies all 146 MDX docs, co-located images, generated catalogs, static assets,
 * and reusable React components, applying deterministic frontmatter and import transforms.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const srcDocs = path.join(repoRoot, "apps/docs");
const dstDocs = path.join(repoRoot, "apps/documentation");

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

/**
 * Determine whether a directory under apps/docs/app should emit `<dir>/index.mdx`
 * (because it has child docs, an `images/` folder, or dynamic children like `detectors/pre-built`).
 */
async function hasNestedDocsOrImages(dirPath) {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name === "images") return true;
    // Skip Nextra redirect-only folders that won't become MDX files
    if (
      entry.name === "[[...slug]]" ||
      entry.name === "connections-and-fingerprints" ||
      entry.name === "fingerprints" ||
      entry.name === "graph"
    ) {
      continue;
    }
    const sub = path.join(dirPath, entry.name);
    if (
      (await exists(path.join(sub, "page.mdx"))) ||
      (await exists(path.join(sub, "page.tsx"))) ||
      entry.name.startsWith("[")
    ) {
      return true;
    }
    if (await hasNestedDocsOrImages(sub)) return true;
  }
  return false;
}

function transformMdxFrontmatter(rawContent, { isRoot }) {
  const match = rawContent.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) {
    return rawContent;
  }

  const [, fmRaw, body] = match;
  const fm = YAML.parse(fmRaw) ?? {};
  const nextFm = {};

  if (isRoot) {
    nextFm.slug = "/";
    nextFm.hide_title = true;
  }
  if (fm.title !== undefined) nextFm.title = fm.title;
  if (fm.sidebarTitle !== undefined) nextFm.sidebar_label = fm.sidebarTitle;
  if (fm.description !== undefined) nextFm.description = fm.description;
  if (fm.keywords !== undefined) nextFm.keywords = fm.keywords;
  if (fm.toc === false) nextFm.hide_table_of_contents = true;
  if (fm.openGraph?.images?.[0]?.url) {
    nextFm.image = fm.openGraph.images[0].url;
  }

  const serialized = YAML.stringify(nextFm, { lineWidth: 0 }).trimEnd();
  return `---\n${serialized}\n---\n${body}`;
}

function transformMdxBody(content, { flattened }) {
  let out = content;

  // 0. If leaf `<dir>/<page>/page.mdx` was flattened to `<dir>/<page>.mdx`,
  // adjust relative `../images/` links to `./images/` (e.g., docs/access/*.mdx)
  if (flattened) {
    out = out.replace(/\]\(\.\.\/images\//g, "](./images/");
  }

  // 1. Rewrite Nextra built-in components import to our Docusaurus native wrapper
  out = out.replace(
    /from\s+["']nextra\/components["']/g,
    'from "@site/src/components/nextra-compat"',
  );

  // 2. Rewrite relative imports to components/ and src/_generated/ -> @site/src/...
  out = out.replace(
    /from\s+["'](?:\.\.\/)+components\/([^"']+)["']/g,
    'from "@site/src/components/$1"',
  );
  out = out.replace(
    /from\s+["'](?:\.\.\/)+src\/_generated\/([^"']+)["']/g,
    'from "@site/src/_generated/$1"',
  );
  out = out.replace(
    /from\s+["'](?:\.\.\/)+lib\/([^"']+)["']/g,
    'from "@site/src/lib/$1"',
  );

  // 3. Rewrite Nextra code-fence filename="..." -> Docusaurus title="..."
  out = out.replace(
    /^(```[a-zA-Z0-9_-]*[^\n]*?)\bfilename="([^"]+)"/gm,
    '$1title="$2"',
  );

  return out;
}

/**
 * Rewrite `<Link ... href=...>` -> `<Link ... to=...>` safely across single & multi-line JSX tags.
 */
function codemodNextLink(source) {
  if (!source.includes('from "next/link"') && !source.includes("from 'next/link'")) {
    return source;
  }

  let out = source.replace(
    /import\s+Link\s+from\s+["']next\/link["'];?/g,
    'import Link from "@docusaurus/Link";',
  );

  // Replace `href=` with `to=` only inside `<Link ...>` opening tags
  out = out.replace(/<Link\b([\s\S]*?)>/g, (fullMatch, attrs) => {
    const updatedAttrs = attrs.replace(/\bhref=/g, "to=");
    return `<Link${updatedAttrs}>`;
  });

  return out;
}

function codemodTsx(source) {
  let out = source;
  out = out.replace(/^["']use client["'];?\r?\n\r?\n?/, "");
  out = codemodNextLink(out);
  out = out.replace(/from\s+["']@\/components\/([^"']+)["']/g, 'from "@site/src/components/$1"');
  out = out.replace(/from\s+["']@\/lib\/([^"']+)["']/g, 'from "@site/src/lib/$1"');
  out = out.replace(/from\s+["']@\/src\/_generated\/([^"']+)["']/g, 'from "@site/src/_generated/$1"');
  return out;
}

async function migrateMdxPages() {
  const appDir = path.join(srcDocs, "app");
  const docsOutDir = path.join(dstDocs, "docs");
  await fs.rm(docsOutDir, { recursive: true, force: true });
  await fs.mkdir(docsOutDir, { recursive: true });

  const mdxFiles = (await walkFiles(appDir, (_f, name) => name === "page.mdx")).sort();
  let count = 0;

  for (const file of mdxFiles) {
    const dir = path.dirname(file);
    const relDir = path.relative(appDir, dir);
    const isRoot = relDir === "";

    let destPath;
    let flattened = false;
    if (isRoot) {
      destPath = path.join(docsOutDir, "index.mdx");
    } else if (await hasNestedDocsOrImages(dir)) {
      destPath = path.join(docsOutDir, relDir, "index.mdx");
    } else {
      destPath = path.join(docsOutDir, `${relDir}.mdx`);
      flattened = true;
    }

    const raw = await fs.readFile(file, "utf8");
    const transformed = transformMdxBody(
      transformMdxFrontmatter(raw, { isRoot }),
      { flattened },
    );

    await fs.mkdir(path.dirname(destPath), { recursive: true });
    await fs.writeFile(destPath, transformed, "utf8");
    count++;
  }

  console.log(`Migrated ${count} MDX pages to ${path.relative(repoRoot, docsOutDir)}`);
}

async function generateSchemaDrivenDocs() {
  // 1. Sources index page (replaces apps/docs/app/sources/page.tsx)
  const sourcesFm = YAML.stringify(
    {
      title: "Sources",
      sidebar_label: "Overview & Catalog",
      description:
        "How sources work in Classifyre: connect a system, configure required, masked, and optional fields, choose a sampling strategy, enable OCR and transcription, test the connection, and schedule scans. Plus a catalog of every supported source type.",
    },
    { lineWidth: 0 },
  ).trimEnd();
  const sourcesIndex = `---
${sourcesFm}
---

import { SourcesOverview } from "@site/src/components/sources-overview";

<SourcesOverview />
`;
  await fs.mkdir(path.join(dstDocs, "docs/sources"), { recursive: true });
  await fs.writeFile(path.join(dstDocs, "docs/sources/index.mdx"), sourcesIndex, "utf8");

  // 2. Pre-built detector reference pages (replaces apps/docs/app/detectors/pre-built/[detectorType]/page.tsx)
  const detectorDocsModule = await import(
    path.join(repoRoot, "packages/schemas/src/detector-docs.ts")
  );
  const detectors = detectorDocsModule.getAllDetectorDocs();
  const preBuiltDir = path.join(dstDocs, "docs/detectors/pre-built");
  await fs.mkdir(preBuiltDir, { recursive: true });

  for (const detector of detectors) {
    const fm = YAML.stringify(
      {
        title: `${detector.label} Detector`,
        sidebar_label: detector.label,
        description: `${detector.label} detector schema reference with parameters, examples, and raw JSON schema.`,
      },
      { lineWidth: 0 },
    ).trimEnd();

    const mdx = `---
${fm}
---

import { DetectorDocBySlug } from "@site/src/components/detector-doc-by-slug";

<DetectorDocBySlug slug="${detector.slug}" />
`;
    await fs.writeFile(path.join(preBuiltDir, `${detector.slug}.mdx`), mdx, "utf8");
  }

  console.log(`Generated sources/index.mdx and ${detectors.length} pre-built detector MDX pages`);
}

async function copyAssetsAndGenerated() {
  // Co-located doc images
  const imageDirs = [
    ["app/access/images", "docs/access/images"],
    ["app/data-query/images", "docs/data-query/images"],
  ];
  for (const [fromRel, toRel] of imageDirs) {
    const from = path.join(srcDocs, fromRel);
    const to = path.join(dstDocs, toRel);
    if (await exists(from)) {
      await fs.mkdir(path.dirname(to), { recursive: true });
      await fs.cp(from, to, { recursive: true });
    }
  }

  // Generated catalogs (helm-values.mdx, mcp-catalog.json, access-catalog.json, webhook-events.json)
  await fs.cp(
    path.join(srcDocs, "src/_generated"),
    path.join(dstDocs, "src/_generated"),
    { recursive: true },
  );

  // Static public assets + favicons/manifest
  const staticDir = path.join(dstDocs, "static");
  await fs.mkdir(staticDir, { recursive: true });
  await fs.cp(path.join(srcDocs, "public"), staticDir, { recursive: true });

  for (const iconFile of [
    "favicon.ico",
    "apple-icon.png",
    "icon0.svg",
    "icon1.png",
    "manifest.json",
  ]) {
    const srcFile = path.join(srcDocs, "app", iconFile);
    if (await exists(srcFile)) {
      await fs.cp(srcFile, path.join(staticDir, iconFile));
    }
  }

  console.log("Copied doc images, _generated artifacts, and static assets");
}

async function copyAndCodemodComponents() {
  const skipComponents = new Set(["nextra-page-shell.tsx", "moved-page.tsx"]);
  const srcCompDir = path.join(srcDocs, "components");
  const dstCompDir = path.join(dstDocs, "src/components");
  await fs.mkdir(dstCompDir, { recursive: true });

  const compFiles = await walkFiles(srcCompDir, () => true);
  let count = 0;

  for (const file of compFiles) {
    const rel = path.relative(srcCompDir, file);
    if (skipComponents.has(rel)) continue;

    const dest = path.join(dstCompDir, rel);
    await fs.mkdir(path.dirname(dest), { recursive: true });

    if (file.endsWith(".ts") || file.endsWith(".tsx")) {
      const raw = await fs.readFile(file, "utf8");
      await fs.writeFile(dest, codemodTsx(raw), "utf8");
    } else {
      await fs.cp(file, dest);
    }
    count++;
  }

  // Copy lib/ (excluding seo.ts which is replaced by Docusaurus-native seo.ts)
  const srcLibDir = path.join(srcDocs, "lib");
  const dstLibDir = path.join(dstDocs, "src/lib");
  await fs.mkdir(dstLibDir, { recursive: true });
  for (const entry of await fs.readdir(srcLibDir)) {
    if (entry === "seo.ts") continue;
    const raw = await fs.readFile(path.join(srcLibDir, entry), "utf8");
    await fs.writeFile(path.join(dstLibDir, entry), codemodTsx(raw), "utf8");
  }

  console.log(`Copied & codemodded ${count} component files and lib utilities`);
}

async function main() {
  await migrateMdxPages();
  await generateSchemaDrivenDocs();
  await copyAssetsAndGenerated();
  await copyAndCodemodComponents();
  console.log("Done migrating apps/docs -> apps/documentation");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

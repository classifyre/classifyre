import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import type { LoadContext, Plugin } from "@docusaurus/types";

import { parseChangelog, type Release } from "../lib/changelog";
import type { BlogPostSection, BlogPostSummary } from "../lib/posts";

type MarketingData = {
  releases: Release[];
  /** Posts of the locale being built, newest first. */
  posts: BlogPostSummary[];
};

export function scanBlogSection(
  dir: string,
  section: BlogPostSection,
  locale: "en" | "de",
): BlogPostSummary[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const prefix = locale === "de" ? "/de" : "";
  const results: BlogPostSummary[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const mdxPath = path.join(dir, entry.name, "index.mdx");
    if (!fs.existsSync(mdxPath)) continue;

    const raw = fs.readFileSync(mdxPath, "utf8");
    const { data } = matter(raw);
    const modified = raw.match(/\bdateModified="([^"]+)"/)?.[1];
    const dateVal =
      data.date instanceof Date
        ? data.date.toISOString()
        : typeof data.date === "string"
          ? data.date
          : "1970-01-01";

    results.push({
      slug: entry.name,
      title: typeof data.title === "string" ? data.title : entry.name,
      description: typeof data.description === "string" ? data.description : "",
      date: dateVal,
      ...(modified ? { dateModified: modified } : {}),
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      categories: section === "cases" ? ["Case Files"] : ["Guides"],
      image: typeof data.image === "string" ? data.image : undefined,
      author: "Classifyre Team",
      route: `${prefix}/blog/${section}/${entry.name}`,
      section,
      ...(typeof data.showcaseSlug === "string"
        ? { showcaseSlug: data.showcaseSlug }
        : {}),
      ...(Array.isArray(data.showcaseCategories)
        ? { showcaseCategories: data.showcaseCategories.map(String) }
        : {}),
      ...(typeof data.showcaseQuestion === "string"
        ? { showcaseQuestion: data.showcaseQuestion }
        : {}),
      ...(typeof data.showcaseAudience === "string"
        ? { showcaseAudience: data.showcaseAudience }
        : {}),
      ...(Array.isArray(data.showcaseSystems)
        ? { showcaseSystems: data.showcaseSystems.map(String) }
        : {}),
      ...(typeof data.showcaseAngle === "string"
        ? { showcaseAngle: data.showcaseAngle }
        : {}),
      ...(typeof data.showcaseOrder === "number"
        ? { showcaseOrder: data.showcaseOrder }
        : {}),
      ...(typeof data.showcaseLive === "boolean"
        ? { showcaseLive: data.showcaseLive }
        : {}),
    });
  }

  return results;
}

function sortNewestFirst(posts: BlogPostSummary[]): BlogPostSummary[] {
  return posts.sort((a, b) => {
    const tA = new Date(a.date).getTime();
    const tB = new Date(b.date).getTime();
    if (Number.isNaN(tA) || Number.isNaN(tB))
      return b.date.localeCompare(a.date);
    return tB - tA;
  });
}

/** Every post of a locale, articles and case files, newest first. */
export function scanPosts(
  siteDir: string,
  locale: "en" | "de",
): BlogPostSummary[] {
  const dirFor = (section: BlogPostSection) =>
    path.join(
      siteDir,
      locale === "de"
        ? `i18n/de/docusaurus-plugin-content-blog-${section}`
        : `content/blog/${section}`,
    );
  return sortNewestFirst([
    ...scanBlogSection(dirFor("articles"), "articles", locale),
    ...scanBlogSection(dirFor("cases"), "cases", locale),
  ]);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function renderRssXml(
  siteUrl: string,
  locale: "en" | "de",
  posts: BlogPostSummary[],
): string {
  const cleanSite = siteUrl.replace(/\/$/, "");
  const selfUrl =
    locale === "de" ? `${cleanSite}/de/rss.xml` : `${cleanSite}/rss.xml`;
  const linkUrl =
    locale === "de" ? `${cleanSite}/de/blog/` : `${cleanSite}/blog/`;
  const title =
    locale === "de" ? "Classifyre Journal (DE)" : "Classifyre Journal";
  const description =
    locale === "de"
      ? "Praxisleitfäden zu souveräner Data Governance, Zugriffskontrolle, Datenmaskierung und Fallakten."
      : "Practical guides on sovereign data governance, access control, masking, and hands-on case files.";

  const items = posts
    .map((post) => {
      const url = `${cleanSite}${post.route}/`;
      const pubDate = new Date(post.date).toUTCString();
      return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${escapeXml(url)}</link>
      <guid isPermaLink="true">${escapeXml(url)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <description>${escapeXml(post.description)}</description>
    </item>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(title)}</title>
    <link>${escapeXml(linkUrl)}</link>
    <description>${escapeXml(description)}</description>
    <language>${locale === "de" ? "de-DE" : "en-US"}</language>
    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;
}

/**
 * Build-time data plugin for Classifyre Marketing:
 * 1. Parses monorepo root CHANGELOG.md for /release-notes/
 * 2. Indexes the locale's articles and case files so RelatedCasePosts and /blog/ render synchronously
 * 3. Emits combined RSS 2.0 feeds at /rss.xml (EN) and /de/rss.xml (DE)
 */
export default function marketingDataPlugin(
  context: LoadContext,
): Plugin<MarketingData> {
  const siteDir = context.siteDir;
  const locale = (context.i18n.currentLocale === "de" ? "de" : "en") as
    "en" | "de";

  return {
    name: "classifyre-marketing-data-plugin",

    async loadContent(): Promise<MarketingData> {
      const changelogPath = path.resolve(siteDir, "../../CHANGELOG.md");
      const releases = fs.existsSync(changelogPath)
        ? parseChangelog(fs.readFileSync(changelogPath, "utf8"))
        : [];

      return { releases, posts: scanPosts(siteDir, locale) };
    },

    async contentLoaded({ content, actions }) {
      // Written as JSON the pages import, not as global data: global data is
      // part of the script every page loads, and the changelog alone is 70 KB.
      await actions.createData("releases.json", content.releases);
      await actions.createData("posts.json", content.posts);
    },

    async postBuild({ outDir, siteConfig, content }) {
      const rssXml = renderRssXml(siteConfig.url, locale, content.posts);
      fs.writeFileSync(path.join(outDir, "rss.xml"), rssXml, "utf8");
    },
  };
}

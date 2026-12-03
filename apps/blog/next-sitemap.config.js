/* global process */
import fs from "node:fs";
import path from "node:path";

import matter from "gray-matter";

const DEFAULT_LOCALE = "en";

/** Topic pages carry the German term in their German URL; same pairs as
 *  `lib/locale.ts` reads (`/data-masking` ↔ `/de/datenmaskierung`). */
const TOPIC_SLUGS = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "lib", "topic-slugs.json"), "utf8"),
);

function translateTopicRest(rest, target) {
  const segment = rest.replace(/^\/+|\/+$/g, "");
  const pair = TOPIC_SLUGS.find((entry) => entry.en === segment || entry.de === segment);
  return pair ? `/${pair[target]}` : rest;
}

function normalizeRoute(route) {
  if (!route) return "/";
  return route.endsWith("/") && route !== "/" ? route.slice(0, -1) : route;
}

function splitLocale(route) {
  const normalized = normalizeRoute(route);
  const segments = normalized.split("/").filter(Boolean);
  if (segments[0] === "de") {
    const rest = `/${segments.slice(1).join("/")}`;
    return { locale: "de", rest: rest === "/" ? "/" : rest };
  }
  return { locale: "en", rest: normalized };
}

/** The same page in the other locale (`/sources` ↔ `/de/sources`). */
function alternateRoute(route) {
  const { locale, rest } = splitLocale(route);
  const target = locale === "de" ? DEFAULT_LOCALE : "de";
  const translated = translateTopicRest(rest, target);
  const suffix = translated === "/" ? "" : translated;
  return target === DEFAULT_LOCALE ? suffix || "/" : `/de${suffix}`;
}

function outFileForRoute(outDir, route) {
  const normalized = normalizeRoute(route);
  const relative = normalized === "/" ? "index.html" : `${normalized.slice(1)}/index.html`;
  return path.join(outDir, relative);
}

function routeExistsInExport(outDir, route) {
  return fs.existsSync(outFileForRoute(outDir, route));
}

function isNoindexExport(outDir, route) {
  const htmlPath = outFileForRoute(outDir, route);
  if (!fs.existsSync(htmlPath)) {
    return false;
  }

  try {
    const html = fs.readFileSync(htmlPath, "utf8");
    return /<meta\b[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(
      html,
    );
  } catch {
    return false;
  }
}

function mdxFileForRoute(route) {
  const { locale, rest } = splitLocale(route);
  if (!rest.startsWith("/blog/")) return null;
  const pieces = rest.split("/").filter(Boolean);
  if (pieces.length < 3) return null;
  const contentRoot =
    locale === "de"
      ? path.join(process.cwd(), "app", "(de)", "de", "blog")
      : path.join(process.cwd(), "app", "(en)", "blog");
  // rest is `/blog/<section>/<slug>` — resolve the section dir + slug.
  const [, section, slug] = pieces;
  return path.join(contentRoot, section, slug, "page.mdx");
}

function getBlogPostDate(route) {
  const filePath = mdxFileForRoute(route);
  if (!filePath || !fs.existsSync(filePath)) {
    return null;
  }

  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const { data } = matter(raw);

    if (!data.date) {
      return null;
    }

    const parsed = new Date(data.date);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  } catch {
    return null;
  }
}

/**
 * `hreflang` alternates for a route. Every German URL has an English
 * counterpart by construction (untranslated pages fall back to English
 * content), so pairs are near-always complete; when a counterpart is missing
 * from the export it is left out rather than advertised to crawlers.
 */
function alternateRefsForRoute(config, outDir, route) {
  const { locale } = splitLocale(route);
  const counterpart = alternateRoute(route);
  const refs = [];
  const self = locale === "de" ? "de" : "en";

  // NOTE: `hrefIsAbsolute` is load-bearing — without it next-sitemap resolves
  // the href against `loc` and the sitemap ends up with doubled paths.
  refs.push({
    href: `${config.siteUrl}${normalizeRoute(route) === "/" ? "/" : `${normalizeRoute(route)}/`}`,
    hreflang: self,
    hrefIsAbsolute: true,
  });

  if (routeExistsInExport(outDir, counterpart)) {
    const other = counterpart === "/" ? "/" : `${normalizeRoute(counterpart)}/`;
    refs.push({
      href: `${config.siteUrl}${other}`,
      hreflang: locale === "de" ? "en" : "de",
      hrefIsAbsolute: true,
    });
  }

  // x-default is the language-neutral entry point: the unprefixed URL, which
  // itself redirects German browsers via the client-side locale script.
  const entryPoint = locale === "de" ? counterpart : route;
  const entry = normalizeRoute(entryPoint) === "/" ? "/" : `${normalizeRoute(entryPoint)}/`;
  if (!refs.some((ref) => ref.hreflang === "x-default")) {
    refs.push({
      href: `${config.siteUrl}${entry}`,
      hreflang: "x-default",
      hrefIsAbsolute: true,
    });
  }

  return refs;
}

/** @type {import("next-sitemap").IConfig} */
const config = {
  siteUrl: (
    process.env.NEXT_PUBLIC_BLOG_SITE_URL || "https://blog.classifyre.local"
  ).replace(/\/$/, ""),
  generateRobotsTxt: true,
  output: "export",
  outDir: "out",
  sourceDir: "out",
  trailingSlash: true,
  changefreq: "weekly",
  priority: 0.7,
  sitemapSize: 5000,
  exclude: [
    "/api/*",
    "/_next/*",
    "/404",
    "/404/",
    "/500",
    "/500/",
    "/download",
    "/download/",
    "/de/download",
    "/de/download/",
  ],
  alternateRefs: [],
  transform: async (config, route) => {
    if (route.includes("/_next/") || route.includes("/api/")) {
      return null;
    }

    // Exclude error pages and noindex redirect stubs (e.g. /download and its
    // German twin, kept for links that shipped before the rename to /get).
    const normalized = normalizeRoute(route);
    if (
      normalized === "/404" ||
      normalized === "/500" ||
      normalized === "/_not-found" ||
      normalized === "/download" ||
      normalized === "/de/download"
    ) {
      return null;
    }

    const outDir = path.join(process.cwd(), config.sourceDir || "out");
    if (isNoindexExport(outDir, normalized)) {
      return null;
    }

    let priority = config.priority;
    let changefreq = config.changefreq;
    let lastmod;

    const { rest } = splitLocale(route);
    if (rest === "/") {
      priority = 1.0;
      changefreq = "daily";
    } else if (rest === "/blog") {
      priority = 0.9;
      changefreq = "daily";
    } else if (rest.startsWith("/blog/")) {
      priority = 0.8;
      changefreq = "weekly";
      lastmod = getBlogPostDate(route);
    } else if (TOPIC_SLUGS.some((entry) => rest === `/${entry.en}` || rest === `/${entry.de}`)) {
      priority = 0.9;
      changefreq = "weekly";
    } else if (rest.startsWith("/use-cases/")) {
      priority = 0.8;
      changefreq = "weekly";
    } else if (normalized === "/rss.xml") {
      priority = 0.4;
      changefreq = "daily";
    }

    return {
      loc: normalized,
      changefreq,
      priority,
      lastmod: lastmod || (config.autoLastmod ? new Date().toISOString() : undefined),
      alternateRefs: alternateRefsForRoute(config, outDir, route),
    };
  },
  robotsTxtOptions: {
    policies: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/_next/", "/api/"],
      },
      {
        userAgent: "OAI-SearchBot",
        allow: "/",
      },
      {
        userAgent: "ChatGPT-User",
        allow: "/",
      },
      {
        userAgent: "GPTBot",
        allow: "/",
      },
      {
        userAgent: "PerplexityBot",
        allow: "/",
      },
      {
        userAgent: "ClaudeBot",
        allow: "/",
      },
      {
        userAgent: "Claude-SearchBot",
        allow: "/",
      },
      {
        userAgent: "Google-Extended",
        allow: "/",
      },
      {
        userAgent: "Applebot-Extended",
        allow: "/",
      },
    ],
    additionalSitemaps: [],
  },
};

export default config;

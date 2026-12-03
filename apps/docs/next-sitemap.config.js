/* global process */
import fs from "node:fs";
import path from "node:path";

import matter from "gray-matter";

function normalizeRoute(route) {
  if (!route) return "/";
  return route.endsWith("/") && route !== "/" ? route.slice(0, -1) : route;
}

function normalizeBasePath(basePath) {
  if (!basePath || basePath === "/") {
    return "";
  }

  return basePath.startsWith("/")
    ? basePath.replace(/\/$/, "")
    : `/${basePath.replace(/\/$/, "")}`;
}

// Mirrors apps/docs/next.config.mjs during `next build` (which always runs
// with NODE_ENV=production): unset defaults to "/docs" for the bundled web
// export, while "" or "/" (used on docs.classifyre.com) serves at root.
const docsBasePath = normalizeBasePath(
  process.env.NEXT_PUBLIC_DOCS_BASE_PATH ?? "/docs",
);

function asDocsRoute(route) {
  const normalized = normalizeRoute(route);
  if (!docsBasePath) {
    return normalized;
  }

  if (normalized === "/") {
    return docsBasePath;
  }

  return normalized === docsBasePath || normalized.startsWith(`${docsBasePath}/`)
    ? normalized
    : `${docsBasePath}${normalized}`;
}

function outFileForRoute(outDir, route) {
  const normalized = normalizeRoute(route);
  const relative =
    normalized === "/" ? "index.html" : `${normalized.slice(1)}/index.html`;
  return path.join(outDir, relative);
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

function getDocsLastmod(route) {
  const normalized = normalizeRoute(route);
  const filePath =
    normalized === "/"
      ? path.join(process.cwd(), "app", "page.mdx")
      : path.join(process.cwd(), "app", normalized.slice(1), "page.mdx");

  if (!fs.existsSync(filePath)) {
    return null;
  }

  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const { data } = matter(raw);
    const stamp = data.lastUpdated || data.updatedAt || data.date;

    if (!stamp) {
      return null;
    }

    const parsed = new Date(stamp);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  } catch {
    return null;
  }
}

/** @type {import("next-sitemap").IConfig} */
const config = {
  siteUrl: (
    process.env.NEXT_PUBLIC_SITE_URL || "https://classifyre.local"
  ).replace(/\/$/, ""),
  generateRobotsTxt: true,
  output: "export",
  outDir: "out",
  sourceDir: "out",
  trailingSlash: true,
  changefreq: "weekly",
  priority: 0.7,
  sitemapSize: 5000,
  exclude: ["/api/*", "/_next/*", "/404", "/404/", "/500", "/500/"],
  transform: async (config, route) => {
    if (route.includes("/_next/") || route.includes("/api/")) {
      return null;
    }

    const normalized = normalizeRoute(route);

    if (
      normalized === "/404" ||
      normalized === "/500" ||
      normalized === "/_not-found"
    ) {
      return null;
    }

    const outDir = path.join(process.cwd(), config.sourceDir || "out");
    if (isNoindexExport(outDir, normalized)) {
      return null;
    }

    const docsRoute = asDocsRoute(normalized);

    let priority = config.priority;
    let changefreq = config.changefreq;

    if (normalized === "/") {
      priority = 0.9;
      changefreq = "daily";
    } else if (normalized === "/how-it-works") {
      priority = 0.85;
      changefreq = "weekly";
    }

    return {
      loc: docsRoute,
      changefreq,
      priority,
      lastmod:
        getDocsLastmod(normalized) ||
        (config.autoLastmod ? new Date().toISOString() : undefined),
      alternateRefs: config.alternateRefs ?? [],
    };
  },
  robotsTxtOptions: {
    policies: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/_next/", "/api/"],
      },
    ],
  },
};

export default config;

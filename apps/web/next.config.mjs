import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Mirrors `LOCALES` / `DEFAULT_LOCALE` in `apps/web/lib/locale-detection.ts`.
// Duplicated because next.config.mjs is loaded by the Next CLI before any
// TypeScript path aliases exist; `lib/locale-detection.spec.ts` pins the two
// lists together.
const LOCALES = ["en", "de", "es", "it", "fr", "sv", "pl"];
const DEFAULT_LOCALE = "en";
const LOCALE_ALTERNATION = LOCALES.join("|");

// Where `/socket.io` is forwarded (see the rewrites below); mirrors
// `apiBaseUrls()` in lib/api-upstream.ts, first absolute candidate wins.
const apiUpstream = (
  [
    process.env.INTERNAL_API_URL,
    process.env.API_URL,
    process.env.NEXT_PUBLIC_API_URL,
  ]
    .map((value) => value?.trim())
    .find((value) => value && /^https?:\/\//i.test(value)) ||
  "http://127.0.0.1:8811"
).replace(/\/+$/, "");

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // `bun dev:showcase` runs beside the normal dev server; Next locks one dev
  // server per build folder, so it needs a folder of its own.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  trailingSlash: true,
  // Next treats `socket.io` as a file name (a dot and an extension) and 308s
  // `/socket.io/` to `/socket.io` before rewrites run; a WebSocket upgrade
  // cannot follow a redirect, so Socket.IO would never connect. Pages are
  // unaffected: they still resolve with or without the slash, and the app's
  // own links keep the slash.
  skipTrailingSlashRedirect: true,
  outputFileTracingRoot: path.join(__dirname, "../../"),
  transpilePackages: ["@workspace/ui", "@workspace/case-board"],
  experimental: {
    optimizePackageImports: [
      "lucide-react",
      "date-fns",
      "simple-icons",
      "@xyflow/react",
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
  typescript: {
    ignoreBuildErrors: process.env.NEXT_IGNORE_BUILD_ERRORS === "1",
  },
  allowedDevOrigins: [
    "127.0.0.1",
    "localhost",
    "classifyre.localhost",
    ...(process.env.NEXT_ALLOWED_DEV_ORIGIN
      ? process.env.NEXT_ALLOWED_DEV_ORIGIN.split(",")
      : []),
  ],
    // The documentation site (apps/documentation) is a static build copied into
    // `public/docs` by `bun run docs:bundle`, so every page of it is a
    // directory holding an `index.html`. Next's public-file handler only serves
    // *exact* paths — `/docs/how-it-works/index.html` resolves, `/docs/how-it-works/`
    // does not — so on the server deployments (Kubernetes, `next start`) the
    // whole bundled site 404s.
    //
    // `afterFiles` (not `beforeFiles`) is what makes this safe: it runs only
    // once the filesystem has failed to match, so real files — the docs site's
    // own `_next` chunks, `_pagefind` search index, images — are still served
    // directly and never get an `/index.html` glued onto them.
    async rewrites() {
      return {
        // Locale routing. Every *page* lives under `app/[locale]/…`, but the
        // default locale is served unprefixed (`/acme/findings`, not
        // `/en/acme/findings`) so no URL that shipped before locale routing
        // has to redirect. `beforeFiles` runs ahead of the filesystem, which
        // is what lets `/acme/findings` reach the `[locale]` tree at all.
        //
        // The negative lookahead lists everything that is NOT a localized
        // page: the already-prefixed locales, the route handlers that keep
        // their exact URLs, Next's own assets, file-based metadata, and any
        // top-level static file served straight out of `public/` (matched by
        // `[^/]+\.[a-zA-Z0-9]+$` — a single path segment ending in a file
        // extension, e.g. `clasifyre_icon.png`). Without that last branch,
        // requests for public/ assets that aren't individually enumerated
        // here get rewritten to `/en/<file>` and 404 (this broke the sidebar
        // and topbar logo — see git history on this file).
        // `docs/.` (a slash followed by at least one character) excludes the
        // bundled static docs site while leaving `/docs/` itself — the web
        // app's own landing page — to be locale-prefixed like any other page.
        //
        // The locale alternation MUST stay in its own group: `en|de(?:/|$)`
        // parses as `en` OR `de(?:/|$)`, so a bare `en` swallows every path
        // that merely starts with those letters and a workspace named
        // `england` 404s.
        beforeFiles: [
          // Socket.IO (runners, notifications, case board) is served by the
          // API; the browser connects to this app's own origin and Next
          // forwards the upgrade, as it does for `/api`. Same upstream order
          // as `lib/api-upstream.ts`. Placed ahead of the locale rule with
          // `socket.io/` excluded from it, like `api/` and `mcp/`. Both
          // spellings: the Socket.IO client asks for `/socket.io/`.
          {
            source: "/socket.io",
            destination: `${apiUpstream}/socket.io/`,
          },
          {
            source: "/socket.io/",
            destination: `${apiUpstream}/socket.io/`,
          },
          { source: "/", destination: `/${DEFAULT_LOCALE}` },
          // The tenant MCP endpoint, `/mcp` (one for every workspace; tools
          // take a `workspace` argument, see
          // apps/api/src/tenant-integrations/mcp). Rewritten onto the
          // `/api/[...path]` proxy, which forwards method, headers and body to
          // the API verbatim. Placed ahead of the locale rule with `mcp/`
          // excluded from it, exactly like `api/`: otherwise `/mcp` is
          // locale-rewritten into `/en/mcp`, where no route exists. Internal
          // rewrites, so the client sees a direct 200 — modulo the site-wide
          // trailingSlash 308, so MCP clients must use `/mcp/`. The old
          // per-workspace `/<namespace>/mcp` is gone; the API answers it with
          // a 404 pointing here. That rule only applies to requests with a
          // bearer token (MCP clients), so app pages such as `/account/mcp`
          // stay pages.
          { source: "/mcp", destination: "/api/mcp" },
          { source: "/mcp/:path*", destination: "/api/mcp/:path*" },
          {
            source: "/:namespace/mcp",
            has: [{ type: "header", key: "authorization" }],
            destination: "/api/:namespace/mcp",
          },
          {
            source: `/:path((?!(?:${LOCALE_ALTERNATION})(?:/|$)|api/|auth/|iam/|mcp/|socket\\.io/|_next/|sitemap/|sitemap\\.xml|robots\\.txt|manifest\\.json|classifyre-cfg|classifyre-usr/|favicon\\.ico|icon0\\.svg|icon1\\.png|apple-icon\\.png|docs/.|[^/]+\\.[a-zA-Z0-9]+$).*)`,
            destination: `/${DEFAULT_LOCALE}/:path`,
          },
        ],
        // `:path+` requires at least one segment, which leaves `/docs` itself
        // to the web app's own documentation landing page
        // (app/[locale]/docs/page.tsx). The bundled documentation site is
        // English-only, so every locale resolves to the same static files.
        afterFiles: [
          { source: "/docs/:path+", destination: "/docs/:path+/index.html" },
          {
            source: `/:locale(${LOCALE_ALTERNATION})/docs/:path+`,
            destination: "/docs/:path+/index.html",
          },
        ],
        fallback: [],
      };
    },
    // The default locale is unprefixed, so its prefixed form is a duplicate
    // URL. Redirect rather than serve both, or every page has two indexable
    // addresses.
    async redirects() {
      // Exclude locale prefixes, docs, api and Next internals from `:ns` so
      // static docs pages (`/docs/investigations/...`) never redirect.
      const ns = `:ns((?!(?:${LOCALE_ALTERNATION}|docs|api|_next)(?:/|$))[^/]+)`;
      const nonDefaultLocales = LOCALES.filter((l) => l !== DEFAULT_LOCALE);
      // Incidents were cases before, and investigations before that. Links in
      // mails, notifications and bookmarks go on working; the query string is
      // carried over by Next itself.
      const oldIncidentLinks = (prefix) =>
        ["investigations/cases", "investigations", "cases"].flatMap((old) => [
          {
            source: `${prefix}/${ns}/${old}/new/investigation`,
            destination: `${prefix}/:ns/incidents/new`,
            permanent: false,
          },
          {
            source: `${prefix}/${ns}/${old}/inquiries/:path*`,
            destination: `${prefix}/:ns/incidents/watches/:path*`,
            permanent: false,
          },
          {
            source: `${prefix}/${ns}/${old}/:path*`,
            destination: `${prefix}/:ns/incidents/:path*`,
            permanent: false,
          },
        ]);
      return [
        { source: `/${DEFAULT_LOCALE}`, destination: "/", permanent: true },
        {
          source: `/${DEFAULT_LOCALE}/:path*`,
          destination: "/:path*",
          permanent: true,
        },
        ...oldIncidentLinks(""),
        ...nonDefaultLocales.flatMap((locale) => oldIncidentLinks(`/${locale}`)),
      ];
  },
};

export default nextConfig;

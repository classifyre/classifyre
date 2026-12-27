import type { Config } from "@docusaurus/types";
import type * as Preset from "@docusaurus/preset-classic";
import { themes as prismThemes } from "prism-react-renderer";

import { softwareVersionLabel } from "@workspace/ui/lib/software-version";
import {
  generateDocsCollectionSchema,
  generateDocsSiteSchema,
  safeJsonLdStringify,
} from "./src/lib/seo";
import llmsRehype from "./src/plugins/llms-rehype";

/**
 * vsDark, with constants (shell variables, for one) lightened from
 * rgb(100, 102, 149): 3.1:1 on the code background is below WCAG AA.
 */
const codeDarkTheme = {
  ...prismThemes.vsDark,
  styles: prismThemes.vsDark.styles.map((entry) =>
    entry.style.color === "rgb(100, 102, 149)"
      ? { ...entry, style: { ...entry.style, color: "#9a9cd6" } }
      : entry,
  ),
};

function normalizeBaseUrl(raw?: string): string {
  if (!raw || raw === "/") return "/";
  const trimmed = raw.replace(/^\/+|\/+$/g, "");
  return `/${trimmed}/`;
}

// A production build defaults to /docs/, the copy the web app serves
// (scripts/sync-docs-to-web.mjs). docs.classifyre.com sets
// NEXT_PUBLIC_DOCS_BASE_PATH="" in its Cloudflare Pages project, which means
// the root. `docusaurus start` serves at the root. Same rule as the Next.js docs.
const rawBasePath =
  process.env.DOCS_BASE_PATH ??
  process.env.NEXT_PUBLIC_DOCS_BASE_PATH ??
  (process.env.NODE_ENV === "production" ? "/docs" : "/");
const baseUrl = normalizeBaseUrl(rawBasePath);
const siteOrigin = (
  process.env.DOCS_SITE_URL ??
  process.env.NEXT_PUBLIC_SITE_URL ??
  "https://docs.classifyre.com"
).replace(/\/$/, "");
const fullDocsUrl = `${siteOrigin}${baseUrl === "/" ? "" : baseUrl.replace(/\/$/, "")}`;

const docsSiteSchema = generateDocsSiteSchema(fullDocsUrl);
const docsCollectionSchema = generateDocsCollectionSchema(fullDocsUrl);

const config: Config = {
  title: "Classifyre Docs",
  tagline: "Sovereign Data Governance Platform Documentation",
  favicon: "favicon.ico",

  future: {
    v4: {
      removeLegacyPostBuildHeadAttribute: true,
      useCssCascadeLayers: true,
      siteStorageNamespacing: true,
      fasterByDefault: true,
      mdx1CompatDisabledByDefault: true,
    },
  },

  url: siteOrigin,
  baseUrl,
  trailingSlash: true,

  organizationName: "classifyre",
  projectName: "classifyre",

  onBrokenLinks: "throw",
  onBrokenAnchors: "warn",

  markdown: {
    mermaid: true,
    hooks: {
      onBrokenMarkdownLinks: "throw",
    },
  },

  customFields: {
    posthogToken: process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN ?? "",
    posthogHost:
      process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com",
    posthogUiHost:
      process.env.NEXT_PUBLIC_POSTHOG_UI_HOST ?? "https://us.posthog.com",
    gaMeasurementId: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? "",
  },

  headTags: [
    {
      tagName: "link",
      attributes: {
        rel: "alternate",
        type: "text/plain",
        href: `${baseUrl}llms.txt`,
        title: "LLMs.txt",
      },
    },
    {
      tagName: "link",
      attributes: {
        rel: "manifest",
        href: `${baseUrl}manifest.json`,
      },
    },
    {
      tagName: "link",
      attributes: {
        rel: "apple-touch-icon",
        href: `${baseUrl}apple-icon.png`,
      },
    },
    {
      tagName: "script",
      attributes: {
        type: "application/ld+json",
      },
      innerHTML: safeJsonLdStringify(docsSiteSchema),
    },
    {
      tagName: "script",
      attributes: {
        type: "application/ld+json",
      },
      innerHTML: safeJsonLdStringify(docsCollectionSchema),
    },
    {
      // Prevent dark-mode FOUC for Tailwind `.dark` selectors before hydration
      tagName: "script",
      attributes: {
        type: "text/javascript",
      },
      innerHTML:
        '(function(){try{var d=document.documentElement;var t=d.getAttribute("data-theme")||localStorage.getItem("theme");if(t==="dark"||(!t&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches)){d.classList.add("dark");}}catch(e){}})();',
    },
  ],

  presets: [
    [
      "classic",
      {
        docs: {
          path: "docs",
          routeBasePath: "/",
          sidebarPath: "./sidebars.ts",
          editUrl:
            "https://github.com/classifyre/classifyre/tree/main/apps/documentation/",
          // Git dates for the sitemap's lastmod, the TechArticle's
          // dateModified, and the "Last updated" line under each page.
          showLastUpdateTime: true,
          breadcrumbs: true,
        },
        blog: false,
        pages: false,
        theme: {
          customCss: ["./src/css/custom.css"],
        },
        sitemap: {
          lastmod: "datetime",
          changefreq: "weekly",
          priority: 0.7,
          ignorePatterns: ["/404/**"],
          createSitemapItems: async (params) => {
            const { defaultCreateSitemapItems, ...rest } = params;
            const items = await defaultCreateSitemapItems(rest);
            return items
              .filter(
                (item) => new URL(item.url).pathname !== `${baseUrl}search/`,
              )
              .map((item) => {
                const pathname = new URL(item.url).pathname;
                if (
                  pathname === baseUrl ||
                  pathname === `${baseUrl}index.html`
                ) {
                  return { ...item, priority: 0.9, changefreq: "daily" };
                }
                if (
                  pathname.startsWith(`${baseUrl}how-it-works/`) ||
                  pathname.startsWith(`${baseUrl}semantic-layer/`)
                ) {
                  return { ...item, priority: 0.85 };
                }
                return item;
              });
          },
        },
      } satisfies Preset.Options,
    ],
  ],

  plugins: [
    "./src/plugins/tailwind-workspace-plugin.cjs",
    [
      "@docusaurus/plugin-client-redirects",
      {
        redirects: [
          { from: "/data-requests", to: "/data-products/" },
          { from: "/shared-datasets", to: "/data-products/" },
          {
            from: "/data-products/ports-and-governance",
            to: "/data-products/governance-and-trust/",
          },
          {
            from: "/how-it-works/connections-and-fingerprints",
            to: "/how-it-works/duplicates-and-similarity/",
          },
          {
            from: "/investigations/fingerprints",
            to: "/duplicates/",
          },
          {
            from: "/investigations/cases/graph",
            to: "/investigations/cases/board/",
          },
          { from: "/duplicates/review-queue", to: "/duplicates/" },
          { from: "/duplicates/patterns", to: "/duplicates/" },
          { from: "/duplicates/pairs", to: "/duplicates/how-matching-works/" },
          { from: "/duplicates/decisions", to: "/duplicates/" },
          {
            from: "/duplicates/glossary",
            to: "/duplicates/how-matching-works/",
          },
          { from: "/duplicates/tuning", to: "/duplicates/settings/" },
          { from: "/flow/investigations", to: "/investigations/" },
          {
            from: "/flow/investigations/inquiry",
            to: "/investigations/inquiry/",
          },
          { from: "/flow/investigations/fingerprints", to: "/duplicates/" },
          { from: "/flow/investigations/cases", to: "/investigations/cases/" },
          {
            from: "/flow/investigations/cases/hypothesis",
            to: "/investigations/cases/hypothesis/",
          },
          {
            from: "/flow/investigations/cases/timeline",
            to: "/investigations/cases/timeline/",
          },
          {
            from: "/flow/investigations/cases/graph",
            to: "/investigations/cases/board/",
          },
          { from: "/flow/investigations/autopilot", to: "/agents/" },
          { from: "/flow/investigations/autopilot/agents", to: "/agents/" },
          { from: "/flow/investigations/autopilot/cycle", to: "/agents/" },
          { from: "/flow/investigations/autopilot/memory", to: "/agents/" },
          { from: "/flow/investigations/autopilot/steering", to: "/agents/" },
          {
            from: "/flow/investigations/autopilot/flight-recorder",
            to: "/agents/",
          },
        ],
      },
    ],
    [
      "./src/plugins/markdown-source-plugin.ts",
      {
        docsPath: baseUrl,
        aiProviders: ["chatgpt", "claude", "gemini", "perplexity", "grok"],
        llmsTxt: false,
      },
    ],
    [
      "@signalwire/docusaurus-plugin-llms-txt",
      {
        siteTitle: "Classifyre Documentation",
        siteDescription:
          "Technical documentation for Classifyre, the sovereign data governance platform: integrate 40+ sources, detect sensitive data, enforce row/column masking by directory group, publish governed Data Products, and serve live SQL, Power BI, Excel, and MCP.",
        depth: 2,
        content: {
          // `/deployment/docker.md` for each page, built from the rendered
          // page so tabs, tables and component output are in it.
          // scripts/finish-build.ts also puts it at `/deployment/docker/index.md`,
          // where the "Copy page" menu reads it.
          enableMarkdownFiles: true,
          enableLlmsFullTxt: true,
          relativePaths: false,
          includeDocs: true,
          includeBlog: false,
          includePages: false,
          excludeRoutes: [`${baseUrl}search`, `${baseUrl}search/**`],
          // The page body without breadcrumbs, pager and "Edit this page".
          contentSelectors: [".theme-doc-markdown", "article", "main"],
          beforeDefaultRehypePlugins: [
            [
              llmsRehype,
              { origin: "https://docs.classifyre.com", basePath: baseUrl },
            ],
          ],
        },
      },
    ],
  ],

  themes: [
    "@docusaurus/theme-mermaid",
    [
      "@easyops-cn/docusaurus-search-local",
      {
        hashed: true,
        language: ["en"],
        indexDocs: true,
        indexBlog: false,
        indexPages: false,
        docsRouteBasePath: "/",
        highlightSearchTermsOnTargetPage: true,
        explicitSearchResultPath: true,
      },
    ],
  ],

  themeConfig: {
    image: "og/docs.png",
    metadata: [
      {
        name: "keywords",
        content:
          "classifyre, documentation, sovereign data governance, data masking, PII detection, self-hosted, SQL gateway, MCP",
      },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:type", content: "website" },
      // Large image previews in Google results, as on the Next.js site.
      {
        name: "robots",
        content:
          "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1",
      },
      { property: "og:site_name", content: "Classifyre Docs" },
      { property: "og:locale", content: "en_US" },
    ],
    colorMode: {
      defaultMode: "light",
      disableSwitch: false,
      respectPrefersColorScheme: true,
    },
    docs: {
      sidebar: {
        hideable: true,
        autoCollapseCategories: true,
      },
    },
    navbar: {
      title: `Classifyre Docs · v${softwareVersionLabel}`,
      logo: {
        alt: "Classifyre",
        src: "classifyre-icon-96.webp",
        width: 32,
        height: 32,
      },
      items: [
        {
          type: "search",
          position: "right",
        },
      ],
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: codeDarkTheme,
      additionalLanguages: [
        "bash",
        "yaml",
        "sql",
        "python",
        "json",
        "toml",
        "docker",
        "hcl",
        "powershell",
      ],
    },
    mermaid: {
      theme: { light: "neutral", dark: "dark" },
    },
    tableOfContents: {
      minHeadingLevel: 2,
      maxHeadingLevel: 4,
    },
  } satisfies Preset.ThemeConfig,
};

export default config;

import fs from "node:fs";
import path from "node:path";

import type { Config } from "@docusaurus/types";
import type * as Preset from "@docusaurus/preset-classic";
import { themes as prismThemes } from "prism-react-renderer";

import topicSlugs from "./src/lib/topic-slugs.json";
import { parseChangelog } from "./src/lib/changelog";
import llmsRehype from "./src/plugins/llms-rehype";
import { scanPosts } from "./src/plugins/marketing-data-plugin";
import {
  generateBlogSiteSchema,
  generateOrganizationSchema,
  safeJsonLdStringify,
} from "./src/lib/seo-schemas";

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

const isProd = process.env.NODE_ENV === "production";

const currentLocale: "en" | "de" =
  process.env.DOCUSAURUS_CURRENT_LOCALE === "de" ? "de" : "en";
const de = currentLocale === "de";

const siteOrigin = (
  process.env.MARKETING_SITE_URL ??
  process.env.NEXT_PUBLIC_BLOG_SITE_URL ??
  "https://www.classifyre.com"
).replace(/\/$/, "");

function topicRoute(id: string): string {
  const entry = topicSlugs.find((t) => t.id === id);
  const slug = entry ? entry[currentLocale] : id;
  return `/${slug}/`;
}

// Lookup maps for bidirectional EN <-> DE sitemap hreflang & pre-paint redirect
const enToDeSlug: Record<string, string> = Object.fromEntries(
  topicSlugs.map((t) => [t.en, t.de]),
);
const deToEnSlug: Record<string, string> = Object.fromEntries(
  topicSlugs.map((t) => [t.de, t.en]),
);

function alternateUrlsForPathname(pathname: string): {
  enUrl: string;
  deUrl: string;
} {
  const clean = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const isDe = clean === "/de" || clean === "/de/" || clean.startsWith("/de/");
  const stripped = isDe ? clean.replace(/^\/de(?=\/|$)/, "") || "/" : clean;
  const trimmed = stripped.replace(/^\/|\/$/g, "");

  if (isDe) {
    const enSlug = deToEnSlug[trimmed];
    const enPath = enSlug ? `/${enSlug}/` : stripped;
    return {
      enUrl: `${siteOrigin}${enPath.endsWith("/") ? enPath : `${enPath}/`}`,
      deUrl: `${siteOrigin}${clean.endsWith("/") ? clean : `${clean}/`}`,
    };
  }

  const deSlug = enToDeSlug[trimmed];
  const dePath = deSlug
    ? `/de/${deSlug}/`
    : `/de${stripped === "/" ? "/" : stripped.endsWith("/") ? stripped : `${stripped}/`}`;
  return {
    enUrl: `${siteOrigin}${clean.endsWith("/") ? clean : `${clean}/`}`,
    deUrl: `${siteOrigin}${dePath}`,
  };
}

// Pre-paint redirect script (maps asymmetric EN -> DE topic slugs)
const topicMapJson = JSON.stringify(enToDeSlug).replace(/</g, "\\u003c");
const prePaintLocaleRedirectScript = `(function(){try{var p=location.pathname;if(/^\\/de(\\/|$)/.test(p))return;var m=document.cookie.match(/(?:^|;\\s*)NEXT_LOCALE=([^;]*)/);var c=m&&decodeURIComponent(m[1]);var lang=null;if(c==='de'||c==='en'){lang=c;}else{var ls=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language];for(var i=0;i<ls.length;i++){var t=(ls[i]||'').split('-')[0].toLowerCase();if(t==='de'){lang='de';break;}}}if(lang!=='de')return;var map=${topicMapJson};var trimmed=(p||'/').replace(/^\\/|\\/$/g,'');var target=map[trimmed]?'/de/'+map[trimmed]+'/':('/de'+(trimmed?'/'+trimmed+'/':'/'));location.replace(target+location.search+location.hash);}catch(e){}})();`;

// lastmod for pages whose date is in their content, not in git: posts carry
// their own dates, release notes the newest release.
const contentLastmod = new Map<string, string>();
for (const locale of ["en", "de"] as const) {
  for (const post of scanPosts(__dirname, locale)) {
    contentLastmod.set(`${post.route}/`, post.dateModified ?? post.date);
  }
}
contentLastmod.set("/data-products/", "2026-12-21");
contentLastmod.set("/de/data-products/", "2026-12-21");
{
  const changelog = path.resolve(__dirname, "../../CHANGELOG.md");
  const newest = fs.existsSync(changelog)
    ? parseChangelog(fs.readFileSync(changelog, "utf8"))[0]
    : undefined;
  if (newest) {
    contentLastmod.set("/release-notes/", newest.date);
    contentLastmod.set("/de/release-notes/", newest.date);
  }
}

// Paths that never belong in the sitemap. Matched as whole path segments, so
// `/blog/articles/search-by-meaning/` is not mistaken for the search page.
const UNLISTED = /^\/(?:de\/)?(?:search|download|404)(?:\/|\.html|$)/;

const siteSchema = generateBlogSiteSchema(siteOrigin, currentLocale);
const orgSchema = generateOrganizationSchema(siteOrigin, currentLocale);

const config: Config = {
  // Appended to every page title ("Articles | Classifyre"); pages that need a
  // longer title set it whole through <MarketingHead>.
  title: "Classifyre",
  tagline: de
    ? "Souveräne Data-Governance-Plattform für Ihre bestehenden Systeme"
    : "Sovereign Data Governance Platform",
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
  baseUrl: "/",
  trailingSlash: true,

  organizationName: "classifyre",
  projectName: "classifyre",

  onBrokenLinks: "throw",
  onBrokenAnchors: "warn",

  markdown: {
    hooks: {
      onBrokenMarkdownLinks: "throw",
    },
  },

  i18n: {
    defaultLocale: "en",
    locales: ["en", "de"],
    localeConfigs: {
      en: {
        label: "EN",
        htmlLang: "en",
      },
      de: {
        label: "DE",
        htmlLang: "de",
      },
    },
  },

  customFields: {
    isDev: !isProd,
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
        href: de ? "/de/llms.txt" : "/llms.txt",
        title: "LLMs.txt",
      },
    },
    {
      tagName: "link",
      attributes: {
        rel: "alternate",
        type: "application/rss+xml",
        href: de ? "/de/rss.xml" : "/rss.xml",
        title: de ? "Classifyre Journal RSS (DE)" : "Classifyre Journal RSS",
      },
    },
    {
      tagName: "link",
      attributes: { rel: "manifest", href: "/manifest.json" },
    },
    {
      tagName: "link",
      attributes: { rel: "apple-touch-icon", href: "/apple-icon.png" },
    },
    {
      tagName: "script",
      attributes: { type: "application/ld+json" },
      innerHTML: safeJsonLdStringify(siteSchema),
    },
    {
      tagName: "script",
      attributes: { type: "application/ld+json" },
      innerHTML: safeJsonLdStringify(orgSchema),
    },
    // No site-wide Blog: the article and case lists each describe their own
    // blog, with its posts (BlogListPage/StructuredData).
    ...(isProd
      ? [
          {
            tagName: "script",
            attributes: { type: "text/javascript" },
            innerHTML: prePaintLocaleRedirectScript,
          },
        ]
      : []),
    {
      tagName: "script",
      attributes: { type: "text/javascript" },
      innerHTML:
        '(function(){try{var d=document.documentElement;var t=d.getAttribute("data-theme")||localStorage.getItem("theme");if(t==="dark"||(!t&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches)){d.classList.add("dark");}}catch(e){}})();',
    },
  ],

  presets: [
    [
      "classic",
      {
        docs: false,
        blog: false,
        pages: {
          path: "src/pages",
          routeBasePath: "/",
        },
        theme: {
          customCss: ["./src/css/custom.css"],
        },
        sitemap: {
          lastmod: "datetime",
          changefreq: "weekly",
          priority: 0.7,
          ignorePatterns: [
            "/404/**",
            "/download/**",
            "/de/download/**",
            "/search/**",
            "/de/search/**",
            "**/tags/**",
            "**/authors/**",
            "**/archive/**",
          ],
          createSitemapItems: async (params) => {
            const { defaultCreateSitemapItems, ...rest } = params;
            const items = await defaultCreateSitemapItems(rest);
            return items
              .filter((item) => !UNLISTED.test(new URL(item.url).pathname))
              .map((item) => {
                const pathname = new URL(item.url).pathname;
                const lastmod = contentLastmod.get(pathname);
                const { enUrl, deUrl } = alternateUrlsForPathname(pathname);
                let priority = 0.7;
                if (pathname === "/" || pathname === "/de/") {
                  priority = 1.0;
                } else if (
                  pathname === "/data-products/" ||
                  pathname === "/de/data-products/" ||
                  pathname === "/blog/" ||
                  pathname === "/de/blog/" ||
                  pathname === "/blog/cases/" ||
                  pathname === "/de/blog/cases/" ||
                  topicSlugs.some(
                    (t) =>
                      pathname === `/${t.en}/` || pathname === `/de/${t.de}/`,
                  )
                ) {
                  priority = 0.9;
                } else if (
                  pathname.startsWith("/blog/") ||
                  pathname.startsWith("/de/blog/") ||
                  pathname.includes("/use-cases/")
                ) {
                  priority = 0.8;
                }

                return {
                  ...item,
                  ...(lastmod
                    ? { lastmod: new Date(lastmod).toISOString() }
                    : {}),
                  priority,
                  links: [
                    { lang: "en", url: enUrl },
                    { lang: "de", url: deUrl },
                    { lang: "x-default", url: enUrl },
                  ],
                };
              });
          },
        },
      } satisfies Preset.Options,
    ],
  ],

  plugins: [
    "./src/plugins/tailwind-workspace-plugin.cjs",
    "./src/plugins/marketing-data-plugin.ts",
    "./src/plugins/localized-topics-plugin.ts",
    [
      // Writes every page as Markdown (`/get.md`) and all of them into
      // llms-full.txt. Its llms.txt is replaced by the curated one in
      // scripts/finish-build.ts.
      "@signalwire/docusaurus-plugin-llms-txt",
      {
        siteTitle: de
          ? "Classifyre – Souveräne Data-Governance-Plattform"
          : "Classifyre – Sovereign Data Governance Platform",
        depth: 2,
        content: {
          enableMarkdownFiles: true,
          enableLlmsFullTxt: true,
          // Absolute links keep the /de/ prefix; relative ones lost it.
          relativePaths: false,
          // The topic pages come from our own plugin, which the llms plugin
          // counts as docs.
          includeDocs: true,
          includeBlog: true,
          includePages: true,
          excludeRoutes: [
            "/search/**",
            "/404.html",
            "/blog/*/tags/**",
            "/blog/*/authors/**",
            "/blog/*/page/**",
            "/de/search/**",
            "/de/blog/*/tags/**",
            "/de/blog/*/authors/**",
            "/de/blog/*/page/**",
          ],
          // A page's <main> holds all of it; some pages render smaller
          // <article> cards inside, so "article" would pick one card.
          contentSelectors: ["main"],
          beforeDefaultRehypePlugins: [[llmsRehype, { origin: siteOrigin }]],
        },
      },
    ],
    [
      "@docusaurus/plugin-content-blog",
      {
        id: "articles",
        path: "content/blog/articles",
        routeBasePath: "blog/articles",
        blogTitle: de ? "Artikel" : "Articles",
        blogDescription: de
          ? "Praxisnahe Artikel von Classifyre zu Zugriffssteuerung, Datenmaskierung, Datenqualität und selbst betriebenem Self-Service."
          : "Practical guides from Classifyre on data access governance, dynamic masking, data quality, and self-hosted analytics.",
        blogSidebarTitle: de ? "Artikel" : "Articles",
        blogSidebarCount: 0,
        postsPerPage: "ALL",
        showReadingTime: true,
        // One list per section, plus the combined /rss.xml that
        // marketing-data-plugin writes.
        archiveBasePath: null,
        feedOptions: {
          type: ["rss", "atom"],
          xslt: true,
          title: de ? "Classifyre-Artikel" : "Classifyre articles",
        },
        onInlineTags: "ignore",
        onInlineAuthors: "ignore",
        onUntruncatedBlogPosts: "ignore",
      },
    ],
    [
      "@docusaurus/plugin-content-blog",
      {
        id: "cases",
        path: "content/blog/cases",
        routeBasePath: "blog/cases",
        blogTitle: de ? "Fallakten" : "Case Files",
        blogDescription: de
          ? "Praxisnahe Classifyre-Fallbeispiele und Feldnotizen zu echten öffentlichen Datensätzen und Governance-Szenarien."
          : "Hands-on Classifyre walkthroughs and field notes on real public datasets and governance scenarios.",
        blogSidebarTitle: de ? "Fallakten" : "Case files",
        blogSidebarCount: 0,
        postsPerPage: "ALL",
        showReadingTime: true,
        // One list per section, plus the combined /rss.xml that
        // marketing-data-plugin writes.
        archiveBasePath: null,
        feedOptions: {
          type: ["rss", "atom"],
          xslt: true,
          title: de ? "Classifyre-Fallakten" : "Classifyre case files",
        },
        onInlineTags: "ignore",
        onInlineAuthors: "ignore",
        onUntruncatedBlogPosts: "ignore",
      },
    ],
    [
      "@docusaurus/plugin-client-redirects",
      {
        redirects: [
          { from: "/download", to: "/get/" },
          { from: "/shared-datasets", to: "/data-products/" },
          { from: "/data-requests", to: "/data-products/" },
          ...(de ? [{ from: "/datenprodukte", to: "/data-products/" }] : []),
        ],
      },
    ],
  ],

  themes: [
    [
      "@easyops-cn/docusaurus-search-local",
      {
        hashed: true,
        language: ["en", "de"],
        indexDocs: false,
        indexBlog: true,
        indexPages: true,
        blogDir: ["content/blog/articles", "content/blog/cases"],
        blogRouteBasePath: ["blog/articles", "blog/cases"],
        highlightSearchTermsOnTargetPage: true,
        explicitSearchResultPath: true,
      },
    ],
  ],

  themeConfig: {
    image: de ? "og/de-home.png" : "og/en-home.png",
    metadata: [
      {
        name: "keywords",
        content:
          "sovereign data governance, data access governance, self-hosted data governance, row-level security, dynamic data masking, GDPR, Apache-2.0",
      },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Classifyre" },
      // Large image previews in Google results and Discover, as on the Next.js site.
      {
        name: "robots",
        content:
          "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1",
      },
    ],
    colorMode: {
      defaultMode: "light",
      disableSwitch: false,
      respectPrefersColorScheme: true,
    },
    navbar: {
      title: "Classifyre",
      logo: {
        alt: "Classifyre",
        src: "classifyre-icon-96.webp",
        width: 32,
        height: 32,
      },
      items: [
        {
          type: "dropdown",
          label: de ? "Produkt" : "Product",
          position: "right",
          items: [
            {
              label: "Data Products",
              to: "/data-products/",
            },
            {
              label: de
                ? "Berechtigungskonzept umsetzen"
                : "Data Access Governance",
              to: topicRoute("data-access-governance"),
            },
            {
              label: de
                ? "Automatisierte Data Governance"
                : "Approve-by-Exception Governance",
              to: topicRoute("automated-data-governance"),
            },
            {
              label: de ? "CRM-Datenzugriff steuern" : "CRM Data Governance",
              to: topicRoute("crm-data-governance"),
            },
            {
              label: de
                ? "Salesforce-Daten maskieren"
                : "Salesforce Data Governance",
              to: topicRoute("salesforce-data-governance"),
            },
            {
              label: de ? "Unterstützte Quellen" : "Supported Sources",
              to: "/sources/",
            },
            {
              label: de
                ? "Vorfallbearbeitung (Add-on)"
                : "Incident Response (Add-on)",
              to: "/use-cases/incident-response/",
            },
          ],
        },
        {
          type: "dropdown",
          label: "Blog",
          to: "/blog/",
          position: "right",
          items: [
            {
              label: de ? "Alle Publikationen" : "All publications",
              to: "/blog/",
            },
            {
              label: de ? "Artikel" : "Articles",
              to: "/blog/articles/",
            },
            {
              label: de ? "Live-Showcase & Fallakten" : "Live showcase & cases",
              to: "/blog/cases/",
            },
          ],
        },
        {
          type: "custom-marketingActions",
          position: "right",
        },
        {
          type: "search",
          position: "right",
        },
        {
          type: "custom-docsLink",
          position: "right",
        },
        {
          type: "custom-topicLocaleSwitcher",
          position: "right",
        },
      ],
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: codeDarkTheme,
      additionalLanguages: ["bash", "yaml", "sql", "python", "json", "docker"],
    },
  } satisfies Preset.ThemeConfig,
};

export default config;

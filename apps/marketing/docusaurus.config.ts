import fs from "node:fs";
import path from "node:path";

import type { Config } from "@docusaurus/types";
import type * as Preset from "@docusaurus/preset-classic";
import { themes as prismThemes } from "prism-react-renderer";

import topicSlugs from "./src/lib/topic-slugs.json";
import { getSite } from "./src/content/site";
import {
  DEFAULT_LOCALE,
  LOCALE_INFO,
  localePrefix,
  LOCALES,
  pagePath,
  siteLocale,
  stripLocalePrefix,
  translateTopicSlug,
  type Locale,
} from "./src/lib/locale";
import { ogImageName } from "./src/lib/og-image";
import { prePaintRedirectScript } from "./src/lib/pre-paint-redirect";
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

const currentLocale = siteLocale(process.env.DOCUSAURUS_CURRENT_LOCALE);
const words = getSite(currentLocale);
/** Where this language's files live: "" or "/de". */
const prefix = localePrefix(currentLocale);
// A language not in the build does not exist to the reader.
const others = LOCALES.filter((locale) => locale !== DEFAULT_LOCALE);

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

/** The same page in every language, for the sitemap's hreflang links. */
function alternateLinks(pathname: string) {
  const { rest } = stripLocalePrefix(pathname);
  const urlFor = (locale: Locale) => `${siteOrigin}${pagePath(locale, rest)}`;
  return [
    ...LOCALES.map((locale) => ({
      lang: locale as string,
      url: urlFor(locale),
    })),
    { lang: "x-default", url: urlFor(DEFAULT_LOCALE) },
  ];
}

// lastmod for pages whose date is in their content, not in git: posts carry
// their own dates, release notes the newest release.
const contentLastmod = new Map<string, string>();
for (const locale of LOCALES) {
  for (const post of scanPosts(__dirname, locale)) {
    contentLastmod.set(`${post.route}/`, post.dateModified ?? post.date);
  }
}
for (const locale of LOCALES)
  for (const page of ["/data-products/", "/semantic-layer/"])
    contentLastmod.set(pagePath(locale, page), "2026-12-28");
for (const locale of LOCALES)
  contentLastmod.set(pagePath(locale, "/webhooks/"), "2026-12-30");
{
  const changelog = path.resolve(__dirname, "../../CHANGELOG.md");
  const newest = fs.existsSync(changelog)
    ? parseChangelog(fs.readFileSync(changelog, "utf8"))[0]
    : undefined;
  if (newest) {
    for (const locale of LOCALES)
      contentLastmod.set(pagePath(locale, "/release-notes/"), newest.date);
  }
}

// Paths that never belong in the sitemap. Matched as whole path segments, so
// `/blog/articles/search-by-meaning/` is not mistaken for the search page.
const UNLISTED = /^\/(?:search|download|404)(?:\/|\.html|$)/;

const MAIN_PAGES = new Set([
  "/data-products/",
  "/semantic-layer/",
  "/webhooks/",
  "/blog/",
  "/blog/cases/",
  ...topicSlugs.map((topic) => `/${topic.en}/`),
]);

const siteSchema = generateBlogSiteSchema(siteOrigin, currentLocale);
const orgSchema = generateOrganizationSchema(siteOrigin, currentLocale);

const config: Config = {
  // Appended to every page title ("Articles | Classifyre"); pages that need a
  // longer title set it whole through <MarketingHead>.
  title: "Classifyre",
  tagline: words.tagline,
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
    defaultLocale: DEFAULT_LOCALE,
    locales: [...LOCALES],
    localeConfigs: Object.fromEntries(
      LOCALES.map((locale) => [
        locale,
        { label: LOCALE_INFO[locale].name, htmlLang: locale },
      ]),
    ),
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
        rel: "describedby",
        type: "text/plain",
        href: `${prefix}/llms.txt`,
        title: "LLMs.txt",
      },
    },
    {
      tagName: "link",
      attributes: {
        rel: "alternate",
        type: "application/rss+xml",
        href: `${prefix}/rss.xml`,
        title: words.feeds.journal,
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
            innerHTML: prePaintRedirectScript(),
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
          customCss: [
            "./src/css/custom.css",
            // The letters only Polish needs; the others do not load them.
            ...(currentLocale === "pl" ? ["./src/css/latin-ext.css"] : []),
          ],
        },
        sitemap: {
          lastmod: "datetime",
          changefreq: "weekly",
          priority: 0.7,
          ignorePatterns: [
            "/404/**",
            "/download/**",
            ...others.map((locale) => `/${locale}/download/**`),
            "/search/**",
            ...others.map((locale) => `/${locale}/search/**`),
            "**/tags/**",
            "**/authors/**",
            "**/archive/**",
          ],
          createSitemapItems: async (params) => {
            const { defaultCreateSitemapItems, ...rest } = params;
            const items = await defaultCreateSitemapItems(rest);
            return items
              .filter(
                (item) =>
                  !UNLISTED.test(
                    stripLocalePrefix(new URL(item.url).pathname).rest,
                  ),
              )
              .map((item) => {
                const pathname = new URL(item.url).pathname;
                const lastmod = contentLastmod.get(pathname);
                const { rest: page } = stripLocalePrefix(pathname);
                const topic = translateTopicSlug(page, DEFAULT_LOCALE);
                const path = topic.endsWith("/") ? topic : `${topic}/`;
                const priority =
                  path === "/"
                    ? 1.0
                    : MAIN_PAGES.has(path)
                      ? 0.9
                      : path.startsWith("/blog/") ||
                          path.includes("/use-cases/")
                        ? 0.8
                        : 0.7;

                return {
                  ...item,
                  ...(lastmod
                    ? { lastmod: new Date(lastmod).toISOString() }
                    : {}),
                  priority,
                  links: alternateLinks(pathname),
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
    "./src/plugins/one-language-plugin.ts",
    [
      // Writes every page as Markdown (`/get.md`) and all of them into
      // llms-full.txt. Its llms.txt is replaced by the curated one in
      // scripts/finish-build.ts.
      "@signalwire/docusaurus-plugin-llms-txt",
      {
        siteTitle: words.llmsTitle,
        depth: 2,
        content: {
          enableMarkdownFiles: true,
          enableLlmsFullTxt: true,
          // Absolute links keep the language prefix; relative ones lost it.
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
            ...others.flatMap((locale) => [
              `/${locale}/search/**`,
              `/${locale}/blog/*/tags/**`,
              `/${locale}/blog/*/authors/**`,
              `/${locale}/blog/*/page/**`,
            ]),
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
        blogTitle: words.blog.articles,
        blogDescription: words.blog.articlesDescription,
        blogSidebarTitle: words.blog.articles,
        blogSidebarCount: 0,
        postsPerPage: "ALL",
        showReadingTime: true,
        // One list per section, plus the combined /rss.xml that
        // marketing-data-plugin writes.
        archiveBasePath: null,
        feedOptions: {
          type: ["rss", "atom"],
          xslt: true,
          title: words.feeds.articles,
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
        blogTitle: words.blog.cases,
        blogDescription: words.blog.casesDescription,
        blogSidebarTitle: words.blog.casesSidebar,
        blogSidebarCount: 0,
        postsPerPage: "ALL",
        showReadingTime: true,
        // One list per section, plus the combined /rss.xml that
        // marketing-data-plugin writes.
        archiveBasePath: null,
        feedOptions: {
          type: ["rss", "atom"],
          xslt: true,
          title: words.feeds.cases,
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
          { from: "/ontology", to: "/semantic-layer/" },
          ...(currentLocale === "de"
            ? [{ from: "/datenprodukte", to: "/data-products/" }]
            : []),
        ],
      },
    ],
  ],

  themes: [
    [
      "@easyops-cn/docusaurus-search-local",
      {
        hashed: true,
        language: [...LOCALES],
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
    image: `og/${ogImageName(currentLocale, "home")}`,
    metadata: [
      {
        name: "keywords",
        content:
          "data governance, data access governance, self-hosted data governance, row-level security, dynamic data masking, GDPR, Apache-2.0",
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
          label: words.menu.product,
          position: "right",
          items: [
            {
              label: words.menu.dataProducts,
              to: "/data-products/",
            },
            {
              label: words.menu.semanticLayer,
              to: "/semantic-layer/",
            },
            {
              label: words.menu.access,
              to: topicRoute("data-access-governance"),
            },
            {
              label: words.menu.automated,
              to: topicRoute("automated-data-governance"),
            },
            {
              label: words.menu.crm,
              to: topicRoute("crm-data-governance"),
            },
            {
              label: words.menu.salesforce,
              to: topicRoute("salesforce-data-governance"),
            },
            {
              label: words.menu.sources,
              to: "/sources/",
            },
            {
              label: words.menu.incident,
              to: "/use-cases/incident-response/",
            },
            {
              label: words.menu.webhooks,
              to: "/webhooks/",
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
              label: words.menu.allPosts,
              to: "/blog/",
            },
            {
              label: words.menu.articles,
              to: "/blog/articles/",
            },
            {
              label: words.menu.cases,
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

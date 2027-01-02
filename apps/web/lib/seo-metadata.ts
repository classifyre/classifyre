/**
 * The one place page metadata is built.
 *
 * Every `generateMetadata` / `metadata` export in `app/[locale]/**` goes
 * through `siteMetadata`, `sectionMetadata` or `entityMetadata`, so the rules
 * below hold for all 30 of them instead of being restated (and drifting) per
 * file:
 *
 *  - Copy comes from the route locale, never from a hardwired `@/i18n/en`.
 *  - `robots` follows `SITEMAP_ENABLED`. A Classifyre instance is private by
 *    default (`helm/values.yaml` → `frontend.sitemap.enabled: false`), and
 *    `renderRobots()` serves `Disallow: /` in that case — inviting indexing
 *    from the page head would contradict the file crawlers actually read.
 *  - The origin is resolved at *request* time. `process.env.PUBLIC_BASE_URL`
 *    read at module scope is inlined by Next when the image is built in CI,
 *    long before Helm supplies any value, which is how a self-hosted instance
 *    ends up declaring `https://classifyre.com` as its own canonical. See the
 *    same workaround in `lib/sitemap-config.ts` and `app/classifyre-cfg`.
 */

import type { Metadata } from "next";

import { translateFor } from "@/i18n/server";
import {
  DEFAULT_LOCALE,
  joinLocale,
  LOCALES,
  localeOpenGraph,
  type Locale,
} from "@/lib/locale-detection";
import {
  isPageIndexed,
  isSitemapEnabled,
  resolveBaseUrl,
} from "@/lib/sitemap-config";

/** Where a page sits, in locale-independent terms. */
export interface PageLocation {
  /** Workspace slug, when the page lives inside one. */
  namespaceSlug?: string;
  /** Path below the workspace root, e.g. "/assets" or "/assets/<id>". */
  path?: string;
  /**
   * Query string that selects a distinct view of the page, without the `?` —
   * `"tab=entities"`. Only for views with their own title and description (a
   * tab); it becomes part of the canonical URL so each such view is indexed
   * on its own instead of collapsing onto the default one.
   */
  query?: string;
}

/**
 * Reads an env var without letting Next inline it at build time — same reason
 * as `readEnv` in `lib/sitemap-config.ts`.
 */
function readEnv(name: string): string | undefined {
  const value = process.env[name];
  return value && value.length > 0 ? value : undefined;
}

/**
 * The public origin, or null when it cannot be known.
 *
 * An explicit override is preferred because reading it keeps the route
 * statically renderable; falling back to the request headers is correct on any
 * hostname but opts the route into dynamic rendering, which is the right
 * trade only when nothing else can supply the origin.
 */
async function resolveConfiguredBaseUrl(): Promise<string | null> {
  const override = readEnv("SITEMAP_BASE_URL") ?? readEnv("PUBLIC_BASE_URL");
  if (override) return override.trim().replace(/\/+$/, "");

  try {
    const { headers } = await import("next/headers");
    return resolveBaseUrl(await headers());
  } catch {
    // Prerender, or a context with no request. Absolute URLs are simply
    // omitted; a page must never fail to render over its own canonical tag.
    return null;
  }
}

/**
 * Canonical app path for a location in a locale.
 *
 * `next.config.mjs` sets `trailingSlash: true`, so the slash-terminated form is
 * the one that does not redirect — the same rule `appUrl()` follows for the
 * sitemap.
 */
function canonicalPath(locale: Locale, location: PageLocation): string {
  const namespace = location.namespaceSlug
    ? `/${encodeURIComponent(location.namespaceSlug)}`
    : "";
  const rest = location.path && location.path !== "/" ? location.path : "";
  const path = joinLocale(locale, `${namespace}${rest}`).replace(/\/$/, "");
  const query = location.query ? `?${location.query}` : "";
  return `${path}/${query}`;
}

/** `alternates`, absolute when the origin is known and omitted when it is not. */
function alternates(
  baseUrl: string | null,
  locale: Locale,
  location: PageLocation,
): Metadata["alternates"] {
  if (!baseUrl) return undefined;

  const languages = Object.fromEntries(
    LOCALES.map((candidate) => [
      candidate,
      `${baseUrl}${canonicalPath(candidate, location)}`,
    ]),
  );

  return {
    canonical: `${baseUrl}${canonicalPath(locale, location)}`,
    languages: {
      ...languages,
      // The unprefixed default is what a crawler with no language preference
      // should land on.
      "x-default": `${baseUrl}${canonicalPath(DEFAULT_LOCALE, location)}`,
    },
  };
}

/**
 * Indexing directives. Opt-in per deployment, and never overriding a page that
 * has declared itself private (source/detector creation and edit forms).
 */
function robots(): Metadata["robots"] {
  if (!isSitemapEnabled()) return { index: false, follow: false };
  return {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  };
}

/** `robots` for a page that must never be indexed regardless of the setting. */
export const NO_INDEX: Metadata["robots"] = { index: false, follow: false };

/**
 * `robots` of one page, only where it differs from the site-wide default it
 * otherwise inherits: a page the sitemap leaves out asks not to be indexed.
 * Its links stay followed, so what it leads to is still found.
 */
function pageRobots(location: PageLocation): Pick<Metadata, "robots"> {
  if (!isSitemapEnabled() || isPageIndexed(location)) return {};
  return { robots: { index: false, follow: true } };
}

/** Workspace-layout metadata: only whether its pages may be indexed. */
export function workspaceMetadata(namespaceSlug: string): Metadata {
  return pageRobots({ namespaceSlug });
}

/** Root-layout metadata: site-wide defaults every page inherits. */
export async function siteMetadata(locale: Locale): Promise<Metadata> {
  const baseUrl = await resolveConfiguredBaseUrl();
  const t = (key: string) => translateFor(locale, key);

  return {
    ...(baseUrl ? { metadataBase: new URL(baseUrl) } : {}),
    title: {
      template: `%s | ${t("app.name")}`,
      default: t("seo.site.title"),
    },
    description: t("seo.site.description"),
    keywords: t("seo.site.keywords").split(", "),
    authors: [{ name: "Classifyre", ...(baseUrl ? { url: baseUrl } : {}) }],
    creator: "Classifyre",
    publisher: "Classifyre",
    category: "Technology",
    openGraph: {
      type: "website",
      locale: localeOpenGraph(locale),
      siteName: t("app.name"),
      title: t("seo.site.ogTitle"),
      description: t("seo.site.ogDescription"),
    },
    twitter: {
      card: "summary_large_image",
      title: t("seo.site.twitterTitle"),
      description: t("seo.site.twitterDescription"),
      creator: "@classifyre",
    },
    robots: robots(),
    manifest: "/manifest.json",
  };
}

/**
 * Metadata for a static section — a list page, a form, a settings screen.
 *
 * `key` is the `seo.*` namespace holding `title`, `description`, `ogTitle` and
 * `ogDescription` (e.g. `"seo.assets"`).
 */
export async function sectionMetadata(
  locale: Locale,
  key: string,
  location: PageLocation = {},
): Promise<Metadata> {
  const baseUrl = await resolveConfiguredBaseUrl();
  const t = (suffix: string) => translateFor(locale, `${key}.${suffix}`);

  return {
    title: t("title"),
    description: t("description"),
    alternates: alternates(baseUrl, locale, location),
    ...pageRobots(location),
    openGraph: {
      locale: localeOpenGraph(locale),
      title: t("ogTitle"),
      description: t("ogDescription"),
    },
  };
}

/**
 * Metadata for a detail page.
 *
 * `entityName` is the entity's real display name. When it is unknown — the
 * static-export placeholder shell, a lookup that timed out, an id that no
 * longer resolves — this falls back to the generic section copy rather than
 * interpolating a raw UUID into a `<title>`, which reads worse than the
 * generic title and is worth nothing to a crawler.
 *
 * The `*WithEntity` templates take exactly one placeholder, `{{name}}`; see
 * `lib/i18n-keys.spec.ts`, which fails the build if a template asks for a
 * placeholder this function does not supply.
 *
 * `summary` replaces the templated description where the entity has a text
 * its owner wrote for readers (a Data Product).
 */
export async function entityMetadata(
  locale: Locale,
  key: string,
  entityName: string | null,
  location: PageLocation = {},
  summary: string | null = null,
): Promise<Metadata> {
  if (!entityName) return sectionMetadata(locale, key, location);

  const baseUrl = await resolveConfiguredBaseUrl();
  const title = translateFor(locale, `${key}.titleWithEntity`, {
    name: entityName,
  });
  const description =
    summary ??
    translateFor(locale, `${key}.descriptionWithEntity`, { name: entityName });
  const siteName = translateFor(locale, "app.name");
  const suffixed = `${title} | ${siteName}`;

  return {
    // `absolute`, not a bare string: the section layout above every detail
    // page already sets a string title, and Next resets its stashed
    // `title.template` to that layer's (empty) template for everything deeper
    // — a plain string here renders without the site suffix every section
    // page gets. `absolute` never takes the template, so it renders the
    // suffix exactly once and can never double-apply it.
    title: { absolute: suffixed },
    description,
    alternates: alternates(baseUrl, locale, location),
    ...pageRobots(location),
    openGraph: {
      locale: localeOpenGraph(locale),
      title: suffixed,
      description,
    },
  };
}

/**
 * Metadata for one tab of a page, in the page's own `<head>` (the tab is a
 * query string, which only a page — not a layout — can read).
 *
 * `key` is the `seo.*` namespace of the tab. With `entityName` it uses the
 * `*WithEntity` templates (a term's tab); without, plain `title` /
 * `description` / `ogTitle` / `ogDescription` (a list tab). The title is
 * `absolute` for the reason spelled out on {@link entityMetadata}.
 */
export async function tabMetadata(
  locale: Locale,
  key: string,
  entityName: string | null,
  location: PageLocation = {},
): Promise<Metadata> {
  const baseUrl = await resolveConfiguredBaseUrl();
  const siteName = translateFor(locale, "app.name");
  const values = { name: entityName ?? "" };
  const title = entityName
    ? translateFor(locale, `${key}.titleWithEntity`, values)
    : translateFor(locale, `${key}.title`);
  const description = entityName
    ? translateFor(locale, `${key}.descriptionWithEntity`, values)
    : translateFor(locale, `${key}.description`);
  const suffixed = `${title} | ${siteName}`;

  return {
    title: { absolute: suffixed },
    description,
    alternates: alternates(baseUrl, locale, location),
    ...pageRobots(location),
    openGraph: {
      locale: localeOpenGraph(locale),
      title: suffixed,
      description,
    },
  };
}

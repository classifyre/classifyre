import {
  DEFAULT_LOCALE,
  withLocalePrefix,
  type Locale,
} from "@/lib/locale-detection";

/**
 * The single place an app path gains its `/<locale>/<slug>` prefix. `nsPath`,
 * `useNsPath` and `nsHref` (in `components/namespace-provider.tsx`) are the
 * only three entry points, so ~210 call sites inherit both prefixes from here.
 *
 * `path` is always workspace-relative. It is not checked for a prefix it may
 * already carry: in a workspace called `data-products`, `/data-products` is
 * the page, not the workspace root.
 */
export function withLocaleAndSlug(
  path: string,
  slug: string | undefined,
  locale: Locale,
): string {
  if (!path.startsWith("/")) return path;
  const scoped = slug ? `/${slug}${path === "/" ? "" : path}` : path;
  return locale === DEFAULT_LOCALE ? scoped : withLocalePrefix(locale, scoped);
}

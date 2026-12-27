/** The pages of a workspace: `apps/web/app/[locale]/[namespaceSlug]/(dashboard)`. */
const WORKSPACE_PAGES = new Set([
  'assets',
  'cases',
  'dashboard',
  'data-products',
  'detectors',
  'discovery',
  'duplicates',
  'explore',
  'findings',
  'fingerprints',
  'glossary',
  'investigations',
  'notifications',
  'query',
  'scans',
  'settings',
  'sources',
  'workflows',
]);

/**
 * Whether `path` already starts with the workspace. A workspace may be named
 * like a page (`data-products`): there `/data-products/<id>` is that page, and
 * only `/data-products/<page>` is qualified.
 */
function isQualified(path: string, slug: string): boolean {
  const [first, second] = path.split(/[?#]/)[0].split('/').slice(1);
  if (first !== slug) return false;
  return !WORKSPACE_PAGES.has(slug) || WORKSPACE_PAGES.has(second ?? '');
}

/**
 * Producers store namespace-relative action URLs (`/scans/<id>`). The web app
 * routes every tenant page under `/<slug>/…`, so qualify on the way out —
 * at read time, not write time, because the slug is editable and a stored
 * prefix would go stale on rename.
 */
export function qualifiedPath(
  actionUrl: string | null,
  slug: string | undefined,
): string | null {
  if (!actionUrl?.startsWith('/')) return actionUrl;
  const qualified = slug !== undefined && isQualified(actionUrl, slug);
  let path = qualified ? actionUrl.slice(slug.length + 1) : actionUrl;
  // Where cases were before they had their name.
  if (path === '/investigations' || path.startsWith('/investigations/')) {
    path = `/cases${path.slice('/investigations'.length)}`;
  }
  return slug ? `/${slug}${path}` : path;
}

/** For an email: only a page of this app, absolute; anything else is null. */
export function absoluteLink(
  actionUrl: string | null,
  slug: string,
  base: string | null,
): string | null {
  // `//host` and `/\\host` are other sites to a browser.
  if (!base || !actionUrl || !/^\/(?![/\\])/.test(actionUrl)) return null;
  const path = qualifiedPath(actionUrl, slug);
  return path ? `${base}${path}` : null;
}

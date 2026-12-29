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
 * A page of this app: `//host` and `/\\host` are other sites to a browser, and
 * it drops line breaks and tabs, so `/<tab>/host` is one too.
 */
export function isAppPath(value: unknown): value is string {
  return typeof value === 'string' && /^\/(?![/\\])\P{Cc}*$/u.test(value);
}

/** Old addresses in stored notifications, the longer ones first. */
const MOVED_PAGES: ReadonlyArray<readonly [string, string]> = [
  ['/cases/inquiries', '/incidents/watches'],
  ['/investigations/inquiries', '/incidents/watches'],
  ['/cases', '/incidents'],
  ['/investigations', '/incidents'],
];

/**
 * Producers store namespace-relative action URLs (`/scans/<id>`). The web app
 * routes every tenant page under `/<slug>/…`, so qualify on the way out —
 * at read time, not write time, because the slug is editable and a stored
 * prefix would go stale on rename. Anything but a page of this app is null.
 */
export function qualifiedPath(
  actionUrl: string | null,
  slug: string | undefined,
): string | null {
  if (!isAppPath(actionUrl)) return null;
  const qualified = slug !== undefined && isQualified(actionUrl, slug);
  let path = qualified ? actionUrl.slice(slug.length + 1) : actionUrl;
  // Where incidents were before they had their name.
  for (const [before, now] of MOVED_PAGES) {
    if (path === before || path.startsWith(`${before}/`)) {
      path = now + path.slice(before.length);
      break;
    }
  }
  return slug ? `/${slug}${path}` : path;
}

/** For an email: only a page of this app, absolute; anything else is null. */
export function absoluteLink(
  actionUrl: string | null,
  slug: string,
  base: string | null,
): string | null {
  const path = qualifiedPath(actionUrl, slug);
  return base && path ? `${base}${path}` : null;
}

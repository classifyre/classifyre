/**
 * Where the web app is, for absolute links in emails and webhook payloads:
 * CLASSIFYRE_PUBLIC_URL, else the app URL sign-in uses. Null: links stay
 * relative to the app (`/<workspace>/sources/<id>`).
 */
export function publicAppUrl(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  for (const raw of [env.CLASSIFYRE_PUBLIC_URL, env.IAM_APP_URL]) {
    const value = raw?.trim();
    if (!value || value === '*') continue;
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
      return url.origin + url.pathname.replace(/\/+$/, '');
    } catch {
      continue;
    }
  }
  return null;
}

/** A page of a workspace, absolute when the app's address is known. */
export function workspaceUrl(
  slug: string,
  path: string | null,
  base: string | null = publicAppUrl(),
): string | null {
  if (!path) return null;
  const relative = `/${encodeURIComponent(slug)}${path}`;
  return base ? `${base}${relative}` : relative;
}

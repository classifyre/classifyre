/**
 * Server-side reads of the data behind the sitemap.
 *
 * Talks to the API directly (in-cluster service URL), not through the browser
 * `/api` proxy, and deliberately does not use `@workspace/api-client`: that
 * client resolves the active namespace from module state meant for the
 * browser, whereas the sitemap routes walk *every* namespace within one
 * request. Plain `fetch` against `<base>/<namespace>/...` is the same URL
 * contract the CLI and MCP use.
 */

import { apiBaseUrls } from "./api-upstream";
import { isWorkspaceIndexed, type SitemapEntityType } from "./sitemap-config";

/** Upstream request budget. A crawler should get a 503, not a hung socket. */
const REQUEST_TIMEOUT_MS = 15_000;

/** How long the sitemap index is reused across requests (seconds). */
const INDEX_REVALIDATE_SECONDS = 300;

export interface SitemapNamespace {
  id: string;
  slug: string;
  updatedAt: string | null;
}

export interface SitemapChunk {
  index: number;
  count: number;
  lastModified: string | null;
}

export interface SitemapSection {
  type: SitemapEntityType;
  total: number;
  lastModified: string | null;
  chunks: SitemapChunk[];
}

export interface SitemapIndex {
  generatedAt: string;
  chunkSize: number;
  sections: SitemapSection[];
}

export interface SitemapEntry {
  id: string;
  lastModified: string | null;
}

async function getJson<T>(
  path: string,
  init?: { revalidateSeconds?: number },
): Promise<T> {
  const errors: string[] = [];

  for (const baseUrl of apiBaseUrls()) {
    try {
      const response = await fetch(`${baseUrl}${path}`, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        headers: { accept: "application/json" },
        ...(init?.revalidateSeconds
          ? { next: { revalidate: init.revalidateSeconds } }
          : { cache: "no-store" as const }),
      });
      if (!response.ok) {
        errors.push(`${baseUrl}${path} -> HTTP ${response.status}`);
        continue;
      }
      return (await response.json()) as T;
    } catch (error) {
      errors.push(
        `${baseUrl}${path} -> ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  throw new Error(`Sitemap upstream unavailable: ${errors.join("; ")}`);
}

/**
 * Namespaces that have crawlable pages on THIS instance. Remote namespaces are
 * views onto another deployment's data, so their canonical URLs belong to that
 * deployment's sitemap, not ours. Workspaces the operator keeps out of search
 * (`SITEMAP_EXCLUDED_WORKSPACES`) are left out too.
 */
export async function fetchSitemapNamespaces(): Promise<SitemapNamespace[]> {
  const namespaces = await getJson<SitemapNamespace[]>("/namespaces", {
    revalidateSeconds: INDEX_REVALIDATE_SECONDS,
  });
  return namespaces.filter(
    (ns) => Boolean(ns.slug) && isWorkspaceIndexed(ns.slug),
  );
}

export async function fetchSitemapIndex(
  namespaceSlug: string,
  chunkSize: number,
): Promise<SitemapIndex> {
  return getJson<SitemapIndex>(
    `/${encodeURIComponent(namespaceSlug)}/sitemap?chunkSize=${chunkSize}`,
    { revalidateSeconds: INDEX_REVALIDATE_SECONDS },
  );
}

export async function fetchSitemapEntries(
  namespaceSlug: string,
  type: SitemapEntityType,
  chunk: number,
  chunkSize: number,
): Promise<SitemapEntry[]> {
  // Not revalidated: one chunk can approach the data cache's per-entry size
  // limit, and a crawler reads each child sitemap far less often than the index.
  const payload = await getJson<{ entries: SitemapEntry[] }>(
    `/${encodeURIComponent(namespaceSlug)}/sitemap/entries` +
      `?type=${encodeURIComponent(type)}&chunk=${chunk}&chunkSize=${chunkSize}`,
  );
  return payload.entries ?? [];
}

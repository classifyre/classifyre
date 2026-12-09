import { namespaceSlugFromPath } from "@workspace/api-client";

/**
 * "Back to where I was" for pages outside any workspace (`/account/mcp`): the
 * link that opens them carries the page it was opened from as `?from=`.
 */

export const ACCOUNT_MCP_PATH = "/account/mcp/";

/**
 * A path on this site that is safe to go back to, or null. Only same-origin
 * paths count (never `//host` or a full URL), and never the page itself.
 */
export function safeReturnPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null;
  if (value.includes("\\") || [...value].some((c) => c.charCodeAt(0) < 0x20)) {
    return null;
  }
  const path = value.split(/[?#]/)[0] ?? "";
  if (/^\/(?:[a-z]{2}\/)?account(?:\/|$)/.test(path)) return null;
  return value;
}

/** `href` with the current page as its `from`, when that is worth going back to. */
export function withReturnPath(href: string, from: string | null | undefined): string {
  const safe = safeReturnPath(from);
  return safe ? `${href}?from=${encodeURIComponent(safe)}` : href;
}

/** The current page (path and query) in the browser; null on the server. */
export function currentPath(): string | null {
  if (typeof window === "undefined") return null;
  return `${window.location.pathname}${window.location.search}`;
}

/**
 * The workspace slug a return path points into, if any, read the way every
 * API call reads it; null for a top-level page or a malformed path.
 */
export function workspaceSlugOf(path: string | null): string | null {
  if (!path) return null;
  try {
    return namespaceSlugFromPath(path.split(/[?#]/)[0]) ?? null;
  } catch {
    // decodeURIComponent on a malformed escape (`/%E0%A4%A`).
    return null;
  }
}

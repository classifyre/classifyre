"use client";

import * as React from "react";

/**
 * Whose browser storage this is. The workspaces someone opened last and their
 * open workspace tabs are personal: kept per signed-in person, so signing out
 * and back in finds them as they were, and a second person on the same
 * browser never sees (or prunes) the first one's.
 *
 * The scope is `visitor` for someone browsing without signing in and null
 * until the server has answered. While it is null nothing is read or written,
 * so a page cannot act on the wrong person's list.
 */

export const VISITOR_SCOPE = "visitor";

const WHOAMI_PATH = "/auth/whoami/";

let scope: string | null = null;
const listeners = new Set<() => void>();

export function getUserScope(): string | null {
  return scope;
}

/** `classifyre:u:<scope>:<name>`, or null while the scope is not known. */
export function scopedStorageKey(name: string): string | null {
  return scope === null ? null : `classifyre:u:${scope}:${name}`;
}

export function subscribeUserScope(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setUserScope(next: string): void {
  if (scope === next) return;
  scope = next;
  if (next !== VISITOR_SCOPE) adoptLegacyStorage(next);
  for (const listener of [...listeners]) listener();
}

/** For tests. */
export function resetUserScopeForTests(): void {
  scope = null;
  pending = null;
}

/**
 * Before lists were kept per person they lived under one key each. The first
 * person to sign in on this browser takes those over, once; they are not a
 * visitor's to keep.
 */
const LEGACY_RECENT_PREFIX = "classifyre:recent:";
const LEGACY_ACTIVE_KEY = "classifyre.active-namespaces.v1";

function adoptLegacyStorage(owner: string): void {
  try {
    const storage = window.localStorage;
    const moves: Array<[from: string, to: string]> = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key?.startsWith(LEGACY_RECENT_PREFIX)) {
        moves.push([
          key,
          `classifyre:u:${owner}:recent:${key.slice(LEGACY_RECENT_PREFIX.length)}`,
        ]);
      }
    }
    moves.push([LEGACY_ACTIVE_KEY, `classifyre:u:${owner}:active-namespaces`]);
    for (const [from, to] of moves) {
      const value = storage.getItem(from);
      if (value === null) continue;
      if (storage.getItem(to) === null) storage.setItem(to, value);
      storage.removeItem(from);
    }
  } catch {
    // Storage unavailable: nothing to carry over.
  }
}

let pending: Promise<string | null> | null = null;

/** Ask the server who this is, once per page. Null when it cannot say. */
export function resolveUserScope(): Promise<string | null> {
  pending ??= fetch(WHOAMI_PATH, {
    credentials: "same-origin",
    cache: "no-store",
  })
    .then(async (response) => {
      if (!response.ok) return null;
      const body = (await response.json()) as { scope?: unknown };
      return typeof body.scope === "string" && body.scope
        ? body.scope
        : VISITOR_SCOPE;
    })
    .catch(() => null);
  return pending;
}

/** The scope of the person using this browser; null until it is known. */
export function useUserScope(): string | null {
  return React.useSyncExternalStore(
    subscribeUserScope,
    getUserScope,
    () => null,
  );
}

/** Resolves the scope once on load. Rendered once, near the root. */
export function UserScopeResolver(): null {
  React.useEffect(() => {
    let active = true;
    void resolveUserScope().then((resolved) => {
      if (active && resolved) setUserScope(resolved);
      // A failed lookup is retried on the next page load rather than guessed.
      if (!resolved) pending = null;
    });
    return () => {
      active = false;
    };
  }, []);
  return null;
}

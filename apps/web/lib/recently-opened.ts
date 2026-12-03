"use client";

import * as React from "react";

import {
  filterAvailableWorkspaces,
  type AvailableWorkspace,
} from "@/lib/available-workspaces";
import {
  scopedStorageKey,
  subscribeUserScope,
} from "@/lib/user-scope";

/**
 * What this person opened last on this browser, newest first: the "Recently
 * opened" rows of the workspace directory and of each workspace's
 * investigations page, and the "Opened 2 hours ago" badge on their cards.
 *
 * Browser storage on purpose, kept per signed-in person (`lib/user-scope.ts`):
 * signing out and back in finds the lists as they were. A visitor has a list
 * of their own, so what the public directory shows (and prunes) never touches
 * a signed-in person's. More entries are kept than a row shows, so something
 * deleted can drop out and the row still fills.
 */

export interface RecentlyOpened {
  id: string;
  /** When it was last opened, epoch ms. */
  at: number;
}

/** A list of recently opened things: one per kind and, for cases, per workspace. */
export type RecentList = `workspaces` | `cases:${string}`;

/** Workspaces, across the whole instance. Keyed by id: a slug can be renamed. */
export const RECENT_WORKSPACES: RecentList = "workspaces";

/** The cases of one workspace. */
export const recentCasesList = (namespaceSlug: string): RecentList => `cases:${namespaceSlug}`;

const KEEP = 12;
const EMPTY: RecentlyOpened[] = [];
const listeners = new Set<() => void>();

/** Null until we know whose list it is. */
const storageKey = (list: RecentList) => scopedStorageKey(`recent:${list}`);

function readRaw(list: RecentList): string | null {
  const key = storageKey(list);
  if (!key) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function parse(raw: string | null): RecentlyOpened[] {
  if (!raw) return EMPTY;
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return EMPTY;
    return value.filter(
      (r): r is RecentlyOpened =>
        !!r && typeof (r as RecentlyOpened).id === "string" && typeof (r as RecentlyOpened).at === "number",
    );
  } catch {
    return EMPTY;
  }
}

function write(list: RecentList, entries: RecentlyOpened[]): void {
  const key = storageKey(list);
  if (!key) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(entries));
  } catch {
    // Private mode or storage full: the row just stays as it was.
  }
  for (const listener of listeners) listener();
}

/** Opened before the person was known: recorded once they are. */
const waiting: Array<{ list: RecentList; id: string; at: number }> = [];

export function recordOpened(list: RecentList, id: string): void {
  if (!storageKey(list)) {
    waiting.push({ list, id, at: Date.now() });
    return;
  }
  const rest = parse(readRaw(list)).filter((r) => r.id !== id);
  write(list, [{ id, at: Date.now() }, ...rest].slice(0, KEEP));
}

function recordWaiting(): void {
  for (const { list, id, at } of waiting.splice(0)) {
    const rest = parse(readRaw(list)).filter((r) => r.id !== id);
    write(list, [{ id, at }, ...rest].slice(0, KEEP));
  }
}

// Once the person is known the lists change under every reader.
if (typeof window !== "undefined") {
  subscribeUserScope(() => {
    recordWaiting();
    for (const listener of listeners) listener();
  });
}

/** Drop entries that no longer exist. */
export function forgetOpened(list: RecentList, ids: readonly string[]): void {
  if (ids.length === 0 || !storageKey(list)) return;
  const entries = parse(readRaw(list));
  const kept = entries.filter((r) => !ids.includes(r.id));
  if (kept.length !== entries.length) write(list, kept);
}

/**
 * Drop the workspaces the person can no longer reach (deleted, or no longer
 * shared with them) from the recently opened list — the rule the workspace
 * tabs use too. Only call it with a registry list read as that person.
 */
export function forgetUnavailableWorkspaces(
  available: readonly AvailableWorkspace[],
): void {
  const entries = parse(readRaw(RECENT_WORKSPACES));
  const gone = entries.filter(
    (entry) => filterAvailableWorkspaces([entry], available).length === 0,
  );
  forgetOpened(
    RECENT_WORKSPACES,
    gone.map((entry) => entry.id),
  );
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Opened in another tab.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

const snapshots = new Map<RecentList, { raw: string | null; entries: RecentlyOpened[] }>();

function snapshot(list: RecentList): RecentlyOpened[] {
  const raw = readRaw(list);
  const cached = snapshots.get(list);
  if (cached && cached.raw === raw) return cached.entries;
  const entries = parse(raw);
  snapshots.set(list, { raw, entries });
  return entries;
}

/** A recent list, newest first; empty while rendering on the server or without a list. */
export function useRecentlyOpened(list: RecentList | null): RecentlyOpened[] {
  const getSnapshot = React.useCallback(() => (list ? snapshot(list) : EMPTY), [list]);
  return React.useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}

/** When each entry of a recent list was opened, for the cards' "Opened …" badge. */
export function useOpenedAt(list: RecentList | null): ReadonlyMap<string, number> {
  const entries = useRecentlyOpened(list);
  return React.useMemo(() => new Map(entries.map((r) => [r.id, r.at])), [entries]);
}

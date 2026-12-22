import * as React from "react";

/**
 * Which table the home page is about right now. The production line changes
 * it lap by lap, and the tin and the agent below pick up the same one.
 */
let table = 0;
const listeners = new Set<() => void>();

export function setTable(next: number) {
  if (next === table) return;
  table = next;
  for (const notify of listeners) notify();
}

export function useTable(): number {
  return React.useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => table,
    () => 0,
  );
}

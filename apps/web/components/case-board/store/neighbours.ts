import type { BoardState } from "./board-store";
import { ownerItem } from "./domain";
import type { BoardItem } from "./types";

/** Items an item is connected to: through system edges, stances and links. */
export function neighboursOf(s: BoardState, item: BoardItem): string[] {
  const out = new Set<string>();
  if (item.kind === "EVIDENCE") {
    const bubble = s.bubbles.get(item.id);
    const keys = new Set<string>();
    if (bubble) {
      keys.add(`asset:${bubble.assetId}`);
      for (const r of bubble.rows) keys.add(`finding:${r.findingId}`);
    }
    for (const e of s.systemEdges.values()) {
      if (keys.has(e.from)) {
        const other = ownerItem(s, e.to);
        if (other && other !== item.id) out.add(other);
      }
      if (keys.has(e.to)) {
        const other = ownerItem(s, e.from);
        if (other && other !== item.id) out.add(other);
      }
    }
    for (const support of s.supports.values()) {
      if (support.endpoint?.itemId !== item.id) continue;
      const hyp = s.threads.get(support.threadId)?.itemId;
      if (hyp) out.add(hyp);
    }
  }
  const own = `item:${item.id}`;
  for (const e of s.systemEdges.values()) {
    const far = e.from === own ? e.to : e.to === own ? e.from : null;
    const other = far && ownerItem(s, far);
    if (other) out.add(other);
  }
  if (item.kind === "HYPOTHESIS" && item.refId) {
    for (const support of s.supports.values()) {
      if (support.threadId === item.refId && support.endpoint) out.add(support.endpoint.itemId);
    }
  }
  for (const link of s.links.values()) {
    if (link.sourceItemId === item.id) out.add(link.targetItemId);
    if (link.targetItemId === item.id) out.add(link.sourceItemId);
  }
  out.delete(item.id);
  return [...out];
}

/** Which way the board draws its own lines: `from|to`, by item. */
export function drawnDirections(s: BoardState): Set<string> {
  const out = new Set<string>();
  for (const e of s.systemEdges.values()) {
    const from = ownerItem(s, e.from);
    const to = ownerItem(s, e.to);
    if (from && to && from !== to) out.add(`${from}|${to}`);
  }
  return out;
}

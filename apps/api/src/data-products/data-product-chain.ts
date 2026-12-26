/**
 * How long a chain of Data Products gets (design 2026-12-19). Live query reads
 * every product of a chain at query time, so a long chain is slow and fragile
 * for the dashboards on top: warned from 3, refused above 5.
 */
export const CHAIN_WARN_DEPTH = 3;
export const CHAIN_MAX_DEPTH = 5;

/**
 * The number of products on the longest path down to plain tables, this one
 * included: 1 for a port that reads tables only. `upstreamOf` maps an Output
 * Port to the Output Ports it reads. Cycles are refused elsewhere; a port met
 * again on the same path counts once.
 */
export function chainDepth(
  upstreamPortIds: readonly string[],
  upstreamOf: ReadonlyMap<string, readonly string[]>,
): number {
  const memo = new Map<string, number>();
  const depthOf = (portId: string, path: Set<string>): number => {
    const known = memo.get(portId);
    if (known !== undefined) return known;
    if (path.has(portId)) return 0;
    path.add(portId);
    let deepest = 0;
    for (const up of upstreamOf.get(portId) ?? []) {
      deepest = Math.max(deepest, depthOf(up, path));
    }
    path.delete(portId);
    const depth = 1 + deepest;
    memo.set(portId, depth);
    return depth;
  };
  let deepest = 0;
  for (const id of upstreamPortIds) {
    deepest = Math.max(deepest, depthOf(id, new Set()));
  }
  return 1 + deepest;
}

/**
 * The number of products on the longest path from this port down to the
 * last product built on it, itself not counted: 0 when nothing reads it. With
 * {@link chainDepth} of what it reads, the length of the longest chain the
 * port sits on, wherever on it.
 */
export function productsBelow(
  portId: string | undefined,
  upstreamOf: ReadonlyMap<string, readonly string[]>,
): number {
  if (!portId) return 0;
  const downstreamOf = new Map<string, string[]>();
  for (const [port, ups] of upstreamOf) {
    for (const up of ups) {
      downstreamOf.set(up, [...(downstreamOf.get(up) ?? []), port]);
    }
  }
  const memo = new Map<string, number>();
  const below = (id: string, path: Set<string>): number => {
    const known = memo.get(id);
    if (known !== undefined) return known;
    if (path.has(id)) return 0;
    path.add(id);
    let deepest = 0;
    for (const down of downstreamOf.get(id) ?? []) {
      deepest = Math.max(deepest, 1 + below(down, path));
    }
    path.delete(id);
    memo.set(id, deepest);
    return deepest;
  };
  return below(portId, new Set());
}

export function chainProblem(depth: number): string | null {
  return depth > CHAIN_MAX_DEPTH
    ? `This port would make a chain of ${depth} Data Products; at most ${CHAIN_MAX_DEPTH} are allowed. Every query reads the whole chain: read the tables further up directly instead.`
    : null;
}

export function chainWarning(depth: number): string | null {
  return depth >= CHAIN_WARN_DEPTH && depth <= CHAIN_MAX_DEPTH
    ? `This port is part of a chain of ${depth} Data Products. Every query reads the whole chain, so it gets slower and breaks when any product up the chain does.`
    : null;
}

import { subjectKey, subjectOf, type SubjectRef } from './incident-rules';

/** What each object is built on directly, by {@link subjectKey}. */
export type Upstream = ReadonlyMap<string, readonly SubjectRef[]>;

export interface SubjectLink {
  from: SubjectRef;
  to: SubjectRef;
}

/**
 * How the affected objects feed each other: a link from each one to the next
 * affected one built on it, looking through anything between them that is not
 * affected itself (source → healthy workflow → Data Product is one link).
 */
export function linksBetween(
  affected: readonly SubjectRef[],
  upstream: Upstream,
): SubjectLink[] {
  const byKey = new Map(affected.map((s) => [subjectKey(s), s]));
  const links: SubjectLink[] = [];
  for (const [key, to] of byKey) {
    const seen = new Set([key]);
    const queue = [...(upstream.get(key) ?? [])];
    for (let next = queue.shift(); next; next = queue.shift()) {
      const nextKey = subjectKey(next);
      if (seen.has(nextKey)) continue;
      seen.add(nextKey);
      const from = byKey.get(nextKey);
      if (from) links.push({ from, to });
      else queue.push(...(upstream.get(nextKey) ?? []));
    }
  }
  return links;
}

export interface Dependent {
  ref: SubjectRef;
  /** The affected object it is built on, the nearest one. */
  on: SubjectRef;
}

/**
 * Everything built on the affected objects and not affected itself, directly
 * or through others, the nearest first.
 */
export function builtOn(
  affected: readonly SubjectRef[],
  upstream: Upstream,
): Dependent[] {
  const downstream = new Map<string, string[]>();
  for (const [key, refs] of upstream)
    for (const ref of refs) {
      const from = subjectKey(ref);
      downstream.set(from, [...(downstream.get(from) ?? []), key]);
    }
  const seen = new Set(affected.map(subjectKey));
  const found: Dependent[] = [];
  const queue = affected.map((on) => ({ key: subjectKey(on), on }));
  for (let next = queue.shift(); next; next = queue.shift()) {
    for (const key of downstream.get(next.key) ?? []) {
      if (seen.has(key)) continue;
      seen.add(key);
      found.push({ ref: subjectOf(key), on: next.on });
      queue.push({ key, on: next.on });
    }
  }
  return found;
}

/** The keys of everything linked to `subject`, either way, directly or not. */
export function connectedTo(
  subject: SubjectRef,
  links: readonly SubjectLink[],
): Set<string> {
  const start = subjectKey(subject);
  const walk = (from: 'from' | 'to', to: 'from' | 'to') => {
    const seen = new Set([start]);
    const queue = [start];
    for (let key = queue.shift(); key; key = queue.shift()) {
      for (const link of links) {
        const next = subjectKey(link[to]);
        if (subjectKey(link[from]) !== key || seen.has(next)) continue;
        seen.add(next);
        queue.push(next);
      }
    }
    return seen;
  };
  const found = new Set([...walk('to', 'from'), ...walk('from', 'to')]);
  found.delete(start);
  return found;
}

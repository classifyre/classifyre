import type { Namespace, NamespaceCategory } from "@workspace/api-client";

/** Lower-cased, trimmed and without diacritics: "Café" is found by "cafe". */
function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();
}

/**
 * Client-side workspace search: every word typed has to appear somewhere in
 * the workspace's name, slug, description or the title of a category it is
 * filed under, in any order. An empty query matches everything.
 */
export function filterWorkspaces(
  namespaces: readonly Namespace[],
  query: string,
  categories: readonly Pick<NamespaceCategory, "id" | "title">[] = [],
): Namespace[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...namespaces];

  const titles = new Map(categories.map((c) => [c.id, c.title]));
  return namespaces.filter((ns) => {
    const haystack = normalize(
      [
        ns.name,
        ns.slug,
        ns.description ?? "",
        ...ns.categoryIds.map((id) => titles.get(id) ?? ""),
      ].join(" "),
    );
    return words.every((word) => haystack.includes(word));
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// What makes two versions of a workflow the same: the API names what a save
// changed, the web app shows it line by line, and both must agree on it.
//
// Self-contained single file with no extension-less relative imports: the API
// loads this file directly under Node type-stripping at runtime.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * `Humanize==4.9` is the package `humanize`, asking for `==4.9`. In lower
 * case, since pip does not tell the two apart.
 */
export function packageName(text: string): string {
  return /^[A-Za-z0-9._-]+/.exec(text)?.[0].toLowerCase() ?? text;
}

/** Whether the cells both have come in another order; new and gone ones do not count. */
export function isReordered(
  before: readonly { id: string }[],
  after: readonly { id: string }[],
): boolean {
  const kept = (
    own: readonly { id: string }[],
    other: readonly { id: string }[],
  ) => {
    const there = new Set(other.map((cell) => cell.id));
    return own.map((cell) => cell.id).filter((id) => there.has(id));
  };
  const now = kept(after, before);
  return kept(before, after).some((id, index) => id !== now[index]);
}

/** A value as text, the same whatever order its keys come in: PostgreSQL keeps none. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) =>
    entry !== null && typeof entry === "object" && !Array.isArray(entry)
      ? Object.fromEntries(
          Object.entries(entry).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : entry,
  );
}

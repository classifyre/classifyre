/**
 * The table card's measures and handle ids, shared by every canvas that
 * draws a table with its columns: Visual Schema, the Data Product builder and Explore's
 * column lineage. Pure: no React.
 */

/** A table card's width, on every canvas. */
export const SCHEMA_TABLE_WIDTH = 268;
/** Below this zoom a table card shows its name only (handles stay mounted). */
export const LOD_ZOOM_THRESHOLD = 0.45;

/** Card chrome: the 3 px accent, the 48 px header and the bottom border. */
export const TABLE_CARD_HEADER_HEIGHT = 52;
/** One column row. */
export const TABLE_CARD_ROW_HEIGHT = 24;
/** The "+N more columns" footer. */
export const TABLE_CARD_FOOTER_HEIGHT = 26;
/** A collapsed card: its header alone. */
export const TABLE_CARD_COLLAPSED_HEIGHT = 52;

/**
 * The handle of one column on one side of a card: `col:l:<column>` or
 * `col:r:<column>`. Every column has both, so a line can leave or arrive on
 * whichever side faces the other table.
 */
export function colHandleId(side: "l" | "r", column: string): string {
  return `col:${side}:${column}`;
}

/** The column a handle id names, or null for a handle that is not a column's. */
export function parseColHandleId(handleId: string | null | undefined): string | null {
  if (!handleId || !handleId.startsWith("col:")) return null;
  const parts = handleId.split(":");
  return parts.length >= 3 ? parts.slice(2).join(":") : null;
}

/** "~1.2M", "~840" rows; null when unknown. */
export function formatRowCount(count: number | undefined | null): string | null {
  if (typeof count !== "number" || !Number.isFinite(count) || count < 0) {
    return null;
  }
  if (count >= 1_000_000) {
    return `~${(count / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (count >= 1_000) {
    return `~${(count / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  return `~${count}`;
}

/**
 * The height of a card showing `rows` columns, with a footer when some are
 * folded away. Known up front, so a canvas can lay cards out without
 * measuring them.
 */
export function tableCardHeight(rows: number, options: { collapsed?: boolean; footer?: boolean } = {}): number {
  if (options.collapsed) return TABLE_CARD_COLLAPSED_HEIGHT;
  return (
    TABLE_CARD_HEADER_HEIGHT +
    Math.max(0, rows) * TABLE_CARD_ROW_HEIGHT +
    (options.footer ? TABLE_CARD_FOOTER_HEIGHT : 0)
  );
}

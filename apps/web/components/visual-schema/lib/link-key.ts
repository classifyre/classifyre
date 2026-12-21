import type { VisualQueryJoinEndpoint } from "@workspace/schemas/visual-query";

const SEPARATOR = "<->";

/** One name for a link between two columns, whichever side comes first. */
export function linkKey(link: {
  left: VisualQueryJoinEndpoint;
  right: VisualQueryJoinEndpoint;
}): string {
  const left = `${link.left.tableId}:${link.left.column.toLowerCase()}`;
  const right = `${link.right.tableId}:${link.right.column.toLowerCase()}`;
  return left < right
    ? `${left}${SEPARATOR}${right}`
    : `${right}${SEPARATOR}${left}`;
}

/** The two canvas tables a link key is about. */
export function linkKeyTables(key: string): string[] {
  return key.split(SEPARATOR).map((side) => side.split(":")[0]!);
}

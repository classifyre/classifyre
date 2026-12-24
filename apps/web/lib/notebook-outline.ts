import type { NotebookCell } from "@/lib/notebook-cells";

export interface OutlineEntry {
  cellId: string;
  index: number;
  type: NotebookCell["type"];
  text: string;
  /** 0 for a top heading; code sits one below the heading it follows. */
  depth: number;
}

/**
 * What a cell is about in one line: a code cell's first comment, or else its
 * first line of code; a markdown cell's first heading or line. Null when empty.
 */
export function cellTitle({
  type,
  source,
}: Pick<NotebookCell, "type" | "source">): string | null {
  const lines = source.split("\n").map((line) => line.trim());
  if (type === "markdown") {
    const line =
      lines.find((entry) => /^#{1,6}\s+\S/.test(entry)) ?? lines.find(Boolean);
    return line?.replace(/^#{1,6}\s+/, "").replace(/[*`]/g, "") ?? null;
  }
  const first = lines.find(Boolean);
  if (!first) return null;
  const comment = /^#+\s*(\S.*)$/.exec(first);
  if (comment) return comment[1]!;
  return lines.find((line) => line && !/^(from|import)\s/.test(line)) ?? first;
}

/** The notebook's table of contents: its headings with the code under them. */
export function notebookOutline(
  cells: readonly NotebookCell[],
): OutlineEntry[] {
  let under = -1;
  return cells.flatMap((cell, index): OutlineEntry[] => {
    const text = cellTitle(cell);
    if (cell.type === "code") {
      return [
        {
          cellId: cell.id,
          index,
          type: cell.type,
          text: text ?? "",
          depth: Math.min(under + 1, 3),
        },
      ];
    }
    const heading = /^\s*(#{1,6})\s+\S/m.exec(cell.source);
    if (!heading || !text) return [];
    under = heading[1]!.length - 1;
    return [
      {
        cellId: cell.id,
        index,
        type: cell.type,
        text,
        depth: Math.min(under, 3),
      },
    ];
  });
}

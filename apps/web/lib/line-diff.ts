export type DiffLine = {
  kind: "same" | "added" | "removed";
  text: string;
  /** Line numbers in the text before and after, counted from 1. */
  before?: number;
  after?: number;
};
/** A stretch of unchanged lines left out between two changes. */
export type DiffGap = { kind: "gap"; lines: number };

/** Above this the exact answer costs too much; the changed part is shown whole. */
const MAX_CELLS = 4_000_000;

const linesOf = (text: string) => (text === "" ? [] : text.split("\n"));

/** Line by line, the fewest lines removed and added to get from a to b. */
export function diffLines(a: string, b: string): DiffLine[] {
  const before = linesOf(a);
  const after = linesOf(b);
  let start = 0;
  while (
    start < before.length &&
    start < after.length &&
    before[start] === after[start]
  ) {
    start += 1;
  }
  let endA = before.length;
  let endB = after.length;
  while (endA > start && endB > start && before[endA - 1] === after[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }

  const out: DiffLine[] = [];
  const same = (i: number, j: number) =>
    out.push({ kind: "same", text: before[i]!, before: i + 1, after: j + 1 });
  const removed = (i: number) =>
    out.push({ kind: "removed", text: before[i]!, before: i + 1 });
  const added = (j: number) =>
    out.push({ kind: "added", text: after[j]!, after: j + 1 });

  for (let i = 0; i < start; i += 1) same(i, i);

  const rows = endA - start;
  const cols = endB - start;
  if (rows * cols > MAX_CELLS) {
    for (let i = start; i < endA; i += 1) removed(i);
    for (let j = start; j < endB; j += 1) added(j);
  } else {
    // longest[i][j]: common lines of what is left from i and j on.
    const width = cols + 1;
    const longest = new Uint32Array((rows + 1) * width);
    for (let i = rows - 1; i >= 0; i -= 1) {
      for (let j = cols - 1; j >= 0; j -= 1) {
        longest[i * width + j] =
          before[start + i] === after[start + j]
            ? longest[(i + 1) * width + j + 1]! + 1
            : Math.max(
                longest[(i + 1) * width + j]!,
                longest[i * width + j + 1]!,
              );
      }
    }
    let i = 0;
    let j = 0;
    while (i < rows || j < cols) {
      if (i < rows && j < cols && before[start + i] === after[start + j]) {
        same(start + i, start + j);
        i += 1;
        j += 1;
      } else if (
        i < rows &&
        (j === cols ||
          longest[(i + 1) * width + j]! >= longest[i * width + j + 1]!)
      ) {
        removed(start + i);
        i += 1;
      } else {
        added(start + j);
        j += 1;
      }
    }
  }

  for (let k = 0; endA + k < before.length; k += 1) same(endA + k, endB + k);
  return out;
}

/** Only the changes, with a few unchanged lines around each. */
export function withoutUnchanged(
  lines: readonly DiffLine[],
  context = 3,
): (DiffLine | DiffGap)[] {
  const near = new Uint8Array(lines.length);
  lines.forEach((line, at) => {
    if (line.kind === "same") return;
    for (
      let k = Math.max(0, at - context);
      k <= Math.min(lines.length - 1, at + context);
      k += 1
    ) {
      near[k] = 1;
    }
  });
  const out: (DiffLine | DiffGap)[] = [];
  let skipped: DiffLine[] = [];
  const flush = () => {
    // Saying "1 line" takes the line's own place.
    if (skipped.length > 1) out.push({ kind: "gap", lines: skipped.length });
    else out.push(...skipped);
    skipped = [];
  };
  lines.forEach((line, at) => {
    if (!near[at]) {
      skipped.push(line);
      return;
    }
    flush();
    out.push(line);
  });
  flush();
  return out;
}

export function diffCount(lines: readonly DiffLine[]) {
  return {
    added: lines.filter((line) => line.kind === "added").length,
    removed: lines.filter((line) => line.kind === "removed").length,
  };
}

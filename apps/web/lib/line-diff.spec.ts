import { diffCount, diffLines, withoutUnchanged } from "./line-diff";

const mark = { same: " ", added: "+", removed: "-" } as const;
const show = (a: string, b: string) =>
  diffLines(a, b)
    .map((line) => mark[line.kind] + line.text)
    .join("|");

describe("diffLines", () => {
  it("finds the fewest changed lines", () => {
    expect(show("a\nb\nc", "a\nx\nc")).toBe(" a|-b|+x| c");
    expect(show("a\nb", "a\nb\nc")).toBe(" a| b|+c");
    expect(show("a\nb\nc\nd", "b\nc\ne\nd")).toBe("-a| b| c|+e| d");
    expect(show("", "a")).toBe("+a");
    expect(show("a", "")).toBe("-a");
    expect(show("a", "a")).toBe(" a");
  });

  it("gives both texts back, in order", () => {
    const a = "1\n2\n3\n4\n5\n2\n9";
    const b = "2\n3\n7\n5\n2\n2\n9\n0";
    const lines = diffLines(a, b);
    const side = (skip: string) =>
      lines
        .filter((line) => line.kind !== skip)
        .map((line) => line.text)
        .join("\n");
    expect(side("added")).toBe(a);
    expect(side("removed")).toBe(b);
    expect(lines.filter((l) => l.before).map((l) => l.before)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
  });

  it("still answers for texts too large to compare line by line", () => {
    const lots = (tag: string) =>
      Array.from({ length: 2100 }, (_, i) => `${tag}${i}`).join("\n");
    expect(diffCount(diffLines(lots("a"), lots("b")))).toEqual({
      added: 2100,
      removed: 2100,
    });
  });
});

describe("withoutUnchanged", () => {
  it("leaves out what is far from any change", () => {
    const a = Array.from({ length: 20 }, (_, i) => `l${i}`);
    const b = [...a];
    b[10] = "new";
    const short = withoutUnchanged(diffLines(a.join("\n"), b.join("\n")), 2);
    expect(short[0]).toEqual({ kind: "gap", lines: 8 });
    expect(short.at(-1)).toEqual({ kind: "gap", lines: 7 });
    expect(short).toHaveLength(2 + 2 + 2 + 2);
  });
});

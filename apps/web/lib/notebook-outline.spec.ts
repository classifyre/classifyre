import { cellTitle, notebookOutline } from "./notebook-outline";

const code = (id: string, source: string) =>
  ({ id, type: "code", source }) as const;
const note = (id: string, source: string) =>
  ({ id, type: "markdown", source }) as const;

describe("cellTitle", () => {
  it("prefers the comment a cell opens with", () => {
    expect(cellTitle(code("a", "\n# Count orders\nx = 1"))).toBe(
      "Count orders",
    );
  });
  it("skips imports, unless there is nothing else", () => {
    expect(cellTitle(code("a", "import os\n\nx = os.name"))).toBe(
      "x = os.name",
    );
    expect(cellTitle(code("a", "import os"))).toBe("import os");
    expect(cellTitle(code("a", " \n"))).toBeNull();
  });
  it("reads a heading without its marks", () => {
    expect(cellTitle(note("a", "intro\n## The `orders` table"))).toBe(
      "The orders table",
    );
  });
});

describe("notebookOutline", () => {
  it("puts code under the heading before it, and leaves out plain prose", () => {
    const outline = notebookOutline([
      code("setup", "x = 1"),
      note("h", "# Load"),
      code("load", "# Read orders"),
      note("prose", "Just a remark"),
      note("sub", "## Clean"),
      code("clean", "y = 2"),
    ]);
    expect(outline.map(({ cellId, depth }) => [cellId, depth])).toEqual([
      ["setup", 0],
      ["h", 0],
      ["load", 1],
      ["sub", 1],
      ["clean", 2],
    ]);
  });
});

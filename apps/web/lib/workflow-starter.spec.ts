import type { VisualQuerySpec } from "@workspace/schemas/visual-query";
import {
  followCanvas,
  hasOwnCode,
  inputsAfter,
  outputCode,
  replaceCode,
  sparkSql,
  starterCells,
  type WorkflowTables,
} from "./workflow-starter";
import { withDesign } from "./workflow-design";

const table = (
  id: string,
  name: string,
  keep: string[] = [],
  rest: object = {},
) => ({
  id,
  assetId: `a-${name}`,
  sqlName: `shop.public.${name}`,
  alias: id,
  x: 0,
  y: 0,
  keep,
  filters: [],
  ...rest,
});
const spec = (change: Partial<VisualQuerySpec> = {}): VisualQuerySpec => ({
  tables: [],
  joins: [],
  groups: [],
  ...change,
});
const LINKED = spec({
  tables: [
    table("o", "orders"),
    table("c", "customers", ["country"], {
      filters: [{ column: "Segment", op: "=", value: "it's" }],
    }),
  ],
  joins: [
    {
      id: "j",
      type: "INNER",
      left: { tableId: "o", column: "customer_id" },
      right: { tableId: "c", column: "id" },
    },
  ],
  extras: { select: ["sum(o.amount) AS revenue"], groupByKept: true },
});
const start = (change: Partial<WorkflowTables> = {}): WorkflowTables => ({
  inputs: [],
  outputs: [],
  cells: [{ id: "main", type: "code", source: "# Read a table\n" }],
  engineSourceId: null,
  ...change,
});
const drawn = (design = LINKED, change: Partial<WorkflowTables> = {}) => {
  const outputs = [withDesign({ name: "revenue" }, design)];
  const inputs = inputsAfter(start(change), outputs);
  return start({ ...change, outputs, inputs });
};

describe("the code of a canvas", () => {
  it("queries the inputs by the names the code has for them", () => {
    const tables = drawn();
    expect(outputCode(tables.outputs[0]!, tables)).toBe(
      [
        "# From the canvas: revenue out of orders and customers",
        'revenue = ctx.sql("""',
        "SELECT",
        "  c.country,",
        "  sum(o.amount) AS revenue",
        "FROM orders o",
        "INNER JOIN customers c",
        "  ON o.customer_id = c.id",
        "WHERE",
        "  c.\"Segment\" = 'it''s'",
        "GROUP BY c.country",
        '""")',
        'ctx.write("revenue", revenue)',
      ].join("\n"),
    );
  });

  it("does the same on Spark, in Spark's own quoting", () => {
    const tables = drawn(LINKED, { engineSourceId: "spark-1" });
    const code = outputCode(tables.outputs[0]!, tables)!;
    expect(code).toContain('for name in ["orders", "customers"]:');
    expect(code).toContain(
      "    ctx.spark_read(name).createOrReplaceTempView(name)",
    );
    expect(code).toContain("revenue = ctx.spark.sql(");
    // A backslash of the SQL is doubled within a Python text.
    expect(code).toContain("c.`Segment` = 'it\\\\'s'");
    expect(sparkSql(`"a""b\`" = 'c"d\\'`)).toBe("`a\"b``` = 'c\"d\\\\'");
  });

  it("only reads tables that are not linked, and says why", () => {
    const tables = drawn(spec({ tables: LINKED.tables }));
    expect(outputCode(tables.outputs[0]!, tables)).toBe(
      [
        "# These tables are not linked on the canvas yet, so this only reads them.",
        'orders = ctx.read("orders")',
        'customers = ctx.read("customers")',
        '# ctx.write("revenue", ...)',
      ].join("\n"),
    );
  });

  it("never uses a word of Python as a variable", () => {
    const tables = drawn(spec({ tables: [table("c", "class", ["id"])] }));
    const output = { ...tables.outputs[0]!, name: "import" };
    expect(outputCode(output, tables)).toContain("import_table = ctx.sql(");
    expect(outputCode(output, tables)).toContain(
      'ctx.write("import", import_table)',
    );
  });
});

describe("a new workflow", () => {
  it("starts with a cell per output, and reads what is on no canvas", () => {
    const tables = drawn();
    tables.inputs.push({ name: "rates", assetId: "a-rates" });
    tables.outputs.push({ name: "extra" });
    expect(starterCells(tables).map((cell) => cell.id)).toEqual([
      "read",
      "build_revenue",
      "build_extra",
    ]);
    expect(starterCells(tables)[0]!.source).toBe('rates = ctx.read("rates")');
  });

  it("has no code of its own without tables", () => {
    expect(starterCells(start())).toEqual([]);
  });
});

describe("a canvas that changes", () => {
  const first = drawn();
  const following = { ...first, cells: followCanvas(start(), first) };
  const fewer = {
    ...first,
    outputs: [
      withDesign(
        first.outputs[0]!,
        spec({ tables: [table("o", "orders", ["id"])] }),
      ),
    ],
  };

  it("writes the first cell in place of the empty one, then rewrites it", () => {
    expect(following.cells).toEqual([
      expect.objectContaining({ id: "build_revenue" }),
    ]);
    const cells = followCanvas(following, fewer);
    expect(cells).toHaveLength(1);
    expect(cells[0]!.source).toContain("FROM orders o");
    expect(cells[0]!.source).not.toContain("JOIN");
  });

  it("follows a renamed output, a renamed input and another engine", () => {
    const [output] = following.outputs;
    const renamed = followCanvas(following, {
      ...following,
      outputs: [{ ...output!, name: "sales" }],
      inputs: following.inputs.map((input) =>
        input.name === "orders" ? { ...input, name: "purchases" } : input,
      ),
      engineSourceId: "spark-1",
    });
    expect(renamed).toHaveLength(1);
    expect(renamed[0]!.source).toContain("FROM purchases o");
    expect(renamed[0]!.source).toContain('ctx.write("sales", sales)');
    expect(renamed[0]!.source).toContain("ctx.spark.sql");
  });

  it("leaves a cell alone that somebody edited, until asked to replace it", () => {
    const edited = {
      ...following,
      cells: following.cells.map((cell) => ({
        ...cell,
        source: `${cell.source}\nprint("mine")`,
      })),
    };
    expect(hasOwnCode(following.outputs[0]!, following)).toBe(false);
    expect(hasOwnCode(edited.outputs[0]!, edited)).toBe(true);
    expect(followCanvas(edited, fewer)).toEqual(edited.cells);
    const replaced = replaceCode(edited.outputs[0]!, edited);
    expect(replaced).toEqual(following.cells);
  });

  it("does not write a second cell for an output the code writes already", () => {
    const own = start({
      cells: [{ id: "x", type: "code", source: 'ctx.write("revenue", rows)' }],
      outputs: [{ name: "revenue" }],
    });
    expect(followCanvas(own, first)).toEqual(own.cells);
  });

  it("takes the cell of a removed output with it", () => {
    expect(followCanvas(following, { ...first, outputs: [] })).toEqual([]);
  });
});

describe("the inputs of a canvas", () => {
  it("come and go with its tables, but not from under somebody's code", () => {
    const first = drawn();
    expect(first.inputs.map((input) => input.name)).toEqual([
      "orders",
      "customers",
    ]);
    const only = [
      withDesign(first.outputs[0]!, spec({ tables: [table("o", "orders")] })),
    ];
    const following = { ...first, cells: followCanvas(start(), first) };
    expect(inputsAfter(following, only).map((i) => i.name)).toEqual(["orders"]);
    const used = {
      ...following,
      cells: [
        ...following.cells,
        { id: "y", type: "code" as const, source: 'ctx.read("customers")' },
      ],
    };
    expect(inputsAfter(used, only).map((i) => i.name)).toEqual([
      "orders",
      "customers",
    ]);
  });

  it("keep one that was chosen from the list", () => {
    const listed = start({ inputs: [{ name: "rates", assetId: "a-rates" }] });
    expect(inputsAfter(listed, drawn().outputs).map((i) => i.name)).toEqual([
      "rates",
      "orders",
      "customers",
    ]);
  });
});

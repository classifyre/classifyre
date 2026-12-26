import {
  VISUAL_QUERY_MAX_TABLES,
  generateVisualQuerySql,
  type VisualQueryTableLookup,
} from "@workspace/schemas/visual-query";
import type {
  WorkflowInputDto,
  WorkflowOutputDto,
} from "@workspace/api-client";
import type { NotebookCell } from "@/lib/notebook-cells";
import { designOf } from "@/lib/workflow-design";
import { inputNameFor } from "@/lib/workflows";

/**
 * From the canvas of a workflow's outputs to its inputs and its code
 * (docs/prd/WF-workflows.md §3a). The cell of an output follows its canvas for
 * as long as nobody edits it: that is seen from the text alone, so nothing
 * else has to be remembered.
 */
export interface WorkflowTables {
  inputs: WorkflowInputDto[];
  outputs: WorkflowOutputDto[];
  cells: NotebookCell[];
  /** The Spark source it runs on; null: in Classifyre. */
  engineSourceId: string | null;
}

/** The tables placed on any canvas. */
export const onCanvas = (outputs: readonly WorkflowOutputDto[]): Set<string> =>
  new Set(
    outputs.flatMap((output) =>
      designOf(output).tables.map((table) => table.assetId),
    ),
  );

// ── Code ────────────────────────────────────────────────────────────────────

const PYTHON_WORDS = new Set(
  "and as assert async await break class continue ctx def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield list dict set str int float len print sum min max".split(
    " ",
  ),
);
const variable = (name: string) =>
  PYTHON_WORDS.has(name) ? `${name}_table` : name;

/** SQL inside a Python text over several lines. */
const pythonText = (sql: string) =>
  `"""\n${sql.replace(/\\/g, "\\\\").replace(/"""/g, '\\"\\"\\"')}\n"""`;

/**
 * DuckDB's quoting in Spark's: names go in backticks, and a quote inside a
 * text is written \' (older versions read '' as two texts, not as a quote).
 */
export function sparkSql(sql: string): string {
  return sql.replace(
    /'((?:[^']|'')*)'|"((?:[^"]|"")*)"/g,
    (_, text: string | undefined, name: string | undefined) =>
      text !== undefined
        ? `'${text.replace(/\\/g, "\\\\").replace(/''/g, "\\'")}'`
        : `\`${name!.replace(/""/g, '"').replace(/`/g, "``")}\``,
  );
}

/** What is still missing before the canvas is a query. */
const MISSING: Record<string, string> = {
  disconnected_table:
    "These tables are not linked on the canvas yet, so this only reads them.",
  no_columns:
    "The result has no columns on the canvas yet, so this only reads the tables.",
};

/** The cell that builds an output as its canvas says; null without tables. */
export function outputCode(
  output: WorkflowOutputDto,
  { inputs, engineSourceId }: Pick<WorkflowTables, "inputs" | "engineSourceId">,
  lookup?: VisualQueryTableLookup,
): string | null {
  const spec = designOf(output);
  if (!spec.tables.length || !output.name) return null;
  const names = new Map(inputs.map((input) => [input.assetId, input.name]));
  const used = [
    ...new Set(spec.tables.flatMap(({ assetId }) => names.get(assetId) ?? [])),
  ];
  const { sql, diagnostics } = generateVisualQuerySql(spec, lookup, {
    maxTables: VISUAL_QUERY_MAX_TABLES,
    nameOf: (assetId) => names.get(assetId),
  });
  const spark = engineSourceId !== null;
  const result = variable(output.name);
  if (!sql) {
    const problem = diagnostics.find((one) => one.level === "error");
    return [
      `# ${MISSING[problem?.code ?? ""] ?? problem?.message ?? ""}`,
      ...used.map(
        (name) =>
          `${variable(name)} = ctx.${spark ? "spark_read" : "read"}("${name}")`,
      ),
      `# ctx.write("${output.name}", ...)`,
    ].join("\n");
  }
  const read =
    used.length === 1
      ? used[0]
      : `${used.slice(0, -1).join(", ")} and ${used.at(-1)}`;
  return [
    `# From the canvas: ${output.name} out of ${read}`,
    ...(spark
      ? [
          `for name in [${used.map((name) => `"${name}"`).join(", ")}]:`,
          "    ctx.spark_read(name).createOrReplaceTempView(name)",
          `${result} = ctx.spark.sql(${pythonText(sparkSql(sql))})`,
        ]
      : [`${result} = ctx.sql(${pythonText(sql)})`]),
    `ctx.write("${output.name}", ${result})`,
  ].join("\n");
}

/** The first notebook of a new workflow; empty when it has no tables. */
export function starterCells(
  tables: Pick<WorkflowTables, "inputs" | "outputs" | "engineSourceId">,
  lookup?: VisualQueryTableLookup,
): NotebookCell[] {
  const drawn = onCanvas(tables.outputs);
  const loose = tables.inputs.filter((input) => !drawn.has(input.assetId));
  const read = tables.engineSourceId ? "spark_read" : "read";
  const cells: NotebookCell[] = loose.length
    ? [
        {
          id: "read",
          type: "code",
          source: loose
            .map(({ name }) => `${variable(name)} = ctx.${read}("${name}")`)
            .join("\n"),
        },
      ]
    : [];
  for (const output of tables.outputs) {
    cells.push({
      id: cellIdFor(output.name, cells),
      type: "code",
      source:
        outputCode(output, tables, lookup) ??
        `# Build ${output.name} here, then hand it over:\n# ctx.write("${output.name}", ...)`,
    });
  }
  return cells;
}

function cellIdFor(name: string, cells: readonly NotebookCell[]): string {
  const base = `build_${name}`.slice(0, 60);
  let id = base;
  for (let n = 2; cells.some((cell) => cell.id === id); n += 1) {
    id = `${base}_${n}`;
  }
  return id;
}

// ── Following the canvas ────────────────────────────────────────────────────

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const same = (a: string, b: string) => a.trim() === b.trim();
const writes = (cell: NotebookCell, name: string) =>
  cell.type === "code" &&
  cell.source
    .split("\n")
    .some(
      (line) =>
        !/^\s*#/.test(line) &&
        new RegExp(
          `ctx\\.write\\(\\s*(?:name\\s*=\\s*)?["']${escaped(name)}["']`,
        ).test(line),
    );
const says = (cells: readonly NotebookCell[], name: string) =>
  cells.some(
    (cell) =>
      cell.type === "code" &&
      new RegExp(`\\b${escaped(name)}\\b`).test(cell.source),
  );
const isEmpty = (cell: NotebookCell) =>
  cell.type === "code" &&
  cell.source.split("\n").every((line) => /^\s*(#.*)?$/.test(line));

/**
 * The notebook after its tables changed: the cells nobody edited since the
 * canvas wrote them are written again, edited ones are left alone.
 */
export function followCanvas(
  before: WorkflowTables,
  after: Pick<WorkflowTables, "inputs" | "outputs" | "engineSourceId">,
  lookup?: VisualQueryTableLookup,
): NotebookCell[] {
  let cells = before.cells;
  const sameList = before.outputs.length === after.outputs.length;
  const old = (output: WorkflowOutputDto, index: number) =>
    sameList
      ? before.outputs[index]
      : before.outputs.find((one) => one.name === output.name);
  const followed = new Set<WorkflowOutputDto>();
  after.outputs.forEach((output, index) => {
    const was = old(output, index);
    if (was) followed.add(was);
    const wrote = was ? outputCode(was, before, lookup) : null;
    const code = outputCode(output, after, lookup);
    if (code === null || code === wrote) return;
    const at =
      wrote === null ? -1 : cells.findIndex((cell) => same(cell.source, wrote));
    if (at >= 0) {
      cells = cells.map((cell, i) =>
        i === at ? { ...cell, source: code } : cell,
      );
    } else if (
      wrote === null &&
      !cells.some((cell) => writes(cell, output.name))
    ) {
      // Its first tables: a cell of its own, in place of the empty first one.
      const kept = cells.filter((cell) => !isEmpty(cell));
      cells = [
        ...kept,
        { id: cellIdFor(output.name, kept), type: "code", source: code },
      ];
    }
  });
  for (const was of before.outputs) {
    if (followed.has(was)) continue;
    const wrote = outputCode(was, before, lookup);
    if (wrote !== null) {
      cells = cells.filter((cell) => !same(cell.source, wrote));
    }
  }
  return cells;
}

/** Somebody changed the cell the canvas wrote: it no longer follows. */
export function hasOwnCode(
  output: WorkflowOutputDto,
  tables: WorkflowTables,
  lookup?: VisualQueryTableLookup,
): boolean {
  const code = outputCode(output, tables, lookup);
  return code !== null && !tables.cells.some((cell) => same(cell.source, code));
}

/** Put the query of the canvas in place of the cell that writes the output. */
export function replaceCode(
  output: WorkflowOutputDto,
  tables: WorkflowTables,
  lookup?: VisualQueryTableLookup,
): NotebookCell[] {
  const code = outputCode(output, tables, lookup);
  if (code === null) return tables.cells;
  const at = tables.cells.findIndex((cell) => writes(cell, output.name));
  return at >= 0
    ? tables.cells.map((cell, i) =>
        i === at ? { ...cell, source: code } : cell,
      )
    : [
        ...tables.cells,
        {
          id: cellIdFor(output.name, tables.cells),
          type: "code",
          source: code,
        },
      ];
}

/**
 * The inputs after a canvas changed. A table placed on it can be read; one
 * taken off goes, unless another canvas or somebody's own code uses it.
 */
export function inputsAfter(
  before: WorkflowTables,
  outputs: WorkflowOutputDto[],
  lookup?: VisualQueryTableLookup,
): WorkflowInputDto[] {
  const was = onCanvas(before.outputs);
  const is = onCanvas(outputs);
  const written = new Set(
    before.outputs.flatMap(
      (output) => outputCode(output, before, lookup)?.trim() ?? [],
    ),
  );
  const own = before.cells.filter((cell) => !written.has(cell.source.trim()));
  const inputs = before.inputs.filter(
    ({ assetId, name }) =>
      !was.has(assetId) || is.has(assetId) || says(own, name),
  );
  const tables = outputs.flatMap((output) => designOf(output).tables);
  for (const { assetId, sqlName } of tables) {
    if (inputs.some((input) => input.assetId === assetId)) continue;
    inputs.push({
      name: inputNameFor(sqlName.split(".").at(-1) ?? sqlName, inputs),
      assetId,
    });
  }
  return inputs;
}

/**
 * The tables, and the code that goes with them, after one of them changed. The
 * inputs follow the canvas, unless they are what changed.
 */
export function changeTables(
  before: WorkflowTables,
  change: Partial<Omit<WorkflowTables, "cells">>,
  lookup?: VisualQueryTableLookup,
): WorkflowTables {
  const after = {
    outputs: change.outputs ?? before.outputs,
    inputs:
      change.inputs ??
      (change.outputs
        ? inputsAfter(before, change.outputs, lookup)
        : before.inputs),
    engineSourceId:
      change.engineSourceId === undefined
        ? before.engineSourceId
        : change.engineSourceId,
  };
  return { ...after, cells: followCanvas(before, after, lookup) };
}

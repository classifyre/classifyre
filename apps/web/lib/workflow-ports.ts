import type {
  WorkflowDto,
  WorkflowResultTableDto,
} from "@workspace/api-client";
import { sqlWord } from "./data-products";

/** One table of a workflow that a Data Product shares: an output port of it. */
export interface SharedTable {
  /** Empty while the workflow is not made yet. */
  workflowId: string;
  workflowName: string;
  output: string;
  /** What a run made of it already; null before one. */
  result: WorkflowResultTableDto | null;
}

/**
 * What the ports are called: a single one as it was named, several like their
 * tables, told apart by a number where two workflows build the same name.
 */
export function portNamesOf(
  tables: Pick<SharedTable, "output">[],
  only: string,
  /** Names the product's other ports have. */
  taken: string[] = [],
): string[] {
  if (tables.length === 1) return [sqlWord(only) || "main"];
  const used = new Set(taken);
  return tables.map(({ output }) => {
    const base = sqlWord(output) || "table";
    let name = base;
    for (let count = 2; used.has(name); count += 1) name = `${base}_${count}`;
    used.add(name);
    return name;
  });
}

/**
 * The workflows to choose from for one Data Product: those that build a
 * table, where the asked kind of them runs. A workflow builds one product, so
 * those of another one stand last, and cannot be chosen.
 */
export function workflowChoices(
  workflows: WorkflowDto[],
  {
    spark,
    productId,
    keep,
  }: {
    /** On Spark or not; null: both. */
    spark: boolean | null;
    /** The product the tables are for; null for a new one. */
    productId: string | null;
    /** Always offered: chosen before the page opened. */
    keep?: string;
  },
): { workflow: WorkflowDto; taken: boolean }[] {
  return workflows
    .filter(
      ({ id, outputs, engineSourceId }) =>
        outputs.length > 0 &&
        (spark === null || id === keep || Boolean(engineSourceId) === spark),
    )
    .map((workflow) => ({
      workflow,
      taken: Boolean(workflow.builds) && workflow.builds?.id !== productId,
    }))
    .sort((a, b) => Number(a.taken) - Number(b.taken));
}

/**
 * The page that shares tables of a workflow: as a new Data Product, or as more
 * ports of the one given. A workflow that builds a product goes on with it.
 */
export function sharePath({
  workflowId,
  output,
  spark = false,
  productId,
}: {
  workflowId: string;
  /** Only this table; all of them when left out. */
  output?: string;
  spark?: boolean;
  productId?: string | null;
}): string {
  return `/data-products/new?${new URLSearchParams({
    ...(productId
      ? { product: productId }
      : { kind: spark ? "workflow_spark" : "workflow" }),
    workflow: workflowId,
    ...(output ? { output } : {}),
  })}`;
}

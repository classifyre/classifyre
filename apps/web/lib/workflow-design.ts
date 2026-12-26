import {
  EMPTY_VISUAL_QUERY_SPEC,
  VisualQuerySpecSchema,
  declaredResultColumns,
  type VisualQuerySpec,
} from "@workspace/schemas/visual-query";
import { stableJson } from "@workspace/schemas/workflow-versions";
import type { WorkflowOutputDto } from "@workspace/api-client";
import { mergeDeclaredColumns } from "@/components/visual-schema/lib/result-spec";

/**
 * The canvas of a workflow's output; an empty one when it has none. Its
 * columns are the ones the output promises, also when an agent, which is not
 * told of the canvas, changed them.
 */
export function designOf(output: WorkflowOutputDto): VisualQuerySpec {
  const parsed = VisualQuerySpecSchema.safeParse(output.design ?? {});
  const spec = parsed.success ? parsed.data : EMPTY_VISUAL_QUERY_SPEC;
  const drawn = declaredResultColumns(spec);
  const columns = output.columns ?? [];
  if (stableJson(drawn) === stableJson(columns)) return spec;
  const names = new Set(columns.map((column) => column.name));
  return mergeDeclaredColumns(
    spec,
    columns,
    drawn.flatMap(({ name }) => (names.has(name) ? [] : [name])),
  );
}

/** An output with another canvas: its declared columns are what it promises. */
export function withDesign(
  { columns: _columns, design: _design, ...output }: WorkflowOutputDto,
  spec: VisualQuerySpec,
): WorkflowOutputDto {
  const columns = declaredResultColumns(spec);
  return {
    ...output,
    ...(columns.length ? { columns } : {}),
    ...(spec.tables.length || spec.result?.columns.length
      ? { design: spec as unknown as WorkflowOutputDto["design"] }
      : {}),
  };
}

import type { AssistantUiAction } from "@workspace/schemas/assistant";
import type { QuerySchemaStoreApi } from "@/components/data-query/query-schema-store";

type SetResultAction = Extract<AssistantUiAction, { type: "set_result" }>;
type Term = { id: string; key: string; term: string };

/**
 * Puts the columns the assistant declared on the result table: each is
 * added or updated by name, the ones it names in `remove` go, and nothing
 * else is taken away. Then whatever the canvas can link is linked. A term
 * the glossary doesn't know is left out rather than invented.
 */
export async function applySetResult(
  store: QuerySchemaStoreApi,
  action: SetResultAction,
  resolveTerm: (text: string) => Promise<Term | null>,
): Promise<void> {
  const columns = await Promise.all(
    action.columns.map(async (column) => {
      const term = column.term ? await resolveTerm(column.term) : null;
      return {
        name: column.name,
        ...(column.description ? { description: column.description } : {}),
        ...(column.type ? { type: column.type } : {}),
        ...(column.examples?.length ? { examples: column.examples } : {}),
        ...(term ? { term } : {}),
      };
    }),
  );
  const state = store.getState();
  state.mergeDeclaredColumns(columns, action.remove ?? []);
  if (store.getState().spec.tables.length > 0) {
    store.getState().linkResultColumns();
  }
}

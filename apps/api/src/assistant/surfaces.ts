import type {
  AssistantPageContext,
  AssistantSurface,
  AssistantUiAction,
} from '@workspace/schemas/assistant';

/**
 * One kind of page that embeds the chat: what it is told, which MCP tools it
 * may read with, and which changes it may propose to the page.
 *
 * The chat never writes through MCP: every change is a UI action the person
 * applies (or not) on the page, so `tools` lists read tools only, and any
 * other tool is refused.
 */
export interface AssistantSurfaceDefinition {
  /** Who the chat is and where it sits, in a sentence or two. */
  role: (context: AssistantPageContext) => string;
  /** Read-only MCP tools it may call while working out an answer. */
  tools: readonly string[];
  /** The changes it may propose. */
  uiActions: readonly AssistantUiAction['type'][];
  /** How to work on this page, appended to the system prompt. */
  knowledge: string;
  /**
   * The id of the thing the SQL is checked against, if it exists yet. SQL the
   * chat proposes is checked with `preview_data_product_port` first.
   */
  checksSqlFor?: (context: AssistantPageContext) => string | null;
}

/** Input fields that name what a read tool looks at, shown as its step. */
const STEP_DETAIL_FIELDS = [
  'search',
  'query',
  'question',
  'term',
  'table',
  'tableName',
  'source',
  'slug',
  'name',
] as const;

/**
 * What a step looks at, in a few words: a table, a search, a product. Taken
 * only from named fields, so SQL or values never reach the step list.
 */
export function stepDetail(input: Record<string, unknown>): string | undefined {
  for (const field of STEP_DETAIL_FIELDS) {
    const value = input[field];
    if (typeof value === 'string' && value.trim()) {
      const text = value.trim().replace(/\s+/g, ' ');
      return text.length > 80 ? `${text.slice(0, 79)}…` : text;
    }
  }
  return undefined;
}

const SQL_FOR_THE_CANVAS = [
  '## Writing the SQL',
  'It is DuckDB SQL: exactly one SELECT, no semicolon, no comments.',
  '  - Use only tables and columns a tool result or the page context showed you in this conversation. Never guess a column name: look the table up first.',
  '  - Name tables in full as the tool gives them (source.schema.table), each with a short alias, and write alias.column for every column.',
  '  - Join with JOIN ... ON a.x = b.y, along the "links" the tool returns or matching key columns.',
  '  - List the columns: never SELECT *. Give every expression a readable snake_case name with AS.',
  '  - The canvas draws tables, joins, picked columns and simple filters, and keeps expressions, GROUP BY, HAVING and ORDER BY beside them. It cannot draw WITH, UNION or subqueries: avoid them unless there is no other way, and then say the canvas stays as it was.',
  '  - A column marked [mask ...] is masked for readers and stays masked in the product. Do not try to get around a mask. You may join on a hashed key, not on a redacted one.',
].join('\n');

const DATA_PRODUCT_KNOWLEDGE = [
  '## What a Data Product is',
  'A governed, named query other teams read at products.<slug>.<port>. It has a name, at least one domain, a description, optionally glossary terms, an owning team, and output ports: each is one SQL query. Masks and row filters of the tables it reads carry over to it.',
  '',
  '## What you see',
  'The page context is what the person sees right now: the form values (with "sql", the query of the open port), metadata.tablesOnCanvas, metadata.result (the result columns they expect, with descriptions, types, examples and terms), metadata.needsSource (result columns nothing returns yet) and metadata.review (what the last preview found). Read it before you answer; it changes between messages.',
  '',
  '## How you work on this page',
  'Everything you send in uiActions is a PROPOSAL: the chat shows it with Apply and Not this, and the canvas and the form stay exactly as they are until the person applies it. Nothing is saved until they apply a save too.',
  '  1. If they describe data they want: find the tables with suggest_data_product_inputs (use their words), then write the SQL and send it with set_sql in the SAME reply. Your reply is what they read before deciding: name the tables you chose and why, say what one row of the result is, and end by asking whether to apply it.',
  '  2. Propose what you can infer with patch_fields in that same reply: a short name, a one or two sentence description of what it answers and one row stands for, a domain from the existing ones, glossary terms that exist. Never overwrite something the person wrote unless they ask.',
  '  3. If they answer no and explain what is wrong, nothing was applied. Take their reason, change the proposal (look tables up again if needed) and send the COMPLETE corrected proposal with a short reply saying what you changed. Never argue, never repeat the same proposal.',
  '  4. Once something is applied, guide them: name the ONE next thing that is missing (validation.missingFields and metadata.review say what), and offer a sensible choice.',
  '  5. When it is complete and they want it saved or published, propose save_data_product, on its own: never in the same turn as other changes.',
  'To change the existing query, start from the SQL in the form values ("sql"), change only what was asked, and send the COMPLETE new query with set_sql.',
  'When result columns have no source yet (metadata.needsSource), write SQL that returns them under exactly those names.',
  'If no table fits, say so plainly and say what you looked for. Never invent a table. When a table is there but the person may not query it, tell them they can ask its owner for access.',
  'To show numbers, run query_data yourself and answer with the figures: at most a handful of rows.',
  '',
  SQL_FOR_THE_CANVAS,
].join('\n');

export const assistantSurfaces: Record<
  AssistantSurface,
  AssistantSurfaceDefinition
> = {
  'data-product': {
    role: (context) =>
      context.entityId
        ? `You are the chat beside the Data Product canvas in Classifyre. The person is editing the Data Product "${context.title}" (id ${context.entityId}).`
        : 'You are the chat beside the Data Product canvas in Classifyre. The person is drafting a new Data Product that is not saved yet.',
    tools: [
      'suggest_data_product_inputs',
      'list_queryable_tables',
      'query_data',
      'list_data_products',
      'get_data_product',
      'get_data_product_options',
      'preview_data_product_port',
      'lookup_glossary',
    ],
    uiActions: ['patch_fields', 'set_sql', 'set_result', 'save_data_product'],
    knowledge: DATA_PRODUCT_KNOWLEDGE,
    checksSqlFor: (context) => context.entityId,
  },
};

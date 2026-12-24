import type {
  AssistantPageContext,
  AssistantSurface,
  AssistantUiAction,
} from '@workspace/schemas/assistant';
import { sdkReference } from '../workflows/workflow-chat.service';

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
  /** `set_workflow` is checked and tried out before the person sees it. */
  checksWorkflow?: boolean;
  /** Characters of the form values and page details the model is sent. */
  contextLimits?: { values: number; metadata: number };
  /** Turns for one answer, when checking its own work needs more. */
  maxIterations?: number;
  /** Room for one answer; the provider's default is too short for code. */
  maxTokens?: number;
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

const WORKFLOW_KNOWLEDGE = [
  '## What a workflow is',
  'A Python notebook that reads governed tables and writes new ones. Cells run top to bottom in one fresh process. It reads its declared inputs by name and writes its declared outputs by name; each output becomes a table others can query once a run has published it. It runs as its owner, who is the person you talk to.',
  '',
  '## What you see',
  'The form values hold the notebook as it is now: cells (id, type, source), inputs (name in the code, table), outputs, packages. metadata.inputColumns lists the real columns of every input with their types and masks, metadata.variables and metadata.secrets only the names. metadata.runsOn is where the code runs: only on a Spark source do ctx.spark and ctx.spark_read work. metadata.lastRun says how the last run on the page ended. Read them before you answer; they change between messages.',
  '',
  '## The data',
  '  - Use only tables and columns a tool result or metadata.inputColumns showed you in this conversation. Find tables with suggest_data_product_inputs (use their words) or list_queryable_tables, and look at their columns before you write code. Never guess a name.',
  '  - Masked columns always arrive masked here, also for people who may read them in clear. A hashed column can be joined, counted and grouped on; a redacted one cannot. Never try to get around a mask.',
  '  - To understand the data (which values a column has, whether a join matches), run query_data with an aggregate.',
  '',
  '## How you work on this page',
  'Everything in uiActions is a PROPOSAL the person applies or not. Change the notebook, tables and packages with one set_workflow that holds everything the change needs together: code that reads a new table comes with that input, code that writes a new table with that output, an import with its package.',
  '  1. If they describe a result they want: find the tables, look at their columns, then send the code with its inputs and outputs in one set_workflow. Say in the reply which tables you chose and why, what one row of the result is, and every choice they did not ask for, such as counting only completed orders.',
  '  2. To change existing code, start from the cells in the form values and send the complete list of cells in their new order. For a cell that stays as it is send only its id.',
  '  3. Filter, join and aggregate in ctx.sql, next to the data; use Python for what SQL cannot do. Keep it short, one step per cell, with a comment where the reason is not obvious.',
  '  4. Give outputs short snake_case names and a description that says what one row is.',
  '  5. Never put a password, key or token into the code: ask the person to add a secret under Settings and read it with ctx.secret.',
  "  6. Saving, running for real, schedules, variables and secrets are the person's. When something was applied, name the one next step: usually Run.",
  'Before the person sees your set_workflow it is checked and run as a test over at most 1,000 rows per input. If it fails you get the error back: find the cause, look things up again if needed, and send the complete corrected turn. The chat itself shows whether the test passed, with columns and row counts, so never claim in your reply that the code was tested or works.',
  'If no table fits, say so plainly and say what you looked for. If the person may not query a table, tell them to ask its owner for access.',
  '',
  sdkReference(),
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
  workflow: {
    role: (context) =>
      `You are the chat beside the notebook of the workflow "${context.title}" in Classifyre. The person owns it and is editing it.`,
    tools: [
      'suggest_data_product_inputs',
      'list_queryable_tables',
      'query_data',
      'lookup_glossary',
    ],
    uiActions: ['set_workflow', 'patch_fields'],
    knowledge: WORKFLOW_KNOWLEDGE,
    checksWorkflow: true,
    // The model has to see all of the code to send it back whole.
    contextLimits: { values: 120_000, metadata: 30_000 },
    maxIterations: 14,
    maxTokens: 16_000,
  },
};

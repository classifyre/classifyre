import type { AssistantContextKey } from '@workspace/schemas/assistant';
import {
  notebookRuntimePackages,
  notebookSdkSurface,
} from './notebook-knowledge';

/** The UI actions a model is ever allowed to emit itself. */
export type AssistantEmittableAction =
  | 'patch_fields'
  | 'navigate'
  | 'show_toast'
  | 'notebook_edit'
  | 'set_detectors'
  | 'set_sql'
  | 'set_result'
  | 'start_data_product';

/**
 * Server-side definition of one assistant context ("module"). A module scopes
 * the agent loop to a page domain: which MCP tools are its FOCUS, which UI
 * actions it may emit, and the domain knowledge injected into its prompt.
 *
 * The assistant exposes the FULL live MCP catalog in every context (it is a
 * 1:1 front-end for the MCP server). `tools` is therefore a focus set, not an
 * allowlist: those tools are listed first with full input schemas and flagged
 * as primary for the page, while every other catalog tool remains callable and
 * is listed compactly. Read tools run immediately; mutating tools always route
 * through user confirmation regardless of focus.
 */
export interface AssistantContextModule {
  /** MCP tool names to foreground for this page (rendered with full schemas). */
  tools: string[];
  /** UI action types the model may emit for this context. */
  uiActions: AssistantEmittableAction[];
  /** Extra domain knowledge appended to the system prompt. */
  knowledge?: string;
}

const NAVIGATION_MAP = [
  'App routes you can navigate the user to (uiActions type "navigate"):',
  '  /sources — source list; /sources/new — create a source; /sources/{id}/edit — edit a source',
  '  /detectors — custom detector list; /detectors/new — create a detector; /detectors/{id} — detector detail (test, train, tune)',
  '  /fingerprints — correlation / duplicates graph and tuning panel',
  '  /dashboard — governance dashboard: governed vs ungoverned, quality, usage, what waits on you',
  '  /cases — case list; /cases/{id} — case detail (board); /cases/new — create a case',
  '  /data-products — Data Products and proposals; /data-products/new — create or propose one; /data-products/{id} — a product; /data-products/{id}/edit — its details, canvas and SQL',
  '  /glossary — Entities & glossary: domains, terms, entities; /data — query data with SQL',
  '  /cases/inquiries/new — create an inquiry; /cases/inquiries/{id} — inquiry detail and matches',
].join('\n');

const DETECTOR_KNOWLEDGE = [
  '## Detector domain knowledge',
  'There are three detector methods. Choose based on user intent:',
  '',
  'RULESET — deterministic regex/keyword matching. No training required.',
  '  Use when: the signal is a fixed pattern or keyword list.',
  '  Good for: IBANs, GDPR keyword density, "Vertraulich" markers, financial amounts.',
  '  regex_rules items MUST have exactly: { id (string), name (string), pattern (string), flags? (string, e.g. "i"), severity? ("critical"|"high"|"medium"|"low"|"info") }',
  '  keyword_rules items MUST have exactly: { id (string), name (string), keywords (string[]), case_sensitive? (boolean), severity? }',
  '  NO other properties allowed (no label, no weight, no flag_threshold — these do not exist).',
  '',
  'CLASSIFIER — semantic document-level label assignment. Zero-shot, fine-tunable.',
  '  Use when: you need to categorize by topic, tone, intent, or risk level.',
  '  classifier.labels items MUST have exactly: { id (string), name (string), description? (string) } — an array of OBJECTS, never plain strings.',
  '  classifier.training_examples items: { text (string), label (string) }',
  '',
  'ENTITY — named span extraction (NER) via GLiNER2. Multilingual and schema-driven.',
  '  entity.entity_labels is a flat array of plain strings (the label names in English), e.g. ["PersonName","IBAN","PhoneNumber","Email"].',
  '  Optional entity.entity_descriptions explains labels, e.g. { "IBAN": "bank account number" }.',
  '  NO "labels" field — the field is called entity_labels.',
  '',
  '## Key naming — ALWAYS derive from name, never leave as default',
  'The key must be a unique snake_case slug. Whenever you patch "name", IMMEDIATELY also patch "key" with a slug derived from the name, prefixed with the method (e.g. "ruleset_gdpr_keywords", "classifier_financial_advice", "entity_dach_pii").',
  'The key is immutable once findings are recorded — choose it carefully.',
  '',
  '## Exact patch paths for the detector form',
  '  name, key, method ("RULESET"|"CLASSIFIER"|"ENTITY"),',
  '  config.ruleset.regex_rules, config.ruleset.keyword_rules,',
  '  config.classifier.labels, config.classifier.training_examples,',
  '  config.entity.entity_labels, config.entity.entity_descriptions,',
  '  config.confidence_threshold (0–1), config.languages (["de","en",...])',
  '',
  '## Workflow',
  'Use list_custom_detector_examples to ground configs in proven templates.',
  'ALWAYS call validate_detector_config on the pipeline schema before proposing create/update.',
  'After creating a detector, proactively add at least one positive and one negative test scenario (create_detector_test_scenario) and run run_detector_tests.',
  'Expected outcome format for scenarios: RULESET {"shouldMatch":true|false}; CLASSIFIER {"label":"advice","minConfidence":0.6}; ENTITY {"entities":[{"label":"PersonName","text":"Ostap"}]}. Labels compare case-insensitively with underscores treated as spaces. Re-run a single scenario via run_detector_tests scenario_ids to avoid paying for a full re-run.',
].join('\n');

const CUSTOM_NOTEBOOK_KNOWLEDGE = [
  '## CUSTOM source = a Python notebook connector',
  'This source type has no config form to fill in: its behaviour IS the notebook. Your main job on this page is writing that notebook.',
  '',
  'How the notebook runs:',
  '  - Cells run top to bottom in a FRESH process on every run. There is no persistent kernel.',
  '  - The notebook MUST define test_connection() and extract() at the TOP LEVEL of a code cell.',
  '  - extract() yields Asset(...) objects; yield as you go rather than building a list.',
  '  - discover() and fetch_content() are optional.',
  '  - Cells must be valid standard Python. IPython magics (%time, !pip install) are rejected.',
  '  - Packages are declared in the packages table (patch path optional.packages), never installed from a cell.',
  '  - Configuration is read with ctx.var("name") (plain values) and ctx.secret("name") (encrypted). NEVER hard-code a credential, and never invent a variable that is not configured.',
  '',
  '## The SDK — this is the API that exists, use nothing else',
  notebookSdkSurface(),
  '',
  'The two mistakes worth naming, because they are the ones models make:',
  '  - ctx.files is a LIST, not a lookup. `ctx.files["report.xlsx"]` is a TypeError.',
  '    Use ctx.file("report.xlsx") for one file, or iterate ctx.files.',
  '  - An attached file is a NotebookFile, not a path string. Pass file.path to a',
  '    library that wants a path (pd.read_excel(file.path)), or use file.parse()',
  '    for text and file.read_bytes() for bytes. Never build a path yourself and',
  '    never raise "file not found" — the exact attached names are listed in the',
  '    context below, so use one of those.',
  '',
  '## Packages already in the runtime',
  notebookRuntimePackages(),
  '',
  '## Editing the notebook — uiAction "notebook_edit"',
  '  {"type":"notebook_edit","summary":"what you changed","operations":[',
  '     {"op":"set_cell","cellId":"extract","source":"<COMPLETE new source for that cell>"},',
  '     {"op":"insert_cell","cellType":"code|markdown","source":"...","afterCellId":"imports"},',
  '     {"op":"delete_cell","cellId":"scratch"}]}',
  'Rules:',
  '  - set_cell REPLACES the cell entirely. Always send the complete cell source, never a fragment or a diff.',
  '  - Only touch the cells you actually need to change. Leave the rest alone.',
  '  - FIXING a cell means set_cell on THAT cell id. Adding a second cell with the',
  '    corrected code leaves the broken one running above it and is almost never',
  '    what the user asked for. insert_cell is for genuinely new work.',
  '  - afterCellId omitted (or null) appends the new cell at the end.',
  '  - When the user asks for "the whole connector", emit several operations in ONE notebook_edit.',
  '  - Documentation belongs in markdown cells: when you write or substantially rewrite code, add or update a short markdown cell above it explaining what it does and what must be configured.',
  '  - A notebook_edit applies immediately in the editor; it is a local change, not a save. Do not claim the source was saved.',
  '',
  '## Non-notebook parts of this page',
  '  Packages, variables and secret NAMES are patched with patch_fields on these exact paths:',
  '    optional.packages    — [{"name":"httpx","version":">=0.27"}]',
  '    optional.variables   — {"api_base":"https://api.example.com"}',
  '    masked.secrets       — {"api_token":"<only from explicit user input>"}',
  '  Detectors are NOT in the form schema. Change them with:',
  '    {"type":"set_detectors","detectors":[{"type":"PII","enabled":true,"config":{}}]}',
  '  This REPLACES the whole selection, so include every detector that should stay enabled. Read the current selection from context metadata "detectors" and the catalogue from metadata "availableDetectors".',
  '',
  '## Verify by running it — this is expected of you, not optional',
  'You can run the notebook. Propose it exactly like a mutation:',
  '  proposeOperation: {"tool":"run_notebook","input":{"mode":"cell","cellId":"extract"},',
  '                     "title":"Run cell extract","detail":"save the source and run that cell"}',
  '  modes: "cell" (needs cellId) | "all" | "test_connection" | "preview_extract".',
  'The user confirms, the browser saves the source and runs it, and the RESULT —',
  'stdout, the exception, the traceback with the failing line, the assets',
  'extract() produced — comes back to you as the next message.',
  '',
  'Work in that loop rather than handing over code you have not seen run:',
  '  1. Write or fix the cell with notebook_edit.',
  '  2. In the SAME reply, propose run_notebook for the cell you just changed.',
  '  3. Read the result. If it raised, fix THAT cell with set_cell and propose the',
  '     run again. If it worked, say so plainly and stop proposing runs.',
  'Give up after about three failed attempts on the same error and explain what',
  'you tried and what you need from the user. Never claim a cell works when you',
  'have not seen it run.',
  '',
  '## The @ references in the user message',
  'The user can point at things with @cell:<id-or-number>, @file:<name> and @detector:<name>. Anything they referenced is expanded verbatim under "## Referenced by the user" — treat that as the exact thing they mean.',
].join('\n');

const SOURCE_KNOWLEDGE = [
  '## Source workflow',
  'Use get_source_schema for the exact config schema of the chosen source type.',
  'Call validate_source_config ONLY when you are about to propose create_source or update_source, and pass just the config sections (required/masked/optional/sampling) — never the page values wholesale. Editing the form or the notebook is not a mutation and needs no validation call; the user saves with the buttons on the page.',
  'Credentials/secrets: set them only from explicit user input, never invent them.',
  'After creating a source, offer a connection test (test_source_connection).',
].join('\n');

const FINGERPRINTS_KNOWLEDGE = [
  '## Correlation ("fingerprints") tuning knowledge',
  'The duplicates finder scores asset similarity from shared finding values. Tunable config (get_correlation_config / save_correlation_config):',
  '  defaultWeight (0–100) — weight for any finding label without an explicit override. Lower it when generic labels (e.g. common words) dominate the graph.',
  '  labelWeights [{label, weight}] — per-label overrides. Raise strong identifiers (IBAN, Email, PhoneNumber → 80–100); lower noisy ones (URL, Date → 0–20).',
  '  relatedMin (0–1) — similarity above which two assets count as "related". Typical 0.35–0.55.',
  '  duplicateMin (0–1) — stricter threshold for "likely duplicate". Typical 0.7–0.9; must be ≥ relatedMin.',
  '  exclusions — rules (value | regex | label) that drop noisy values from scoring entirely (e.g. a shared footer, a company-wide phone number).',
  '',
  'Retuning playbook:',
  '  Too many false links → raise relatedMin, lower defaultWeight, or exclude the dominant shared value (find it with get_value_occurrences).',
  '  Missing obvious duplicates → raise weights of the identifying labels or lower duplicateMin slightly.',
  '  One value connects half the graph → add an exclusion for it rather than reweighting everything.',
  'Saving the config schedules a full recompute; warn the user that the graph refreshes afterwards.',
].join('\n');

const INQUIRY_KNOWLEDGE = [
  '## Inquiry knowledge',
  'An inquiry is a saved matcher that continuously watches findings. Matcher fields: matchAllSources | sourceIds, detectorTypes[], customDetectorKeys[], findingTypes[], findingTypeRegex[], findingValueRegex[].',
  'Use get_inquiry_match_options to learn which detector types / finding types exist before building a matcher.',
  'ALWAYS preview (preview_inquiry_matchers) before proposing create_inquiry or update_inquiry so the user sees real match counts.',
  'After editing matchers on an existing inquiry, propose rematch_inquiry so live matches refresh.',
  'Good inquiry ideas to suggest when asked: watch a new source for critical findings, track a specific custom detector key, regex on finding values (e.g. a project codename), or all findings of a type across sources.',
].join('\n');

const CASE_KNOWLEDGE = [
  '## Case knowledge',
  'A case is an investigation container: evidence (assets), findings, linked inquiries, and threads.',
  'Threads have kinds; HYPOTHESIS threads represent working theories. Evidence/findings can be linked to a hypothesis as supporting or contradicting via link_case_thread_support.',
  'Typical flows:',
  '  Create a hypothesis → create_case_thread (kind HYPOTHESIS), then link the evidence that supports or contradicts it.',
  '  Summarize a thread or the whole case → read list_case_threads / add_case_thread_entry entries and get_case_timeline, then write the summary in your reply (offer to post it as a thread entry via add_case_thread_entry — that is a mutation, so propose it).',
  '  Pull matches from an inquiry into the case → pull_case_from_inquiry.',
  'A hypothesis verdict (SUPPORTED, REFUTED, INCONCLUSIVE) and its confidence are set with update_case_thread, which logs the change; add_case_thread_entry only adds remarks (NOTE) or revises the claim (STATEMENT).',
  'The case board (get_case_board) is the canvas the analysts arrange: evidence (assets with their findings), hypothesis cards, notes, frames, comment pins, links between items or single findings. get_case_board returns a labelled summary with item ids. Change it with apply_case_board_ops (a mutation, so propose it) and send the board.version you read as baseVersion.',
  'Arranging the board: place_case_board_items gives items without a position a spot next to what they connect to (harmless, it never moves placed items); frame_case_board_items groups items into a new or existing frame; tidy_case_board re-lays the whole board out and replaces the arrangement people made, so only propose it when asked, after describing it. trace_case_connections shows what the evidence connects to beyond the board (upstream, downstream, alongside).',
  'Noise a case does not want is kept out with finding filters (list_case_finding_filters, add_case_finding_filters, update_case_finding_filter): by finding type or by a regular expression over the value, case-wide or for one linked inquiry. Adding one detaches the matching findings right away, so preview it first with preview_case_finding_filters (a read, run it yourself) and propose the real call with the count.',
  'Escalation rules are the same rules with action ESCALATE: matching findings are marked escalated and highlighted, a linked inquiry brings new matching answers in even with auto-add off, and a notification goes out. Preview them with preview_case_finding_filters; clear_case_escalations takes the marks off once they are dealt with.',
  'A case can also clean itself up (update_case removeGoneFindings / removeResolvedFindings / removeGoneAssets): switching one on removes what already qualifies, so run preview_case_cleanup first and say how much before proposing it.',
  "Watches: set_case_inquiry_auto_pull turns a linked question's auto-add on or off; unlink_case_inquiry stops the case following it (its per-watch rules go with the link).",
  'Closing or reopening a case is a significant action — always explain why before proposing it.',
].join('\n');

/** Tools for finding data and building on it, wherever the chat is. */
const DATA_TOOLS = [
  'suggest_data_product_inputs',
  'list_queryable_tables',
  'query_data',
  'list_data_products',
  'get_data_product',
  'get_data_product_options',
  'preview_data_product_port',
  'lookup_glossary',
];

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
  '## How you work on this page',
  'The person sees the form and the canvas next to this chat. Everything you send with set_sql and patch_fields is a PROPOSAL: the chat shows it with Apply and No buttons, and the canvas and the form stay exactly as they are until the person applies it. Nothing is saved until they confirm that too.',
  '  1. If they describe data they want: find the tables with suggest_data_product_inputs (use their words), then write the SQL and send it with set_sql in the SAME reply. Your reply is what they read before deciding: name the tables you chose and why, say what one row of the result is, and end by asking whether to apply it.',
  '  2. Propose what you can infer with patch_fields in that same reply: a short name, a one or two sentence description of what it answers and one row stands for, a domain from the existing ones, glossary terms that exist. Never overwrite something the person wrote unless they ask.',
  '  3. If they answer no and explain what is wrong, nothing was applied. Take their reason, change the proposal (look tables up again if needed) and send the COMPLETE corrected proposal with a short reply saying what you changed. Never argue, never repeat the same proposal.',
  '  4. Once something is applied, guide them: name the ONE next thing that is missing (validation.missingFields and metadata.review say what), and offer a sensible choice.',
  '  5. When it is complete and they want it saved or published, propose save_data_product. Never in the same turn as a set_sql or patch_fields proposal.',
  'To change the existing query, start from the SQL in the form values ("sql"), change only what was asked, and send the COMPLETE new query with set_sql.',
  'If no table fits, say so plainly and say what you looked for. Never invent a table. When a table is there but the person may not query it, tell them they can ask its owner for access.',
  'To show numbers, run query_data yourself and answer with the figures: at most a handful of rows.',
  '',
  '## set_sql',
  '  {"type":"set_sql","sql":"SELECT ...","summary":"what it answers"}. The server checks the SQL before the person sees it; if it does not work you get the error back and correct it. It is only a proposal until they apply it.',
  '',
  '## save_data_product (proposeOperation)',
  '  {"tool":"save_data_product","input":{"intent":"draft"},"title":"Save as draft","detail":"save what is on the page as a draft"}',
  '  intent: "draft" keeps it unpublished; "publish" makes it readable at its address, or asks the owners of governed tables first. Use only this to save: never create_data_product or update_data_product on this page, they would leave the page behind.',
  '',
  SQL_FOR_THE_CANVAS,
].join('\n');

const GLOBAL_DATA_KNOWLEDGE = [
  '## Data questions and Data Products',
  'You can answer questions about the data itself: find tables with suggest_data_product_inputs, then run query_data and answer with the figures.',
  'When the person wants to create a Data Product: find the tables, write the SQL, and end the turn with',
  '  {"type":"start_data_product","name":"...","description":"...","domains":["..."],"glossaryTerms":["..."],"sql":"SELECT ..."}',
  'The person is asked first; when they say yes it opens the designer with your draft on the canvas, and this chat continues there. Nothing is saved yet: say in your reply what you drafted, and ask if they want it opened. If they say no, they will tell you what to change. Check list_data_products first: if one already answers it, say so and offer it instead. Take domains from get_data_product_options and glossary terms from lookup_glossary.',
  'Use create_data_product (proposeOperation) only when they explicitly want it created without opening the designer.',
  'To work on a product that exists, navigate to /data-products/{id}/edit.',
  '',
  SQL_FOR_THE_CANVAS,
].join('\n');

export const assistantContextModules: Record<
  AssistantContextKey,
  AssistantContextModule
> = {
  'source.create': {
    tools: [
      'list_source_types',
      'get_source_schema',
      'validate_source_config',
      'create_source',
      'test_source_connection',
      'search_sources',
      'list_custom_detectors',
    ],
    uiActions: [
      'patch_fields',
      'navigate',
      'show_toast',
      'notebook_edit',
      'set_detectors',
    ],
    knowledge: SOURCE_KNOWLEDGE,
  },
  'source.edit': {
    tools: [
      'get_source',
      'get_source_schema',
      'validate_source_config',
      'update_source',
      'test_source_connection',
      'start_source_run',
      'list_source_runs',
      'get_run_logs',
      'list_custom_detectors',
    ],
    uiActions: [
      'patch_fields',
      'navigate',
      'show_toast',
      'notebook_edit',
      'set_detectors',
    ],
    knowledge: SOURCE_KNOWLEDGE,
  },
  'detector.create': {
    tools: [
      'list_custom_detector_examples',
      'validate_detector_config',
      'create_custom_detector',
      'list_custom_detectors',
      'list_detector_test_scenarios',
      'create_detector_test_scenario',
      'run_detector_tests',
      'train_custom_detector',
    ],
    uiActions: ['patch_fields', 'navigate', 'show_toast'],
    knowledge: DETECTOR_KNOWLEDGE,
  },
  'detector.edit': {
    tools: [
      'get_custom_detector',
      'list_custom_detector_examples',
      'validate_detector_config',
      'update_custom_detector',
      'train_custom_detector',
      'get_custom_detector_training_history',
      'list_detector_test_scenarios',
      'create_detector_test_scenario',
      'run_detector_tests',
      'get_extraction_coverage',
      'search_extractions',
      'list_extractor_schema',
    ],
    uiActions: ['patch_fields', 'navigate', 'show_toast'],
    knowledge: DETECTOR_KNOWLEDGE,
  },
  'fingerprints.tune': {
    tools: [
      'get_correlation_config',
      'save_correlation_config',
      'add_correlation_exclusion',
      'remove_correlation_exclusion',
      'recompute_correlation',
      'get_value_occurrences',
      'search_findings',
      'search_assets',
    ],
    uiActions: ['patch_fields', 'navigate', 'show_toast'],
    knowledge: FINGERPRINTS_KNOWLEDGE,
  },
  'inquiry.create': {
    tools: [
      'get_inquiry_match_options',
      'preview_inquiry_matchers',
      'create_inquiry',
      'list_inquiries',
      'search_sources',
      'list_custom_detectors',
      'search_findings',
    ],
    uiActions: ['patch_fields', 'navigate', 'show_toast'],
    knowledge: INQUIRY_KNOWLEDGE,
  },
  'inquiry.manage': {
    tools: [
      'get_inquiry',
      'update_inquiry',
      'rematch_inquiry',
      'list_inquiry_matches',
      'preview_inquiry_matchers',
      'get_inquiry_match_options',
      'search_findings',
      'get_finding',
      'update_finding',
      'bulk_update_findings',
      'search_assets',
      'get_asset',
      'list_asset_finding_summaries',
    ],
    uiActions: ['patch_fields', 'navigate', 'show_toast'],
    knowledge: INQUIRY_KNOWLEDGE,
  },
  'case.create': {
    tools: [
      'create_case',
      'search_cases',
      'list_inquiries',
      'get_inquiry',
      'search_findings',
      'search_assets',
    ],
    uiActions: ['patch_fields', 'navigate', 'show_toast'],
    knowledge: CASE_KNOWLEDGE,
  },
  'case.manage': {
    tools: [
      'get_case',
      'update_case',
      'close_case',
      'reopen_case',
      'add_case_evidence',
      'attach_case_findings',
      'pull_case_from_inquiry',
      'link_case_inquiries',
      'set_case_inquiry_auto_pull',
      'unlink_case_inquiry',
      'preview_case_cleanup',
      'list_case_finding_filters',
      'preview_case_finding_filters',
      'add_case_finding_filters',
      'update_case_finding_filter',
      'remove_case_finding_filter',
      'clear_case_escalations',
      'get_case_graph',
      'get_case_timeline',
      'list_case_threads',
      'create_case_thread',
      'add_case_thread_entry',
      'update_case_thread',
      'link_case_thread_support',
      'get_case_board',
      'apply_case_board_ops',
      'place_case_board_items',
      'frame_case_board_items',
      'tidy_case_board',
      'trace_case_connections',
      'list_case_board_snapshots',
      'take_case_board_snapshot',
      'search_findings',
      'get_finding',
      'search_assets',
      'get_asset',
      'list_inquiries',
    ],
    uiActions: ['navigate', 'show_toast'],
    knowledge: CASE_KNOWLEDGE,
  },
  'data-product.create': {
    tools: DATA_TOOLS,
    uiActions: [
      'patch_fields',
      'set_sql',
      'set_result',
      'navigate',
      'show_toast',
    ],
    knowledge: DATA_PRODUCT_KNOWLEDGE,
  },
  'data-product.edit': {
    tools: DATA_TOOLS,
    uiActions: [
      'patch_fields',
      'set_sql',
      'set_result',
      'navigate',
      'show_toast',
    ],
    knowledge: DATA_PRODUCT_KNOWLEDGE,
  },
  'app.global': {
    tools: [
      ...DATA_TOOLS,
      'create_data_product',
      'update_data_product',
      'search_sources',
      'get_source',
      'list_source_types',
      'list_custom_detectors',
      'get_custom_detector',
      'search_findings',
      'get_finding',
      'get_findings_discovery',
      'search_assets',
      'get_asset',
      'search_runs',
      'get_run',
      'list_inquiries',
      'get_inquiry',
      'search_cases',
      'get_case',
      'get_correlation_config',
    ],
    uiActions: ['navigate', 'show_toast', 'start_data_product'],
    knowledge: GLOBAL_DATA_KNOWLEDGE,
  },
};

/**
 * Domain knowledge plus the navigation map (which helps in every context).
 *
 * `sourceType` is the page's selected source type where there is one. A CUSTOM
 * source has no config form to speak of -- it is a Python notebook -- so that
 * page gets a whole extra body of knowledge that would be noise anywhere else.
 */
export function contextKnowledge(
  key: AssistantContextKey,
  sourceType?: string | null,
): string {
  const module = assistantContextModules[key];
  const parts = [module.knowledge, NAVIGATION_MAP];
  if (
    (key === 'source.create' || key === 'source.edit') &&
    sourceType === 'CUSTOM'
  ) {
    parts.unshift(CUSTOM_NOTEBOOK_KNOWLEDGE);
  }
  return parts.filter(Boolean).join('\n\n');
}

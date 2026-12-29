import type {
  McpCapabilityGroupDto,
  McpPromptSummaryDto,
} from './dto/mcp-settings.dto';
import { SEMANTIC_MCP_TOOL_NAMES } from './semantic/semantic-mcp-tools';
import { ENTITY_MCP_TOOL_NAMES } from './entities/entities-mcp-tools';
import { DATA_PRODUCT_MCP_TOOL_NAMES } from './data-products/data-products-mcp-tools';
import { WORKFLOW_MCP_TOOL_NAMES } from './workflows/workflow-mcp-names';

export const MCP_CAPABILITY_GROUPS: McpCapabilityGroupDto[] = [
  {
    id: 'workflows',
    title: 'Workflows',
    description:
      'Read, write, test and run workflows: Python notebooks that read governed tables and build new ones. Agents change and run only workflows whose owner switched it on.',
    toolNames: [...WORKFLOW_MCP_TOOL_NAMES],
    operations: [
      'Write the code and its inputs and outputs',
      'Test it, read the error, correct it and test again',
      'See every version and put one back',
    ],
  },
  {
    id: 'sources',
    title: 'Sources',
    description:
      'Create, validate, update, delete, inspect, and run ingestion sources.',
    toolNames: [
      'list_source_types',
      'get_source_schema',
      'search_sources',
      'get_source',
      'create_source',
      'update_source',
      'delete_source',
      'test_source_connection',
      'start_source_run',
      'validate_source_config',
    ],
    operations: [
      'Search and filter sources',
      'Validate source configs against JSON Schema before save',
      'Start connection tests and runs',
    ],
  },
  {
    id: 'custom_detectors',
    title: 'Custom Detectors',
    description:
      'Manage regex, classifier, entity, AI, decision and code detectors and train them on feedback. Writing a code detector (CODE_DETECTOR) also needs the code.author capability (Code author role).',
    toolNames: [
      'list_custom_detectors',
      'get_custom_detector',
      'list_custom_detector_examples',
      'create_custom_detector',
      'update_custom_detector',
      'delete_custom_detector',
      'retire_out_of_scope_findings',
      'train_custom_detector',
      'get_custom_detector_training_history',
      'validate_detector_config',
      'list_detector_test_scenarios',
      'create_detector_test_scenario',
      'run_detector_tests',
      'delete_detector_test_scenario',
    ],
    operations: [
      'Create detectors for rulesets, classifiers, and entities',
      'Inspect starter examples before authoring a detector',
      'Trigger training and inspect training history',
    ],
  },
  {
    id: 'runs',
    title: 'Runs',
    description:
      'Inspect ingestion runs, stop stuck runs, and fetch logs for debugging.',
    toolNames: [
      'search_runs',
      'get_run',
      'get_run_logs',
      'stop_run',
      'list_source_runs',
    ],
    operations: [
      'Search runs across the instance or by source',
      'Read paginated runner logs',
      'Stop long-running jobs',
    ],
  },
  {
    id: 'findings',
    title: 'Findings',
    description:
      'Search, inspect, and update findings including bulk status changes.',
    toolNames: [
      'search_findings',
      'get_finding',
      'update_finding',
      'bulk_update_findings',
      'get_findings_bulk_operation',
      'cancel_findings_bulk_operation',
      'get_findings_discovery',
      'purge_source_findings',
      'purge_source_assets',
      'find_similar_findings',
      'find_boilerplate_clusters',
      'explain_finding',
    ],
    operations: [
      'Search and filter findings by status, severity, type, and text',
      'Resolve or reopen findings',
      'Summarize discovery totals for MCP clients',
      'Find semantic neighbours, boilerplate clusters, and ranking explanations',
    ],
  },
  {
    id: 'data',
    title: 'Data',
    description:
      'Query the tables you may read with SQL, and ask the metrics of Data Products.',
    toolNames: ['list_queryable_tables', 'query_data', 'query_metrics'],
    operations: [
      'Ask for a metric, grouped and filtered, without writing SQL',
      'List the tables you can query, with what is masked or filtered for you',
      'Run one SELECT and read up to 500 rows',
    ],
  },
  {
    id: 'data_products',
    title: 'Data Products',
    description:
      'Discover, inspect, preview, create, extend, request access to, and export Bitol ODPS v1.1.0 documents for governed Data Products.',
    toolNames: [
      ...DATA_PRODUCT_MCP_TOOL_NAMES,
      'list_metrics',
      'propose_metrics',
    ],
    operations: [
      'Find metrics by meaning, and propose new ones for a person to publish',
      'Browse and search Certified Data Products in the storefront (Search-Before-Create)',
      'Inspect Output Port schemas, strict-floor mask badges, Input Ports and health rollup',
      'Preview and publish live query or governed table Output Ports under products.<slug>.<port>',
      'Export Bitol ODPS v1.1.0 YAML manifests linked to Output Port ODCS contracts',
      'Decide, as a table owner or steward, whether a Data Product may use your table',
    ],
  },
  {
    id: 'assets',
    title: 'Assets',
    description:
      'Inspect assets, search asset inventory, and link findings back to content.',
    toolNames: [
      'search_assets',
      'get_asset',
      'list_source_assets',
      'list_asset_finding_summaries',
      'get_asset_governance',
      'get_asset_quality',
      'set_asset_owner',
      'update_asset_governance',
    ],
    operations: [
      'Search assets with nested finding filters',
      'Inspect a single asset',
      'Browse asset-level finding summaries',
      'Read and assign who governs an asset',
    ],
  },
  {
    id: 'inquiries',
    title: 'Watches',
    description:
      'Create and manage watches — standing finding queries that surface new matches over time.',
    toolNames: [
      'list_inquiries',
      'get_inquiry',
      'create_inquiry',
      'update_inquiry',
      'delete_inquiry',
      'list_inquiry_matches',
      'get_inquiry_timeline',
      'rematch_inquiry',
      'preview_inquiry_matchers',
      'get_inquiry_match_options',
    ],
    operations: [
      'Preview matcher configs before saving a question',
      'List findings currently matching a saved question',
      'See what the latest scan landed or retired for a question',
      'Recompute matches on demand',
    ],
  },
  {
    id: 'cases',
    title: 'Incidents',
    description:
      'Incidents: the sources, workflows and Data Products they affect, evidence and findings, linked questions (watches), clean-up and finding rules, hypotheses and discussion threads, and the timeline. Pair with Incident Board to arrange the canvas.',
    toolNames: [
      'search_cases',
      'get_case',
      'create_case',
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
      'list_case_hypothesis_rules',
      'add_case_hypothesis_rule',
      'update_case_hypothesis_rule',
      'remove_case_hypothesis_rule',
      'clear_case_escalations',
      'get_case_graph',
      'get_case_timeline',
      'list_case_threads',
      'create_case_thread',
      'add_case_thread_entry',
      'update_case_thread',
      'link_case_thread_support',
    ],
    operations: [
      'Attach evidence and findings to an incident',
      "Pull a saved question's current matches into an incident, link and unlink watches, and turn their auto-add on or off",
      'Let an incident clean itself up and keep kinds of finding out of it with filters — every change previewable first — and escalate the ones that need attention',
      "Hand a watch's answers to a hypothesis: they are linked as supporting, contradicting or neutral as they arrive, and land beside it on the board",
      'Track hypotheses and discussion threads: supporting/contradicting links, verdicts and confidence on record',
      'Resolve and reopen incidents, archiving or reactivating linked questions',
    ],
  },
  {
    id: 'case_board',
    title: 'Incident Board',
    description:
      'The canvas an incident is arranged on: read it as a labelled summary; add notes, frames, links and hypothesis stances; place new items, tidy the board up and group items into frames; trace what the evidence connects to beyond the board; and take snapshots. Pair with Incidents so a client can find incidents and change what they hold.',
    toolNames: [
      'get_case_board',
      'apply_case_board_ops',
      'place_case_board_items',
      'tidy_case_board',
      'frame_case_board_items',
      'trace_case_connections',
      'list_case_board_snapshots',
      'take_case_board_snapshot',
    ],
    operations: [
      'Read the board: every item labelled, its findings with their state, links, stances and platform relations',
      'Add notes, frames, comment pins, links between items or single findings, and hypothesis stances',
      'Arrange: place new items next to what they connect to, tidy the whole board up, group items into frames',
      'Trace connections upstream, downstream and alongside the evidence, and bring assets into the incident',
      'Snapshot the board, and read any snapshot back',
    ],
  },
  {
    id: 'access_requests',
    title: 'Access Requests',
    description:
      'Review, approve, and deny data access requests for governed tables and sources.',
    toolNames: [
      'list_access_requests',
      'get_access_request',
      'approve_access_request',
      'deny_access_request',
    ],
    operations: [
      'List pending or decided access requests you can act on or submitted',
      'Inspect a single access request with requester, group, role, and reason',
      'Approve a request (as asked or downgraded to masked Data reader) with an expiry',
      'Deny a request with a written explanation',
    ],
  },
  {
    id: 'notifications',
    title: 'My notifications',
    description:
      'What the person behind the token was told in the workspace, and what waits for them. Never anybody else’s.',
    toolNames: ['list_my_notifications', 'mark_notification_read'],
    operations: [
      'See what needs a decision, what is unread, and what matters most',
      'Follow each one to the page where to act',
      'Mark it read once it was dealt with',
    ],
  },
  {
    id: 'correlation',
    title: 'Correlation',
    description:
      'Tune and inspect deterministic asset correlation (evidence fingerprints and duplicate detection).',
    toolNames: [
      'get_correlation_config',
      'save_correlation_config',
      'add_correlation_exclusion',
      'remove_correlation_exclusion',
      'recompute_correlation',
      'get_value_occurrences',
    ],
    operations: [
      'Choose what counts as a duplicate, the thresholds and label weights',
      'Exclude noisy values, regexes, or labels from correlation',
      'Recompute a single asset synchronously or schedule a full background recompute',
      'Trace where a normalized finding value appears across assets',
    ],
  },
  {
    id: 'custom_source_code',
    title: 'Custom Source Code',
    description:
      'Author, run, and debug Python notebooks: the connector behind a CUSTOM source, and code detectors (CODE_DETECTOR) -- cells, packages, local folders, uploaded files, and executions.',
    toolNames: [
      'get_notebook',
      'add_notebook_cell',
      'update_notebook_cell',
      'delete_notebook_cell',
      'set_notebook_packages',
      'set_notebook_local_folders',
      'list_notebook_runtime_packages',
      'upload_notebook_file',
      'list_notebook_files',
      'delete_notebook_file',
      'run_notebook',
      'describe_notebook_cross_source',
      'list_source_augmentations',
      'retract_source_augmentations',
      'get_notebook_execution',
      'list_notebook_executions',
      'cancel_notebook_execution',
      'run_custom_detector_notebook',
      'list_custom_detector_files',
      'upload_custom_detector_file',
      'delete_custom_detector_file',
    ],
    operations: [
      'Author code detectors (CODE_DETECTOR): create/update needs this group, preview detect() on a real asset, manage the files the rule reads',
      'Read and edit notebook cells, packages, and local folders',
      'Upload input files and manage declared dependencies',
      'Run a single cell, a connection test, or the whole notebook, then poll for output and errors',
      'Query other sources from a notebook and tag/link their assets (augment_sources), inspect or retract what a source wrote',
    ],
  },
  {
    id: 'extractions',
    title: 'Extractions',
    description:
      'Inspect structured field extractions and how much of a run’s content was actually covered.',
    toolNames: [
      'get_finding_extraction',
      'search_extractions',
      'get_extraction_coverage',
      'list_extractor_schema',
    ],
    operations: [
      'Search structured extraction records and read one in full',
      'Check what fraction of a run’s assets were text-extracted',
      'List the fields an extractor schema declares',
    ],
  },
  {
    id: 'case_leads',
    title: 'Incident Leads',
    description:
      'AI-proposed next steps for an incident: generate, review, and track supporting events.',
    toolNames: [
      'list_case_leads',
      'propose_case_lead',
      'generate_case_leads',
      'review_case_lead',
      'list_case_events',
      'create_case_event',
      'delete_case_event',
    ],
    operations: [
      'Generate or propose candidate leads for an incident',
      'Accept, reject, or otherwise review a lead',
      'Track the events a lead is based on',
    ],
  },
  {
    id: 'glossary',
    title: 'Glossary',
    description:
      'The shared vocabulary of concepts and entities: list, look up and curate terms, schemes and relations; bind detector outputs to meaning; read the semantic links (Meaning) derived from findings; review proposals and see the semantic map.',
    toolNames: [...SEMANTIC_MCP_TOOL_NAMES],
    operations: [
      'List and look up concepts and entities, schemes and relations',
      'Read business objects, their properties and the tables that hold them; propose new ones',
      'Curate terms, schemes and relations; import and export CSV or SKOS',
      'Bind detector outputs and metadata fields to meaning; install packs',
      'Read what a finding, asset or concept means, and link by hand',
      'Work the review queue and see the semantic map',
    ],
  },
  {
    id: 'entities',
    title: 'Entities',
    description:
      'The named things findings refer to — people, organisations, accounts: search them, read where each is mentioned and with whom, create one from a finding, review candidate values and merge duplicates.',
    toolNames: [...ENTITY_MCP_TOOL_NAMES],
    operations: [
      'Search entities and read their names, identifiers and counters',
      'List where an entity is mentioned, and which entities appear with it',
      'Create an entity from a finding or a value; add identifiers',
      'Review candidate values and identifier conflicts; merge two entities',
    ],
  },
  {
    id: 'lineage',
    title: 'Lineage & connections',
    description:
      'Trace how data flows between assets, explore every kind of connection between them with its reason, and find assets alike by meaning.',
    toolNames: [
      'get_asset_lineage',
      'get_relation_types',
      'explore_connections',
      'find_similar_assets',
    ],
    operations: [
      "Walk an asset's upstream/downstream FLOW lineage",
      'List relation types in use and their FLOW/CONTAINMENT/IDENTITY/REFERENCE/USAGE class',
      'Explore what assets are connected to: lineage, links, duplicates, shared values, shared concepts, likeness',
      'Find assets that read like a given one',
    ],
  },
];

export const MCP_PROMPTS: McpPromptSummaryDto[] = [
  {
    name: 'brainstorm_custom_detector',
    title: 'Brainstorm Custom Detector',
    description:
      'Guide an MCP client to propose regex, classifier, or entity detector configs before training.',
  },
];

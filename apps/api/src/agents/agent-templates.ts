import type { AgentCategory, AgentScopeType } from '@prisma/client';
import type { Capability } from '../identity/capabilities';
import { AGENT_HARD_BLOCKED_TOOLS } from './agents.constants';

export interface AgentActionGroupDef {
  id: string;
  title: string;
  description: string;
  readCapability: Capability;
  writeCapability: Capability;
  readTools: readonly string[];
  writeTools: readonly string[];
}

export interface AgentTemplateDef {
  id: string;
  name: string;
  category: AgentCategory;
  summary: string;
  description: string;
  eventTypes: readonly string[];
  defaultScopeType: AgentScopeType;
  defaultToolGroups: readonly string[];
  instructions: string;
}

/**
 * Plain-language action areas shown in the Agent builder. Each area splits
 * cleanly into "Read" (look up context) and "Act" (make changes), so users
 * never have to wade through 190 raw MCP tool names.
 */
export const AGENT_ACTION_GROUPS: readonly AgentActionGroupDef[] = [
  {
    id: 'access_requests',
    title: 'Access requests',
    description:
      'Review requests for table or source access, approve with expiry, or deny with a reason.',
    readCapability: 'workspace.view',
    writeCapability: 'workspace.view',
    readTools: ['list_access_requests', 'get_access_request'],
    writeTools: ['approve_access_request', 'deny_access_request'],
  },
  {
    id: 'assets_governance',
    title: 'Assets & governance',
    description:
      'Inspect tables, columns, masking, ownership, quality checks, and update governance descriptions or status.',
    readCapability: 'asset.view',
    writeCapability: 'asset.view',
    readTools: [
      'search_assets',
      'get_asset',
      'list_source_assets',
      'list_asset_finding_summaries',
      'get_asset_governance',
      'get_asset_quality',
      'get_asset_lineage',
      'list_data_product_uses',
    ],
    writeTools: ['update_asset_governance'],
  },
  {
    id: 'sources_scans',
    title: 'Sources & scans',
    description:
      'Inspect sources, scan history, and error logs; fix configuration, test connections, and re-run scans.',
    readCapability: 'source.view',
    writeCapability: 'source.manage',
    readTools: [
      'search_sources',
      'get_source',
      'get_source_schema',
      'list_source_runs',
      'search_runs',
      'get_run',
      'get_run_logs',
      'validate_source_config',
    ],
    writeTools: [
      'update_source',
      'test_source_connection',
      'start_source_run',
      'stop_run',
    ],
  },
  {
    id: 'findings',
    title: 'Findings',
    description:
      'Inspect detected sensitive data and triage findings (resolve, mark false positive, adjust severity).',
    readCapability: 'finding.view',
    writeCapability: 'finding.triage',
    readTools: [
      'search_findings',
      'get_finding',
      'get_findings_discovery',
      'find_similar_findings',
      'find_boilerplate_clusters',
      'explain_finding',
    ],
    writeTools: ['update_finding', 'bulk_update_findings'],
  },
  {
    id: 'cases',
    title: 'Incidents',
    description:
      'Search existing incidents and open or update incidents with evidence, notes, and threads.',
    readCapability: 'case.view',
    writeCapability: 'case.edit',
    readTools: [
      'search_cases',
      'get_case',
      'get_case_timeline',
      'list_case_threads',
    ],
    writeTools: [
      'create_case',
      'update_case',
      'add_case_evidence',
      'attach_case_findings',
      'create_case_thread',
      'add_case_thread_entry',
    ],
  },
  {
    id: 'data_products',
    title: 'Data Products',
    description:
      'Search existing Certified Data Products before creating duplicates, trace downstream Data Products reading a table, or publish a live zero-copy Data Product Output Port.',
    readCapability: 'data_product.view',
    writeCapability: 'data_product.publish',
    readTools: [
      'list_data_products',
      'get_data_product',
      'list_data_product_uses',
      'preview_data_product_port',
      'export_data_product_odps',
    ],
    writeTools: ['create_data_product', 'add_data_product_output_port'],
  },
  {
    id: 'data_product_metrics',
    title: 'Metrics',
    description:
      'Look up and ask the metrics of Data Products, or propose metrics, keys and links for products you own or steward. Proposals wait in the draft: only a person publishes them.',
    readCapability: 'data_product.view',
    // Writing is checked per product: only its owner, stewards and team may.
    writeCapability: 'data_product.view',
    readTools: ['list_metrics', 'query_metrics', 'get_data_product'],
    writeTools: ['propose_metrics'],
  },
  {
    id: 'data_product_consents',
    title: 'Data Product consent',
    description:
      'See which Data Products ask to use the tables you own or steward, with their readers, columns and masks, and approve or reject them.',
    // Deciding is checked per table: only its owners and stewards may.
    readCapability: 'data_product.view',
    writeCapability: 'data_product.view',
    readTools: ['list_data_product_consent_requests', 'get_data_product'],
    writeTools: ['decide_data_product_consent'],
  },
  {
    id: 'data_query',
    title: 'Data queries',
    description:
      'List tables you are allowed to query and run read-only SQL checks (always masked and row-filtered for you).',
    readCapability: 'data.query',
    writeCapability: 'data.query',
    readTools: [
      'list_queryable_tables',
      'query_data',
      'list_metrics',
      'query_metrics',
    ],
    writeTools: [],
  },
  {
    id: 'detectors',
    title: 'Detectors',
    description:
      'Inspect custom detectors and test scenarios, or update and train custom detectors.',
    readCapability: 'detector.view',
    writeCapability: 'detector.manage',
    readTools: [
      'list_custom_detectors',
      'get_custom_detector',
      'get_custom_detector_training_history',
      'list_detector_test_scenarios',
    ],
    writeTools: [
      'update_custom_detector',
      'train_custom_detector',
      'run_detector_tests',
    ],
  },
  {
    id: 'glossary',
    title: 'Glossary & meaning',
    description:
      'Look up business terms, schemes, and semantic links on assets and findings.',
    readCapability: 'glossary.view',
    writeCapability: 'glossary.edit',
    readTools: [
      'list_glossary_terms',
      'get_glossary_term',
      'list_glossary_schemes',
      'get_business_objects',
    ],
    writeTools: ['propose_business_object'],
  },
];

export const AGENT_TEMPLATES: readonly AgentTemplateDef[] = [
  {
    id: 'access-request-reviewer',
    name: 'Access Request Reviewer',
    category: 'GOVERNANCE',
    summary:
      'Automatically checks new table/source access requests against your rules, approves safe ones, denies violations, or asks you to review edge cases.',
    description:
      'Reviews incoming data access requests on assets you govern, checking sensitivity, masking, duration, and justification.',
    eventTypes: ['access_request.created'],
    defaultScopeType: 'GOVERNED',
    defaultToolGroups: [
      'access_requests:read',
      'access_requests:write',
      'assets_governance:read',
      'findings:read',
    ],
    instructions: [
      'When a new access request arrives:',
      '1. Call get_access_request to inspect the requester, group, requested role (data-reader vs data-reader-unmasked), duration, and written reason.',
      '2. Call get_asset_governance (if the request targets an asset) and search_findings to understand what sensitive data is present and how columns are masked.',
      '3. Apply these rules:',
      '   - If the request asks for masked access (data-reader) for 90 days or less with a clear business reason and sensitive columns are properly masked, approve it with a short clear note.',
      '   - If the request asks for unmasked access (data-reader-unmasked) on data containing personal or secret findings without explicit legal/compliance justification, deny it or call flag_for_human_review so I can decide.',
      '   - If the reason is vague, unusually broad, or you are unsure, do NOT approve automatically — call flag_for_human_review with a concise summary and your recommendation.',
    ].join('\n'),
  },
  {
    id: 'data-product-consent-reviewer',
    name: 'Data Product Consent Reviewer',
    category: 'GOVERNANCE',
    summary:
      'Answers when a Data Product asks to use a table you own or steward: approves masked use with a clear purpose, and leaves anything else to you.',
    description:
      'Reviews Data Product requests to use the tables you govern (approve by exception): who will read the product, which of your columns it returns and how they are masked, and which rows its team reads.',
    eventTypes: ['data_product.consent_requested'],
    defaultScopeType: 'GOVERNED',
    defaultToolGroups: [
      'data_product_consents:read',
      'data_product_consents:write',
      'assets_governance:read',
    ],
    instructions: [
      'When a Data Product asks to use one of the tables you govern:',
      '1. Call list_data_product_consent_requests and pick the request named in the event (dataProductId and inputAssetId).',
      '2. Read its usage: purpose, owner, reader groups, the columns of your table it returns and their access (clear, mask, hide), and the rows its owning group reads.',
      '3. Apply these rules:',
      '   - Approve, with expiresAt 180 days ahead, when the purpose is clear and specific, every returned column that holds personal data is masked or hidden (access is not clear), and the owning group reads filtered rows or the table has no row filter.',
      '   - If a returned column holding personal data is in clear, the purpose is vague, or the request is about whole rows (columns is null), do NOT approve: call flag_for_human_review with a short summary and your recommendation.',
      '   - Never reject on your own: a no is for the owner to give, with a reason the team can act on.',
      '4. The server checks these rules again and refuses an approval that breaks them (AGENT_MAY_NOT_DECIDE): then call flag_for_human_review with its message.',
    ].join('\n'),
  },
  {
    id: 'failed-scan-fixer',
    name: 'Failed Scan Auto-Fixer',
    category: 'OPERATIONS',
    summary:
      'Diagnoses failed source scans, fixes safe configuration issues, tests the connection, and re-runs the scan — or flags infrastructure issues for you.',
    description:
      'Reacts when a scan fails, reads the error logs, repairs safe config problems, verifies connectivity, and triggers a recovery scan.',
    eventTypes: ['scan.failed'],
    defaultScopeType: 'WORKSPACE',
    defaultToolGroups: ['sources_scans:read', 'sources_scans:write'],
    instructions: [
      'When a source scan fails:',
      '1. Inspect the source and its latest failed run using get_source, list_source_runs, and get_run_logs.',
      '2. Identify the root cause from the logs and configuration.',
      '3. If it is a clear, safe configuration fix (such as an obvious port typo or invalid non-secret option), update the source with update_source, verify with test_source_connection, and only if the test succeeds start a recovery scan with start_source_run.',
      '4. If the failure is due to expired credentials, network firewall/DNS issues, or anything uncertain, do NOT guess — call flag_for_human_review with the exact error and what needs to be checked.',
    ].join('\n'),
  },
  {
    id: 'data-quality-watchdog',
    name: 'Data Quality Watchdog',
    category: 'GOVERNANCE',
    summary:
      'Investigates failing data quality checks on tables you govern and prepares a clear action summary so you can act quickly.',
    description:
      'Watches for failing quality rules on governed tables, gathers context from recent scans and findings, and alerts you with a concise brief.',
    eventTypes: ['governance.quality_failing', 'data_product.health_changed'],
    defaultScopeType: 'GOVERNED',
    defaultToolGroups: [
      'assets_governance:read',
      'data_products:read',
      'sources_scans:read',
      'findings:read',
    ],
    instructions: [
      'When a data quality check fails on a governed asset or a Data Product health status degrades:',
      '1. Call get_asset_governance, get_asset_quality, and get_asset_lineage to see which rule failed, its threshold, recent results, and upstream/downstream lineage.',
      '2. Call list_data_product_uses (scopeType: "asset") to find every downstream Data Product and Output Port reading this table, and check recent runs on the asset’s source (list_source_runs) and open findings (list_asset_finding_summaries).',
      '3. Call flag_for_human_review with a short plain-language summary of what broke, every affected downstream Data Product, and reversible next steps (never attempt to modify source databases).',
    ].join('\n'),
  },
  {
    id: 'data-product-proposal-triage',
    name: 'Data Product Proposal Triage',
    category: 'GOVERNANCE',
    summary:
      'Checks whether an existing Certified Data Product already covers a proposal, looks at the sensitive columns it would read, and prepares a brief for the team that claims it.',
    description:
      'Search-before-create triage for proposed Data Products: finds products to reuse, inspects what the inputs hold, and flags the result for review.',
    eventTypes: ['data_product.proposed'],
    defaultScopeType: 'WORKSPACE',
    defaultToolGroups: [
      'data_products:read',
      'assets_governance:read',
      'findings:read',
    ],
    instructions: [
      'When a Data Product is proposed:',
      '1. Call get_data_product to read its purpose, its draft Output Ports and SQL, its inputs, and which input owners still have to approve.',
      '2. Search before creating: call list_data_products (and get_data_product on close matches) to check if an existing Certified or Promoted Data Product already covers the same source tables and business need.',
      '3. If one does, call flag_for_human_review naming its Output Port sqlName (`products.<slug>.<port>`), how it covers the proposal, and whether the proposer can already read it or should request access.',
      '4. If none fits, inspect every input with get_asset_governance and list_asset_finding_summaries, then call flag_for_human_review with a concise minimization checklist: columns safe to publish, columns that stay masked, columns to leave out, owners whose approval is needed, and whether the data belongs in an Output Port of an existing Data Product.',
    ].join('\n'),
  },
  {
    id: 'metric-suggester',
    name: 'Metric Suggester',
    category: 'GOVERNANCE',
    summary:
      'Looks at a Data Product you own or steward that has no metrics yet, and puts a few useful ones into its draft for you to check and publish.',
    description:
      'Suggests metrics, keys and links for Data Products without any. Writes drafts only: nothing reaches readers until a person publishes it.',
    eventTypes: ['data_product.created', 'data_product.output_port_added'],
    defaultScopeType: 'GOVERNED',
    defaultToolGroups: ['data_product_metrics:write', 'data_query:read'],
    instructions: [
      'When a Data Product is created or gets a table:',
      '1. Call list_metrics with its dataProductId. If it has metrics already, published or in the draft, stop: the owner has started. If it shows no tables, stop too: nothing is published yet.',
      '2. Call get_data_product to read what the product is for and who reads it. If you do not know what a value means, look with query_data (an aggregate, never single rows).',
      '3. Propose three to six metrics people would ask for with propose_metrics, together with the keys and links they need. Start from suggestedKeys and suggestedLinks. Prefer simple calculations, and say in each description what counts and what does not. Correct what comes back as wrong, at most three times.',
      '4. Call flag_for_human_review with LOW urgency: name the metrics that wait in the draft and every assumption you made about what a column or a value means. Never say that they are published.',
    ].join('\n'),
  },
  {
    id: 'finding-spike-triage',
    name: 'Finding Spike Triage',
    category: 'SECURITY',
    summary:
      'Reviews sudden spikes of sensitive findings or first scans, separates noise from real exposure, and works on the incident or flags you for review.',
    description:
      'Investigates unusual finding surges, checks for boilerplate/false positives, and escalates genuine exposure.',
    eventTypes: ['findings.spike', 'source.first_scan'],
    defaultScopeType: 'WORKSPACE',
    defaultToolGroups: [
      'findings:read',
      'assets_governance:read',
      'cases:read',
      'cases:write',
    ],
    instructions: [
      'When a finding spike or first scan occurs:',
      '1. Call search_findings and get_findings_discovery for the affected source to see what types and severities appeared.',
      '2. Check find_boilerplate_clusters to distinguish repetitive template/test noise from genuine sensitive exposure.',
      '3. If genuine high-severity exposure is found (e.g. credentials, payment data, or unmasked customer PII), first look for the open incident about this source: call search_cases with affectedType "source", affectedId the source id and status OPEN and IN_PROGRESS, since a spike usually opened one already. Add what you found to it with attach_case_findings; only when there is none, call create_case with affected naming the source. Then call flag_for_human_review with HIGH urgency.',
      '4. If it looks like benign noise or test data, call flag_for_human_review with LOW urgency recommending a detector adjustment.',
    ].join('\n'),
  },
];

const GROUP_MAP = new Map(AGENT_ACTION_GROUPS.map((g) => [g.id, g]));

/**
 * Expand selected simple action groups (e.g. `access_requests:write`, `assets_governance:read`)
 * plus optional extra individual tool names into a deduplicated set of allowed MCP tool names,
 * always excluding hard-blocked destructive tools.
 */
export function resolveAllowedToolNames(
  toolGroups: readonly string[],
  extraToolNames: readonly string[] = [],
): Set<string> {
  const allowed = new Set<string>();
  for (const entry of toolGroups) {
    const [groupId, mode] = entry.split(':');
    const def = GROUP_MAP.get(groupId);
    if (!def) continue;
    // Write access always includes the group's read tools so the agent can inspect before acting.
    if (mode === 'read' || mode === 'write') {
      for (const tool of def.readTools) allowed.add(tool);
    }
    if (mode === 'write') {
      for (const tool of def.writeTools) allowed.add(tool);
    }
  }
  for (const tool of extraToolNames) {
    if (tool && !AGENT_HARD_BLOCKED_TOOLS.has(tool)) {
      allowed.add(tool);
    }
  }
  for (const blocked of AGENT_HARD_BLOCKED_TOOLS) {
    allowed.delete(blocked);
  }
  return allowed;
}

/** Validate toolGroup tokens (`<groupId>:read` or `<groupId>:write`). */
export function sanitizeToolGroups(toolGroups: readonly string[]): string[] {
  const valid = new Set<string>();
  for (const entry of toolGroups) {
    const [groupId, mode] = entry.split(':');
    const def = GROUP_MAP.get(groupId);
    if (!def) continue;
    if (mode === 'read') valid.add(`${groupId}:read`);
    if (mode === 'write' && def.writeTools.length > 0) {
      valid.add(`${groupId}:write`);
    }
  }
  return [...valid];
}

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
    title: 'Cases & investigations',
    description:
      'Search existing cases and open or update cases with evidence, notes, and threads.',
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
    id: 'data_requests',
    title: 'Data requests',
    description:
      'Inspect incoming requests for governed shared datasets and check the underlying tables.',
    readCapability: 'workspace.view',
    writeCapability: 'workspace.view',
    readTools: ['list_data_requests', 'get_data_request'],
    writeTools: [],
  },
  {
    id: 'data_query',
    title: 'Data queries',
    description:
      'List tables you are allowed to query and run read-only SQL checks (always masked and row-filtered for you).',
    readCapability: 'data.query',
    writeCapability: 'data.query',
    readTools: ['list_queryable_tables', 'query_data'],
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
    ],
    writeTools: [],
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
    eventTypes: ['governance.quality_failing'],
    defaultScopeType: 'GOVERNED',
    defaultToolGroups: [
      'assets_governance:read',
      'sources_scans:read',
      'findings:read',
    ],
    instructions: [
      'When a data quality check fails on a governed asset:',
      '1. Call get_asset_governance and get_asset_quality to see which rule failed, its threshold, and recent results.',
      '2. Check recent runs on the asset’s source (list_source_runs) and open findings (list_asset_finding_summaries) to see if a recent scan or schema change explains it.',
      '3. Call flag_for_human_review with a short plain-language summary of what broke, its likely impact on downstream consumers, and recommended next steps.',
    ].join('\n'),
  },
  {
    id: 'data-request-triage',
    name: 'Data Request Triage',
    category: 'GOVERNANCE',
    summary:
      'Audits sensitive findings and column masks on tables in a new shared-dataset request and prepares a GDPR/minimization review brief.',
    description:
      'Evaluates incoming Data Requests by checking every referenced table for personal or sensitive data and summarizing minimization advice.',
    eventTypes: ['data_request.submitted'],
    defaultScopeType: 'WORKSPACE',
    defaultToolGroups: [
      'data_requests:read',
      'assets_governance:read',
      'findings:read',
    ],
    instructions: [
      'When a new data request is submitted:',
      '1. Call get_data_request to see the requested tables, columns, purpose, and target audience group.',
      '2. For each referenced table, call get_asset_governance and list_asset_finding_summaries to check for personal, sensitive, or secret data and existing column masks.',
      '3. Call flag_for_human_review with a concise minimization checklist: which columns are safe, which should be masked or dropped before publishing the shared dataset, and whether any row filter is recommended.',
    ].join('\n'),
  },
  {
    id: 'finding-spike-triage',
    name: 'Finding Spike Triage',
    category: 'SECURITY',
    summary:
      'Reviews sudden spikes of sensitive findings or first scans, separates noise from real exposure, and opens a case or flags you for review.',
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
      '3. If genuine high-severity exposure is found (e.g. credentials, payment data, or unmasked customer PII), open or update an investigation case (create_case / attach_case_findings) and call flag_for_human_review with HIGH urgency.',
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

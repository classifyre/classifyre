import { MCP_CAPABILITY_GROUPS } from '../mcp-catalog';
import type { AccessAreaOptions } from './access.decorators';
import type { Capability } from './capabilities';

/**
 * The capability each MCP tool needs, the MCP twin of `@AccessArea` on REST
 * controllers. A tool's capability group gives the area; its `readOnlyHint`
 * picks `view` or `change`. Tools whose action is narrower than their group's
 * default are listed in {@link MCP_TOOL_CAPABILITY_OVERRIDES}.
 *
 * Capability groups (`mcp-catalog.ts`) stay what they were: what a token was
 * scoped to. Capabilities are what its owner may do. A tool is usable only
 * when both allow it.
 */
export const MCP_GROUP_ACCESS: Record<string, AccessAreaOptions> = {
  sources: { view: 'source.view', change: 'source.manage' },
  custom_detectors: { view: 'detector.view', change: 'detector.manage' },
  runs: { view: 'source.view', change: 'source.run' },
  findings: { view: 'finding.view', change: 'finding.triage' },
  assets: { view: 'asset.view', change: 'asset.tag' },
  inquiries: { view: 'inquiry.view', change: 'inquiry.edit' },
  cases: { view: 'case.view', change: 'case.edit' },
  case_board: { view: 'case.view', change: 'case.edit' },
  // AccessRequestsService enforces owner/steward/access.manage and no-self-approval live per request.
  access_requests: { view: 'workspace.view', change: 'workspace.view' },
  // Only ever the token owner's own (NotificationsService).
  notifications: { view: 'notification.view', change: 'notification.view' },
  correlation: { view: 'asset.view', change: 'correlation.manage' },
  // Notebook code is how a source is configured: reading it needs
  // source.manage, like the REST notebook routes.
  custom_source_code: { view: 'source.manage', change: 'code.author' },
  extractions: { view: 'finding.view', change: 'detector.manage' },
  case_leads: { view: 'case.view', change: 'lead.review' },
  glossary: { view: 'glossary.view', change: 'glossary.edit' },
  entities: { view: 'entity.view', change: 'entity.manage' },
  lineage: { view: 'asset.view', change: 'asset.tag' },
  // What a person reads is decided per table by the query catalog (grants,
  // ownership), like the REST routes, which also need only workspace.view.
  data: { view: 'workspace.view', change: 'workspace.view' },
  data_products: { view: 'data_product.view', change: 'data_product.publish' },
  // Only the owner, and only where they let agents in: WorkflowAgentService.
  workflows: { view: 'workflow.view', change: 'workflow.manage' },
};

export const MCP_TOOL_CAPABILITY_OVERRIDES: Record<string, Capability> = {
  start_source_run: 'source.run',
  test_source_connection: 'source.manage',
  purge_source_assets: 'source.purge',
  purge_source_findings: 'source.purge',
  train_custom_detector: 'detector.train',
  retire_out_of_scope_findings: 'finding.triage',
  close_case: 'case.manage',
  reopen_case: 'case.manage',
  clear_case_escalations: 'case.manage',
  decide_glossary_proposal: 'glossary.approve',
  approve_binding: 'glossary.approve',
  disable_binding: 'glossary.approve',
  // Like REST: an asset's owner and stewards may govern it without the
  // Curator role. GovernanceService.authorize decides per asset; the tool
  // only needs to see assets.
  set_asset_owner: 'asset.view',
  update_asset_governance: 'asset.view',
  // Anyone who sees the Data Products storefront may ask for access, or
  // propose one without a team; DataProductsService checks the publisher role
  // when an owning group is named.
  create_data_product: 'data_product.view',
  // Its owner and stewards may edit it without the publisher role;
  // DataProductsService decides per product.
  update_data_product: 'data_product.view',
  // Writes a draft of a product its caller may edit; never publishes.
  propose_metrics: 'data_product.view',
  request_data_product_access: 'data_product.view',
  // An owner or steward of the table answers, publisher or not (as over
  // REST); DataProductConsentsService checks who may decide per table.
  decide_data_product_consent: 'data_product.view',
};

const GROUP_OF_TOOL = new Map<string, string>(
  MCP_CAPABILITY_GROUPS.flatMap((group) =>
    group.toolNames.map((tool) => [tool, group.id] as const),
  ),
);

/**
 * The capability a tool needs, or null when it has no group or no explicit
 * `readOnlyHint` (a spec forbids both, and the server disables such tools).
 */
export function mcpToolCapability(
  toolName: string,
  readOnlyHint: boolean | undefined,
): Capability | null {
  const override = MCP_TOOL_CAPABILITY_OVERRIDES[toolName];
  if (override) return override;
  const group = GROUP_OF_TOOL.get(toolName);
  const area = group ? MCP_GROUP_ACCESS[group] : undefined;
  if (!area || readOnlyHint === undefined) return null;
  return readOnlyHint ? area.view : area.change;
}

/**
 * Groups whose reads are recorded too, not only their changes: a workflow's
 * owner sees every call an agent made (docs/prd/WF-workflows.md §6b, rule 5).
 */
const RECORDED_READS = new Set(['workflows']);

/** Whether a call of this tool goes into the workspace's activity log. */
export function isMcpToolRecorded(
  toolName: string,
  capability: Capability,
): boolean {
  return (
    !capability.endsWith('.view') ||
    RECORDED_READS.has(GROUP_OF_TOOL.get(toolName) ?? '')
  );
}

/**
 * The REST entity a tool group's changes belong to (see `routeEntity` in
 * `audit.interceptor.ts`), and the argument names that carry its id, so a
 * case's history shows its MCP changes next to its REST ones.
 */
const MCP_GROUP_ENTITY: Record<string, { type: string; idKeys: string[] }> = {
  sources: { type: 'sources', idKeys: ['sourceId', 'source_id', 'id'] },
  custom_source_code: { type: 'sources', idKeys: ['sourceId', 'source_id'] },
  runs: { type: 'runners', idKeys: ['runnerId', 'runner_id', 'id'] },
  custom_detectors: {
    type: 'custom-detectors',
    idKeys: ['customDetectorId', 'detectorId', 'detector_id', 'id'],
  },
  findings: { type: 'findings', idKeys: ['findingId', 'finding_id', 'id'] },
  extractions: { type: 'findings', idKeys: ['findingId', 'finding_id'] },
  assets: { type: 'assets', idKeys: ['assetId', 'asset_id', 'id'] },
  lineage: { type: 'graph', idKeys: ['assetId', 'asset_id', 'id'] },
  inquiries: { type: 'inquiries', idKeys: ['inquiryId', 'inquiry_id', 'id'] },
  cases: { type: 'cases', idKeys: ['caseId', 'case_id', 'id'] },
  case_board: { type: 'cases', idKeys: ['caseId', 'case_id', 'id'] },
  case_leads: { type: 'cases', idKeys: ['caseId', 'case_id'] },
  glossary: { type: 'glossary', idKeys: ['termId', 'idOrKey', 'id'] },
  entities: { type: 'entities', idKeys: ['entityId', 'idOrKey', 'id'] },
  correlation: { type: 'correlation', idKeys: ['assetId', 'id'] },
  access_requests: { type: 'data-access-request', idKeys: ['id', 'requestId'] },
  notifications: { type: 'notifications', idKeys: ['notificationId'] },
  workflows: { type: 'workflows', idKeys: ['workflowId'] },
  data_products: {
    type: 'data-products',
    idKeys: ['dataProductId', 'productId', 'id'],
  },
};

export function mcpToolEntity(
  toolName: string,
  args: unknown,
): { entityType: string | null; entityId: string | null } {
  const group = GROUP_OF_TOOL.get(toolName);
  const entity = group ? MCP_GROUP_ENTITY[group] : undefined;
  if (!entity) return { entityType: null, entityId: null };
  const record =
    args && typeof args === 'object' ? (args as Record<string, unknown>) : {};
  const key = entity.idKeys.find((name) => typeof record[name] === 'string');
  return {
    entityType: entity.type,
    entityId: key ? (record[key] as string) : null,
  };
}

/**
 * The one catalogue of things the API allows (docs/prd/IAM-access-management.md
 * §6). Every REST route and every MCP tool resolves to exactly one capability;
 * roles (`roles.ts`) are bundles of them. Capabilities only add up: there are
 * no deny rules and no conditions.
 *
 * Adding a feature: add its capability here, put it in the built-in roles
 * (at least `workspace-admin`, which a spec checks), then declare it on the
 * routes (`@Requires` / `@AccessArea`) and MCP tools (`mcp-tool-capabilities.ts`).
 */
/** `public`: held only by visitors of the public tenant, never granted. */
export type CapabilityScope = 'workspace' | 'tenant' | 'platform' | 'public';

export interface CapabilityDefinition {
  id: string;
  scope: CapabilityScope;
  description: string;
}

export const CAPABILITIES = [
  // Workspace
  {
    id: 'workspace.view',
    scope: 'workspace',
    description: 'Open the workspace.',
  },
  {
    id: 'settings.view',
    scope: 'workspace',
    description:
      'See the workspace settings: language and time, workers, cleanup, MCP, SQL and scan limits. Never held by visitors of a public workspace.',
  },
  {
    id: 'activity.view',
    scope: 'workspace',
    description:
      'Read who changed and read what in the workspace (Activity, History). Never held by visitors of a public workspace.',
  },
  {
    id: 'workspace.settings',
    scope: 'workspace',
    description:
      'Change workspace settings, embeddings, maintenance and background queues.',
  },
  {
    id: 'workspace.pause',
    scope: 'workspace',
    description: 'Pause and resume the workspace.',
  },
  {
    id: 'workspace.publish',
    scope: 'workspace',
    description:
      'Make the workspace public (read-only for everyone of the tenant, and for visitors of the first tenant) or private again.',
  },
  {
    id: 'workspace.delete',
    scope: 'workspace',
    description: 'Delete the workspace.',
  },
  {
    id: 'notification.view',
    scope: 'workspace',
    description:
      'Get your own notifications of the workspace, in the app and by email, and choose which ones.',
  },
  // Access
  {
    id: 'access.view',
    scope: 'workspace',
    description: 'See who has access to the workspace.',
  },
  {
    id: 'access.manage',
    scope: 'workspace',
    description: 'Give and remove access to the workspace.',
  },
  // Sources and scans
  {
    id: 'source.view',
    scope: 'workspace',
    description:
      'Read sources and their scans. Their configuration and notebook code need source.manage.',
  },
  {
    id: 'source.manage',
    scope: 'workspace',
    description: 'Create, change and delete sources.',
  },
  {
    id: 'source.run',
    scope: 'workspace',
    description: 'Start, stop and re-run scans.',
  },
  {
    id: 'source.purge',
    scope: 'workspace',
    description: 'Remove the assets or findings a source produced.',
  },
  // Findings and assets
  {
    id: 'finding.view',
    scope: 'workspace',
    description: 'Read findings, extractions and their evidence.',
  },
  {
    // Without it a finding shows its type, place and severity, and its value
    // only on tables the person reads in clear (DQ §5.8a): the value is the
    // data a column mask protects.
    id: 'finding.content',
    scope: 'workspace',
    description:
      'Read what a finding found: the matched value and the text around it, on every table.',
  },
  {
    id: 'finding.triage',
    scope: 'workspace',
    description: 'Change finding status and priority, alone or in bulk.',
  },
  {
    id: 'asset.view',
    scope: 'workspace',
    description: 'Read assets, lineage, connections and duplicates.',
  },
  {
    id: 'asset.tag',
    scope: 'workspace',
    description: 'Tag assets, add or remove connections, save explore views.',
  },
  {
    // Also held on one asset or source by its owner and stewards, without a
    // role (docs/prd/GOV-governed-data-assets.md §5.2).
    id: 'asset.govern',
    scope: 'workspace',
    description:
      'Govern assets: owners, stewards, custodians, descriptions and lifecycle.',
  },
  // Detectors
  {
    id: 'detector.view',
    scope: 'workspace',
    description: 'Read detectors, their tests and training history.',
  },
  {
    id: 'detector.manage',
    scope: 'workspace',
    description: 'Create, change and delete detectors and their tests.',
  },
  {
    id: 'detector.train',
    scope: 'workspace',
    description: 'Train detectors and give them feedback.',
  },
  // Code
  {
    id: 'code.author',
    scope: 'workspace',
    description:
      'Write and run code: custom source notebooks, code detectors and workflows.',
  },
  // Workflows (docs/prd/WF-workflows.md)
  {
    id: 'workflow.view',
    scope: 'workspace',
    description:
      'See workflows, their code, and their runs. Not the rows they produce.',
  },
  {
    // Running one also needs `code.author`, `data.export` and query access to
    // its inputs, checked on every run. Only the owner edits, runs or deletes
    // a workflow; taking it over makes someone else the owner.
    id: 'workflow.manage',
    scope: 'workspace',
    description:
      'Create workflows, change, run and delete your own, and take over somebody else’s.',
  },
  // Incidents (`case` in the code) and watches
  {
    id: 'case.view',
    scope: 'workspace',
    description:
      'Read incidents, what they affect, their boards, threads and timelines.',
  },
  {
    id: 'case.edit',
    scope: 'workspace',
    description: 'Open incidents and work on them.',
  },
  {
    id: 'case.manage',
    scope: 'workspace',
    description: 'Resolve, reopen, clean up and delete incidents.',
  },
  {
    id: 'inquiry.view',
    scope: 'workspace',
    description: 'Read watches and their matches.',
  },
  {
    id: 'inquiry.edit',
    scope: 'workspace',
    description: 'Create, change and delete watches.',
  },
  {
    id: 'lead.review',
    scope: 'workspace',
    description: 'Propose, accept and dismiss incident leads.',
  },
  // Meaning
  {
    id: 'glossary.view',
    scope: 'workspace',
    description: 'Read the glossary, bindings and semantic links.',
  },
  {
    id: 'glossary.edit',
    scope: 'workspace',
    description: 'Write glossary terms, schemes, relations and bindings.',
  },
  {
    id: 'glossary.approve',
    scope: 'workspace',
    description: 'Approve glossary terms, bindings and suggestions.',
  },
  {
    id: 'entity.view',
    scope: 'workspace',
    description: 'Read entities and their values.',
  },
  {
    id: 'entity.manage',
    scope: 'workspace',
    description: 'Create, merge and change entities.',
  },
  {
    id: 'correlation.manage',
    scope: 'workspace',
    description: 'Change how duplicates are found and check for them again.',
  },
  // Agents
  {
    id: 'agent.view',
    scope: 'workspace',
    description:
      'See automated agents, what they watch, their usage, and AI providers.',
  },
  {
    id: 'agent.automate',
    scope: 'workspace',
    description:
      'Create, edit, test, and run your own automated agents that act on your behalf.',
  },
  {
    id: 'agent.configure',
    scope: 'workspace',
    description:
      'Manage AI providers and pause or delete any automated agent in the workspace.',
  },
  {
    id: 'agent.use',
    scope: 'workspace',
    description: 'Use AI inside the app: the canvas chat and AI suggestions.',
  },
  // Data out
  {
    id: 'data.export',
    scope: 'workspace',
    description: 'Export data out of the workspace (query results, CSV).',
  },
  {
    // The rows themselves, not what was found in them. Given on a whole
    // workspace by a role, or on one source or table by a data-reader grant
    // (docs/prd/DQ-data-query.md §4).
    id: 'data.query',
    scope: 'workspace',
    description:
      'Query the rows of tables with SQL: every table here, or only the sources and tables a grant names.',
  },
  {
    // Masked and hidden columns in clear (docs/prd/DQ-data-query.md §5.8).
    // Like data.query, given on a workspace by a role or on one source or
    // table by a grant; owners and stewards read what they govern in clear.
    id: 'data.unmask',
    scope: 'workspace',
    description:
      'Read the columns governance masks or hides (personal, sensitive, secret) in clear.',
  },
  {
    // A channel for data.query, never more (docs/prd/DQ-data-query.md §5.7):
    // a BI tool or driver reads, over PostgreSQL, what its person may query.
    id: 'data.connect',
    scope: 'workspace',
    description:
      'Create your own SQL connections for BI tools and drivers (PostgreSQL protocol).',
  },
  {
    // Governed Data Products (RFC-DP-001): discoverable packages exposing
    // 1..N Output Ports under products.<slug>.<port_name>.
    id: 'data_product.view',
    scope: 'workspace',
    description:
      'Discover and inspect Data Products in the storefront (metadata, Output Port schemas, quality health and sample queries — never rows).',
  },
  {
    // Owners and stewards of every Input Port table may also publish a Data
    // Product reading only their own tables without this capability.
    id: 'data_product.publish',
    scope: 'workspace',
    description:
      'Create Data Products, add or edit Output Ports, and publish versions over tables you can read.',
  },
  {
    id: 'data_product.manage',
    scope: 'workspace',
    description:
      'Approve or decline Data Product access requests, manage audience grants, toggle SQL connection exposure, and deprecate or retire Data Products.',
  },
  {
    id: 'data_product.certify',
    scope: 'workspace',
    description:
      'Certify a Data Product once it passes the automated Certification Gate.',
  },
  {
    id: 'data.connection.manage',
    scope: 'workspace',
    description:
      'See, give and revoke the SQL connections of everyone in the workspace.',
  },
  // Webhooks (docs/prd/G3): endpoints are the tenant's, each covering the
  // workspaces chosen for it. Who may point one at a workspace is decided
  // here, per workspace.
  {
    // Not part of the Viewer bundle (roles.ts): where a workspace's events go
    // is an admin's business, not every reader's.
    id: 'webhook.view',
    scope: 'workspace',
    description:
      "See the webhooks that send this workspace's events, and their delivery log. Never their signing secrets.",
  },
  {
    id: 'webhook.manage',
    scope: 'workspace',
    description:
      "Send this workspace's events to a webhook: create, change, pause and delete webhooks covering it, reveal and rotate their secrets, resend deliveries. Only events you can see yourself.",
  },
  // Tenant
  {
    id: 'tenant.workspace.create',
    scope: 'tenant',
    description: 'Create workspaces for a group you belong to.',
  },
  {
    id: 'tenant.access.manage',
    scope: 'tenant',
    description: 'Manage grants across the tenant.',
  },
  {
    id: 'tenant.categories.manage',
    scope: 'tenant',
    description: 'Manage workspace categories.',
  },
  {
    id: 'tenant.audit.view',
    scope: 'tenant',
    description: 'Read the tenant audit trail.',
  },
  {
    id: 'tenant.webhooks.manage',
    scope: 'tenant',
    description:
      'Manage every webhook of the tenant, including webhooks for all workspaces (those made later too).',
  },
  // Platform
  {
    id: 'platform.tenants.manage',
    scope: 'platform',
    description: 'Create and change tenants.',
  },
] as const satisfies readonly CapabilityDefinition[];

export type Capability = (typeof CAPABILITIES)[number]['id'];

export const CAPABILITY_IDS: readonly Capability[] = CAPABILITIES.map(
  (capability) => capability.id,
);

export const WORKSPACE_CAPABILITIES: readonly Capability[] =
  CAPABILITIES.filter((capability) => capability.scope === 'workspace').map(
    (capability) => capability.id,
  );

export function isCapability(value: string): value is Capability {
  return (CAPABILITY_IDS as readonly string[]).includes(value);
}

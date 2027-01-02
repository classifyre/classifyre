import {
  CAPABILITY_IDS,
  WORKSPACE_CAPABILITIES,
  type Capability,
  type CapabilityScope,
} from './capabilities';

/**
 * Built-in roles (docs/prd/IAM-access-management.md §6.2). A role is a fixed
 * bundle of capabilities and never names a team; a grant joins a group to a
 * role on a scope. Roles sit side by side rather than inheriting from each
 * other, so each list below is the whole role.
 */
export interface RoleDefinition {
  key: string;
  title: string;
  /** Where the role can be granted. `workspace` roles can also be granted on a group's workspaces. */
  scope: CapabilityScope;
  capabilities: readonly Capability[];
}

/**
 * Reads every reading role gets. Not `webhook.view`: where a workspace's
 * events are sent (endpoint URLs, delivery logs) is for its admins and
 * auditors, not for everyone who can open it.
 */
const VIEWS: readonly Capability[] = WORKSPACE_CAPABILITIES.filter(
  (id) => id.endsWith('.view') && id !== 'webhook.view',
);

/**
 * Views a visitor of a public workspace never gets (docs/prd/IAM §13 step
 * 8h): who has access, notifications, the settings, and the activity — what
 * people did is not the public's to read.
 */
const NOT_FOR_VISITORS: ReadonlySet<Capability> = new Set<Capability>([
  'access.view',
  'notification.view',
  'settings.view',
  'activity.view',
  // Workflows carry their code.
  'workflow.view',
]);

// Writing code that runs, and reading columns governance masks, are trust
// decisions of their own: given by a role made for them, never with admin.
const WORKSPACE_ADMIN: readonly Capability[] = WORKSPACE_CAPABILITIES.filter(
  (id) => id !== 'code.author' && id !== 'data.unmask',
);

/**
 * Roles that open table rows, and so the ones given on a single source or
 * table (docs/prd/DQ-data-query.md §4) and shown on a Data tab's access.
 */
export const DATA_ROLE_KEYS: readonly string[] = [
  'data-reader',
  'data-reader-unmasked',
];

export const BUILT_IN_ROLES = [
  {
    key: 'viewer',
    title: 'Viewer',
    scope: 'workspace',
    capabilities: [...VIEWS],
  },
  {
    key: 'investigator',
    title: 'Investigator',
    scope: 'workspace',
    capabilities: [
      ...VIEWS,
      // Triage needs the value.
      'finding.content',
      'agent.use',
      'finding.triage',
      'asset.tag',
      'case.edit',
      'inquiry.edit',
      'lead.review',
    ],
  },
  {
    key: 'curator',
    title: 'Curator',
    scope: 'workspace',
    capabilities: [
      ...VIEWS,
      // Entities and duplicate settings are decided on values.
      'finding.content',
      'agent.use',
      'glossary.edit',
      'glossary.approve',
      'entity.manage',
      'correlation.manage',
      // Tags are facts about assets, and curators look after assets.
      'asset.tag',
      'asset.govern',
    ],
  },
  {
    // Deliberately without case and inquiry access (use case U3).
    key: 'source-manager',
    title: 'Source manager',
    scope: 'workspace',
    capabilities: [
      'workspace.view',
      'notification.view',
      'source.view',
      'source.manage',
      'source.run',
      'source.purge',
      'detector.view',
      'detector.manage',
      'detector.train',
      'finding.view',
      // Tuning a detector means seeing what it matched.
      'finding.content',
      'asset.view',
      'data_product.view',
    ],
  },
  {
    key: 'workspace-admin',
    title: 'Workspace admin',
    scope: 'workspace',
    capabilities: WORKSPACE_ADMIN,
  },
  {
    // Opens a workspace for the Data Products storefront and what Data reader
    // grants give — nothing else: no findings (their matched content is every
    // value the scans found), no raw assets, sources, cases or activity.
    key: 'data-consumer',
    title: 'Data consumer',
    scope: 'workspace',
    capabilities: ['workspace.view', 'data_product.view', 'notification.view'],
  },
  {
    // Add-on to Viewer (or any role with workspace.view): reading table rows
    // with SQL. Granted on a workspace, a group's workspaces, or one source or
    // table (docs/prd/DQ-data-query.md §4).
    key: 'data-reader',
    title: 'Data reader',
    scope: 'workspace',
    capabilities: ['data.query', 'data.connect', 'notification.view'],
  },
  {
    // Data reader who also reads the columns governance masks or hides
    // (docs/prd/DQ-data-query.md §5.8), on the same scopes.
    key: 'data-reader-unmasked',
    title: 'Data reader, unmasked',
    scope: 'workspace',
    capabilities: [
      'data.query',
      'data.connect',
      'data.unmask',
      'notification.view',
    ],
  },
  {
    // Add-on to Data reader (or a role that queries): publishing and
    // maintaining governed Data Products (RFC-DP-001).
    key: 'data-product-publisher',
    title: 'Data product publisher',
    scope: 'workspace',
    capabilities: [
      'data_product.view',
      'data_product.publish',
      'notification.view',
    ],
  },
  {
    // Add-on: combined with another role, never granted alone in practice.
    key: 'code-author',
    title: 'Code author',
    scope: 'workspace',
    capabilities: [
      'code.author',
      'workflow.view',
      'workflow.manage',
      'notification.view',
    ],
  },
  {
    // Add-on: allows creating and running personal automated agents that act
    // on the user's behalf (controls LLM token spend without giving admin).
    key: 'agent-author',
    title: 'Agent author',
    scope: 'workspace',
    capabilities: [
      'agent.automate',
      'agent.view',
      'settings.view',
      'notification.view',
    ],
  },
  {
    // Access group, not a business unit: its members create workspaces for
    // the group and get Workspace admin on each one (U5). Tenant scope only,
    // so it can never be granted on a single workspace.
    key: 'workspace-manager',
    title: 'Workspace manager',
    scope: 'tenant',
    capabilities: ['tenant.workspace.create', ...WORKSPACE_ADMIN],
  },
  {
    key: 'auditor',
    title: 'Auditor',
    scope: 'tenant',
    capabilities: [
      'tenant.audit.view',
      'access.view',
      'webhook.view',
      'workspace.view',
      'activity.view',
      'notification.view',
    ],
  },
  {
    key: 'tenant-admin',
    title: 'Tenant admin',
    scope: 'tenant',
    capabilities: CAPABILITY_IDS.filter((id) => !id.startsWith('platform.')),
  },
  {
    key: 'platform-operator',
    title: 'Platform operator',
    scope: 'platform',
    capabilities: ['platform.tenants.manage'],
  },
  {
    // People who have not signed in (docs/prd/IAM §13 step 8h): they read the
    // public workspaces of the first tenant. Not who has access, not the
    // settings, not the activity, no notifications (they are for
    // people with an account), no MCP tokens, no SQL; never granted.
    key: 'visitor',
    title: 'Visitor',
    scope: 'public',
    // Finding values too: publishing a workspace is the decision to show
    // what it found (a public showcase), made by someone holding
    // workspace.publish.
    capabilities: [
      ...VIEWS.filter((id) => !NOT_FOR_VISITORS.has(id)),
      'finding.content',
    ],
  },
] as const satisfies readonly RoleDefinition[];

export type RoleKey = (typeof BUILT_IN_ROLES)[number]['key'];

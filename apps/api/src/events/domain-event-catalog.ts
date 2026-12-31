import type { Capability } from '../identity/capabilities';

/**
 * Every kind of domain event (docs/prd/G3 F1), the one list that drives
 * recording, who may subscribe to what, the webhook event-types API, the docs
 * (apps/documentation/src/_generated/webhook-events.json) and test sends.
 *
 * Names are `resource.action`. Events are aggregate-level: one per change, per
 * run, per query, never one per finding. Their `data` is thin (ids, names,
 * counts, what changed where the values are not secret), never a matched
 * value: a webhook receiver is outside the workspace.
 *
 * Adding one: add it here with an example, record it (the audit bridge in
 * {@link AUDIT_EVENT_RULES}, the notification bridge in
 * {@link NOTIFICATION_EVENT_TYPES}, or a direct `DomainEventsService.record`),
 * and regenerate the docs (`bun run openapi:generate` in apps/api).
 */

export const DOMAIN_EVENT_CATEGORIES = [
  {
    id: 'sources',
    title: 'Sources',
    description: 'Sources added, changed, deleted or cleared.',
  },
  {
    id: 'scans',
    title: 'Scans',
    description: 'Scans started, finished, failed, recovered or stopped.',
  },
  {
    id: 'findings',
    title: 'Findings',
    description: 'Unusual finding volumes and triage changes.',
  },
  {
    id: 'detectors',
    title: 'Detectors',
    description: 'Custom detectors added, changed, deleted or trained.',
  },
  {
    id: 'cases',
    title: 'Incidents',
    description: 'Incidents opened, changed, resolved, reopened or escalated.',
  },
  {
    id: 'inquiries',
    title: 'Watches',
    description: 'Watches changed, and new matches they found.',
  },
  {
    id: 'agents',
    title: 'Agents',
    description:
      'Automated agents requesting human review, finishing, or failing.',
  },
  {
    id: 'governance',
    title: 'Governance',
    description:
      'Owners and stewards named, status changes, failing checks and workflows.',
  },
  {
    id: 'requests',
    title: 'Requests',
    description: 'Access requests as they progress.',
  },
  {
    id: 'access',
    title: 'Access',
    description: 'Grants, SQL connections and Data Products.',
  },
  {
    id: 'reads',
    title: 'Data reads',
    description:
      'Every governed read of table rows: SQL, exports, the gateway and MCP.',
  },
  {
    id: 'workspace',
    title: 'Workspace',
    description: 'Workspace settings changed.',
  },
] as const;

export type DomainEventCategory =
  (typeof DOMAIN_EVENT_CATEGORIES)[number]['id'];

export interface DomainEventDefinition {
  type: string;
  category: DomainEventCategory;
  /**
   * What a person must be able to see in a workspace to send this event from
   * it: a webhook never carries what its creator could not read.
   */
  viewCapability: Capability;
  description: string;
  /** What `subject.type` is for this event. */
  subjectType: string;
  /** An example `data`, for the docs and for "Send test event". */
  example: Record<string, unknown>;
}

/** `data` of events recorded from the audit trail. */
const CHANGE_EXAMPLE = {
  operation: 'PUT /sources/:id',
  fields: ['config', 'schedule'],
  changes: [],
};

export const DOMAIN_EVENTS = [
  // ── Sources ────────────────────────────────────────────────────────────
  {
    type: 'source.created',
    category: 'sources',
    viewCapability: 'source.view',
    subjectType: 'source',
    description: 'A source was added.',
    example: { operation: 'POST /sources', fields: ['name', 'type'] },
  },
  {
    type: 'source.updated',
    category: 'sources',
    viewCapability: 'source.view',
    subjectType: 'source',
    description: 'A source was changed: its configuration, schedule or status.',
    example: CHANGE_EXAMPLE,
  },
  {
    type: 'source.deleted',
    category: 'sources',
    viewCapability: 'source.view',
    subjectType: 'source',
    description: 'A source was deleted.',
    example: { operation: 'DELETE /sources/:id', fields: [] },
  },
  {
    type: 'source.purged',
    category: 'sources',
    viewCapability: 'source.view',
    subjectType: 'source',
    description: 'The assets or findings of a source were removed.',
    example: { operation: 'DELETE /sources/:id/findings', fields: [] },
  },
  // ── Scans ──────────────────────────────────────────────────────────────
  {
    type: 'scan.started',
    category: 'scans',
    viewCapability: 'source.view',
    subjectType: 'scan',
    description: 'A scan started: on its schedule, by hand, or by an agent.',
    example: {
      sourceId: '4b1d7c55-0a7e-4c3a-9a50-1f0c2b7e9d11',
      sourceName: 'Finance share',
      triggerType: 'SCHEDULED',
    },
  },
  {
    type: 'scan.completed',
    category: 'scans',
    viewCapability: 'source.view',
    subjectType: 'scan',
    description: 'A scan finished successfully.',
    example: {
      sourceId: '4b1d7c55-0a7e-4c3a-9a50-1f0c2b7e9d11',
      sourceName: 'Finance share',
      status: 'COMPLETED',
      durationMs: 184_220,
      assetsCreated: 12,
      assetsUpdated: 340,
      assetsDeleted: 2,
      totalFindings: 57,
    },
  },
  {
    type: 'scan.failed',
    category: 'scans',
    viewCapability: 'source.view',
    subjectType: 'scan',
    description: 'A scan failed.',
    example: {
      sourceId: '4b1d7c55-0a7e-4c3a-9a50-1f0c2b7e9d11',
      sourceName: 'Finance share',
      severity: 'HIGH',
      title: 'Scan failed: Finance share',
      message: 'Connection refused by the server.',
    },
  },
  {
    type: 'scan.recovered',
    category: 'scans',
    viewCapability: 'source.view',
    subjectType: 'scan',
    description: 'A source scanned successfully again after failing.',
    example: {
      sourceId: '4b1d7c55-0a7e-4c3a-9a50-1f0c2b7e9d11',
      sourceName: 'Finance share',
      severity: 'INFO',
      title: 'Scan recovered: Finance share',
    },
  },
  {
    type: 'scan.stopped',
    category: 'scans',
    viewCapability: 'source.view',
    subjectType: 'scan',
    description: 'Someone stopped a running scan.',
    example: { operation: 'PATCH /runners/:runnerId/stop', fields: [] },
  },
  {
    type: 'source.first_scan',
    category: 'scans',
    viewCapability: 'source.view',
    subjectType: 'source',
    description: 'A new source finished its first scan.',
    example: {
      sourceName: 'Finance share',
      severity: 'INFO',
      title: 'First scan finished: Finance share',
    },
  },
  // ── Findings ───────────────────────────────────────────────────────────
  {
    type: 'findings.spike',
    category: 'findings',
    viewCapability: 'finding.view',
    subjectType: 'source',
    description:
      'A scan found far more findings than the scans before it. Counts only, never values.',
    example: {
      sourceName: 'Finance share',
      severity: 'HIGH',
      title: 'Findings spike: Finance share',
      message: '412 new findings, usually about 20.',
    },
  },
  {
    type: 'findings.mass_resolved',
    category: 'findings',
    viewCapability: 'finding.view',
    subjectType: 'source',
    description: 'A scan resolved an unusually large number of findings.',
    example: {
      sourceName: 'Finance share',
      severity: 'MEDIUM',
      title: 'Many findings resolved: Finance share',
    },
  },
  {
    type: 'findings.triaged',
    category: 'findings',
    viewCapability: 'finding.view',
    subjectType: 'finding',
    description:
      'Findings changed status or priority, one or in bulk (one event per change, not per finding).',
    example: {
      operation: 'POST /findings/bulk-update',
      fields: ['status', 'filters'],
    },
  },
  // ── Detectors ──────────────────────────────────────────────────────────
  {
    type: 'detector.created',
    category: 'detectors',
    viewCapability: 'detector.view',
    subjectType: 'detector',
    description: 'A custom detector was added.',
    example: { operation: 'POST /custom-detectors', fields: ['name'] },
  },
  {
    type: 'detector.updated',
    category: 'detectors',
    viewCapability: 'detector.view',
    subjectType: 'detector',
    description: 'A custom detector was changed.',
    example: { operation: 'PATCH /custom-detectors/:id', fields: ['config'] },
  },
  {
    type: 'detector.deleted',
    category: 'detectors',
    viewCapability: 'detector.view',
    subjectType: 'detector',
    description: 'A custom detector was deleted.',
    example: { operation: 'DELETE /custom-detectors/:id', fields: [] },
  },
  {
    type: 'detector.trained',
    category: 'detectors',
    viewCapability: 'detector.view',
    subjectType: 'detector',
    description: 'Training of a custom detector was started.',
    example: { operation: 'POST /custom-detectors/:id/train', fields: [] },
  },
  // ── Incidents (`case` in the code) ──────────────────────────────────────────────────────────────
  {
    type: 'case.created',
    category: 'cases',
    viewCapability: 'case.view',
    subjectType: 'case',
    description: 'An incident was opened, by someone or by itself.',
    example: { operation: 'POST /cases', fields: ['title', 'priority'] },
  },
  {
    type: 'case.updated',
    category: 'cases',
    viewCapability: 'case.view',
    subjectType: 'case',
    description:
      'An incident was changed: title, priority, assignee or status.',
    example: { operation: 'PATCH /cases/:id', fields: ['priority'] },
  },
  {
    type: 'case.evidence_added',
    category: 'cases',
    viewCapability: 'case.view',
    subjectType: 'case',
    description: 'Evidence or findings were added to an incident.',
    example: { operation: 'POST /cases/:id/findings', fields: ['findingIds'] },
  },
  {
    type: 'case.closed',
    category: 'cases',
    viewCapability: 'case.view',
    subjectType: 'case',
    description: 'An incident was resolved, by someone or by itself.',
    example: { operation: 'POST /cases/:id/close', fields: ['resolution'] },
  },
  {
    type: 'case.reopened',
    category: 'cases',
    viewCapability: 'case.view',
    subjectType: 'case',
    description: 'A resolved incident was opened again.',
    example: { operation: 'reopen_case', fields: ['caseId'] },
  },
  {
    type: 'case.deleted',
    category: 'cases',
    viewCapability: 'case.view',
    subjectType: 'case',
    description: 'An incident was deleted.',
    example: { operation: 'DELETE /cases/:id', fields: [] },
  },
  {
    type: 'case.escalated',
    category: 'cases',
    viewCapability: 'case.view',
    subjectType: 'case',
    description: 'An incident was escalated by its escalation rules.',
    example: {
      severity: 'HIGH',
      title: 'Incident escalated: Vendor payments',
      message: '3 findings matched an escalation rule.',
    },
  },
  // ── Inquiries ──────────────────────────────────────────────────────────
  {
    type: 'inquiry.created',
    category: 'inquiries',
    viewCapability: 'inquiry.view',
    subjectType: 'inquiry',
    description: 'A watch was added.',
    example: { operation: 'POST /inquiries', fields: ['name', 'query'] },
  },
  {
    type: 'inquiry.updated',
    category: 'inquiries',
    viewCapability: 'inquiry.view',
    subjectType: 'inquiry',
    description: 'A watch was changed.',
    example: { operation: 'PATCH /inquiries/:id', fields: ['query'] },
  },
  {
    type: 'inquiry.deleted',
    category: 'inquiries',
    viewCapability: 'inquiry.view',
    subjectType: 'inquiry',
    description: 'A watch was deleted.',
    example: { operation: 'DELETE /inquiries/:id', fields: [] },
  },
  {
    type: 'inquiry.new_matches',
    category: 'inquiries',
    viewCapability: 'inquiry.view',
    subjectType: 'inquiry',
    description: 'A watch found new matches after a scan.',
    example: {
      severity: 'MEDIUM',
      title: 'New matches: Insolvency signals',
      message: '12 new matches.',
      newCount: 12,
    },
  },
  // ── Agents ─────────────────────────────────────────────────────────────
  {
    type: 'agent.review_requested',
    category: 'agents',
    viewCapability: 'agent.view',
    subjectType: 'agent',
    description:
      'An automated agent flagged something for its owner to review.',
    example: {
      agentId: '0d8e4a61-4b23-4d28-92d7-6f28a3f90c10',
      agentName: 'Access Request Reviewer',
      title: 'Unmasked access requested for commerce.customers',
      urgency: 'HIGH',
    },
  },
  {
    type: 'agent.run_completed',
    category: 'agents',
    viewCapability: 'agent.view',
    subjectType: 'agent',
    description: 'An automated agent finished reacting to an event.',
    example: {
      agentId: '0d8e4a61-4b23-4d28-92d7-6f28a3f90c10',
      agentName: 'Access Request Reviewer',
      eventType: 'access_request.created',
      status: 'COMPLETED',
      durationMs: 4_200,
    },
  },
  {
    type: 'agent.run_failed',
    category: 'agents',
    viewCapability: 'agent.view',
    subjectType: 'agent',
    description:
      'An automated agent failed while reacting to an event. Never its error.',
    example: {
      agentId: '0d8e4a61-4b23-4d28-92d7-6f28a3f90c10',
      agentName: 'Failed Scan Auto-Fixer',
      eventType: 'scan.failed',
      status: 'FAILED',
      durationMs: 4_200,
    },
  },
  // ── Governance ─────────────────────────────────────────────────────────
  {
    type: 'governance.role_assigned',
    category: 'governance',
    viewCapability: 'asset.view',
    subjectType: 'asset',
    description: 'Someone was named owner, steward or custodian of data.',
    example: {
      severity: 'INFO',
      title: 'You are now steward of finance.payments',
    },
  },
  {
    type: 'governance.status_changed',
    category: 'governance',
    viewCapability: 'asset.view',
    subjectType: 'asset',
    description: 'The lifecycle status of a table or source changed.',
    example: {
      severity: 'INFO',
      title: 'finance.payments is now Certified',
    },
  },
  {
    type: 'governance.quality_failing',
    category: 'governance',
    viewCapability: 'asset.view',
    subjectType: 'asset',
    description: 'A data quality rule started failing.',
    example: {
      severity: 'HIGH',
      title: 'Quality failing: finance.payments',
      message: 'Rule "iban not null" failed on 2.1% of rows.',
    },
  },
  {
    type: 'governance.rows_changed',
    category: 'governance',
    viewCapability: 'asset.view',
    subjectType: 'asset',
    description: 'The row policy of a table was changed.',
    example: {
      operation: 'governance.rows.update',
      fields: ['rows'],
    },
  },
  // ── Requests ───────────────────────────────────────────────────────────
  {
    type: 'access_request.created',
    category: 'requests',
    viewCapability: 'access.view',
    subjectType: 'access_request',
    description: 'Someone asked for access to a table or source.',
    example: {
      operation: 'data-access-requests.create',
      changes: [{ field: 'status', from: null, to: 'PENDING' }],
    },
  },
  {
    type: 'access_request.approved',
    category: 'requests',
    viewCapability: 'access.view',
    subjectType: 'access_request',
    description: 'An access request was approved and access given.',
    example: {
      operation: 'data-access-requests.approve',
      changes: [{ field: 'status', from: 'PENDING', to: 'APPROVED' }],
    },
  },
  {
    type: 'access_request.denied',
    category: 'requests',
    viewCapability: 'access.view',
    subjectType: 'access_request',
    description: 'An access request was denied.',
    example: {
      operation: 'data-access-requests.deny',
      changes: [{ field: 'status', from: 'PENDING', to: 'DENIED' }],
    },
  },
  {
    type: 'access_request.withdrawn',
    category: 'requests',
    viewCapability: 'access.view',
    subjectType: 'access_request',
    description: 'An access request was withdrawn by the requester.',
    example: {
      operation: 'data-access-requests.withdraw',
      changes: [{ field: 'status', from: 'PENDING', to: 'WITHDRAWN' }],
    },
  },
  // ── Access ─────────────────────────────────────────────────────────────
  {
    type: 'grant.added',
    category: 'access',
    viewCapability: 'access.view',
    subjectType: 'grant',
    description:
      'A group was given a role on the workspace, a source or a table.',
    example: {
      operation: 'POST /access/grants',
      fields: ['roleKey', 'subjectId'],
    },
  },
  {
    type: 'grant.removed',
    category: 'access',
    viewCapability: 'access.view',
    subjectType: 'grant',
    description: 'A grant was removed.',
    example: { operation: 'DELETE /access/grants/:id', fields: [] },
  },
  {
    type: 'connection.created',
    category: 'access',
    viewCapability: 'access.view',
    subjectType: 'data_connection',
    description: 'A SQL connection was made or issued to someone.',
    example: { operation: 'data-connections.create', fields: ['name'] },
  },
  {
    type: 'connection.revoked',
    category: 'access',
    viewCapability: 'access.view',
    subjectType: 'data_connection',
    description: 'A SQL connection was revoked or blocked.',
    example: { operation: 'data-connections.revoke', fields: [] },
  },
  {
    type: 'data_product.created',
    category: 'access',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description: 'A governed Data Product was created.',
    example: { operation: 'data-products.create', fields: ['name', 'domains'] },
  },
  {
    type: 'data_product.version_published',
    category: 'access',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description: 'A semantic version release was published for a Data Product.',
    example: { version: '1.1.0', changeSummary: 'Added customers Output Port' },
  },
  {
    type: 'data_product.metrics_published',
    category: 'access',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description:
      'Metrics of a Data Product were published. `main` is false while the version is served next to the main one.',
    example: {
      version: '1.2.0',
      main: true,
      metrics: [{ name: 'net_revenue', label: 'Net revenue' }],
    },
  },
  {
    type: 'data_product.certified',
    category: 'access',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description:
      'A Data Product passed the Certification Gate and was certified.',
    example: { slug: 'eu_commercial', version: '1.0.0' },
  },
  {
    type: 'data_product.retired',
    category: 'access',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description: 'A Data Product was retired and is no longer queryable.',
    example: { slug: 'eu_commercial' },
  },
  {
    type: 'data_product.output_port_added',
    category: 'access',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description: 'A new Output Port was added to a Data Product.',
    example: { portName: 'orders', sqlName: 'products.eu_commercial.orders' },
  },
  {
    type: 'data_product.output_port_updated',
    category: 'access',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description: 'An Output Port definition or metadata was updated.',
    example: { portName: 'orders', revision: 2 },
  },
  {
    type: 'data_product.input_linked',
    category: 'access',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description:
      'An upstream table or Output Port was linked as an Input Port of a Data Product.',
    example: {
      outputPortSqlName: 'products.eu_commercial.orders',
      inputName: 'erp.public.orders',
    },
  },
  {
    type: 'data_product.proposed',
    category: 'requests',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description: 'Someone proposed a Data Product; no team owns it yet.',
    example: { slug: 'eu_commercial' },
  },
  {
    type: 'data_product.claimed',
    category: 'requests',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description: 'A team took a proposed Data Product on.',
    example: { slug: 'eu_commercial', owningGroupId: 'finance' },
  },
  {
    type: 'data_product.consent_requested',
    category: 'requests',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description:
      'A Data Product asked the owner of a governed table (or of another Data Product) to use it, or asked again for a change the approval does not cover (`change`: new_columns, owning_group_changed).',
    example: {
      inputName: 'erp.public.orders',
      assetId: '5b1f0c2e-8a1d-4c55-9f0e-2b7d1e4a9c33',
      status: 'pending',
      reason: 'new_columns',
      change: 'new_columns',
    },
  },
  {
    type: 'data_product.consent_decided',
    category: 'access',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description:
      'A Data Product may or may not use a table: an owner decided, or it was approved automatically.',
    example: {
      inputName: 'erp.public.orders',
      status: 'auto_approved',
      reason: 'person_role',
      basisRole: 'STEWARD',
    },
  },
  {
    type: 'data_product.input_blocked',
    category: 'access',
    viewCapability: 'access.view',
    subjectType: 'data_product',
    description:
      'An upstream table or source owner blocked a Data Product Input Port.',
    example: { operation: 'data-products.block', fields: ['blockedBy'] },
  },
  {
    type: 'data_product.input_unblocked',
    category: 'access',
    viewCapability: 'access.view',
    subjectType: 'data_product',
    description:
      'An upstream table or source owner lifted a block on a Data Product Input Port.',
    example: { operation: 'data-products.unblock', fields: ['blockedBy'] },
  },
  {
    type: 'workflow.failed',
    category: 'governance',
    viewCapability: 'workflow.view',
    subjectType: 'workflow',
    description:
      'A scheduled run of a workflow failed, and how many did in a row. Never its error.',
    example: { runId: '0f5b…', consecutiveFailures: 3 },
  },
  {
    type: 'workflow.recovered',
    category: 'governance',
    viewCapability: 'workflow.view',
    subjectType: 'workflow',
    description: 'A workflow works again after scheduled runs of it failed.',
    example: { runId: '0f5b…' },
  },
  {
    type: 'data_product.health_changed',
    category: 'governance',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description:
      'The health of a Data Product changed (e.g. healthy -> degraded/blocked/unavailable), or what was measured behind it did.',
    example: { slug: 'eu_commercial', from: 'healthy', to: 'degraded' },
  },
  {
    type: 'data_product.certification_changed',
    category: 'governance',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description:
      'Certification of a Data Product was suspended (health is not healthy), came back, or needs a certifier again (a major version or an input nobody governs).',
    example: {
      state: 'suspended',
      reason: 'Health is degraded: erp.public.orders fails "Fresh within 24h"',
    },
  },
  {
    type: 'data_product.deprecated',
    category: 'governance',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description:
      'A Data Product was deprecated: it retires on its end date, and may name a replacement.',
    example: {
      slug: 'eu_commercial',
      sunsetAt: '2027-03-31T00:00:00.000Z',
      replacementProductId: '1d0c5b8e-7f2a-4e61-9b3c-5a8d2e7f4c10',
    },
  },
  {
    type: 'data_product.main_version_changed',
    category: 'governance',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description:
      'Readers of a Data Product now get another version; the one before may still be read at its own address.',
    example: { slug: 'eu_commercial', version: '2.0.0', previous: '1.4.0' },
  },
  {
    type: 'data_product.access_requested',
    category: 'requests',
    viewCapability: 'data_product.view',
    subjectType: 'data_product',
    description: 'A consumer requested Data reader access to a Data Product.',
    example: { groupId: 'finance', durationDays: 90 },
  },
  {
    type: 'data_product.access_granted',
    category: 'access',
    viewCapability: 'access.view',
    subjectType: 'data_product',
    description: 'A group was granted Data reader access to a Data Product.',
    example: { groupId: 'finance', role: 'data-reader' },
  },
  // ── Data reads ─────────────────────────────────────────────────────────
  {
    type: 'data.read',
    category: 'reads',
    viewCapability: 'activity.view',
    subjectType: 'query_run',
    description:
      'Someone read table rows: one event per query or export, naming the tables read. Never the rows.',
    example: {
      tables: [
        {
          id: '7f2a3c1e-5b8d-4e60-a1f2-93c4d5e6f708',
          sqlName: 'finance.public.payments',
        },
      ],
      rowCount: 250,
      export: null,
      connectionId: null,
    },
  },
  // ── Workspace ──────────────────────────────────────────────────────────
  {
    type: 'workspace.settings_changed',
    category: 'workspace',
    viewCapability: 'settings.view',
    subjectType: 'workspace',
    description: 'The workspace settings were changed.',
    example: { operation: 'PUT /instance-settings', fields: ['language'] },
  },
] as const satisfies readonly DomainEventDefinition[];

export type DomainEventType = (typeof DOMAIN_EVENTS)[number]['type'];

const BY_TYPE = new Map<string, DomainEventDefinition>(
  DOMAIN_EVENTS.map((event) => [event.type, event]),
);

export function domainEvent(type: string): DomainEventDefinition | undefined {
  return BY_TYPE.get(type);
}

export function isDomainEventType(type: string): type is DomainEventType {
  return BY_TYPE.has(type);
}

const CATEGORY_IDS = new Set<string>(
  DOMAIN_EVENT_CATEGORIES.map((category) => category.id),
);

/**
 * A subscription entry is an event type or a whole category (`cases.*`); the
 * category form also takes events added to it later.
 */
export function isEventSelector(value: string): boolean {
  if (value.endsWith('.*')) return CATEGORY_IDS.has(value.slice(0, -2));
  return BY_TYPE.has(value);
}

/** The event types a list of selectors stands for, today. */
export function expandSelectors(selectors: readonly string[]): string[] {
  const out = new Set<string>();
  for (const selector of selectors) {
    if (selector.endsWith('.*')) {
      const category = selector.slice(0, -2);
      for (const event of DOMAIN_EVENTS) {
        if (event.category === category) out.add(event.type);
      }
    } else if (BY_TYPE.has(selector)) {
      out.add(selector);
    }
  }
  return [...out];
}

export function selectorsMatch(
  selectors: readonly string[],
  type: string,
): boolean {
  const event = BY_TYPE.get(type);
  if (!event) return false;
  return selectors.some(
    (selector) => selector === type || selector === `${event.category}.*`,
  );
}

/**
 * Changes recorded in the audit trail that are domain events, by operation:
 * `METHOD /route` for REST (audit.interceptor.ts), the tool name for MCP, or
 * the service operation a service records itself. Each event is recorded
 * once: where a service records its own operation, its REST route and MCP
 * tool are not listed (their capability is a `.view` or they call the
 * service). `audit-event-rules.spec.ts` checks every REST entry against the
 * controllers and every MCP entry against the tool catalog.
 */
export const AUDIT_EVENT_RULES: Readonly<Record<string, DomainEventType>> = {
  // Sources
  'POST /sources': 'source.created',
  create_source: 'source.created',
  'PUT /sources/:id': 'source.updated',
  'PATCH /sources/:id/status': 'source.updated',
  'POST /sources/bulk-update': 'source.updated',
  update_source: 'source.updated',
  'DELETE /sources/:id': 'source.deleted',
  delete_source: 'source.deleted',
  'DELETE /sources/:id/findings': 'source.purged',
  'DELETE /sources/:id/assets': 'source.purged',
  purge_source_findings: 'source.purged',
  purge_source_assets: 'source.purged',
  // Scans (started and finished are recorded by the runner itself)
  'PATCH /runners/:runnerId/stop': 'scan.stopped',
  'POST /runners/bulk-stop': 'scan.stopped',
  stop_run: 'scan.stopped',
  // Findings
  'PATCH /findings/:id': 'findings.triaged',
  'POST /findings/bulk-update': 'findings.triaged',
  update_finding: 'findings.triaged',
  bulk_update_findings: 'findings.triaged',
  // Detectors
  'POST /custom-detectors': 'detector.created',
  create_custom_detector: 'detector.created',
  'PATCH /custom-detectors/:id': 'detector.updated',
  update_custom_detector: 'detector.updated',
  'DELETE /custom-detectors/:id': 'detector.deleted',
  delete_custom_detector: 'detector.deleted',
  'POST /custom-detectors/:id/train': 'detector.trained',
  train_custom_detector: 'detector.trained',
  // Cases
  'POST /cases': 'case.created',
  create_case: 'case.created',
  'PATCH /cases/:id': 'case.updated',
  update_case: 'case.updated',
  'POST /cases/:id/evidence': 'case.evidence_added',
  'POST /cases/:id/findings': 'case.evidence_added',
  'POST /cases/:id/evidence/:evidenceId/findings': 'case.evidence_added',
  'POST /cases/:id/pull': 'case.evidence_added',
  add_case_evidence: 'case.evidence_added',
  attach_case_findings: 'case.evidence_added',
  pull_case_from_inquiry: 'case.evidence_added',
  'POST /cases/:id/close': 'case.closed',
  close_case: 'case.closed',
  reopen_case: 'case.reopened',
  'DELETE /cases/:id': 'case.deleted',
  // Inquiries
  'POST /inquiries': 'inquiry.created',
  create_inquiry: 'inquiry.created',
  'PATCH /inquiries/:id': 'inquiry.updated',
  update_inquiry: 'inquiry.updated',
  'DELETE /inquiries/:id': 'inquiry.deleted',
  delete_inquiry: 'inquiry.deleted',
  // Governance
  'governance.rows.update': 'governance.rows_changed',
  // Requests (the services record these; REST and MCP go through them)
  'data-access-requests.create': 'access_request.created',
  'data-access-requests.approve': 'access_request.approved',
  'data-access-requests.deny': 'access_request.denied',
  'data-access-requests.withdraw': 'access_request.withdrawn',
  // Access
  'POST /access/grants': 'grant.added',
  'DELETE /access/grants/:id': 'grant.removed',
  'data-connections.create': 'connection.created',
  'data-connections.issue': 'connection.created',
  'data-connections.revoke': 'connection.revoked',
  'data-connections.block': 'connection.revoked',
  // Workspace
  'PUT /instance-settings': 'workspace.settings_changed',
};

/**
 * Notifications that are domain events, by their `event` key
 * (types/notification.types.ts). Those to one person only (a SQL connection
 * issued to them, a dataset they read went away) stay notifications.
 */
export const NOTIFICATION_EVENT_TYPES: Readonly<
  Record<string, DomainEventType>
> = {
  'scan.failed': 'scan.failed',
  'scan.recovered': 'scan.recovered',
  'source.first_scan': 'source.first_scan',
  'source.config_changed': 'source.updated',
  'findings.spike': 'findings.spike',
  'findings.mass_resolved': 'findings.mass_resolved',
  'case.escalated': 'case.escalated',
  'case.findings_escalated': 'case.escalated',
  'inquiry.new_matches': 'inquiry.new_matches',
  'governance.role_assigned': 'governance.role_assigned',
  'governance.status_changed': 'governance.status_changed',
  'governance.quality_failing': 'governance.quality_failing',
};

/**
 * The catalogue as the docs site shows it (Webhooks → Events), written to
 * apps/documentation/src/_generated/webhook-events.json by `bun run openapi:generate`.
 */
export function webhookEventsDocument() {
  return {
    categories: DOMAIN_EVENT_CATEGORIES.map((category) => ({
      ...category,
      events: DOMAIN_EVENTS.filter((e) => e.category === category.id).map(
        (e) => ({
          type: e.type,
          description: e.description,
          viewCapability: e.viewCapability,
          subjectType: e.subjectType,
          example: e.example,
        }),
      ),
    })),
  };
}

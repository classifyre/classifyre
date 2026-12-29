import type { Capability } from '../identity/capabilities';
import { NotificationEvent } from '../types/notification.types';

/**
 * Every kind of notification (docs/prd/NT-notifications.md), the one list
 * behind the switches people have, who may be told, what is emailed and what
 * their agents see over MCP.
 *
 * A kind is one switch: a few events people want or don't want together.
 * Adding a notification: give its event a kind in {@link EVENT_KINDS} (a new
 * event does not compile without one), call `NotificationsService.notify`,
 * and for a new kind add its name to `notifications.kinds` in
 * apps/web/i18n/*.json.
 */

/** In the order the preferences page lists them. */
export const NOTIFICATION_TOPICS = [
  'requests',
  'data_products',
  'assets',
  'sources',
  'workflows',
  'agents',
  'cases',
] as const;
export type NotificationTopic = (typeof NOTIFICATION_TOPICS)[number];

export interface NotificationKindDefinition {
  topic: NotificationTopic;
  /**
   * What someone must be able to see to be told: a notification never says
   * what its reader could not open. Null: about their own request, role or
   * connection, so nobody else hears by following the object.
   */
  view: Capability | null;
  /** Someone has to do something, so muting the object does not silence it. */
  needsAction: boolean;
  /** Can be sent by email; the others stay in the app. */
  email: boolean;
}

export const NOTIFICATION_KINDS = {
  // Requests and access
  access_requests: {
    topic: 'requests',
    view: null,
    needsAction: true,
    email: true,
  },
  request_decisions: {
    topic: 'requests',
    view: null,
    needsAction: false,
    email: true,
  },
  sql_connections: {
    topic: 'requests',
    view: null,
    needsAction: false,
    email: true,
  },
  // Data Products
  data_product_versions: {
    topic: 'data_products',
    view: 'data_product.view',
    needsAction: false,
    email: true,
  },
  data_product_health: {
    topic: 'data_products',
    view: 'data_product.view',
    needsAction: false,
    email: true,
  },
  data_product_certification: {
    topic: 'data_products',
    view: 'data_product.view',
    needsAction: false,
    email: true,
  },
  data_product_end: {
    topic: 'data_products',
    view: 'data_product.view',
    needsAction: false,
    email: true,
  },
  data_product_team: {
    topic: 'data_products',
    view: 'data_product.view',
    needsAction: false,
    email: true,
  },
  // Governed assets
  asset_quality: {
    topic: 'assets',
    view: 'asset.view',
    needsAction: false,
    email: true,
  },
  asset_changes: {
    topic: 'assets',
    view: 'asset.view',
    needsAction: false,
    email: true,
  },
  roles: { topic: 'assets', view: null, needsAction: false, email: true },
  // Sources
  source_changes: {
    topic: 'sources',
    view: 'source.view',
    needsAction: false,
    email: true,
  },
  source_scans: {
    topic: 'sources',
    view: 'source.view',
    needsAction: false,
    email: true,
  },
  source_findings: {
    topic: 'sources',
    view: 'finding.view',
    needsAction: false,
    email: true,
  },
  source_first_scan: {
    topic: 'sources',
    view: 'source.view',
    needsAction: false,
    email: false,
  },
  // Workflows
  workflow_runs: {
    topic: 'workflows',
    view: 'workflow.view',
    needsAction: false,
    email: true,
  },
  workflow_changes: {
    topic: 'workflows',
    view: 'workflow.view',
    needsAction: false,
    email: true,
  },
  // Agents
  agent_reviews: {
    topic: 'agents',
    view: null,
    needsAction: true,
    email: true,
  },
  // Incidents and watches: in the app only. The failure an incident is about
  // was emailed already, by the scan, workflow or Data Product.
  cases: {
    topic: 'cases',
    view: 'case.view',
    needsAction: false,
    email: false,
  },
} as const satisfies Record<string, NotificationKindDefinition>;

export type NotificationKind = keyof typeof NOTIFICATION_KINDS;
export const NOTIFICATION_KIND_IDS = Object.keys(
  NOTIFICATION_KINDS,
) as NotificationKind[];

export function isNotificationKind(value: unknown): value is NotificationKind {
  return typeof value === 'string' && Object.hasOwn(NOTIFICATION_KINDS, value);
}

export function kindDefinition(
  kind: NotificationKind,
): NotificationKindDefinition {
  return NOTIFICATION_KINDS[kind];
}

/** Whether following (or muting) the object counts for this kind. */
export const isFollowed = (kind: NotificationKind): boolean =>
  kindDefinition(kind).view !== null;

/** Kinds that ask their reader to do something. */
export const ACTION_KINDS = NOTIFICATION_KIND_IDS.filter(
  (kind) => NOTIFICATION_KINDS[kind].needsAction,
);

export const EVENT_KINDS: Readonly<
  Record<NotificationEvent, NotificationKind>
> = {
  [NotificationEvent.SCAN_FAILED]: 'source_scans',
  [NotificationEvent.SCAN_RECOVERED]: 'source_scans',
  [NotificationEvent.FINDINGS_SPIKE]: 'source_findings',
  [NotificationEvent.FINDINGS_MASS_RESOLVED]: 'source_findings',
  [NotificationEvent.SOURCE_FIRST_SCAN]: 'source_first_scan',
  [NotificationEvent.SOURCE_CONFIG_CHANGED]: 'source_changes',
  [NotificationEvent.SOURCE_CHANGED]: 'source_changes',
  [NotificationEvent.SOURCE_DELETED]: 'source_changes',
  [NotificationEvent.CASE_OPENED]: 'cases',
  [NotificationEvent.CASE_RECOVERED]: 'cases',
  [NotificationEvent.CASE_ESCALATED]: 'cases',
  [NotificationEvent.CASE_FINDINGS_ESCALATED]: 'cases',
  [NotificationEvent.INQUIRY_NEW_MATCHES]: 'cases',
  [NotificationEvent.AGENT_REVIEW_REQUESTED]: 'agent_reviews',
  [NotificationEvent.WORKFLOW_FAILED]: 'workflow_runs',
  [NotificationEvent.WORKFLOW_RECOVERED]: 'workflow_runs',
  [NotificationEvent.WORKFLOW_CHANGED]: 'workflow_changes',
  [NotificationEvent.WORKFLOW_TAKEN_OVER]: 'workflow_changes',
  [NotificationEvent.GOVERNANCE_ROLE_ASSIGNED]: 'roles',
  [NotificationEvent.GOVERNANCE_QUALITY_FAILING]: 'asset_quality',
  [NotificationEvent.GOVERNANCE_STATUS_CHANGED]: 'asset_changes',
  [NotificationEvent.GOVERNANCE_CONNECTION_ISSUED]: 'sql_connections',
  [NotificationEvent.GOVERNANCE_CONNECTION_REVOKED]: 'sql_connections',
  [NotificationEvent.GOVERNANCE_CONNECTION_BLOCKED]: 'sql_connections',
  [NotificationEvent.GOVERNANCE_ACCESS_REQUESTED]: 'access_requests',
  [NotificationEvent.GOVERNANCE_ACCESS_DECIDED]: 'request_decisions',
  [NotificationEvent.GOVERNANCE_DATA_PRODUCT_ACCESS_REQUESTED]:
    'access_requests',
  [NotificationEvent.GOVERNANCE_DATA_PRODUCT_ACCESS_DECIDED]:
    'request_decisions',
  [NotificationEvent.GOVERNANCE_DATA_PRODUCT_CONSENT_REQUESTED]:
    'access_requests',
  [NotificationEvent.GOVERNANCE_DATA_PRODUCT_CONSENT_DECIDED]:
    'request_decisions',
  [NotificationEvent.GOVERNANCE_DATA_PRODUCT_MAIN_VERSION]:
    'data_product_versions',
  [NotificationEvent.GOVERNANCE_DATA_PRODUCT_HEALTH]: 'data_product_health',
  [NotificationEvent.GOVERNANCE_DATA_PRODUCT_CERTIFICATION]:
    'data_product_certification',
  [NotificationEvent.GOVERNANCE_DATA_PRODUCT_DEPRECATED]: 'data_product_end',
  [NotificationEvent.GOVERNANCE_DATA_PRODUCT_SUNSET_SOON]: 'data_product_end',
  [NotificationEvent.GOVERNANCE_DATA_PRODUCT_RETIRED]: 'data_product_end',
  [NotificationEvent.GOVERNANCE_DATA_PRODUCT_INPUT_LINKED]: 'asset_changes',
  [NotificationEvent.GOVERNANCE_DATA_PRODUCT_BLOCKED]: 'data_product_team',
  [NotificationEvent.GOVERNANCE_DATA_PRODUCT_UNBLOCKED]: 'data_product_team',
  [NotificationEvent.GOVERNANCE_DATA_PRODUCT_UNAVAILABLE]: 'data_product_team',
  [NotificationEvent.GOVERNANCE_DATA_PRODUCT_CONSENT_ENDING]:
    'data_product_team',
  [NotificationEvent.GOVERNANCE_DATA_PRODUCT_CLAIMED]: 'data_product_team',
};

/** `actionKey` of an agent's question, to end it once it is answered. */
export const agentReviewKey = (reviewItemId: string) =>
  `agent-review:${reviewItemId}`;

/** What people can follow with the bell. */
export const FOLLOWABLE = {
  data_product: 'data_product.view',
  asset: 'asset.view',
  source: 'source.view',
  workflow: 'workflow.view',
} as const satisfies Record<string, Capability>;
export type FollowableType = keyof typeof FOLLOWABLE;
export const FOLLOWABLE_TYPES = Object.keys(FOLLOWABLE) as FollowableType[];

export function isFollowable(value: unknown): value is FollowableType {
  return typeof value === 'string' && Object.hasOwn(FOLLOWABLE, value);
}

/** The page of something people can follow, within its workspace. */
export function subjectPagePath(type: FollowableType, id: string): string {
  const page = {
    data_product: 'data-products',
    asset: 'assets',
    source: 'sources',
    workflow: 'workflows',
  }[type];
  return `/${page}/${encodeURIComponent(id)}`;
}

/**
 * Why someone is told, strongest first: who is both owner and reader is told
 * as owner. Followers are added when a notification is handed out.
 */
export const NOTIFICATION_REASONS = [
  'decider',
  'requester',
  'named',
  'owner',
  'steward',
  'custodian',
  'team',
  'starter',
  'reader',
  'downstream',
  'workspace_owner',
  'follower',
] as const;
export type NotificationReason = (typeof NOTIFICATION_REASONS)[number];

export function isNotificationReason(
  value: unknown,
): value is NotificationReason {
  return NOTIFICATION_REASONS.includes(value as NotificationReason);
}

/** The reason in a sentence, for emails and agents; `subject` is its name. */
export function reasonSentence(
  reason: NotificationReason | null,
  subject: string | null,
): string {
  const it = subject ?? 'it';
  switch (reason) {
    case 'decider':
      return 'You get this because you can decide it.';
    case 'requester':
      return 'You get this because you asked for it.';
    case 'named':
      return 'You get this because it is about you.';
    case 'owner':
      return `You get this because you own ${it}.`;
    case 'steward':
      return `You get this because you are a steward of ${it}.`;
    case 'custodian':
      return `You get this because you are a custodian of ${it}.`;
    case 'team':
      return `You get this because your group owns ${it}.`;
    case 'starter':
      return 'You get this because you started it.';
    case 'reader':
      return `You get this because you can read ${it}.`;
    case 'downstream':
      return `You get this because a Data Product of yours is built on ${it}.`;
    case 'workspace_owner':
      return 'You get this because your group owns the workspace.';
    case 'follower':
      return `You get this because you follow ${it}.`;
    default:
      return 'You get this because of your role in the workspace.';
  }
}

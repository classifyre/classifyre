export enum NotificationType {
  SCAN = 'SCAN',
  FINDING = 'FINDING',
  SOURCE = 'SOURCE',
  SYSTEM = 'SYSTEM',
  GOVERNANCE = 'GOVERNANCE',
}

export enum NotificationEvent {
  SCAN_FAILED = 'scan.failed',
  SCAN_RECOVERED = 'scan.recovered',
  FINDINGS_SPIKE = 'findings.spike',
  FINDINGS_MASS_RESOLVED = 'findings.mass_resolved',
  SOURCE_FIRST_SCAN = 'source.first_scan',
  /** An incident opened by itself, or everything on it works again. */
  CASE_OPENED = 'case.opened',
  CASE_RECOVERED = 'case.recovered',
  CASE_ESCALATED = 'case.escalated',
  // A case's escalation rules marked findings a watch brought in by itself.
  // Distinct from CASE_ESCALATED, which the autopilot's escalation agent
  // raises and deduplicates on: a rule firing must not mute the agent.
  CASE_FINDINGS_ESCALATED = 'case.findings_escalated',
  // Autopilot changed a source's editable (detector/sampling/…) config.
  SOURCE_CONFIG_CHANGED = 'source.config_changed',
  // Someone changed or deleted a source (from the audit trail's events).
  SOURCE_CHANGED = 'source.changed',
  SOURCE_DELETED = 'source.deleted',
  // A standing inquiry gained unseen matches after a run.
  INQUIRY_NEW_MATCHES = 'inquiry.new_matches',
  // Automated agent flagged something for its owner to review.
  AGENT_REVIEW_REQUESTED = 'agent.review_requested',
  // Workflows (docs/prd/WF-workflows.md): to its owner and who follows it.
  WORKFLOW_FAILED = 'workflow.failed',
  WORKFLOW_RECOVERED = 'workflow.recovered',
  WORKFLOW_CHANGED = 'workflow.changed',
  WORKFLOW_TAKEN_OVER = 'workflow.taken_over',
  // Governance (GOV G-5): to the person or group named, or to an asset's
  // owner and stewards.
  GOVERNANCE_ROLE_ASSIGNED = 'governance.role_assigned',
  GOVERNANCE_QUALITY_FAILING = 'governance.quality_failing',
  GOVERNANCE_STATUS_CHANGED = 'governance.status_changed',
  // SQL connections (docs/prd/DQ-data-query.md §5.7): to the connection's person.
  GOVERNANCE_CONNECTION_ISSUED = 'governance.connection_issued',
  GOVERNANCE_CONNECTION_REVOKED = 'governance.connection_revoked',
  GOVERNANCE_CONNECTION_BLOCKED = 'governance.connection_blocked',
  // Access requests (DQ §5.9): to whoever decides, then to the requester.
  GOVERNANCE_ACCESS_REQUESTED = 'governance.access_requested',
  GOVERNANCE_ACCESS_DECIDED = 'governance.access_decided',
  // Data Products (RFC-DP-001): to Input Port table owners/stewards and Data Product owners/stewards.
  GOVERNANCE_DATA_PRODUCT_INPUT_LINKED = 'governance.data_product_input_linked',
  GOVERNANCE_DATA_PRODUCT_BLOCKED = 'governance.data_product_blocked',
  GOVERNANCE_DATA_PRODUCT_UNBLOCKED = 'governance.data_product_unblocked',
  GOVERNANCE_DATA_PRODUCT_UNAVAILABLE = 'governance.data_product_unavailable',
  GOVERNANCE_DATA_PRODUCT_ACCESS_REQUESTED = 'governance.data_product_access_requested',
  GOVERNANCE_DATA_PRODUCT_ACCESS_DECIDED = 'governance.data_product_access_decided',
  GOVERNANCE_DATA_PRODUCT_CONSENT_REQUESTED = 'governance.data_product_consent_requested',
  GOVERNANCE_DATA_PRODUCT_CONSENT_DECIDED = 'governance.data_product_consent_decided',
  GOVERNANCE_DATA_PRODUCT_CLAIMED = 'governance.data_product_claimed',
  // Round 2 (design 2026-12-19): readers and downstream teams hear in time.
  GOVERNANCE_DATA_PRODUCT_DEPRECATED = 'governance.data_product_deprecated',
  GOVERNANCE_DATA_PRODUCT_SUNSET_SOON = 'governance.data_product_sunset_soon',
  GOVERNANCE_DATA_PRODUCT_RETIRED = 'governance.data_product_retired',
  GOVERNANCE_DATA_PRODUCT_CONSENT_ENDING = 'governance.data_product_consent_ending',
  GOVERNANCE_DATA_PRODUCT_MAIN_VERSION = 'governance.data_product_main_version',
  // Its contract or quality broke, or is fine again.
  GOVERNANCE_DATA_PRODUCT_HEALTH = 'governance.data_product_health',
  GOVERNANCE_DATA_PRODUCT_CERTIFICATION = 'governance.data_product_certification',
}

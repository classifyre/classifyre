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
  CASE_ESCALATED = 'case.escalated',
  // A case's escalation rules marked findings a watch brought in by itself.
  // Distinct from CASE_ESCALATED, which the autopilot's escalation agent
  // raises and deduplicates on: a rule firing must not mute the agent.
  CASE_FINDINGS_ESCALATED = 'case.findings_escalated',
  // Autopilot changed a source's editable (detector/sampling/…) config.
  SOURCE_CONFIG_CHANGED = 'source.config_changed',
  // A standing inquiry gained unseen matches after a run.
  INQUIRY_NEW_MATCHES = 'inquiry.new_matches',
  // Automated agent flagged something for its owner to review.
  AGENT_REVIEW_REQUESTED = 'agent.review_requested',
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
  // Data requests (docs/prd/DR-data-requests.md): to the routed data-team group
  // or the requester as the request progresses.
  GOVERNANCE_DATA_REQUEST_SUBMITTED = 'governance.data_request_submitted',
  GOVERNANCE_DATA_REQUEST_ASSIGNED = 'governance.data_request_assigned',
  GOVERNANCE_DATA_REQUEST_DELIVERED = 'governance.data_request_delivered',
  GOVERNANCE_DATA_REQUEST_CHANGES_REQUESTED = 'governance.data_request_changes_requested',
  GOVERNANCE_DATA_REQUEST_DECLINED = 'governance.data_request_declined',
  GOVERNANCE_DATA_REQUEST_WITHDRAWN = 'governance.data_request_withdrawn',
  GOVERNANCE_DATA_REQUEST_PRODUCT_UNAVAILABLE = 'governance.data_request_product_unavailable',
}

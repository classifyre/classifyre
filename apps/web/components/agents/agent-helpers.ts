import type { AgentDto } from "@workspace/api-client";

export const AGENT_CATEGORY_ORDER = [
  "GOVERNANCE",
  "OPERATIONS",
  "SECURITY",
  "CUSTOM",
] as const;

export type AgentCategoryValue = (typeof AGENT_CATEGORY_ORDER)[number];

export const EVENT_PLAIN_LABELS: Record<string, string> = {
  "access_request.created": "When an access request is submitted",
  "access_request.approved": "When an access request is approved",
  "access_request.denied": "When an access request is denied",
  "access_request.withdrawn": "When an access request is withdrawn",
  "data_request.created": "When a data request is created",
  "data_request.submitted": "When a data request is submitted",
  "data_request.claimed": "When a data request is claimed",
  "data_request.delivered": "When a data request is delivered",
  "data_request.changes_requested": "When changes are requested on a data request",
  "data_request.declined": "When a data request is declined",
  "scan.started": "When a scan starts",
  "scan.completed": "When a scan finishes",
  "scan.failed": "When a scan fails",
  "scan.recovered": "When a scan recovers after failing",
  "scan.stopped": "When a scan is stopped",
  "source.first_scan": "When a new source finishes its first scan",
  "source.created": "When a source is added",
  "source.updated": "When a source is updated",
  "findings.spike": "When findings spike unexpectedly",
  "findings.mass_resolved": "When many findings are resolved at once",
  "findings.triaged": "When findings are triaged",
  "governance.role_assigned": "When an owner or steward is assigned",
  "governance.status_changed": "When governance status changes",
  "governance.quality_failing": "When a data quality check fails",
  "governance.rows_changed": "When row filters change",
  "case.created": "When a case is opened",
  "case.escalated": "When a case is escalated",
  "inquiry.new_matches": "When a saved question finds new matches",
  "data_product.created": "When a Data Product is created",
  "data_product.version_published": "When a Data Product version is published",
  "data_product.certified": "When a Data Product is certified",
  "data_product.input_blocked": "When a Data Product input is blocked",
  "data_product.access_requested": "When access to a Data Product is requested",
};

export function plainEventLabel(eventType: string): string {
  if (EVENT_PLAIN_LABELS[eventType]) return EVENT_PLAIN_LABELS[eventType];
  if (eventType.endsWith(".*")) {
    const cat = eventType.slice(0, -2);
    return `All ${cat} events`;
  }
  return eventType.replace(/[._]/g, " ");
}

export function formatCostUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || value === 0) return "$0.00";
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function scopeSummary(agent: AgentDto): string {
  if (agent.scopeType === "GOVERNED") {
    return `Everything ${agent.owner.displayName} governs`;
  }
  if (agent.scopeType === "SELECTED") {
    const parts: string[] = [];
    if (agent.scopeSourceIds.length > 0) {
      parts.push(
        `${agent.scopeSourceIds.length} ${agent.scopeSourceIds.length === 1 ? "source" : "sources"}`,
      );
    }
    if (agent.scopeAssetIds.length > 0) {
      parts.push(
        `${agent.scopeAssetIds.length} ${agent.scopeAssetIds.length === 1 ? "asset" : "assets"}`,
      );
    }
    return parts.length ? parts.join(", ") : "No items selected yet";
  }
  return "Whole workspace";
}

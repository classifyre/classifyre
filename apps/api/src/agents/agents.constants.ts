import { WORKFLOW_CHANGE_TOOLS } from '../workflows/workflow-mcp-names';

/** Per-namespace pg-boss queue executing event-triggered automated agents. */
export const AGENTS_EXECUTE_QUEUE = 'agents.execute';

/** Default hourly run limit per agent to prevent runaway loops and token spend. */
export const DEFAULT_MAX_RUNS_PER_HOUR = 20;
export const MIN_MAX_RUNS_PER_HOUR = 1;
export const MAX_MAX_RUNS_PER_HOUR = 200;

/** Hard execution ceilings for one automated agent run. */
export const AGENT_MAX_TURNS = 10;
export const AGENT_RUN_TIMEOUT_MS = 120_000;
export const AGENT_MAX_IDENTICAL_FAILURES = 2;
export const AGENT_MAX_TOOL_RESULT_CHARS = 16_000;

/** Built-in human-in-the-loop tool always exposed to every automated agent. */
export const FLAG_FOR_REVIEW_TOOL = 'flag_for_human_review';

/**
 * Tools that automated agents are never permitted to call, even if a user
 * adds them to extraToolNames. Prevents destructive or irreversible workspace
 * purges and self-escalation.
 */
export const AGENT_HARD_BLOCKED_TOOLS = new Set<string>([
  'delete_source',
  'purge_source_findings',
  'purge_source_assets',
  'delete_custom_detector',
  'delete_inquiry',
  // Code that runs with the owner's rights, with nobody there to look at it.
  ...WORKFLOW_CHANGE_TOOLS,
]);

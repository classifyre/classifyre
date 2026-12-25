/** The workflow tools that change something, never given to automated agents. */
export const WORKFLOW_CHANGE_TOOLS = [
  'create_workflow',
  'update_workflow',
  'test_workflow',
  'run_workflow',
  'cancel_workflow_run',
  'restore_workflow_version',
] as const;

export const WORKFLOW_MCP_TOOL_NAMES = [
  'get_workflow_guide',
  'list_workflows',
  'get_workflow',
  'list_workflow_runs',
  'get_workflow_run',
  'list_workflow_versions',
  'get_workflow_version',
  ...WORKFLOW_CHANGE_TOOLS,
] as const;

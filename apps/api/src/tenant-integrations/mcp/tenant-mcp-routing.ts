import type { Capability } from '../../identity/capabilities';
import { mcpToolCapability } from '../../identity/mcp-tool-capabilities';

/** A workspace a tenant MCP token reaches in this request. */
export interface McpWorkspace {
  id: string;
  slug: string;
  name: string;
  schemaName: string;
  paused: boolean;
  /** What the token's person may do there now. */
  capabilities: ReadonlySet<Capability>;
}

/** A workspace tool as the in-process server lists it. */
export interface CatalogTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema: {
    type: 'object';
    properties?: Record<string, unknown>;
    required?: string[];
    [key: string]: unknown;
  };
  outputSchema?: Record<string, unknown>;
  annotations?: {
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    [key: string]: unknown;
  };
}

/** The argument every workspace tool takes on the tenant endpoint. */
export const WORKSPACE_ARGUMENT = 'workspace';

export const LIST_WORKSPACES_TOOL = 'list_workspaces';

const WORKSPACE_ARGUMENT_SCHEMA = {
  type: 'string',
  description:
    'Slug (or id) of the workspace to act in, from list_workspaces. May be left out only when one workspace is available; when the user did not say which workspace and several are available, ask them.',
};

/** How the assistant should pick workspaces; sent as the server's instructions. */
export const TENANT_MCP_INSTRUCTIONS = [
  'Classifyre MCP for a whole tenant: one connection reaches every workspace the token allows.',
  'Every tool except list_workspaces acts in one workspace, named by its "workspace" argument (the slug from list_workspaces).',
  'If the user names a workspace, use it. If they do not and only one workspace is available, it is used by default.',
  'If they do not name one and several are available, ask the user which workspace they mean before calling tools — unless the question is explicitly about several or all workspaces: then call the tool once per workspace and say which result came from which workspace.',
  "A tool can do exactly what the token's person may do in that workspace (their roles, grants and ownership). A refusal names the permission that is missing; do not retry it in the same workspace.",
].join('\n');

/** A workspace tool's schema with the `workspace` argument added. */
export function withWorkspaceArgument(tool: CatalogTool): CatalogTool {
  if (tool.inputSchema.properties?.[WORKSPACE_ARGUMENT] !== undefined) {
    throw new Error(
      `MCP tool ${tool.name} already has a "${WORKSPACE_ARGUMENT}" argument; the tenant endpoint cannot route it.`,
    );
  }
  return {
    ...tool,
    inputSchema: {
      ...tool.inputSchema,
      properties: {
        [WORKSPACE_ARGUMENT]: WORKSPACE_ARGUMENT_SCHEMA,
        ...(tool.inputSchema.properties ?? {}),
      },
    },
  };
}

/** The capability a tool needs, or null when no one may call it (fail closed). */
export function toolCapability(tool: CatalogTool): Capability | null {
  return mcpToolCapability(tool.name, tool.annotations?.readOnlyHint);
}

/**
 * Tools worth listing: those the person may call in at least one of the
 * workspaces. Which workspace allows them is checked again on every call.
 */
export function listableTools(
  tools: CatalogTool[],
  workspaces: McpWorkspace[],
): CatalogTool[] {
  return tools.filter((tool) => {
    const capability = toolCapability(tool);
    return (
      capability !== null &&
      workspaces.some((workspace) => workspace.capabilities.has(capability))
    );
  });
}

function names(workspaces: McpWorkspace[]): string {
  return workspaces.map((w) => `${w.slug} (${w.name})`).join(', ');
}

/**
 * The workspace a call means. Named by slug, id or exact name; left out, the
 * only available workspace, and otherwise a request to ask the user.
 */
export function chooseWorkspace(
  workspaces: McpWorkspace[],
  requested: unknown,
): { workspace: McpWorkspace } | { error: string } {
  if (requested === undefined || requested === null || requested === '') {
    if (workspaces.length === 1) return { workspace: workspaces[0] };
    if (workspaces.length === 0) {
      return {
        error:
          'This token reaches no workspace: its person can see none of the workspaces it is limited to, or MCP is switched off in them.',
      };
    }
    return {
      error: `Several workspaces are available: ${names(workspaces)}. Ask the user which workspace they mean and pass its slug as "workspace", or call the tool once per workspace if they asked about all of them.`,
    };
  }
  if (typeof requested !== 'string') {
    return { error: '"workspace" must be a workspace slug.' };
  }
  const wanted = requested.trim().toLowerCase();
  const exact =
    workspaces.find((w) => w.slug === wanted) ??
    workspaces.find((w) => w.id === wanted);
  if (exact) return { workspace: exact };
  // Names are not unique: a name naming several workspaces names none.
  const byName = workspaces.filter(
    (w) => w.name.trim().toLowerCase() === wanted,
  );
  if (byName.length === 1) return { workspace: byName[0] };
  if (byName.length > 1) {
    return {
      error: `Several workspaces are called "${requested}": ${names(byName)}. Ask the user which one they mean and pass its slug as "workspace".`,
    };
  }
  return {
    error:
      workspaces.length > 0
        ? `Workspace "${requested}" is not available to this token. Available: ${names(workspaces)}.`
        : `Workspace "${requested}" is not available to this token, and it reaches no workspace.`,
  };
}

/** Why a tool may not run in a workspace, or null when it may. */
export function refusalIn(
  tool: CatalogTool,
  workspace: McpWorkspace,
): string | null {
  const capability = toolCapability(tool);
  if (!capability) return `Tool ${tool.name} is not available.`;
  if (!workspace.capabilities.has(capability)) {
    return `Not allowed: ${tool.name} needs the ${capability} permission, which you do not have in workspace ${workspace.slug}.`;
  }
  if (workspace.paused && tool.annotations?.readOnlyHint !== true) {
    return `Workspace ${workspace.slug} is paused: it can be read, but not changed, until it is resumed in its settings.`;
  }
  return null;
}

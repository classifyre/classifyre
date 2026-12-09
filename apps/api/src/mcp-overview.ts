import type { McpOverviewResponseDto } from './dto/mcp-settings.dto';
import { MCP_CAPABILITY_GROUPS, MCP_PROMPTS } from './mcp-catalog';
import { MCP_TOKEN_PREFIX } from './identity/tenant-mcp-tokens.service';

/**
 * The tenant MCP endpoint, as clients reach it through the web host. One
 * endpoint for every workspace of the tenant: tools take a `workspace`
 * argument (tenant-integrations/mcp/tenant-mcp-gateway.service.ts). The
 * trailing slash matters behind the web app (`trailingSlash` in
 * apps/web/next.config.mjs).
 */
export const MCP_ENDPOINT_PATH = '/mcp/';

/** What the retired per-workspace endpoint (`/<workspace>/mcp`) answers. */
export const LEGACY_MCP_PATH_MESSAGE =
  'MCP is served for the whole tenant at POST /mcp/ (no workspace in the path). Create a token under your account menu → MCP connections.';

/** Connection guidance for the settings page and the `classifyre://overview` resource. */
export function mcpOverview(): McpOverviewResponseDto {
  return {
    endpointPath: MCP_ENDPOINT_PATH,
    transport: 'Streamable HTTP · protocol 2026-07-28 and 2025-era clients',
    authScheme: 'Bearer token',
    tokenPrefix: MCP_TOKEN_PREFIX,
    authHeaderExample: `Authorization: Bearer ${MCP_TOKEN_PREFIX}_<uuid>.<secret>`,
    bestPractices: [
      'One endpoint and one token cover every workspace you can see; pick workspaces on the token to narrow it.',
      'Tools take a "workspace" argument (slug). With one workspace available it is used by default; with several, the assistant asks which one you mean.',
      'A token can do exactly what you can do, in each workspace: your roles, grants, and ownership decide, and change with them.',
      'Generate one token per MCP client, and store it in a secret manager rather than in plain text config files.',
      'Rotate by creating a replacement token, then revoke the old one. Tokens are hashed at rest and shown only once.',
    ],
    capabilityGroups: MCP_CAPABILITY_GROUPS,
    prompts: MCP_PROMPTS,
  };
}

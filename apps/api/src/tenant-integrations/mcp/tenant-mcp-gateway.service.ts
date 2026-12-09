import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  UnauthorizedException,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import {
  NodeStreamableHTTPServerTransport,
  toNodeHandler,
  toWebRequest,
} from '@modelcontextprotocol/node';
import {
  createMcpHandler,
  isLegacyRequest,
  Server,
  type AuthInfo,
} from '@modelcontextprotocol/server';
import type { Capability } from '../../identity/capabilities';
import type {
  IdentityService,
  Principal,
} from '../../identity/identity.service';
import { IDENTITY } from '../../identity/identity.tokens';
import { applyPrincipalContext } from '../../identity/principal-context';
import {
  bearerToken,
  TenantMcpTokensService,
  type TenantMcpToken,
} from '../../identity/tenant-mcp-tokens.service';
import { InstanceSettingsService } from '../../instance-settings.service';
import { mcpOwnerRefusal } from '../../mcp-owner-refusal';
import { McpServerFactoryService } from '../../mcp-server.factory';
import {
  CLS_DATABASE_LANE,
  CLS_NAMESPACE_ID,
  CLS_SCHEMA,
  CLS_SLUG,
} from '../../namespace/namespace.constants';
import { PrismaClientManager } from '../../prisma/prisma-client-manager';
import { NamespaceRegistryService } from '../../registry/namespace-registry.service';
import {
  LIST_WORKSPACES_TOOL,
  TENANT_MCP_INSTRUCTIONS,
  WORKSPACE_ARGUMENT,
  chooseWorkspace,
  listableTools,
  refusalIn,
  withWorkspaceArgument,
  type CatalogTool,
  type McpWorkspace,
} from './tenant-mcp-routing';

/** What is known about a workspace for a few seconds, across requests. */
interface WorkspaceInfo {
  slug: string;
  name: string;
  schemaName: string;
  paused: boolean;
  mcpEnabled: boolean;
}

const WORKSPACE_INFO_TTL_MS = 10_000;

const LIST_WORKSPACES: CatalogTool = {
  name: LIST_WORKSPACES_TOOL,
  title: 'List Workspaces',
  description:
    'The workspaces this connection reaches, with what you may do in each. Call it first when the user did not name a workspace, or asks about several. Every other tool takes one of these slugs as its "workspace" argument.',
  inputSchema: { type: 'object', properties: {} },
  annotations: { readOnlyHint: true, idempotentHint: true },
};

/** What one authorized request may reach, handed to the per-request server. */
interface Connection {
  principal: Principal;
  workspaces: McpWorkspace[];
}

function errorResult(text: string): CallToolResult {
  return { content: [{ type: 'text', text }], isError: true };
}

/**
 * The tenant MCP endpoint, `POST /mcp` (docs/prd/IAM-access-management.md
 * §8.3). One token reaches every workspace its person can see (or the ones
 * it is limited to); every workspace tool takes a `workspace` argument.
 *
 * Each call runs inside that workspace exactly as a signed-in request would:
 * its schema, and the person's capabilities, single-resource grants and
 * groups there (applyPrincipalContext), so roles, grants on sources and
 * tables, masks, row filters and owner/steward/participant rules all apply.
 * The tool itself runs on the workspace MCP server the factory builds, over
 * an in-process transport: same registration, validation and handlers.
 */
@Injectable()
export class TenantMcpGatewayService implements OnModuleDestroy {
  private readonly logger = new Logger(TenantMcpGatewayService.name);
  private catalogClient: Promise<Client> | null = null;
  private catalogTools: Promise<CatalogTool[]> | null = null;
  private readonly workspaceInfo = new Map<
    string,
    { info: WorkspaceInfo | null; expiresAt: number }
  >();

  /**
   * Modern-era (2026-07-28) requests: the per-request envelope, negotiated
   * with `server/discover`, no `initialize` and no session. The SDK's entry
   * serves them; the connection is passed through as its `authInfo`.
   */
  private readonly modern = toNodeHandler(
    createMcpHandler(
      (ctx) => {
        const connection = ctx.authInfo?.extra?.connection as
          | Connection
          | undefined;
        if (!connection) throw new Error('MCP request was not authorized');
        return this.serverFor(connection.principal, connection.workspaces);
      },
      {
        legacy: 'reject',
        onerror: (error) => this.logger.debug(`MCP: ${error.message}`),
      },
    ),
  );

  constructor(
    private readonly tokens: TenantMcpTokensService,
    @Inject(IDENTITY) private readonly identity: IdentityService,
    private readonly factory: McpServerFactoryService,
    private readonly registry: NamespaceRegistryService,
    private readonly prismaManager: PrismaClientManager,
    private readonly instanceSettings: InstanceSettingsService,
    private readonly cls: ClsService,
  ) {}

  async onModuleDestroy(): Promise<void> {
    const client = await this.catalogClient?.catch(() => null);
    await client?.close().catch(() => undefined);
  }

  /** Serves one HTTP request to `POST /mcp`. */
  async handle(
    raw: IncomingMessage,
    response: ServerResponse,
    body: unknown,
  ): Promise<void> {
    const send = (status: number, payload: unknown, headers = {}) => {
      response.writeHead(status, {
        'content-type': 'application/json',
        ...headers,
      });
      response.end(JSON.stringify(payload));
    };

    let token: TenantMcpToken;
    try {
      token = await this.tokens.authorize(raw.headers.authorization);
    } catch (error) {
      if (!(error instanceof UnauthorizedException)) throw error;
      // RFC 6750 §3: no error code when no credentials were sent at all.
      const sent = Boolean(bearerToken(raw.headers.authorization));
      send(
        401,
        {
          error: 'Unauthorized',
          message: sent
            ? 'This MCP token is not valid: it is unknown, revoked or deleted. Create a new one under your account menu → MCP connections.'
            : 'Send an MCP token as "Authorization: Bearer cfmcp_…" (account menu → MCP connections).',
        },
        {
          'WWW-Authenticate': sent
            ? 'Bearer realm="classifyre-mcp", error="invalid_token", error_description="The MCP token is unknown, revoked or deleted"'
            : 'Bearer realm="classifyre-mcp"',
        },
      );
      return;
    }

    // A token acts for its person, as they are right now.
    const owner = await this.identity.tenantPrincipalFor(
      token.ownerSub,
      token.tenantId,
      { kind: 'mcp', id: token.id },
    );
    if ('refused' in owner) {
      send(401, mcpOwnerRefusal(owner.refused));
      return;
    }
    // Used only once it is known to still act for someone with access.
    await this.tokens.markUsed(token.id);

    const connection: Connection = {
      principal: owner.principal,
      workspaces: await this.workspacesFor(owner.principal, token),
    };

    // Both protocol eras on one URL. The 2025 era (`initialize`, protocol
    // header up to 2025-11-25) keeps its stateless JSON answers; the 2026
    // era goes to the SDK's modern entry.
    if (await isLegacyRequest(await toWebRequest(raw, body), body)) {
      const server = this.serverFor(
        connection.principal,
        connection.workspaces,
      );
      const transport = new NodeStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      await server.connect(transport);
      try {
        await transport.handleRequest(raw, response, body);
      } finally {
        await server.close().catch(() => undefined);
      }
      return;
    }
    const auth: AuthInfo = {
      token: token.id,
      clientId: `mcp:${token.id}`,
      scopes: [],
      extra: { connection },
    };
    await this.modern(Object.assign(raw, { auth }), response, body);
  }

  /**
   * The workspaces a token reaches now: those its person can see, narrowed
   * to the token's choice, where MCP is on. Evaluated on every request, so
   * a workspace made later is there for a token limited to none.
   */
  async workspacesFor(
    principal: Principal,
    token: Pick<TenantMcpToken, 'workspaceIds'>,
  ): Promise<McpWorkspace[]> {
    const visible = await this.identity.visibleWorkspaces(principal);
    const chosen = token.workspaceIds ? new Set(token.workspaceIds) : null;
    const workspaces: McpWorkspace[] = [];
    for (const [id, capabilities] of visible) {
      if (chosen && !chosen.has(id)) continue;
      const info = await this.info(id);
      if (!info?.mcpEnabled) continue;
      workspaces.push({
        id,
        slug: info.slug,
        name: info.name,
        schemaName: info.schemaName,
        paused: info.paused,
        capabilities,
      });
    }
    return workspaces.sort((a, b) => a.slug.localeCompare(b.slug));
  }

  /**
   * Slug, name, pause and MCP switch of a workspace; null when gone. Lists
   * (tools/list, list_workspaces) may use a value up to a few seconds old;
   * a tool call asks for a `fresh` one, so a workspace paused or with MCP
   * switched off refuses the very next call, on every replica.
   */
  async info(
    namespaceId: string,
    options: { fresh?: boolean } = {},
  ): Promise<WorkspaceInfo | null> {
    const hit = this.workspaceInfo.get(namespaceId);
    if (!options.fresh && hit && hit.expiresAt > Date.now()) return hit.info;
    let info: WorkspaceInfo | null = null;
    try {
      const namespace = await this.registry.get(namespaceId);
      const mcpEnabled = await this.inWorkspace(
        {
          id: namespace.id,
          slug: namespace.slug,
          schemaName: namespace.schemaName,
        },
        async () => (await this.instanceSettings.getSettings()).mcpEnabled,
      );
      info = {
        slug: namespace.slug,
        name: namespace.name,
        schemaName: namespace.schemaName,
        paused: namespace.paused,
        mcpEnabled,
      };
    } catch (error) {
      this.logger.warn(
        `Workspace ${namespaceId} left out of MCP: ${String(error)}`,
      );
    }
    this.workspaceInfo.set(namespaceId, {
      info,
      expiresAt: Date.now() + WORKSPACE_INFO_TTL_MS,
    });
    return info;
  }

  private serverFor(principal: Principal, workspaces: McpWorkspace[]): Server {
    const server = new Server(
      { name: 'classifyre-mcp', version: '2.0.0' },
      {
        capabilities: { tools: {}, resources: {}, prompts: {} },
        instructions: TENANT_MCP_INSTRUCTIONS,
      },
    );

    server.setRequestHandler(
      'tools/list',
      async () =>
        ({
          tools: [
            LIST_WORKSPACES,
            ...listableTools(await this.tools(), workspaces),
          ],
        }) as never,
    );

    server.setRequestHandler('tools/call', async (request) => {
      const { name, arguments: args = {} } = request.params;
      if (name === LIST_WORKSPACES_TOOL) {
        return this.listWorkspaces(workspaces);
      }
      const tool = (await this.tools()).find((t) => t.name === name);
      if (!tool) return errorResult(`Unknown tool ${name}.`);
      const { [WORKSPACE_ARGUMENT]: requested, ...rest } = args;
      const chosen = chooseWorkspace(workspaces, requested);
      if ('error' in chosen) return errorResult(chosen.error);
      // The switch and the pause as they are now, not as listed.
      const now = await this.info(chosen.workspace.id, { fresh: true });
      if (!now?.mcpEnabled) {
        return errorResult(
          `MCP is switched off in workspace ${chosen.workspace.slug}.`,
        );
      }
      const workspace = { ...chosen.workspace, paused: now.paused };
      const refusal = refusalIn(tool, workspace);
      if (refusal) return errorResult(refusal);
      return await this.callIn(principal, workspace, name, rest);
    });

    // Resources and prompts are guidance, the same for every workspace.
    // The catalog is the in-process workspace server (SDK 1.x); its answers
    // are the same JSON on either era.
    server.setRequestHandler(
      'resources/list',
      async (request) =>
        (await (await this.catalog()).listResources(request.params)) as never,
    );
    server.setRequestHandler(
      'resources/templates/list',
      async (request) =>
        (await (
          await this.catalog()
        ).listResourceTemplates(request.params)) as never,
    );
    server.setRequestHandler(
      'resources/read',
      async (request) =>
        (await (await this.catalog()).readResource(request.params)) as never,
    );
    server.setRequestHandler(
      'prompts/list',
      async (request) =>
        (await (await this.catalog()).listPrompts(request.params)) as never,
    );
    server.setRequestHandler(
      'prompts/get',
      async (request) =>
        (await (await this.catalog()).getPrompt(request.params)) as never,
    );
    return server;
  }

  private listWorkspaces(workspaces: McpWorkspace[]): CallToolResult {
    const payload = {
      workspaces: workspaces.map((workspace) => ({
        slug: workspace.slug,
        name: workspace.name,
        id: workspace.id,
        paused: workspace.paused,
        permissions: [...workspace.capabilities].sort(),
      })),
      default: workspaces.length === 1 ? workspaces[0].slug : null,
      note:
        workspaces.length > 1
          ? 'Several workspaces: if the user did not name one, ask which they mean.'
          : undefined,
    };
    return {
      content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      structuredContent: payload,
    };
  }

  /** Runs one tool in one workspace as the token's person. */
  private callIn(
    principal: Principal,
    workspace: McpWorkspace,
    name: string,
    args: Record<string, unknown>,
  ): Promise<CallToolResult> {
    return this.inWorkspace(workspace, async () => {
      const capabilities = new Set<Capability>(workspace.capabilities);
      await applyPrincipalContext(
        this.cls,
        this.identity,
        principal,
        capabilities,
        workspace.id,
      );
      const server = this.factory.createServer({ capabilities });
      const [clientTransport, serverTransport] =
        InMemoryTransport.createLinkedPair();
      const client = new Client({
        name: 'classifyre-tenant-mcp',
        version: '1.0.0',
      });
      await server.connect(serverTransport);
      await client.connect(clientTransport);
      try {
        return (await client.callTool({
          name,
          arguments: args,
        })) as CallToolResult;
      } catch (error) {
        return errorResult(
          error instanceof Error ? error.message : String(error),
        );
      } finally {
        await client.close().catch(() => undefined);
      }
    });
  }

  /** Runs `fn` inside a workspace's context: its schema, pinned against eviction. */
  private inWorkspace<T>(
    workspace: Pick<McpWorkspace, 'id' | 'slug' | 'schemaName'>,
    fn: () => Promise<T>,
  ): Promise<T> {
    return this.cls.run(async () => {
      this.cls.set(CLS_SCHEMA, workspace.schemaName);
      this.cls.set(CLS_NAMESPACE_ID, workspace.id);
      this.cls.set(CLS_SLUG, workspace.slug);
      this.cls.set(CLS_DATABASE_LANE, 'interactive');
      this.prismaManager.pin(workspace.schemaName, 'interactive');
      try {
        return await fn();
      } finally {
        this.prismaManager.unpin(workspace.schemaName);
      }
    });
  }

  /** Every workspace tool, with its `workspace` argument; read once. */
  tools(): Promise<CatalogTool[]> {
    this.catalogTools ??= this.readTools().catch((error: unknown) => {
      this.catalogTools = null;
      throw error;
    });
    return this.catalogTools;
  }

  private async readTools(): Promise<CatalogTool[]> {
    const client = await this.catalog();
    const tools: CatalogTool[] = [];
    let cursor: string | undefined;
    do {
      const page = await client.listTools({ cursor });
      for (const tool of page.tools) {
        tools.push(withWorkspaceArgument(tool));
      }
      cursor = page.nextCursor;
    } while (cursor);
    return tools;
  }

  /** An unrestricted in-process server: the tool list, resources and prompts. */
  private catalog(): Promise<Client> {
    this.catalogClient ??= (async () => {
      const server = this.factory.createServer();
      const [clientTransport, serverTransport] =
        InMemoryTransport.createLinkedPair();
      const client = new Client({
        name: 'classifyre-tenant-mcp-catalog',
        version: '1.0.0',
      });
      await server.connect(serverTransport);
      await client.connect(clientTransport);
      return client;
    })().catch((error: unknown) => {
      this.catalogClient = null;
      throw error;
    });
    return this.catalogClient;
  }
}

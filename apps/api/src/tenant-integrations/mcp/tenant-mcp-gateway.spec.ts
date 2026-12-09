import { UnauthorizedException } from '@nestjs/common';
import { ClsServiceManager } from 'nestjs-cls';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import * as z from 'zod';
import type { Capability } from '../../identity/capabilities';
import { CLS_ACTOR } from '../../identity/actor-context.service';
import { CLS_CAPABILITIES } from '../../identity/iam-access-policy';
import type { Principal } from '../../identity/identity.service';
import { CLS_SCHEMA } from '../../namespace/namespace.constants';
import { TenantMcpGatewayService } from './tenant-mcp-gateway.service';
import type { McpWorkspace } from './tenant-mcp-routing';

const cls = ClsServiceManager.getClsService();

/** A stand-in for the factory: two tools that report the context they ran in. */
function fakeServer(options?: { capabilities?: ReadonlySet<Capability> }) {
  const server = new McpServer({ name: 'fake', version: '1' });
  const context = () => ({
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({
          schema: cls.get(CLS_SCHEMA),
          actor: cls.get<{ ref: string }>(CLS_ACTOR)?.ref,
          capabilities: [
            ...(cls.get<Set<string>>(CLS_CAPABILITIES) ?? []),
          ].sort(),
        }),
      },
    ],
  });
  const search = server.registerTool(
    'search_sources',
    {
      description: 'Search sources.',
      inputSchema: { query: z.string().optional() },
      annotations: { readOnlyHint: true },
    },
    context,
  );
  const create = server.registerTool(
    'create_source',
    {
      description: 'Create a source.',
      inputSchema: { name: z.string() },
      annotations: { readOnlyHint: false },
    },
    context,
  );
  if (options?.capabilities && !options.capabilities.has('source.manage')) {
    create.disable();
  }
  void search;
  return server;
}

const principal = {
  sub: 'dana',
  orgId: 'org-1',
  tenant: { id: 't-1' },
  groupIds: new Set(['g-1']),
  grants: [],
  via: 'bearer',
  actor: {
    id: 'user:dana',
    displayName: 'Dana',
    kind: 'person',
    via: 'mcp-token',
    ref: 'user:dana@mcp:tok-1',
  },
} as unknown as Principal;

const READ: Capability[] = ['workspace.view', 'source.view'];
const MANAGE: Capability[] = [...READ, 'source.manage'];

function gateway(
  visible: Record<string, Capability[]>,
  mcpEnabled: Record<string, boolean> = {},
  paused: Record<string, boolean> = {},
) {
  const namespaces: Record<string, { slug: string; name: string }> = {
    'ws-fin': { slug: 'finance', name: 'Finance' },
    'ws-hr': { slug: 'hr', name: 'People' },
    'ws-new': { slug: 'brand-new', name: 'Brand new' },
  };
  return new TenantMcpGatewayService(
    {} as never,
    {
      visibleWorkspaces: jest.fn(() =>
        Promise.resolve(
          new Map(
            Object.entries(visible).map(([id, caps]) => [id, new Set(caps)]),
          ),
        ),
      ),
      groupLineage: jest.fn(() => Promise.resolve(['g-1'])),
    } as never,
    { createServer: fakeServer } as never,
    {
      get: jest.fn((id: string) =>
        Promise.resolve({
          id,
          ...namespaces[id],
          schemaName: `ns_${id}`,
          paused: paused[id] ?? false,
        }),
      ),
    } as never,
    { pin: jest.fn(), unpin: jest.fn() } as never,
    {
      getSettings: jest.fn(() =>
        Promise.resolve({
          mcpEnabled:
            mcpEnabled[cls.get<string>(CLS_SCHEMA).slice('ns_'.length)] ?? true,
        }),
      ),
    } as never,
    cls,
  );
}

async function connect(server: Server): Promise<Client> {
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}

async function clientFor(
  service: TenantMcpGatewayService,
  workspaces: McpWorkspace[],
) {
  const server = (
    service as unknown as {
      serverFor(p: Principal, w: McpWorkspace[]): Server;
    }
  ).serverFor(principal, workspaces);
  return connect(server);
}

const text = (result: unknown) =>
  (result as { content: { text: string }[] }).content[0].text;

describe('TenantMcpGatewayService', () => {
  it('reaches every visible workspace, later ones included, unless limited', async () => {
    const service = gateway({ 'ws-fin': READ, 'ws-hr': MANAGE });
    const all = await service.workspacesFor(principal, { workspaceIds: null });
    expect(all.map((w) => w.slug)).toEqual(['finance', 'hr']);

    const grown = gateway({
      'ws-fin': READ,
      'ws-hr': MANAGE,
      'ws-new': READ,
    });
    expect(
      (await grown.workspacesFor(principal, { workspaceIds: null })).map(
        (w) => w.slug,
      ),
    ).toEqual(['brand-new', 'finance', 'hr']);
    expect(
      (await grown.workspacesFor(principal, { workspaceIds: ['ws-fin'] })).map(
        (w) => w.slug,
      ),
    ).toEqual(['finance']);
  });

  it('leaves out workspaces the person cannot see or where MCP is off', async () => {
    const service = gateway(
      { 'ws-fin': READ, 'ws-hr': MANAGE },
      {
        'ws-hr': false,
      },
    );
    expect(
      (
        await service.workspacesFor(principal, {
          workspaceIds: ['ws-hr', 'ws-new'],
        })
      ).map((w) => w.slug),
    ).toEqual([]);
    expect(
      (await service.workspacesFor(principal, { workspaceIds: null })).map(
        (w) => w.slug,
      ),
    ).toEqual(['finance']);
  });

  it('lists list_workspaces and the tools allowed somewhere, with a workspace argument', async () => {
    const service = gateway({ 'ws-fin': READ });
    const client = await clientFor(
      service,
      await service.workspacesFor(principal, { workspaceIds: null }),
    );
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual([
      'list_workspaces',
      'search_sources',
    ]);
    expect(tools[1].inputSchema.properties).toHaveProperty('workspace');
  });

  it('runs a call in the only workspace, as the token person with their capabilities there', async () => {
    const service = gateway({ 'ws-fin': READ });
    const client = await clientFor(
      service,
      await service.workspacesFor(principal, { workspaceIds: null }),
    );
    const result = await client.callTool({
      name: 'search_sources',
      arguments: {},
    });
    expect(JSON.parse(text(result))).toEqual({
      schema: 'ns_ws-fin',
      actor: 'user:dana@mcp:tok-1',
      capabilities: ['source.view', 'workspace.view'],
    });
  });

  it('asks which workspace when several are available and none is named', async () => {
    const service = gateway({ 'ws-fin': READ, 'ws-hr': MANAGE });
    const client = await clientFor(
      service,
      await service.workspacesFor(principal, { workspaceIds: null }),
    );
    const result = await client.callTool({
      name: 'search_sources',
      arguments: {},
    });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/Ask the user which workspace/);

    const named = await client.callTool({
      name: 'create_source',
      arguments: { workspace: 'hr', name: 'x' },
    });
    expect(JSON.parse(text(named)).schema).toBe('ns_ws-hr');
  });

  it('refuses the very next call once a workspace is paused or MCP is switched off there', async () => {
    const mcpEnabled: Record<string, boolean> = {};
    const paused: Record<string, boolean> = {};
    const service = gateway({ 'ws-hr': MANAGE }, mcpEnabled, paused);
    const client = await clientFor(
      service,
      await service.workspacesFor(principal, { workspaceIds: null }),
    );

    paused['ws-hr'] = true;
    const change = await client.callTool({
      name: 'create_source',
      arguments: { name: 'x' },
    });
    expect(change.isError).toBe(true);
    expect(text(change)).toMatch(/hr is paused/);
    const read = await client.callTool({
      name: 'search_sources',
      arguments: {},
    });
    expect(read.isError).toBeFalsy();

    mcpEnabled['ws-hr'] = false;
    const off = await client.callTool({
      name: 'search_sources',
      arguments: {},
    });
    expect(off.isError).toBe(true);
    expect(text(off)).toBe('MCP is switched off in workspace hr.');
  });

  it('refuses a change where the person only reads, naming the permission', async () => {
    const service = gateway({ 'ws-fin': READ, 'ws-hr': MANAGE });
    const client = await clientFor(
      service,
      await service.workspacesFor(principal, { workspaceIds: null }),
    );
    const result = await client.callTool({
      name: 'create_source',
      arguments: { workspace: 'finance', name: 'x' },
    });
    expect(result.isError).toBe(true);
    expect(text(result)).toBe(
      'Not allowed: create_source needs the source.manage permission, which you do not have in workspace finance.',
    );
  });

  it('lists workspaces with what the person may do, and a default when there is one', async () => {
    const service = gateway({ 'ws-hr': MANAGE });
    const client = await clientFor(
      service,
      await service.workspacesFor(principal, { workspaceIds: null }),
    );
    const result = await client.callTool({
      name: 'list_workspaces',
      arguments: {},
    });
    expect(result.structuredContent).toEqual(
      expect.objectContaining({
        default: 'hr',
        workspaces: [
          expect.objectContaining({
            slug: 'hr',
            name: 'People',
            permissions: ['source.manage', 'source.view', 'workspace.view'],
          }),
        ],
      }),
    );
  });
});

describe('TenantMcpGatewayService over HTTP: both protocol eras on /mcp', () => {
  let httpServer: import('node:http').Server;
  let url: URL;

  beforeAll(async () => {
    const http = await import('node:http');
    const service = gateway({ 'ws-fin': READ, 'ws-hr': MANAGE });
    const internals = service as unknown as {
      tokens: unknown;
      identity: Record<string, unknown>;
    };
    internals.tokens = {
      authorize: (header: unknown) =>
        header === 'Bearer good'
          ? Promise.resolve({
              id: 'tok-1',
              tenantId: 't-1',
              ownerSub: 'dana',
              workspaceIds: null,
            })
          : Promise.reject(new UnauthorizedException()),
      markUsed: () => Promise.resolve(),
    };
    internals.identity.tenantPrincipalFor = () =>
      Promise.resolve({ principal });
    httpServer = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
      req.on('end', () => {
        void service.handle(req, res, raw ? JSON.parse(raw) : undefined);
      });
    });
    await new Promise<void>((resolve) => httpServer.listen(0, resolve));
    const { port } = httpServer.address() as { port: number };
    url = new URL(`http://127.0.0.1:${port}/mcp`);
  });

  afterAll(async () => {
    await new Promise((resolve) => httpServer.close(resolve));
  });

  const headers = { Authorization: 'Bearer good' };

  it('serves a 2025-era client (SDK 1.x, initialize handshake)', async () => {
    const { StreamableHTTPClientTransport } =
      await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
    const client = new Client({ name: 'legacy', version: '1' });
    await client.connect(
      new StreamableHTTPClientTransport(url, { requestInit: { headers } }),
    );
    const named = await client.callTool({
      name: 'create_source',
      arguments: { workspace: 'hr', name: 'x' },
    });
    expect(JSON.parse(text(named)).schema).toBe('ns_ws-hr');
    await client.close();
  });

  for (const mode of [{ pin: '2026-07-28' }, 'auto'] as const) {
    it(`serves a 2026-07-28 client (versionNegotiation ${JSON.stringify(mode)})`, async () => {
      const v2 = await import('@modelcontextprotocol/client');
      const client = new v2.Client(
        { name: 'modern', version: '1' },
        { versionNegotiation: { mode } },
      );
      await client.connect(
        new v2.StreamableHTTPClientTransport(url, { requestInit: { headers } }),
      );
      expect(client.getNegotiatedProtocolVersion()).toBe('2026-07-28');
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name)).toContain('list_workspaces');
      const asked = await client.callTool({
        name: 'search_sources',
        arguments: {},
      });
      expect(asked.isError).toBe(true);
      const named = await client.callTool({
        name: 'search_sources',
        arguments: { workspace: 'finance' },
      });
      expect(JSON.parse(text(named))).toMatchObject({
        schema: 'ns_ws-fin',
        actor: 'user:dana@mcp:tok-1',
      });
      await client.close();
    });
  }

  it('refuses a request without a valid token before either era is served', async () => {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer bad',
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toContain(
      'error="invalid_token"',
    );
  });
});

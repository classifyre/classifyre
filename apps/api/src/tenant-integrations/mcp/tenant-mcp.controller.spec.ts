import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { Capability } from '../../identity/capabilities';
import type {
  IdentityService,
  Principal,
} from '../../identity/identity.service';
import type { TenancyService } from '../../identity/tenancy.service';
import type {
  TenantMcpToken,
  TenantMcpTokensService,
  TenantTokenScope,
} from '../../identity/tenant-mcp-tokens.service';
import type { TenantMcpGatewayService } from './tenant-mcp-gateway.service';
import { TenantMcpController } from './tenant-mcp.controller';

function person(sub: string): Principal {
  return {
    sub,
    orgId: 'org',
    tenant: { id: 't-1' },
    groupIds: new Set(),
    grants: [],
    via: 'cookie',
    actor: { id: `user:${sub}`, ref: `user:${sub}` },
  } as unknown as Principal;
}

function stored(id: string, ownerSub: string): TenantMcpToken {
  return {
    id,
    tenantId: 't-1',
    ownerSub,
    name: `token ${id}`,
    tokenPreview: 'cfmcp_…',
    workspaceIds: ['ws-a'],
    lastUsedAt: null,
    revokedAt: null,
    createdAt: new Date('2026-12-01'),
    updatedAt: new Date('2026-12-01'),
  };
}

function setup(options: {
  caller: Principal;
  tenantCapabilities?: Capability[];
  visible?: string[];
  tokens?: TenantMcpToken[];
}) {
  const tokens = options.tokens ?? [];
  const find = (id: string, scope: TenantTokenScope) => {
    const token = tokens.find(
      (t) =>
        t.id === id &&
        t.tenantId === scope.tenantId &&
        (!scope.ownerSub || t.ownerSub === scope.ownerSub),
    );
    if (!token) throw new Error('not found');
    return token;
  };
  const service = {
    list: jest.fn(() => Promise.resolve(tokens)),
    get: jest.fn((id: string, scope: TenantTokenScope) =>
      Promise.resolve(find(id, scope)),
    ),
    create: jest.fn(
      (input: {
        tenantId: string;
        ownerSub: string;
        name: string;
        workspaceIds: string[] | null;
      }) =>
        Promise.resolve({
          token: { ...stored('new', input.ownerSub), ...input },
          plainTextToken: 'cfmcp_x.y',
        }),
    ),
    update: jest.fn(
      (id: string, scope: TenantTokenScope, change: Partial<TenantMcpToken>) =>
        Promise.resolve({ ...find(id, scope), ...change }),
    ),
    delete: jest.fn((id: string, scope: TenantTokenScope) =>
      Promise.resolve(find(id, scope)),
    ),
  };
  const recordTenantEvent = jest.fn(
    (..._args: [string, string, string, Record<string, unknown>]) =>
      Promise.resolve(),
  );
  const controller = new TenantMcpController(
    service as unknown as TenantMcpTokensService,
    { info: () => Promise.resolve(null) } as unknown as TenantMcpGatewayService,
    {
      recordTenantEvent,
      principalNames: () => Promise.resolve(new Map()),
    } as unknown as TenancyService,
    {
      authenticate: () => Promise.resolve(options.caller),
      tenantCapabilities: () => new Set(options.tenantCapabilities ?? []),
      visibleWorkspaces: () =>
        Promise.resolve(
          new Map((options.visible ?? []).map((id) => [id, new Set()])),
        ),
    } as unknown as IdentityService,
  );
  return { controller, service, recordTenantEvent };
}

const request = { raw: {} } as FastifyRequest;

describe('TenantMcpController', () => {
  it('creates a token for the caller, limited to workspaces they can see, and records it', async () => {
    const { controller, service, recordTenantEvent } = setup({
      caller: person('ann'),
      visible: ['ws-a', 'ws-b'],
    });

    const created = await controller.create(request, {
      name: '  Claude Desktop ',
      workspaceIds: ['ws-a', 'ws-a'],
    });

    expect(service.create).toHaveBeenCalledWith({
      tenantId: 't-1',
      ownerSub: 'ann',
      name: 'Claude Desktop',
      workspaceIds: ['ws-a'],
    });
    expect(created).toMatchObject({ mine: true, plainTextToken: 'cfmcp_x.y' });
    expect(recordTenantEvent).toHaveBeenCalledWith(
      't-1',
      'user:ann',
      'mcp.token.created',
      expect.objectContaining({ name: 'Claude Desktop', owner: 'user:ann' }),
    );
  });

  it('treats no or an empty workspace list as all workspaces', async () => {
    const { controller, service } = setup({ caller: person('ann') });

    await controller.create(request, { name: 'a' });
    await controller.create(request, { name: 'b', workspaceIds: [] });

    for (const [input] of service.create.mock.calls) {
      expect(input.workspaceIds).toBeNull();
    }
  });

  it('refuses a missing name and a workspace the caller cannot see', async () => {
    const { controller, service } = setup({
      caller: person('ann'),
      visible: ['ws-a'],
    });

    await expect(controller.create(request, { name: ' ' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      controller.create(request, { name: 'x', workspaceIds: ['ws-hidden'] }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      controller.create(request, {
        name: 'x',
        workspaceIds: 'ws-a' as unknown as string[],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('lists only the caller’s own tokens unless they manage the tenant’s access', async () => {
    const own = setup({ caller: person('ann') });
    await own.controller.list(request);
    expect(own.service.list).toHaveBeenCalledWith({
      tenantId: 't-1',
      ownerSub: 'ann',
    });

    const admin = setup({
      caller: person('root'),
      tenantCapabilities: ['tenant.access.manage'],
    });
    await admin.controller.list(request);
    expect(admin.service.list).toHaveBeenCalledWith({ tenantId: 't-1' });
  });

  it('lets an access manager revoke or delete someone else’s token, and nothing more', async () => {
    const { controller, service, recordTenantEvent } = setup({
      caller: person('root'),
      tenantCapabilities: ['tenant.access.manage'],
      visible: ['ws-a', 'ws-b'],
      tokens: [stored('bo-1', 'bo')],
    });

    for (const change of [
      { isActive: true },
      { name: 'renamed' },
      { workspaceIds: null },
      { isActive: false, workspaceIds: ['ws-b'] },
    ]) {
      await expect(controller.update(request, 'bo-1', change)).rejects.toThrow(
        ForbiddenException,
      );
    }
    expect(service.update).not.toHaveBeenCalled();

    await controller.update(request, 'bo-1', { isActive: false });
    expect(service.update).toHaveBeenCalledWith(
      'bo-1',
      { tenantId: 't-1' },
      expect.objectContaining({ isActive: false }),
    );
    await controller.remove(request, 'bo-1');
    expect(service.delete).toHaveBeenCalled();
    expect(recordTenantEvent.mock.calls.map((call) => call[2])).toEqual([
      'mcp.token.updated',
      'mcp.token.deleted',
    ]);
    expect(recordTenantEvent).toHaveBeenLastCalledWith(
      't-1',
      'user:root',
      'mcp.token.deleted',
      expect.objectContaining({ tokenId: 'bo-1', owner: 'user:bo' }),
    );
  });

  it('lets an owner change their own token and keep a workspace they no longer see', async () => {
    const { controller, service } = setup({
      caller: person('bo'),
      visible: ['ws-b'],
      tokens: [stored('bo-1', 'bo')],
    });

    await controller.update(request, 'bo-1', {
      name: 'Cursor',
      isActive: true,
      workspaceIds: ['ws-a', 'ws-b'],
    });

    expect(service.update).toHaveBeenCalledWith(
      'bo-1',
      { tenantId: 't-1', ownerSub: 'bo' },
      { name: 'Cursor', isActive: true, workspaceIds: ['ws-a', 'ws-b'] },
    );
  });
});

import type { FastifyRequest } from 'fastify';
import type { ActorContextService } from '../../identity/actor-context.service';
import type { Capability } from '../../identity/capabilities';
import { grantApplies } from '../../identity/grant-evaluation';
import type {
  IdentityService,
  Principal,
} from '../../identity/identity.service';
import type { TenancyService } from '../../identity/tenancy.service';
import type {
  TenantMcpToken,
  TenantMcpTokensService,
} from '../../identity/tenant-mcp-tokens.service';
import type { TenantMcpGatewayService } from './tenant-mcp-gateway.service';
import { WorkspaceMcpConnectionsController } from './workspace-mcp-connections.controller';

const WS = 'ws-a';

function person(sub: string, grants: Principal['grants'] = []): Principal {
  return {
    sub,
    orgId: 'org',
    tenant: { id: 't-1' },
    groupIds: new Set(),
    grants,
    via: 'cookie',
    actor: { id: `user:${sub}`, ref: `user:${sub}` },
  } as unknown as Principal;
}

const grant = (roleKey: string, scopeType: string, scopeId: string) =>
  ({ roleKey, scopeType, scopeId }) as unknown as Principal['grants'][number];

function token(
  id: string,
  ownerSub: string,
  workspaceIds: string[] | null = null,
  revoked = false,
): TenantMcpToken {
  return {
    id,
    tenantId: 't-1',
    ownerSub,
    name: `token ${id}`,
    tokenPreview: 'cfmcp_…',
    workspaceIds,
    lastUsedAt: null,
    revokedAt: revoked ? new Date() : null,
    createdAt: new Date('2026-12-01'),
    updatedAt: new Date('2026-12-01'),
  };
}

const VIEW: Capability[] = ['workspace.view', 'source.view', 'access.view'];
const MANAGE: Capability[] = [...VIEW, 'source.manage'];

function setup(options: {
  caller: Principal;
  people: Record<
    string,
    { principal: Principal; capabilities: Capability[] | null }
  >;
  tokens: TenantMcpToken[];
}) {
  const list = jest.fn((scope: { ownerSub?: string }) =>
    Promise.resolve(
      options.tokens.filter(
        (t) => !scope.ownerSub || t.ownerSub === scope.ownerSub,
      ),
    ),
  );
  const capabilitiesOf = (sub: string) => options.people[sub]?.capabilities;
  const identity = {
    authenticate: () => Promise.resolve(options.caller),
    capabilitiesIn: (p: Principal) => {
      const caps = capabilitiesOf(p.sub);
      return Promise.resolve(caps ? new Set(caps) : null);
    },
    // As IdentityService.rolesIn: the grants that apply here, the owner
    // group's lineage being ['g-owner'].
    rolesIn: (sub: string, _tenantId: string, namespaceId: string) => {
      const someone = options.people[sub];
      const caps = capabilitiesOf(sub);
      if (!someone || !caps?.includes('workspace.view')) {
        return Promise.resolve(null);
      }
      const roleKeys = new Set(
        someone.principal.grants
          .filter((g) =>
            grantApplies(g, { namespaceId, ownerLineage: ['g-owner'] }),
          )
          .map((g) => g.roleKey),
      );
      return Promise.resolve({
        capabilities: new Set(caps),
        roleKeys: [...roleKeys],
      });
    },
  } as unknown as IdentityService;
  const controller = new WorkspaceMcpConnectionsController(
    { list } as unknown as TenantMcpTokensService,
    {
      tools: () =>
        Promise.resolve([
          { name: 'search_sources', annotations: { readOnlyHint: true } },
          { name: 'create_source', annotations: { readOnlyHint: false } },
        ]),
      info: () => Promise.resolve({ mcpEnabled: true }),
    } as unknown as TenantMcpGatewayService,
    {
      principalNames: (subs: string[]) =>
        Promise.resolve(
          new Map(subs.map((s) => [s, { displayName: s.toUpperCase() }])),
        ),
    } as unknown as TenancyService,
    { workspaceId: () => WS } as unknown as ActorContextService,
    identity,
  );
  return { controller, list };
}

const request = { raw: {} } as FastifyRequest;

describe('WorkspaceMcpConnectionsController', () => {
  it('lists the tokens reaching the workspace: own first, with roles and tool counts', async () => {
    const caller = person('ann', [grant('workspace-admin', 'workspace', WS)]);
    const bo = person('bo', [
      grant('viewer', 'group', 'g-owner'),
      grant('data-reader', 'asset', 'table-1'),
    ]);
    const { controller } = setup({
      caller,
      people: {
        ann: { principal: caller, capabilities: MANAGE },
        bo: { principal: bo, capabilities: VIEW },
        cy: { principal: person('cy'), capabilities: null },
      },
      tokens: [
        token('b1', 'bo'),
        token('a1', 'ann', [WS]),
        token('a2', 'ann', ['ws-other']),
        token('c1', 'cy'),
        token('b2', 'bo', null, true),
      ],
    });

    const result = await controller.list(request);

    expect(result.showsEveryone).toBe(true);
    expect(result.totalTools).toBe(2);
    expect(result.connections.map((c) => c.id)).toEqual(['a1', 'b1', 'b2']);
    const [ann, bo1, bo2] = result.connections;
    expect(ann).toMatchObject({
      mine: true,
      allWorkspaces: false,
      roles: [{ key: 'workspace-admin', title: 'Workspace admin' }],
      readTools: 1,
      changeTools: 1,
      ownerName: 'ANN',
    });
    // Grants on a single table are not workspace roles.
    expect(bo1).toMatchObject({
      mine: false,
      allWorkspaces: true,
      roles: [{ key: 'viewer', title: 'Viewer' }],
      readTools: 1,
      changeTools: 0,
    });
    expect(bo2.isActive).toBe(false);
  });

  it("shows only the caller's own connections to someone who cannot see access", async () => {
    const caller = person('bo', [grant('viewer', 'workspace', WS)]);
    const { controller, list } = setup({
      caller,
      people: {
        bo: {
          principal: caller,
          capabilities: ['workspace.view', 'source.view'],
        },
        ann: { principal: person('ann'), capabilities: MANAGE },
      },
      tokens: [token('a1', 'ann'), token('b1', 'bo')],
    });

    const result = await controller.list(request);

    expect(list).toHaveBeenCalledWith({ tenantId: 't-1', ownerSub: 'bo' });
    expect(result.showsEveryone).toBe(false);
    expect(result.connections.map((c) => c.id)).toEqual(['b1']);
  });
});

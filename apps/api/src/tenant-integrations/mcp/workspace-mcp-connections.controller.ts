import { Controller, Get, Inject, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { Requires, SignedInOnly } from '../../identity/access.decorators';
import { ActorContextService } from '../../identity/actor-context.service';
import type { Capability } from '../../identity/capabilities';
import type { IdentityService } from '../../identity/identity.service';
import { IDENTITY } from '../../identity/identity.tokens';
import { BUILT_IN_ROLES } from '../../identity/roles';
import { TenancyService } from '../../identity/tenancy.service';
import { TenantMcpTokensService } from '../../identity/tenant-mcp-tokens.service';
import { TenantMcpGatewayService } from './tenant-mcp-gateway.service';
import { toolCapability } from './tenant-mcp-routing';
import {
  McpConnectionRoleDto,
  WorkspaceMcpConnectionDto,
  WorkspaceMcpConnectionsDto,
} from './tenant-mcp.dto';

const ROLE_TITLES = new Map<string, string>(
  BUILT_IN_ROLES.map((role) => [role.key, role.title]),
);

interface OwnerHere {
  roles: McpConnectionRoleDto[];
  readTools: number;
  changeTools: number;
}

/**
 * A workspace's view of tenant MCP: whose tokens reach it and what each of
 * those people may do here. Read-only: tokens are managed on the person's own
 * page (`/account/mcp`). People who can see the workspace's access see
 * everyone's connections; others only their own.
 */
@ApiTags('MCP')
@Controller('mcp-connections')
@Requires('workspace.view')
@SignedInOnly()
export class WorkspaceMcpConnectionsController {
  constructor(
    private readonly tokens: TenantMcpTokensService,
    private readonly gateway: TenantMcpGatewayService,
    private readonly tenancy: TenancyService,
    private readonly actors: ActorContextService,
    @Inject(IDENTITY) private readonly identity: IdentityService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'MCP connections that reach this workspace',
    description:
      'Tokens whose person can open this workspace and that reach it, with the roles that person holds here and how many MCP tools they may use to read and to change.',
  })
  @ApiOkResponse({ type: WorkspaceMcpConnectionsDto })
  async list(
    @Req() request: FastifyRequest,
  ): Promise<WorkspaceMcpConnectionsDto> {
    const principal = await this.identity.authenticate(request.raw);
    const namespaceId = this.actors.workspaceId()!;
    const mine = await this.identity.capabilitiesIn(principal, namespaceId);
    const showsEveryone = mine?.has('access.view') ?? false;

    const [tokens, tools, info] = await Promise.all([
      this.tokens.list({
        tenantId: principal.tenant.id,
        ownerSub: showsEveryone ? undefined : principal.sub,
      }),
      this.gateway.tools(),
      this.gateway.info(namespaceId),
    ]);
    const reaching = tokens.filter(
      (token) =>
        !token.workspaceIds || token.workspaceIds.includes(namespaceId),
    );

    const owners = new Map<string, OwnerHere | null>();
    for (const sub of new Set(reaching.map((token) => token.ownerSub))) {
      owners.set(
        sub,
        await this.ownerHere(
          principal.tenant.id,
          sub,
          namespaceId,
          (capabilities) => {
            let readTools = 0;
            let changeTools = 0;
            for (const tool of tools) {
              const capability = toolCapability(tool);
              if (!capability || !capabilities.has(capability)) continue;
              if (tool.annotations?.readOnlyHint === true) readTools++;
              else changeTools++;
            }
            return { readTools, changeTools };
          },
        ),
      );
    }
    const names = await this.tenancy.principalNames([...owners.keys()]);

    const connections: WorkspaceMcpConnectionDto[] = [];
    for (const token of reaching) {
      const here = owners.get(token.ownerSub);
      if (!here) continue;
      connections.push({
        id: token.id,
        name: token.name,
        owner: `user:${token.ownerSub}`,
        ownerName: names.get(token.ownerSub)?.displayName ?? null,
        mine: token.ownerSub === principal.sub,
        isActive: token.revokedAt === null,
        allWorkspaces: !token.workspaceIds,
        ...here,
        lastUsedAt: token.lastUsedAt,
        createdAt: token.createdAt,
      });
    }
    connections.sort(
      (a, b) =>
        Number(b.mine) - Number(a.mine) ||
        Number(b.isActive) - Number(a.isActive) ||
        (a.ownerName ?? a.owner).localeCompare(b.ownerName ?? b.owner) ||
        a.name.localeCompare(b.name),
    );

    return {
      mcpEnabled: info?.mcpEnabled ?? false,
      showsEveryone,
      totalTools: tools.length,
      connections,
    };
  }

  /** The person's roles and tools here, or null when they cannot open it. */
  private async ownerHere(
    tenantId: string,
    sub: string,
    namespaceId: string,
    count: (capabilities: ReadonlySet<Capability>) => {
      readTools: number;
      changeTools: number;
    },
  ): Promise<OwnerHere | null> {
    const here = await this.identity.rolesIn(sub, tenantId, namespaceId);
    if (!here) return null;
    return {
      roles: here.roleKeys.map((key) => ({
        key,
        title: ROLE_TITLES.get(key) ?? key,
      })),
      ...count(here.capabilities),
    };
  }
}

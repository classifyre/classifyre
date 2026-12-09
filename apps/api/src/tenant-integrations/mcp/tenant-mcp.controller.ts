import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { McpOverviewResponseDto } from '../../dto/mcp-settings.dto';
import { Requires, SignedInOnly } from '../../identity/access.decorators';
import type {
  IdentityService,
  Principal,
} from '../../identity/identity.service';
import { IDENTITY } from '../../identity/identity.tokens';
import { TenancyService } from '../../identity/tenancy.service';
import {
  TenantMcpTokensService,
  type TenantMcpToken,
  type TenantTokenScope,
} from '../../identity/tenant-mcp-tokens.service';
import { mcpOverview } from '../../mcp-overview';
import { TenantMcpGatewayService } from './tenant-mcp-gateway.service';
import {
  CreateTenantMcpTokenDto,
  TenantMcpTokenCreatedDto,
  TenantMcpTokenDto,
  TenantMcpWorkspaceDto,
  UpdateTenantMcpTokenDto,
} from './tenant-mcp.dto';

const MAX_NAME_LENGTH = 120;

/**
 * Tenant MCP tokens (docs/prd/IAM-access-management.md §8.3): every signed-in
 * member of a tenant may have their own; a token does what its person may do.
 * People who manage the tenant's access see and revoke everyone's.
 * `tenant` is a reserved first path segment: these routes are not
 * workspace-scoped.
 */
@ApiTags('MCP')
@Controller('tenant/mcp')
@Requires('workspace.view')
@SignedInOnly()
export class TenantMcpController {
  constructor(
    private readonly tokens: TenantMcpTokensService,
    private readonly gateway: TenantMcpGatewayService,
    private readonly tenancy: TenancyService,
    @Inject(IDENTITY) private readonly identity: IdentityService,
  ) {}

  private principal(request: FastifyRequest): Promise<Principal> {
    return this.identity.authenticate(request.raw);
  }

  /** The caller's own tokens, or every token of the tenant for its access managers. */
  private scope(principal: Principal): TenantTokenScope {
    return this.identity
      .tenantCapabilities(principal)
      .has('tenant.access.manage')
      ? { tenantId: principal.tenant.id }
      : { tenantId: principal.tenant.id, ownerSub: principal.sub };
  }

  @Get('overview')
  @ApiOperation({ summary: 'How MCP clients connect to this tenant' })
  @ApiOkResponse({ type: McpOverviewResponseDto })
  overview(): McpOverviewResponseDto {
    return mcpOverview();
  }

  @Get('workspaces')
  @ApiOperation({
    summary: 'Workspaces the caller can see, to limit a token to',
  })
  @ApiOkResponse({ type: [TenantMcpWorkspaceDto] })
  async workspaces(
    @Req() request: FastifyRequest,
  ): Promise<TenantMcpWorkspaceDto[]> {
    const principal = await this.principal(request);
    const visible = await this.identity.visibleWorkspaces(principal);
    const rows: TenantMcpWorkspaceDto[] = [];
    for (const id of visible.keys()) {
      const info = await this.gateway.info(id);
      if (!info) continue;
      rows.push({
        id,
        slug: info.slug,
        name: info.name,
        mcpEnabled: info.mcpEnabled,
        paused: info.paused,
      });
    }
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  }

  @Get('tokens')
  @ApiOperation({
    summary:
      'MCP tokens: your own, or the whole tenant’s for its access managers',
  })
  @ApiOkResponse({ type: [TenantMcpTokenDto] })
  async list(@Req() request: FastifyRequest): Promise<TenantMcpTokenDto[]> {
    const principal = await this.principal(request);
    return this.present(
      principal,
      await this.tokens.list(this.scope(principal)),
    );
  }

  @Post('tokens')
  @ApiOperation({
    summary: 'Create an MCP token; the token is returned once',
  })
  @ApiBody({ type: CreateTenantMcpTokenDto })
  @ApiOkResponse({ type: TenantMcpTokenCreatedDto })
  async create(
    @Req() request: FastifyRequest,
    @Body() body: CreateTenantMcpTokenDto,
  ): Promise<TenantMcpTokenCreatedDto> {
    const principal = await this.principal(request);
    const created = await this.tokens.create({
      tenantId: principal.tenant.id,
      ownerSub: principal.sub,
      name: this.name(body?.name),
      workspaceIds: await this.workspaceIds(principal, body?.workspaceIds),
    });
    await this.record(principal, 'mcp.token.created', created.token);
    const [token] = await this.present(principal, [created.token]);
    return { ...token, plainTextToken: created.plainTextToken };
  }

  @Patch('tokens/:id')
  @ApiOperation({ summary: 'Rename, revoke, restore or re-limit an MCP token' })
  @ApiBody({ type: UpdateTenantMcpTokenDto })
  @ApiOkResponse({ type: TenantMcpTokenDto })
  async update(
    @Req() request: FastifyRequest,
    @Param('id') id: string,
    @Body() body: UpdateTenantMcpTokenDto,
  ): Promise<TenantMcpTokenDto> {
    const principal = await this.principal(request);
    const scope = this.scope(principal);
    const current = await this.tokens.get(id, scope);
    if (body?.isActive !== undefined && typeof body.isActive !== 'boolean') {
      throw new BadRequestException('isActive must be true or false.');
    }
    // Someone else's token may only be stopped: never restored, renamed or
    // pointed at more workspaces, which would act for its owner unasked.
    if (
      current.ownerSub !== principal.sub &&
      (body?.isActive !== false ||
        body?.name !== undefined ||
        body?.workspaceIds !== undefined)
    ) {
      throw new ForbiddenException(
        "Only a token's owner can change it; you can revoke or delete it.",
      );
    }
    const updated = await this.tokens.update(id, scope, {
      name: body?.name === undefined ? undefined : this.name(body.name),
      isActive: body?.isActive,
      workspaceIds:
        body?.workspaceIds === undefined
          ? undefined
          : await this.workspaceIds(
              principal,
              body.workspaceIds,
              current.workspaceIds ?? [],
            ),
    });
    await this.record(principal, 'mcp.token.updated', updated, {
      changed: Object.keys(body ?? {}).filter((key) =>
        ['name', 'isActive', 'workspaceIds'].includes(key),
      ),
    });
    const [token] = await this.present(principal, [updated]);
    return token;
  }

  @Delete('tokens/:id')
  @ApiOperation({ summary: 'Delete an MCP token; it stops working at once' })
  @ApiOkResponse({ schema: { example: { deleted: true } } })
  async remove(
    @Req() request: FastifyRequest,
    @Param('id') id: string,
  ): Promise<{ deleted: true }> {
    const principal = await this.principal(request);
    const deleted = await this.tokens.delete(id, this.scope(principal));
    await this.record(principal, 'mcp.token.deleted', deleted);
    return { deleted: true };
  }

  /** Tenant activity: who made, changed or deleted which token, and whose. */
  private record(
    principal: Principal,
    action: string,
    token: TenantMcpToken,
    extra: Record<string, unknown> = {},
  ): Promise<void> {
    return this.tenancy.recordTenantEvent(
      principal.tenant.id,
      principal.actor.ref,
      action,
      {
        tokenId: token.id,
        name: token.name,
        owner: `user:${token.ownerSub}`,
        isActive: token.revokedAt === null,
        workspaceIds: token.workspaceIds,
        ...extra,
      },
    );
  }

  /** No global ValidationPipe: the body is checked here. */
  private name(value: unknown): string {
    const name = typeof value === 'string' ? value.trim() : '';
    if (!name || name.length > MAX_NAME_LENGTH) {
      throw new BadRequestException(
        `A token needs a name of 1 to ${MAX_NAME_LENGTH} characters.`,
      );
    }
    return name;
  }

  /**
   * The workspaces a token is limited to: null (or empty) for all. Each must
   * be one the caller can see; ids the token already had may stay, so an
   * access manager can rename someone's token without seeing all of theirs.
   */
  private async workspaceIds(
    principal: Principal,
    value: unknown,
    kept: string[] = [],
  ): Promise<string[] | null> {
    if (value === undefined || value === null) return null;
    if (!Array.isArray(value) || value.some((id) => typeof id !== 'string')) {
      throw new BadRequestException('workspaceIds must be a list of ids.');
    }
    const ids = [...new Set(value as string[])];
    if (ids.length === 0) return null;
    const visible = await this.identity.visibleWorkspaces(principal);
    const unknown = ids.filter((id) => !visible.has(id) && !kept.includes(id));
    if (unknown.length > 0) {
      throw new BadRequestException(
        `Unknown workspace id(s): ${unknown.join(', ')}`,
      );
    }
    return ids;
  }

  private async present(
    principal: Principal,
    tokens: TenantMcpToken[],
  ): Promise<TenantMcpTokenDto[]> {
    const names = await this.tenancy.principalNames([
      ...new Set(tokens.map((token) => token.ownerSub)),
    ]);
    return tokens.map((token) => ({
      id: token.id,
      name: token.name,
      owner: `user:${token.ownerSub}`,
      ownerName: names.get(token.ownerSub)?.displayName ?? null,
      mine: token.ownerSub === principal.sub,
      tokenPreview: token.tokenPreview,
      isActive: token.revokedAt === null,
      workspaceIds: token.workspaceIds,
      lastUsedAt: token.lastUsedAt,
      revokedAt: token.revokedAt,
      createdAt: token.createdAt,
      updatedAt: token.updatedAt,
    }));
  }
}

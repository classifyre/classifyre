import { Inject, Injectable, Logger } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { PrismaService } from '../prisma.service';
import { CLS_ORG_ID, CLS_TENANT_ID } from './iam-access-policy';
import type { IdentityService } from './identity.service';
import { IDENTITY } from './identity.tokens';
import {
  parseActorRef,
  type ActorRefKind,
  type DelegationKind,
} from './actor-ref';
import { TenancyService } from './tenancy.service';
import { TenantMcpTokensService } from './tenant-mcp-tokens.service';

export interface ResolvedActor {
  ref: string;
  kind: ActorRefKind;
  displayName: string;
  /** For a delegated action: the token it came through. */
  viaDisplayName?: string;
  /** `mcp` (an MCP token) or `sql` (a SQL connection). */
  viaKind?: DelegationKind;
  /** For a group: its path in the tenant (`/finance/controlling`). */
  path?: string;
}

const AGENT_NAMES: Record<string, string> = { autopilot: 'Autopilot' };
const MAX_REFS = 200;
/** What stands in for a name nobody knows (any more). */
const NO_NAME = new Set([
  'System',
  'Former member',
  'Removed group',
  'Deleted agent',
  'Deleted MCP token',
]);

/**
 * Turns actor references into what the UI shows (§11.2). Self-declared names
 * are their own display name; MCP tokens are named after the token, also
 * once it is revoked or deleted. Signed-in people (`user:`) are named from
 * `iam_principals`, written at sign-in. Groups (`group:`) are named from the
 * tenant's groups in the identity server.
 */
@Injectable()
export class ActorDirectoryService {
  private readonly logger = new Logger(ActorDirectoryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenancy: TenancyService,
    private readonly mcpTokens: TenantMcpTokensService,
    private readonly cls: ClsService,
    @Inject(IDENTITY) private readonly identity: IdentityService,
  ) {}

  /** Groups of the request's tenant by id; empty outside a signed-in workspace request. */
  private async groupsById(
    wanted: boolean,
  ): Promise<Map<string, { name: string; path: string }>> {
    const orgId =
      wanted && this.cls.isActive()
        ? this.cls.get<string>(CLS_ORG_ID)
        : undefined;
    if (!orgId) return new Map();
    try {
      const groups = await this.identity.membership.groups(orgId);
      return new Map(
        groups.map((group) => [
          group.id,
          { name: group.name, path: group.path },
        ]),
      );
    } catch (error) {
      this.logger.warn(`Group names unavailable: ${String(error)}`);
      return new Map();
    }
  }

  /**
   * The names of who acted, by reference, for what leaves Classifyre: the
   * person, or the agent when one worked with a person's rights. Whoever has
   * no name (any more) is left out.
   */
  async namesOf(
    refs: string[],
    tenantId: string,
  ): Promise<Map<string, string>> {
    const names = new Map<string, string>();
    const unique = [...new Set(refs)];
    for (let at = 0; at < unique.length; at += MAX_REFS) {
      const actors = await this.resolve(unique.slice(at, at + MAX_REFS), {
        tenantId,
      });
      for (const actor of actors) {
        const name =
          actor.viaKind === 'agent' ? actor.viaDisplayName : actor.displayName;
        if (name && !NO_NAME.has(name)) names.set(actor.ref, name);
      }
    }
    return names;
  }

  /**
   * `inWorkspace: false` outside a workspace: there are no SQL connections to
   * name there, so they are not looked up. MCP tokens belong to the tenant.
   */
  async resolve(
    refs: string[],
    options: { inWorkspace?: boolean; tenantId?: string } = {},
  ): Promise<ResolvedActor[]> {
    // MCP tokens are named only within the caller's own tenant, and never
    // for visitors: a token id alone must not reveal another tenant's names.
    const tenantId =
      options.tenantId ??
      (this.cls.isActive() ? this.cls.get<string>(CLS_TENANT_ID) : undefined);
    const unique = [...new Set(refs.filter(Boolean))].slice(0, MAX_REFS);
    const parsed = unique.map((ref) => ({ ref, ...parseActorRef(ref) }));

    const tokenIds = [
      ...new Set(
        parsed.flatMap((actor) => [
          ...(actor.kind === 'mcp' ? [actor.id] : []),
          ...(actor.via?.kind === 'mcp' ? [actor.via.id] : []),
        ]),
      ),
    ];
    const connectionIds = [
      ...new Set(
        parsed.flatMap((actor) =>
          actor.via?.kind === 'sql' ? [actor.via.id] : [],
        ),
      ),
    ];
    const agentIds = [
      ...new Set(
        parsed.flatMap((actor) => [
          ...(actor.kind === 'agent' ? [actor.id] : []),
          ...(actor.via?.kind === 'agent' ? [actor.via.id] : []),
        ]),
      ),
    ];
    const workflowIds = [
      ...new Set(
        parsed.flatMap((actor) =>
          actor.via?.kind === 'workflow' ? [actor.via.id] : [],
        ),
      ),
    ];
    const inWorkspace = options.inWorkspace !== false;
    const named: Promise<{ id: string; name: string }[]>[] = [
      tokenIds.length && tenantId
        ? this.mcpTokens
            .names(tokenIds, tenantId)
            .then((names) => [...names].map(([id, name]) => ({ id, name })))
        : Promise.resolve([]),
      connectionIds.length && inWorkspace
        ? this.prisma.dataConnection.findMany({
            where: { id: { in: connectionIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
      agentIds.length && inWorkspace
        ? this.prisma.agent
            .findMany({
              where: { id: { in: agentIds } },
              select: { id: true, name: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
      workflowIds.length && inWorkspace
        ? this.prisma.workflow
            .findMany({
              where: { id: { in: workflowIds } },
              select: { id: true, name: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
    ];
    const [tokens, connections, agents, workflows] = await Promise.all(named);
    const tokenName = new Map(tokens.map((token) => [token.id, token.name]));
    const connectionName = new Map(
      connections.map((connection) => [connection.id, connection.name]),
    );
    const agentName = new Map(agents.map((agent) => [agent.id, agent.name]));
    const workflowName = new Map(
      workflows.map((workflow) => [workflow.id, workflow.name]),
    );
    const people = await this.tenancy.principalNames([
      ...new Set(
        parsed
          .filter((actor) => actor.kind === 'user')
          .map((actor) => actor.id),
      ),
    ]);
    const groups = await this.groupsById(
      parsed.some((actor) => actor.kind === 'group'),
    );
    const nameOfToken = (id: string) =>
      tokenName.get(id) ?? 'Deleted MCP token';

    return parsed.map((actor) => ({
      ref: actor.ref,
      kind: actor.kind,
      displayName:
        actor.kind === 'mcp'
          ? nameOfToken(actor.id)
          : actor.kind === 'agent'
            ? (agentName.get(actor.id) ??
              AGENT_NAMES[actor.id] ??
              'Deleted agent')
            : actor.kind === 'system'
              ? 'System'
              : actor.kind === 'user'
                ? (people.get(actor.id)?.displayName ?? 'Former member')
                : actor.kind === 'group'
                  ? (groups.get(actor.id)?.name ?? 'Removed group')
                  : actor.id,
      ...(actor.via
        ? {
            viaKind: actor.via.kind,
            viaDisplayName:
              actor.via.kind === 'sql'
                ? (connectionName.get(actor.via.id) ?? 'Deleted SQL connection')
                : actor.via.kind === 'agent'
                  ? (agentName.get(actor.via.id) ?? 'Deleted agent')
                  : actor.via.kind === 'workflow'
                    ? (workflowName.get(actor.via.id) ?? 'Deleted workflow')
                    : nameOfToken(actor.via.id),
          }
        : {}),
      ...(actor.kind === 'group' && groups.get(actor.id)
        ? { path: groups.get(actor.id)!.path }
        : {}),
    }));
  }
}

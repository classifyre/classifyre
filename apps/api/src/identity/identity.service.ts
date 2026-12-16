import { Injectable, Logger } from '@nestjs/common';
import type { DelegationKind } from './actor-ref';
import type { Actor } from './actor';
import type { Capability } from './capabilities';
import { directorySignInDue } from './directory-sign-in';
import {
  canCreateWorkspaceFor,
  capabilitiesInWorkspace,
  resourceGrantsInWorkspace,
  tenantCapabilities,
} from './grant-evaluation';
import {
  RESOURCE_GRANTABLE_CAPABILITIES,
  type ResourceGrants,
} from './access-policy';
import type { IamConfig } from './iam-config';
import {
  InvalidTokenError,
  JwtVerifier,
  type VerifiedClaims,
} from './jwt-verifier';
import {
  MembershipService,
  type Membership,
  type OrgGroup,
} from './membership.service';
import { grantApplies } from './grant-evaluation';
import { TenancyService, type Grant, type Tenant } from './tenancy.service';

/** The browser's session cookie (set by the web app in step 6). */
export const SESSION_COOKIE = 'cf_session';

export interface Principal {
  /** Keycloak subject id of the signed-in person; never a group or actor ref. */
  sub: string;
  actor: Actor;
  tenant: Tenant;
  orgId: string;
  groupIds: Set<string>;
  grants: Grant[];
  /** How the token arrived: a cookie needs a same-origin check on writes. */
  via: 'bearer' | 'cookie';
  /**
   * Someone who has not signed in: `sub` is empty and there are no grants;
   * they read the public workspaces of the first tenant, nothing else.
   */
  visitor?: true;
}

/** Why someone has no access to a workspace now; callers word it. */
export type AccessRefusal = 'no-access' | 'directory-sign-in';

/** A person's access to one workspace as it is now, whoever asks. */
export interface PersonAccess extends Pick<
  Principal,
  'sub' | 'tenant' | 'orgId' | 'groupIds' | 'grants'
> {
  displayName: string | null;
  capabilities: Set<Capability>;
}

/**
 * Why a request is not signed in, as the API's 401 `code`. All but
 * `SIGN_IN_REQUIRED` are signed-in people whom renewing the session would not
 * help, so the web shows them a page saying why instead of retrying.
 */
export type AuthenticationCode =
  | 'SIGN_IN_REQUIRED'
  | 'NO_TENANT'
  | 'CHOOSE_TENANT'
  | 'TENANT_SUSPENDED'
  | 'TENANT_DELETED'
  | 'TENANT_REPLACED'
  | 'DIRECTORY_SIGN_IN_REQUIRED';

/** The realm role that opens the Platform page (docs/prd/TEN §4.7). */
export const OPERATOR_ROLE = 'classifyre-operator';

/**
 * Someone who manages tenants (docs/prd/TEN §4.7). Needs no tenant: an
 * operator sees tenants, never their workspaces, unless also a member.
 */
export interface Operator {
  sub: string;
  actor: Actor;
  via: 'bearer' | 'cookie';
}

export class AuthenticationError extends Error {
  constructor(
    message: string,
    readonly code: AuthenticationCode = 'SIGN_IN_REQUIRED',
  ) {
    super(message);
  }
}

interface RequestLike {
  headers?: Record<string, unknown>;
  classifyrePrincipal?: Principal | null;
  classifyreOperator?: Operator | null;
}

function header(headers: Record<string, unknown> | undefined, name: string) {
  const value = headers?.[name];
  return Array.isArray(value) ? (value[0] as unknown) : value;
}

/** The access token of a request: `Authorization: Bearer` or the session cookie. */
export function tokenOf(
  headers: Record<string, unknown> | undefined,
): { token: string; via: 'bearer' | 'cookie' } | null {
  const authorization = header(headers, 'authorization');
  if (typeof authorization === 'string') {
    const [scheme, token] = authorization.trim().split(/\s+/, 2);
    // MCP tokens are not identity-server tokens; the MCP endpoint owns them.
    if (
      scheme?.toLowerCase() === 'bearer' &&
      token &&
      !/^(?:cfmcp|inmcp)_/.test(token)
    ) {
      return { token, via: 'bearer' };
    }
  }
  const cookie = header(headers, 'cookie');
  if (typeof cookie === 'string') {
    for (const part of cookie.split(';')) {
      const [name, ...rest] = part.trim().split('=');
      if (name === SESSION_COOKIE && rest.length > 0) {
        return { token: decodeURIComponent(rest.join('=')), via: 'cookie' };
      }
    }
  }
  return null;
}

/** The single tenant a token was issued for (`organization` claim). */
function tenantAliases(claim: unknown): string[] {
  return Array.isArray(claim)
    ? claim.filter((value): value is string => typeof value === 'string')
    : claim && typeof claim === 'object'
      ? Object.keys(claim)
      : [];
}

export function tenantAliasOf(claim: unknown): string | null {
  const aliases = tenantAliases(claim);
  return aliases.length === 1 ? aliases[0] : null;
}

function tenantCount(claim: unknown): number {
  return tenantAliases(claim).length;
}

/**
 * Who a signed-in request is and what they may do (docs/prd §8.1, §10).
 * Only constructed with sign-in on.
 */
@Injectable()
export class IdentityService {
  private readonly logger = new Logger(IdentityService.name);
  private readonly verifier: Pick<JwtVerifier, 'verify'>;

  constructor(
    readonly config: IamConfig,
    /** Also the identity server's admin client for {@link PeopleService}. */
    readonly membership: MembershipService,
    private readonly tenancy: TenancyService,
    verifier?: Pick<JwtVerifier, 'verify'>,
  ) {
    this.verifier =
      verifier ??
      new JwtVerifier({
        jwksUrl: `${config.internalRealmUrl}/protocol/openid-connect/certs`,
        issuer: config.issuerUrl,
        anyIssuerHost: config.anyIssuerHost,
        audience: config.audience,
      });
  }

  /**
   * The principal of a request, verified once and kept on the request.
   * Throws {@link AuthenticationError} without a valid token for a tenant
   * the person still belongs to.
   */
  async authenticate(request: RequestLike): Promise<Principal> {
    if (request.classifyrePrincipal) return request.classifyrePrincipal;
    // No credentials at all, never a bad or expired token: that one stays a
    // 401, so the web renews the session instead of dropping to a visitor.
    if (
      header(request.headers, 'authorization') === undefined &&
      !tokenOf(request.headers)
    ) {
      const visitor = await this.visitor();
      request.classifyrePrincipal = visitor;
      return visitor;
    }
    const { claims, via } = await this.verified(request);

    const alias = tenantAliasOf(claims.organization);
    if (!alias) {
      throw tenantCount(claims.organization) === 0
        ? new AuthenticationError(
            'This account is not in any tenant yet. A tenant admin adds it to their organization in the identity server.',
            'NO_TENANT',
          )
        : new AuthenticationError(
            'This account is in several tenants. Sign in again and choose one.',
            'CHOOSE_TENANT',
          );
    }
    // The token proves who it was issued to; the identity server says who
    // the person is now. A disabled account or one moved out of the tenant
    // stops working within a minute, not when its token expires.
    const member = await this.membership.membership(claims.sub);
    const org = member.organizations.find(
      (candidate) => candidate.alias === alias,
    );
    if (!member.enabled || !org) {
      throw member.enabled && member.organizations.length === 0
        ? new AuthenticationError(
            'This account is no longer in any tenant.',
            'NO_TENANT',
          )
        : new AuthenticationError(
            'This account no longer has access to that tenant.',
          );
    }
    const tenant = await this.tenancy.ensureTenant(org);
    if (tenant.status !== 'active') {
      throw tenant.status === 'suspended'
        ? new AuthenticationError(
            'This tenant is suspended. Its data is kept; an operator can resume it.',
            'TENANT_SUSPENDED',
          )
        : new AuthenticationError(
            'This tenant has been deleted, with its workspaces.',
            'TENANT_DELETED',
          );
    }
    if (tenant.orgId !== org.id) {
      // An organization deleted and made again under the same alias is not
      // the tenant whose workspaces and grants carry that alias.
      throw new AuthenticationError(
        `Tenant '${alias}' belonged to an organization that was deleted, so its workspaces stay closed. Ask an operator: the deleted organization can only come back from a backup of the identity server.`,
        'TENANT_REPLACED',
      );
    }
    await this.rememberDirectorySignIn(claims);
    await this.requireDirectorySignIn(claims.sub, member, org.id);
    await this.ensureAdmins(tenant, org.id);
    const groupIds = await this.membership.groupIds(claims.sub, org.id);
    const grants = await this.tenancy.grantsFor(tenant.id, groupIds);

    const displayName =
      (typeof claims.name === 'string' && claims.name) ||
      member.displayName ||
      (typeof claims.preferred_username === 'string'
        ? claims.preferred_username
        : null);
    const principal: Principal = {
      sub: claims.sub,
      actor: {
        id: `user:${claims.sub}`,
        displayName,
        kind: 'person',
        via: 'oidc',
        ref: `user:${claims.sub}`,
      },
      tenant,
      orgId: org.id,
      groupIds,
      grants,
      via,
    };
    request.classifyrePrincipal = principal;
    this.rememberName(claims.sub, displayName, member.email);
    return principal;
  }

  private visitorCache: {
    principal: Principal | null;
    until: number;
  } | null = null;

  /**
   * The principal of everyone who has not signed in: a visitor of the first
   * tenant (IAM_BOOTSTRAP_TENANT) without grants, so they read its public
   * workspaces and nothing else. Read from the control database at most once
   * a minute, also when there is none yet, so anonymous requests never reach
   * the identity server.
   */
  private async visitor(): Promise<Principal> {
    if (!this.visitorCache || this.visitorCache.until <= Date.now()) {
      this.visitorCache = {
        principal: await this.lookUpVisitor(),
        until: Date.now() + 60_000,
      };
    }
    const { principal } = this.visitorCache;
    if (!principal) throw new AuthenticationError('Sign in to continue.');
    return principal;
  }

  private async lookUpVisitor(): Promise<Principal | null> {
    const tenant = await this.tenancy.tenantByAlias(
      this.config.bootstrapTenantAlias,
    );
    // Not set up yet, suspended or deleted: nothing is public.
    if (!tenant?.orgId || tenant.status !== 'active') return null;
    return {
      sub: '',
      actor: {
        id: null,
        displayName: null,
        kind: 'visitor',
        via: 'none',
        // Nothing a visitor does is attributed to anyone; they only read.
        ref: undefined,
      },
      tenant,
      orgId: tenant.orgId,
      groupIds: new Set(),
      grants: [],
      // No credentials at all; it never writes, so no origin check applies.
      via: 'cookie',
      visitor: true,
    };
  }

  /**
   * The operator of a request (Platform routes), verified once and kept on
   * the request. Being in a tenant is not needed; holding
   * {@link OPERATOR_ROLE} now, per the identity server, is.
   */
  async authenticateOperator(request: RequestLike): Promise<Operator | null> {
    if (request.classifyreOperator !== undefined) {
      return request.classifyreOperator;
    }
    const { claims, via } = await this.verified(request);
    const member = await this.membership.membership(claims.sub);
    const isOperator = member.enabled && (await this.isOperator(claims.sub));
    if (isOperator) {
      await this.rememberDirectorySignIn(claims);
      await this.requireDirectorySignIn(claims.sub, member, null);
    }
    const operator = isOperator
      ? {
          sub: claims.sub,
          actor: {
            id: `user:${claims.sub}`,
            displayName: member.displayName,
            kind: 'person' as const,
            via: 'oidc' as const,
            ref: `user:${claims.sub}`,
          },
          via,
        }
      : null;
    request.classifyreOperator = operator;
    if (operator) {
      this.rememberName(claims.sub, member.displayName, member.email);
    }
    return operator;
  }

  async isOperator(sub: string): Promise<boolean> {
    return (await this.membership.realmRoles(sub)).includes(OPERATOR_ROLE);
  }

  /**
   * Sessions whose directory sign-in is recorded (or, until the time given,
   * could not be found), so each is looked up once.
   */
  private readonly sessionsChecked = new Map<string, number>();

  /**
   * Records a sign-in through a company directory, as of when its session
   * began. Not `auth_time`: signing in again in the same session with a local
   * password moves that and keeps the provider, so someone who has left could
   * renew their own access. The beginning never moves, and the directory can
   * only have let them in after it.
   */
  private async rememberDirectorySignIn(claims: VerifiedClaims): Promise<void> {
    const { sub, sid, identity_provider: provider } = claims;
    if (typeof provider !== 'string' || typeof sid !== 'string') return;
    const key = JSON.stringify([sub, provider, sid]);
    if ((this.sessionsChecked.get(key) ?? 0) > Date.now()) return;
    let start: Date | null;
    try {
      start = await this.membership.sessionStart(sub, sid);
    } catch (error) {
      // What is already recorded decides; the next request tries again.
      this.logger.warn(
        `A directory sign-in could not be checked: ${String(error)}`,
      );
      return;
    }
    if (start) {
      await this.tenancy.rememberDirectorySignIn(sub, provider, start);
    }
    if (this.sessionsChecked.size >= 10_000) this.sessionsChecked.clear();
    this.sessionsChecked.set(key, start ? Infinity : Date.now() + 60_000);
  }

  /** Whether the person must sign in through their directory again first. */
  private async directoryDue(
    sub: string,
    member: Membership,
    orgId: string | null,
  ): Promise<boolean> {
    const signIns = await this.tenancy.directorySignIns(sub);
    const linked = member.linkedProviders;
    if (!linked.length && !signIns.size) return false;
    // Before they can unlink it themselves.
    for (const provider of linked) {
      if (!signIns.has(provider)) {
        await this.tenancy.rememberDirectoryLinks(provider, [sub]);
      }
    }
    return directorySignInDue({
      linked,
      signIns,
      providers: await this.membership.identityProviders(),
      orgId,
      maxAgeMs: this.config.directorySignInMaxAgeMs,
    });
  }

  /**
   * Records every directory link there is now, at startup: after the upgrade
   * that brought the limit, someone could otherwise unlink their directory
   * before anything of theirs was used. Throws while the providers cannot be
   * listed (the realm setup has not run yet); the caller tries again.
   */
  async recordDirectoryLinks(): Promise<void> {
    const providers = await this.membership.identityProviders();
    if (!providers) {
      throw new Error('The API may not list identity providers yet');
    }
    for (const provider of providers.keys()) {
      for await (const subs of this.membership.linkedTo(provider)) {
        await this.tenancy.rememberDirectoryLinks(provider, subs);
      }
    }
  }

  private async requireDirectorySignIn(
    sub: string,
    member: Membership,
    orgId: string | null,
  ): Promise<void> {
    if (await this.directoryDue(sub, member, orgId)) {
      throw new AuthenticationError(
        'Your last sign-in through your company directory is too old. Sign out, then sign in through it again.',
        'DIRECTORY_SIGN_IN_REQUIRED',
      );
    }
  }

  private async verified(request: RequestLike): Promise<{
    claims: VerifiedClaims;
    via: 'bearer' | 'cookie';
  }> {
    const found = tokenOf(request.headers);
    if (!found) throw new AuthenticationError('Sign in to continue.');
    try {
      return {
        claims: await this.verifier.verify(found.token),
        via: found.via,
      };
    } catch (error) {
      if (error instanceof InvalidTokenError) {
        throw new AuthenticationError(
          `Sign-in not accepted: ${error.message}.`,
        );
      }
      throw error;
    }
  }

  /** Tenants whose `admins` group already has Tenant admin, and when others were last checked. */
  private readonly adminsChecked = new Map<string, number>();

  /**
   * Every tenant's top-level `admins` group gets Tenant admin once, the first
   * time anyone of the tenant signs in; without it nobody could give a grant
   * in a new tenant. Checked at most once a minute while the group is missing.
   */
  private async ensureAdmins(tenant: Tenant, orgId: string): Promise<void> {
    const checked = this.adminsChecked.get(tenant.id);
    if (checked === Infinity) return;
    if (checked && Date.now() - checked < 60_000) return;
    if (!(await this.tenancy.adminsPending(tenant.id))) {
      this.adminsChecked.set(tenant.id, Infinity);
      return;
    }
    const admins = await this.adminsGroup(orgId);
    if (admins && (await this.tenancy.grantAdminsOnce(tenant.id, admins.id))) {
      this.logger.log(`Gave ${admins.path} Tenant admin in ${tenant.alias}`);
    }
    this.adminsChecked.set(tenant.id, admins ? Infinity : Date.now());
  }

  private async adminsGroup(orgId: string) {
    return (await this.membership.groups(orgId)).find(
      (group) => group.parentId === null && group.name === 'admins',
    );
  }

  private readonly namesWritten = new Map<string, number>();

  /** Keeps `iam_principals` current, at most every ten minutes per person. */
  private rememberName(
    sub: string,
    displayName: string | null,
    email: string | null,
  ) {
    const last = this.namesWritten.get(sub) ?? 0;
    if (Date.now() - last < 10 * 60_000) return;
    this.namesWritten.set(sub, Date.now());
    // Never part of signing in: a failed write must not fail the request.
    void Promise.resolve()
      .then(() => this.tenancy.rememberPrincipal(sub, displayName, email))
      .catch(() => {
        // A missing name is cosmetic; the next sign-in writes it.
        this.namesWritten.delete(sub);
      });
  }

  /**
   * The principal a delegated credential acts as: its person, as they are now
   * (docs/prd §8.3) — an MCP token (`via: mcp`) or a SQL connection (`via:
   * sql`, docs/prd/DQ-data-query.md §5.7). Rebuilt on every use, so a
   * viewer's agent stays read-only, a mover's agent follows the move and a
   * leaver's tools stop.
   */
  async principalFor(
    sub: string,
    namespaceId: string,
    via: { kind: DelegationKind; id: string },
  ): Promise<
    | { refused: AccessRefusal }
    | { principal: Principal; capabilities: Set<Capability> }
  > {
    const access = await this.accessOf(sub, namespaceId);
    if ('refused' in access) return access;
    const { capabilities, ...person } = access;
    return { principal: delegatedPrincipal(person, via), capabilities };
  }

  /**
   * What someone may do in a workspace now, without acting for them: for
   * checking again whether what they opened earlier may stay open. Refused
   * when they can no longer see the workspace, or must first sign in through
   * their directory again.
   */
  async accessOf(
    sub: string,
    namespaceId: string,
  ): Promise<{ refused: AccessRefusal } | PersonAccess> {
    const tenancy = await this.tenancy.workspaceTenancy(namespaceId);
    const person = await this.personIn(sub, tenancy?.tenantId ?? null);
    if ('refused' in person) return person;
    const capabilities = await this.capabilitiesIn(person, namespaceId);
    if (!capabilities?.has('workspace.view')) return { refused: 'no-access' };
    return { ...person, capabilities };
  }

  /**
   * The principal a tenant-wide delegated credential acts as (a tenant MCP
   * token): its person in their tenant as they are now, without a workspace.
   * Workspaces are chosen per call; {@link visibleWorkspaces} and
   * {@link capabilitiesIn} say what the person may do in each. Rebuilt on
   * every use, like {@link principalFor}.
   */
  async tenantPrincipalFor(
    sub: string,
    tenantId: string,
    via: { kind: DelegationKind; id: string },
  ): Promise<{ refused: AccessRefusal } | { principal: Principal }> {
    const person = await this.personIn(sub, tenantId);
    if ('refused' in person) return person;
    return { principal: delegatedPrincipal(person, via) };
  }

  /**
   * Someone's access in one workspace, without acting for them: what they
   * may do there and through which roles (the grants that apply there,
   * directly or through the owning group). Null when they cannot open it
   * now. For showing others what a person's agents can do.
   */
  async rolesIn(
    sub: string,
    tenantId: string,
    namespaceId: string,
  ): Promise<{
    capabilities: Set<Capability>;
    roleKeys: Grant['roleKey'][];
  } | null> {
    const person = await this.personIn(sub, tenantId);
    if ('refused' in person) return null;
    const capabilities = await this.capabilitiesIn(person, namespaceId);
    if (!capabilities?.has('workspace.view')) return null;
    const ownerLineage = await this.ownerLineage(person, namespaceId);
    const roleKeys = new Set(
      person.grants
        .filter((grant) => grantApplies(grant, { namespaceId, ownerLineage }))
        .map((grant) => grant.roleKey),
    );
    return { capabilities, roleKeys: [...roleKeys] };
  }

  /**
   * A person in one tenant as they are now: the tenant is active, the person
   * enabled and still in its organization, their directory sign-in not due;
   * with their groups and the grants those give.
   */
  private async personIn(
    sub: string,
    tenantId: string | null,
  ): Promise<{ refused: AccessRefusal } | Omit<PersonAccess, 'capabilities'>> {
    const tenant = tenantId ? await this.tenancy.tenantById(tenantId) : null;
    if (!tenant?.orgId || tenant.status !== 'active') {
      return { refused: 'no-access' };
    }
    const { orgId } = tenant;
    const member = await this.membership.membership(sub);
    if (
      !member.enabled ||
      !member.organizations.some((org) => org.id === orgId)
    ) {
      return { refused: 'no-access' };
    }
    if (await this.directoryDue(sub, member, orgId)) {
      return { refused: 'directory-sign-in' };
    }
    const groupIds = await this.membership.groupIds(sub, orgId);
    const grants = await this.tenancy.grantsFor(tenant.id, groupIds);
    return {
      sub,
      tenant,
      orgId,
      groupIds,
      grants,
      displayName: member.displayName,
    };
  }

  /**
   * What one group holds in a workspace (DQ §5.12, a shared dataset's owning
   * group): the group and the groups above it, the capabilities its grants
   * give there, and the sources and tables resource grants open to it. Null
   * when the workspace's tenant is gone or inactive, or the group is not one
   * of its organization's. Rebuilt on every use, like {@link principalFor}:
   * a grant removed from the group stops its datasets at the next read.
   */
  async groupAccessIn(
    groupId: string,
    namespaceId: string,
  ): Promise<{
    lineage: string[];
    capabilities: Set<Capability>;
    resourceGrants: Partial<Record<Capability, ResourceGrants>>;
  } | null> {
    const tenancy = await this.tenancy.workspaceTenancy(namespaceId);
    const tenant = tenancy
      ? await this.tenancy.tenantById(tenancy.tenantId)
      : null;
    if (!tenancy || !tenant?.orgId || tenant.status !== 'active') return null;
    const groups = await this.membership.groups(tenant.orgId);
    if (!groups.some((group) => group.id === groupId)) return null;
    const lineage = await this.membership.ancestry(tenant.orgId, groupId);
    const grants = await this.tenancy.grantsFor(tenant.id, new Set(lineage));
    const ownerLineage = tenancy.ownerGroupId
      ? await this.membership.ancestry(tenant.orgId, tenancy.ownerGroupId)
      : [];
    const capabilities = capabilitiesInWorkspace(grants, {
      namespaceId,
      ownerLineage,
      visibility: tenancy.visibility,
    });
    return {
      lineage,
      capabilities,
      resourceGrants: Object.fromEntries(
        RESOURCE_GRANTABLE_CAPABILITIES.map((capability) => [
          capability,
          resourceGrantsInWorkspace(grants, namespaceId, capability),
        ]),
      ),
    };
  }

  /**
   * Groups of the workspace's tenant that hold `capability` in `namespaceId`
   * (directly, via an ancestor group, or via tenant-wide grants). Used by
   * data requests to list eligible data-team routing targets (`data_product.publish`).
   */
  async groupsWithCapabilityIn(
    namespaceId: string,
    capability: Capability,
  ): Promise<OrgGroup[]> {
    const tenancy = await this.tenancy.workspaceTenancy(namespaceId);
    const tenant = tenancy
      ? await this.tenancy.tenantById(tenancy.tenantId)
      : null;
    if (!tenancy || !tenant?.orgId || tenant.status !== 'active') return [];
    const [groups, allGrants, ownerLineage] = await Promise.all([
      this.membership.groups(tenant.orgId),
      this.tenancy.listGrants(tenant.id),
      tenancy.ownerGroupId
        ? this.membership.ancestry(tenant.orgId, tenancy.ownerGroupId)
        : Promise.resolve([]),
    ]);
    const matched: OrgGroup[] = [];
    for (const group of groups) {
      const lineage = new Set(
        await this.membership.ancestry(tenant.orgId, group.id),
      );
      const groupGrants = allGrants.filter(
        (grant) =>
          grant.subjectType === 'group' && lineage.has(grant.subjectId),
      );
      const capabilities = capabilitiesInWorkspace(groupGrants, {
        namespaceId,
        ownerLineage,
        visibility: tenancy.visibility,
      });
      if (capabilities.has(capability)) {
        matched.push(group);
      }
    }
    return matched.sort((a, b) =>
      (a.path || a.name).localeCompare(b.path || b.name),
    );
  }

  /**
   * Capabilities in one workspace, or null when the workspace is in another
   * tenant (which must look exactly like a workspace that does not exist).
   * A public workspace adds read-only access for everyone of its tenant.
   */
  async capabilitiesIn(
    principal: Pick<Principal, 'tenant' | 'orgId' | 'grants'>,
    namespaceId: string,
  ): Promise<Set<Capability> | null> {
    const tenancy = await this.tenancy.workspaceTenancy(namespaceId);
    if (!tenancy || tenancy.tenantId !== principal.tenant.id) return null;
    return capabilitiesInWorkspace(principal.grants, {
      namespaceId,
      ownerLineage: await this.lineageFor(principal, tenancy.ownerGroupId),
      visibility: tenancy.visibility,
    });
  }

  /**
   * The owner group and the groups above it, for evaluating grants. Without
   * grants (visitors) there is nothing to evaluate, so the identity server is
   * not asked: anonymous reads never reach it.
   */
  private async lineageFor(
    principal: Pick<Principal, 'orgId' | 'grants'>,
    ownerGroupId: string | null,
  ): Promise<string[]> {
    if (!ownerGroupId || principal.grants.length === 0) return [];
    return this.membership.ancestry(principal.orgId, ownerGroupId);
  }

  /**
   * The person's groups and every group above them: who a notification sent
   * to a group reaches (members of its subgroups included). Empty for
   * visitors, who are in no group.
   */
  async groupLineage(
    principal: Pick<Principal, 'orgId' | 'groupIds' | 'visitor'>,
  ): Promise<string[]> {
    if (principal.visitor) return [];
    const lineage = new Set<string>();
    for (const groupId of principal.groupIds) {
      for (const id of await this.membership.ancestry(
        principal.orgId,
        groupId,
      )) {
        lineage.add(id);
      }
    }
    return [...lineage];
  }

  /** The owner group of a workspace and the groups above it; empty without an owner. */
  async ownerLineage(
    principal: Pick<Principal, 'tenant' | 'orgId' | 'groupIds'>,
    namespaceId: string,
  ): Promise<string[]> {
    const tenancy = await this.tenancy.workspaceTenancy(namespaceId);
    if (
      !tenancy ||
      tenancy.tenantId !== principal.tenant.id ||
      !tenancy.ownerGroupId
    ) {
      return [];
    }
    return this.membership.ancestry(principal.orgId, tenancy.ownerGroupId);
  }

  /** Every group of the principal's tenant. */
  /**
   * The tenant's groups. `fresh` skips the minute's cache: groups are made,
   * renamed and removed in the identity server, and an admin who just made
   * one expects to find it here.
   */
  groupsOf(principal: Principal, fresh = false): Promise<OrgGroup[]> {
    return this.membership.groups(principal.orgId, { fresh });
  }

  /**
   * The first of `groupIds` that is not a group of the principal's tenant,
   * or undefined when all belong. Fresh read: an admin who just made one
   * expects to find it here.
   */
  async unknownGroupId(
    principal: Principal,
    groupIds: string[],
  ): Promise<string | undefined> {
    if (!groupIds.length) return undefined;
    const known = new Set(
      (await this.groupsOf(principal, true)).map((group) => group.id),
    );
    return groupIds.find((id) => !known.has(id));
  }

  /** Every workspace of the principal's tenant they can see, with what they may do there. */
  async visibleWorkspaces(
    principal: Principal,
  ): Promise<Map<string, Set<Capability>>> {
    const workspaces = await this.tenancy.workspacesOf(principal.tenant.id);
    const visible = new Map<string, Set<Capability>>();
    for (const [namespaceId, tenancy] of workspaces) {
      const capabilities = capabilitiesInWorkspace(principal.grants, {
        namespaceId,
        ownerLineage: await this.lineageFor(principal, tenancy.ownerGroupId),
        visibility: tenancy.visibility,
      });
      if (capabilities.has('workspace.view'))
        visible.set(namespaceId, capabilities);
    }
    return visible;
  }

  tenantCapabilities(principal: Principal): Set<Capability> {
    return tenantCapabilities(principal.grants);
  }

  /**
   * Whether the principal may create a workspace owned by `ownerGroupId`:
   * they must be in that group (or below it) — an invariant no grant lifts,
   * except for tenant admins — and hold `tenant.workspace.create` on it.
   */
  async canCreateWorkspace(
    principal: Principal,
    ownerGroupId: string,
  ): Promise<boolean> {
    const ownerLineage = await this.membership.ancestry(
      principal.orgId,
      ownerGroupId,
    );
    if (
      !(await this.membership.groups(principal.orgId)).some(
        (g) => g.id === ownerGroupId,
      )
    ) {
      return false;
    }
    const isTenantAdmin = principal.grants.some(
      (grant) =>
        grant.scopeType === 'tenant' && grant.roleKey === 'tenant-admin',
    );
    if (!isTenantAdmin && !principal.groupIds.has(ownerGroupId)) return false;
    return canCreateWorkspaceFor(principal.grants, ownerLineage);
  }

  /** Groups the principal may create workspaces for (§8.2 owning-group picker). */
  async owningGroups(principal: Principal) {
    const groups = await this.membership.groups(principal.orgId);
    const allowed: OrgGroup[] = [];
    for (const group of groups) {
      if (await this.canCreateWorkspace(principal, group.id))
        allowed.push(group);
    }
    return allowed;
  }

  /**
   * First-tenant setup: the tenant row for the bootstrap organization and
   * Tenant admin for its `admins` group (once). Workspaces of installs from
   * before sign-in was always on stay in their open database until an
   * operator copies them (src/admin.ts, docs/prd/TEN §6).
   */
  async bootstrap(): Promise<void> {
    const org = await this.membership.organizationByAlias(
      this.config.bootstrapTenantAlias,
    );
    if (!org) {
      // The chart's setup job creates it right after the realm: a failure the
      // caller retries, not a finished setup.
      throw new Error(
        `Bootstrap tenant '${this.config.bootstrapTenantAlias}' does not exist in the identity server yet`,
      );
    }
    const tenant = await this.tenancy.ensureTenant(org);
    const admins = await this.adminsGroup(org.id);
    if (!admins) {
      // The setup job creates it right after the organization: retried.
      throw new Error(
        `Bootstrap tenant '${org.alias}' has no 'admins' group in the identity server yet`,
      );
    }
    await this.tenancy.grantAdminsOnce(tenant.id, admins.id);
    // Drop any cached "not set up yet" visitor miss from requests that arrived
    // while the identity server was still starting up.
    this.visitorCache = null;
  }
}

/** The principal a delegated credential (MCP token, SQL connection, automated agent) acts as. */
function delegatedPrincipal(
  person: Omit<PersonAccess, 'capabilities'>,
  via: { kind: DelegationKind; id: string },
): Principal {
  const { displayName, ...rest } = person;
  return {
    ...rest,
    actor: {
      id: `user:${person.sub}`,
      displayName,
      kind: 'person',
      via:
        via.kind === 'mcp'
          ? 'mcp-token'
          : via.kind === 'agent'
            ? 'agent'
            : 'sql-connection',
      ref: `user:${person.sub}@${via.kind}:${via.id}`,
    },
    via: 'bearer',
  };
}

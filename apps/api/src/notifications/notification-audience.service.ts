import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { groupRef, parseActorRef } from '../identity/actor-ref';
import { effectiveRoles } from '../identity/governance-roles';
import { resourceScopeId, TenancyService } from '../identity/tenancy.service';
import { CLS_NAMESPACE_ID } from '../namespace/namespace.constants';
import { PrismaService } from '../prisma.service';
import {
  isNotificationReason,
  NOTIFICATION_REASONS,
  type FollowableType,
  type NotificationReason,
} from './notification-catalog';

/** A person (`user:<sub>`) or group (`group:<id>`) and why they are told. */
export interface AudienceEntry {
  ref: string;
  reason: NotificationReason;
}

/** `notifications.audience`: who is meant, and who caused it (never told). */
export interface StoredAudience {
  to: AudienceEntry[];
  except: string | null;
}

export const audience = (
  refs: readonly (string | null | undefined)[],
  reason: NotificationReason,
): AudienceEntry[] => refs.flatMap((ref) => (ref ? [{ ref, reason }] : []));

/** The stronger of two reasons: the owner who can also read it is the owner. */
export function strongest(
  a: NotificationReason | undefined,
  b: NotificationReason,
): NotificationReason {
  if (!a) return b;
  return NOTIFICATION_REASONS.indexOf(a) <= NOTIFICATION_REASONS.indexOf(b)
    ? a
    : b;
}

/** Each person or group once, for its strongest reason; anything else dropped. */
export function normalizeAudience(
  entries: readonly AudienceEntry[],
): AudienceEntry[] {
  const best = new Map<string, NotificationReason>();
  for (const { ref, reason } of entries) {
    const parsed = parseActorRef(ref);
    if (parsed.kind !== 'user' && parsed.kind !== 'group') continue;
    const plain = `${parsed.kind}:${parsed.id}`;
    best.set(plain, strongest(best.get(plain), reason));
  }
  return [...best].map(([ref, reason]) => ({ ref, reason }));
}

export function readAudience(value: unknown): StoredAudience {
  const stored = (value ?? {}) as { to?: unknown; except?: unknown };
  return {
    to: (Array.isArray(stored.to) ? stored.to : []).filter(
      (entry): entry is AudienceEntry =>
        typeof (entry as AudienceEntry | null)?.ref === 'string' &&
        isNotificationReason((entry as AudienceEntry).reason),
    ),
    except: typeof stored.except === 'string' ? stored.except : null,
  };
}

const ROLE_REASON = {
  OWNER: 'owner',
  STEWARD: 'steward',
  CUSTODIAN: 'custodian',
} as const;

const team = (product: {
  ownerUserRef: string;
  stewardUserRefs: string[];
}): AudienceEntry[] => [
  ...audience([product.ownerUserRef], 'owner'),
  ...audience(product.stewardUserRefs, 'steward'),
];

/**
 * Who takes part in a Data Product, asset, source or workflow: the people and
 * groups told about it without following it.
 */
@Injectable()
export class NotificationAudienceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    private readonly tenancy: TenancyService,
  ) {}

  participants(type: FollowableType, id: string): Promise<AudienceEntry[]> {
    switch (type) {
      case 'data_product':
        return this.ofDataProduct(id);
      case 'asset':
        return this.ofAsset(id);
      case 'source':
        return this.ofSource(id);
      case 'workflow':
        return this.ofWorkflow(id);
    }
  }

  /** Its owner and stewards: who runs it, not who reads it. */
  async teamOf(productId: string): Promise<AudienceEntry[]> {
    const product = await this.prisma.dataProduct.findUnique({
      where: { id: productId },
      select: { ownerUserRef: true, stewardUserRefs: true },
    });
    if (!product) return [];
    return team(product);
  }

  /**
   * Everyone a Data Product concerns: its team, the group that owns it, the
   * groups that read it, and the people behind products built on it.
   */
  private async ofDataProduct(id: string): Promise<AudienceEntry[]> {
    const [product, downstream] = await Promise.all([
      this.prisma.dataProduct.findUnique({
        where: { id },
        select: {
          ownerUserRef: true,
          stewardUserRefs: true,
          owningGroupId: true,
          grants: {
            where: {
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
            select: { groupId: true },
          },
        },
      }),
      this.prisma.dataProductInputPort.findMany({
        where: {
          upstreamOutputPort: { dataProductId: id },
          dataProductId: { not: id },
        },
        select: {
          dataProduct: {
            select: { ownerUserRef: true, stewardUserRefs: true },
          },
        },
      }),
    ]);
    if (!product) return [];
    return normalizeAudience([
      ...team(product),
      ...audience(
        [product.owningGroupId ? groupRef(product.owningGroupId) : null],
        'team',
      ),
      ...audience(
        product.grants.map((grant) => groupRef(grant.groupId)),
        'reader',
      ),
      ...audience(
        downstream.flatMap(({ dataProduct }) => [
          dataProduct.ownerUserRef,
          ...dataProduct.stewardUserRefs,
        ]),
        'downstream',
      ),
    ]);
  }

  /** Owner, stewards and custodians of an asset: its own, else its source's. */
  async rolesOfAsset(id: string): Promise<AudienceEntry[]> {
    const asset = await this.prisma.asset.findUnique({
      where: { id },
      select: { sourceId: true },
    });
    if (!asset) return [];
    const [own, source] = await Promise.all([
      this.roles('ASSET', id),
      this.roles('SOURCE', asset.sourceId),
    ]);
    return effectiveRoles(own, source).map((role) => ({
      ref: role.principalRef,
      reason: ROLE_REASON[role.role],
    }));
  }

  /** Its roles, and the groups given data access to this very table. */
  private async ofAsset(id: string): Promise<AudienceEntry[]> {
    const roles = await this.rolesOfAsset(id);
    const namespaceId = this.cls.get<string>(CLS_NAMESPACE_ID);
    const tenancy = namespaceId
      ? await this.tenancy.workspaceTenancy(namespaceId)
      : null;
    if (!namespaceId || !tenancy) return normalizeAudience(roles);
    const grants = await this.tenancy.listGrants(tenancy.tenantId, {
      scopeType: 'asset',
      scopeIds: [resourceScopeId(namespaceId, id)],
    });
    const now = Date.now();
    return normalizeAudience([
      ...roles,
      ...audience(
        grants
          .filter((grant) => !grant.expiresAt || +grant.expiresAt > now)
          .map((grant) => groupRef(grant.subjectId)),
        'reader',
      ),
    ]);
  }

  private async ofSource(id: string): Promise<AudienceEntry[]> {
    return normalizeAudience(
      effectiveRoles([], await this.roles('SOURCE', id)).map((role) => ({
        ref: role.principalRef,
        reason: ROLE_REASON[role.role],
      })),
    );
  }

  private async ofWorkflow(id: string): Promise<AudienceEntry[]> {
    const workflow = await this.prisma.workflow.findUnique({
      where: { id },
      select: { ownerSub: true },
    });
    return workflow ? audience([`user:${workflow.ownerSub}`], 'owner') : [];
  }

  /** Who answers for a source; with nobody, whoever owns the workspace. */
  async responsibleFor(sourceId: string): Promise<AudienceEntry[]> {
    const people = await this.ofSource(sourceId);
    return people.length ? people : this.workspaceOwners();
  }

  /** The group that owns the workspace: who hears when nobody else would. */
  async workspaceOwners(): Promise<AudienceEntry[]> {
    const namespaceId = this.cls.get<string>(CLS_NAMESPACE_ID);
    const tenancy = namespaceId
      ? await this.tenancy.workspaceTenancy(namespaceId)
      : null;
    return tenancy?.ownerGroupId
      ? audience([groupRef(tenancy.ownerGroupId)], 'workspace_owner')
      : [];
  }

  private roles(scopeType: 'ASSET' | 'SOURCE', scopeId: string) {
    return this.prisma.governanceRole.findMany({
      where: { scopeType, scopeId },
    });
  }
}

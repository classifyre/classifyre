import { Inject, Injectable } from '@nestjs/common';
import type { IdentityService } from '../identity/identity.service';
import { IDENTITY } from '../identity/identity.tokens';
import { parseActorRef, personOf, subOf, userRef } from '../identity/actor-ref';
import { resourceGrantsInWorkspace } from '../identity/grant-evaluation';
import { TenancyService } from '../identity/tenancy.service';
import { PrismaService } from '../prisma.service';
import {
  strongest,
  type StoredAudience,
} from './notification-audience.service';
import {
  isFollowable,
  isFollowed,
  kindDefinition,
  type NotificationKind,
  type NotificationReason,
} from './notification-catalog';

export interface NotificationTarget {
  kind: NotificationKind;
  subjectType: string | null;
  subjectId: string | null;
  audience: StoredAudience;
}

/** One person to tell, and how they want to hear it. */
export interface Recipient {
  actorRef: string;
  reason: NotificationReason;
  inApp: boolean;
  email: boolean;
}

/** People checked at once; each may take a few identity-server lookups. */
const CONCURRENCY = 5;

/**
 * Turns the people and groups a notification is meant for into single
 * people: groups with their subgroups, plus who follows the object; without
 * who caused it, who muted it or switched the kind off, and who may not see
 * it now.
 */
@Injectable()
export class NotificationRecipientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenancy: TenancyService,
    @Inject(IDENTITY) private readonly identity: IdentityService,
  ) {}

  async resolve(
    target: NotificationTarget,
    namespaceId: string,
  ): Promise<Recipient[]> {
    const kind = kindDefinition(target.kind);
    const people = await this.expand(target.audience, namespaceId);
    // Asked to decide, or about themselves: following or muting the object
    // changes nothing.
    if (isFollowed(target.kind)) await this.applyFollows(target, people);
    const except = personOf(target.audience.except);
    if (except) people.delete(except);
    if (!people.size) return [];

    const off = await this.prisma.notificationOptOut.findMany({
      where: { kind: target.kind, actorRef: { in: [...people.keys()] } },
      select: { actorRef: true, channel: true },
    });
    const isOff = new Set(off.map((row) => `${row.channel}|${row.actorRef}`));
    const wanted = [...people].flatMap(([actorRef, reason]) => {
      const inApp = !isOff.has(`app|${actorRef}`);
      const email = kind.email && !isOff.has(`email|${actorRef}`);
      return inApp || email ? [{ actorRef, reason, inApp, email }] : [];
    });

    const canSee = await this.visibility(target, namespaceId);
    const allowed = await mapLimited(wanted, CONCURRENCY, (one) =>
      canSee(one.actorRef),
    );
    return wanted.filter((_, index) => allowed[index]);
  }

  private async expand(
    { to }: StoredAudience,
    namespaceId: string,
  ): Promise<Map<string, NotificationReason>> {
    const people = new Map<string, NotificationReason>();
    const add = (ref: string, reason: NotificationReason) =>
      people.set(ref, strongest(people.get(ref), reason));
    const groups = new Map<string, NotificationReason>();
    for (const { ref, reason } of to) {
      const parsed = parseActorRef(ref);
      if (parsed.kind === 'user') add(userRef(parsed.id), reason);
      if (parsed.kind === 'group') {
        groups.set(parsed.id, strongest(groups.get(parsed.id), reason));
      }
    }
    if (!groups.size) return people;

    const tenancy = await this.tenancy.workspaceTenancy(namespaceId);
    const tenant = tenancy
      ? await this.tenancy.tenantById(tenancy.tenantId)
      : null;
    if (!tenant?.orgId) return people;
    const { orgId } = tenant;
    const tree = await this.identity.membership.groups(orgId);
    for (const [groupId, reason] of groups) {
      // A group deleted meanwhile has nobody left in it.
      const all = withSubgroups(tree, groupId);
      const members = await mapLimited(all, CONCURRENCY, (id) =>
        this.identity.membership.groupMemberIds(orgId, id),
      );
      for (const sub of members.flat()) add(userRef(sub), reason);
    }
    return people;
  }

  /** Adds who follows the object, takes out who muted it. */
  private async applyFollows(
    target: NotificationTarget,
    people: Map<string, NotificationReason>,
  ): Promise<void> {
    if (!isFollowable(target.subjectType) || !target.subjectId) return;
    const rows = await this.prisma.notificationFollow.findMany({
      where: {
        subjectType: target.subjectType,
        subjectId: target.subjectId,
      },
      select: { actorRef: true, level: true },
    });
    for (const { actorRef, level } of rows) {
      if (level === 'mute') people.delete(actorRef);
      if (level === 'follow') {
        people.set(actorRef, strongest(people.get(actorRef), 'follower'));
      }
    }
  }

  /**
   * Whether someone may see what this is about, as they are now. Data access
   * to a single table or source counts for notifications about it.
   */
  private async visibility(
    target: NotificationTarget,
    namespaceId: string,
  ): Promise<(actorRef: string) => Promise<boolean>> {
    const { view } = kindDefinition(target.kind);
    const { subjectType, subjectId } = target;
    const sourceId =
      subjectType === 'source'
        ? subjectId
        : subjectType === 'asset' && subjectId
          ? ((
              await this.prisma.asset.findUnique({
                where: { id: subjectId },
                select: { sourceId: true },
              })
            )?.sourceId ?? null)
          : null;
    return async (actorRef) => {
      const sub = subOf(actorRef);
      if (!sub) return false;
      const access = await this.identity.accessOf(sub, namespaceId);
      if ('refused' in access) return false;
      if (!access.capabilities.has('notification.view')) return false;
      if (!view || access.capabilities.has(view)) return true;
      if (view !== 'asset.view' && view !== 'source.view') return false;
      const open = resourceGrantsInWorkspace(
        access.grants,
        namespaceId,
        'data.query',
      );
      return (
        (subjectType === 'asset' &&
          subjectId !== null &&
          open.assetIds.includes(subjectId)) ||
        (sourceId !== null && open.sourceIds.includes(sourceId))
      );
    };
  }
}

/** The group and every group below it; empty when it is gone. */
export function withSubgroups(
  tree: readonly { id: string; parentId: string | null }[],
  groupId: string,
): string[] {
  if (!tree.some((group) => group.id === groupId)) return [];
  const all = [groupId];
  for (let i = 0; i < all.length; i++) {
    for (const group of tree) {
      if (group.parentId === all[i] && !all.includes(group.id)) {
        all.push(group.id);
      }
    }
  }
  return all;
}

async function mapLimited<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await work(items[index]);
      }
    }),
  );
  return results;
}

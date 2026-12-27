import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { ACCESS_POLICY, type AccessPolicy } from '../identity/access-policy';
import { ActorContextService } from '../identity/actor-context.service';
import { subOf } from '../identity/actor-ref';
import type { Capability } from '../identity/capabilities';
import { resourceGrantsInWorkspace } from '../identity/grant-evaluation';
import { CLS_PERSON, type ClsPerson } from '../identity/iam-access-policy';
import type { IdentityService } from '../identity/identity.service';
import { IDENTITY } from '../identity/identity.tokens';
import { CLS_NAMESPACE_ID } from '../namespace/namespace.constants';
import { PrismaService } from '../prisma.service';
import { NotificationEmailService } from './email/notification-email.service';
import {
  NotificationAudienceService,
  strongest,
} from './notification-audience.service';
import {
  FOLLOWABLE,
  FOLLOWABLE_TYPES,
  isFollowable,
  isNotificationKind,
  kindDefinition,
  NOTIFICATION_KIND_IDS,
  type FollowableType,
  type NotificationKind,
  type NotificationReason,
} from './notification-catalog';
import type {
  NotificationFollowDto,
  NotificationFollowStateDto,
  NotificationPreferencesDto,
} from './notification-preferences.dto';

export const CHANNELS = ['app', 'email'] as const;
export type Channel = (typeof CHANNELS)[number];
export type FollowLevel = 'follow' | 'mute';

/**
 * What each person wants to hear in a workspace: kinds switched off, and
 * objects followed or muted. Always the caller's own.
 */
@Injectable()
export class NotificationPreferencesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    private readonly actors: ActorContextService,
    private readonly audience: NotificationAudienceService,
    private readonly emails: NotificationEmailService,
    @Inject(ACCESS_POLICY) private readonly policy: AccessPolicy,
    @Inject(IDENTITY) private readonly identity: IdentityService,
  ) {}

  async preferences(): Promise<NotificationPreferencesDto> {
    const { actorRef } = this.person();
    const [optOuts, follows, email, single] = await Promise.all([
      this.prisma.notificationOptOut.findMany({ where: { actorRef } }),
      this.follows(actorRef),
      this.ownEmail(actorRef),
      this.singleGrants(actorRef),
    ]);
    const off = new Set(optOuts.map((row) => `${row.kind}|${row.channel}`));
    const capabilities = await this.policy.capabilities(this.actors.current());
    return {
      emailEnabled: this.emails.enabled,
      email,
      kinds: NOTIFICATION_KIND_IDS.flatMap((kind) => {
        const {
          topic,
          view,
          needsAction,
          email: byEmail,
        } = kindDefinition(kind);
        if (view && !capabilities.has(view) && !single.has(view)) return [];
        return [
          {
            kind,
            topic,
            needsAction,
            app: !off.has(`${kind}|app`),
            email: byEmail ? !off.has(`${kind}|email`) : null,
          },
        ];
      }),
      follows,
    };
  }

  async setKind(
    kind: string,
    change: { app?: boolean; email?: boolean },
  ): Promise<NotificationPreferencesDto> {
    const { actorRef } = this.person();
    if (!isNotificationKind(kind)) {
      throw new NotFoundException(`No kind of notification '${kind}'.`);
    }
    if (change.email !== undefined && !kindDefinition(kind).email) {
      throw new BadRequestException('This kind is never emailed.');
    }
    for (const channel of CHANNELS) {
      const on = change[channel];
      if (on === undefined) continue;
      await this.setChannel(actorRef, kind, channel, on);
    }
    return this.preferences();
  }

  private async setChannel(
    actorRef: string,
    kind: NotificationKind,
    channel: Channel,
    on: boolean,
  ): Promise<void> {
    const row = { actorRef, kind, channel };
    if (on) await this.prisma.notificationOptOut.deleteMany({ where: row });
    else {
      await this.prisma.notificationOptOut.createMany({
        data: [row],
        skipDuplicates: true,
      });
    }
  }

  /** Whether the caller hears about something, and why. */
  async followState(
    type: string,
    id: string,
  ): Promise<NotificationFollowStateDto> {
    const person = this.person();
    const subject = await this.visibleSubject(type, id);
    const [row, participants] = await Promise.all([
      this.prisma.notificationFollow.findUnique({
        where: {
          actorRef_subjectType_subjectId: {
            actorRef: person.actorRef,
            subjectType: subject.type,
            subjectId: id,
          },
        },
      }),
      this.audience.participants(subject.type, id),
    ]);
    const mine = new Set([
      person.actorRef,
      ...person.groupIds.map((group) => `group:${group}`),
    ]);
    let reason: NotificationReason | null = null;
    for (const entry of participants) {
      if (mine.has(entry.ref)) {
        reason = strongest(reason ?? undefined, entry.reason);
      }
    }
    const level = asLevel(row?.level);
    return {
      subjectType: subject.type,
      subjectId: id,
      level,
      reason: reason ?? (level === 'follow' ? 'follower' : null),
      participant: reason !== null,
      receiving: level === 'mute' ? false : level === 'follow' || !!reason,
    };
  }

  /** `null` goes back to what their part in it gives. */
  async setFollow(
    type: string,
    id: string,
    level: FollowLevel | null,
  ): Promise<NotificationFollowStateDto> {
    const { actorRef } = this.person();
    const subject = await this.visibleSubject(type, id);
    await this.store(actorRef, subject.type, id, level);
    return this.followState(type, id);
  }

  private async store(
    actorRef: string,
    subjectType: FollowableType,
    subjectId: string,
    level: FollowLevel | null,
  ): Promise<void> {
    const key = { actorRef, subjectType, subjectId };
    if (!level) {
      await this.prisma.notificationFollow.deleteMany({ where: key });
      return;
    }
    await this.prisma.notificationFollow.upsert({
      where: { actorRef_subjectType_subjectId: key },
      create: { ...key, level },
      update: { level },
    });
  }

  private async follows(actorRef: string): Promise<NotificationFollowDto[]> {
    const rows = await this.prisma.notificationFollow.findMany({
      where: { actorRef },
      orderBy: { createdAt: 'desc' },
    });
    const named = await Promise.all(
      FOLLOWABLE_TYPES.map(async (type) => {
        const ids = rows
          .filter((row) => row.subjectType === type)
          .map((row) => row.subjectId);
        return [type, await this.names(type, ids)] as const;
      }),
    );
    const names = new Map(named);
    return rows.flatMap((row) => {
      const level = asLevel(row.level);
      if (!isFollowable(row.subjectType) || !level) return [];
      const name = names.get(row.subjectType)?.get(row.subjectId);
      // Deleted meanwhile, or not theirs to see any more.
      return name === undefined
        ? []
        : [
            {
              subjectType: row.subjectType,
              subjectId: row.subjectId,
              name,
              level,
            },
          ];
    });
  }

  /** Names of those that exist and the caller may see. */
  private async names(
    type: FollowableType,
    ids: string[],
  ): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const query = {
      where: { id: { in: ids } },
      select: { id: true, name: true },
    };
    const found = await {
      data_product: () => this.prisma.dataProduct.findMany(query),
      asset: () => this.prisma.asset.findMany(query),
      source: () => this.prisma.source.findMany(query),
      workflow: () => this.prisma.workflow.findMany(query),
    }[type]();
    const visible = new Map<string, string>();
    for (const { id, name } of found) {
      if (await this.maySee(type, id)) visible.set(id, name);
    }
    return visible;
  }

  private async visibleSubject(
    type: string,
    id: string,
  ): Promise<{ type: FollowableType; name: string }> {
    if (!isFollowable(type)) {
      throw new BadRequestException(`'${type}' cannot be followed.`);
    }
    const name = (await this.names(type, [id])).get(id);
    if (name === undefined) throw new NotFoundException('Not found.');
    return { type, name };
  }

  private async maySee(type: FollowableType, id: string): Promise<boolean> {
    const actor = this.actors.current();
    if ((await this.policy.check(actor, FOLLOWABLE[type])).allow) return true;
    if (type !== 'asset' && type !== 'source') return false;
    // Data access to this very table or source.
    return (await this.policy.check(actor, 'data.query', { type, id })).allow;
  }

  /**
   * What someone hears of a single table or source they were given, without
   * seeing the others (as `NotificationRecipientsService` lets through).
   */
  private async singleGrants(actorRef: string): Promise<Set<Capability>> {
    const seen = new Set<Capability>();
    const sub = subOf(actorRef);
    const namespaceId = this.cls.get<string | undefined>(CLS_NAMESPACE_ID);
    if (!sub || !namespaceId) return seen;
    const access = await this.identity.accessOf(sub, namespaceId);
    if ('refused' in access) return seen;
    const { assetIds, sourceIds } = resourceGrantsInWorkspace(
      access.grants,
      namespaceId,
      'data.query',
    );
    if (sourceIds.length) seen.add('source.view');
    if (assetIds.length || sourceIds.length) seen.add('asset.view');
    return seen;
  }

  /** Where their emails go; null while the identity server has none. */
  private async ownEmail(actorRef: string): Promise<string | null> {
    const sub = subOf(actorRef);
    if (!sub) return null;
    try {
      return (await this.identity.membership.membership(sub)).email;
    } catch {
      return null;
    }
  }

  private person(): ClsPerson {
    const person = this.cls.isActive()
      ? this.cls.get<ClsPerson>(CLS_PERSON)
      : undefined;
    if (!person) {
      throw new BadRequestException(
        'Notifications belong to a signed-in person.',
      );
    }
    return person;
  }
}

function asLevel(value: string | undefined): FollowLevel | null {
  return value === 'follow' || value === 'mute' ? value : null;
}

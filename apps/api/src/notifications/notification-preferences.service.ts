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
import type { IdentityService } from '../identity/identity.service';
import { IDENTITY } from '../identity/identity.tokens';
import { PrismaService } from '../prisma.service';
import { LISTED_SOURCES } from '../source-filters';
import { NotificationEmailService } from './email/notification-email.service';
import {
  maySeeAny,
  maySeeSubject,
  type PersonAccess,
} from './notification-access';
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
import { signedInPerson } from './signed-in-person';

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
    const { actorRef } = signedInPerson(this.cls);
    const [optOuts, follows, email, access] = await Promise.all([
      this.prisma.notificationOptOut.findMany({ where: { actorRef } }),
      this.follows(actorRef),
      this.ownEmail(actorRef),
      this.access(),
    ]);
    const off = new Set(optOuts.map((row) => `${row.kind}|${row.channel}`));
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
        if (!maySeeAny(access, view)) return [];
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
    const { actorRef } = signedInPerson(this.cls);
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
    const person = signedInPerson(this.cls);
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
    const { actorRef } = signedInPerson(this.cls);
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
    const where = { id: { in: ids } };
    const select = { id: true, name: true };
    const found: { id: string; name: string; sourceId?: string }[] = await {
      data_product: () => this.prisma.dataProduct.findMany({ where, select }),
      asset: () =>
        this.prisma.asset.findMany({
          where,
          select: { ...select, sourceId: true },
        }),
      // Results of a workflow are a source too: the workflow has the bell.
      source: () =>
        this.prisma.source.findMany({
          where: { AND: [where, LISTED_SOURCES] },
          select,
        }),
      workflow: () => this.prisma.workflow.findMany({ where, select }),
    }[type]();
    const access = await this.access();
    return new Map(
      found
        .filter(({ id, sourceId }) =>
          maySeeSubject(access, FOLLOWABLE[type], {
            assetId: type === 'asset' ? id : null,
            sourceId: type === 'source' ? id : sourceId,
          }),
        )
        .map(({ id, name }) => [id, name]),
    );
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

  /** As `NotificationRecipientsService` works it out for everyone else. */
  private async access(): Promise<PersonAccess> {
    return {
      capabilities: await this.policy.capabilities(this.actors.current()),
      open: this.policy.resourceGrants?.('data.query') ?? {
        assetIds: [],
        sourceIds: [],
      },
    };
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
}

function asLevel(value: string | undefined): FollowLevel | null {
  return value === 'follow' || value === 'mute' ? value : null;
}

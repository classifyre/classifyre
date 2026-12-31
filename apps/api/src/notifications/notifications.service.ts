import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma, type Severity } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { MarkAllReadDto } from '../dto/mark-all-read.dto';
import { NotificationResponseDto } from '../dto/notification-response.dto';
import { QueryNotificationsDto } from '../dto/query-notifications.dto';
import {
  domainEvent,
  NOTIFICATION_EVENT_TYPES,
} from '../events/domain-event-catalog';
// Value import: the @Optional() injection resolves from emitted metadata.
import { DomainEventsService } from '../events/domain-events.service';
import { personOf } from '../identity/actor-ref';
import type { ClsPerson } from '../identity/iam-access-policy';
import { CLS_SLUG } from '../namespace/namespace.constants';
import { PrismaService } from '../prisma.service';
import { publicAppUrl } from '../public-url';
import {
  NotificationEvent,
  NotificationType,
} from '../types/notification.types';
import { NotificationEventsGateway } from '../websocket/notification-events.gateway';
import {
  normalizeAudience,
  type AudienceEntry,
  type StoredAudience,
} from './notification-audience.service';
import {
  ACTION_KINDS,
  EVENT_KINDS,
  isFollowed,
  isNotificationKind,
  isNotificationReason,
  kindDefinition,
  reasonSentence,
  type FollowableType,
} from './notification-catalog';
import { qualifiedPath } from './notification-links';
import { NotificationQueue } from './notification-queue';
import { signedInPerson } from './signed-in-person';

type NotificationRow = Prisma.NotificationGetPayload<{
  include: {
    source: { select: { id: true; name: true } };
    recipients: true;
  };
}>;

/** Something to tell people about. */
export interface NotifyInput {
  event: NotificationEvent;
  /** The icon and filter it has in the app; governance by default. */
  type?: NotificationType;
  severity?: Severity;
  /** One line that stands on its own: it is the email's subject. */
  title: string;
  message: string;
  /**
   * What the email says instead, whenever `message` may hold what a system or
   * someone's code answered: error output never leaves the app.
   */
  emailMessage?: string;
  /** The page to act on, within the workspace (`/sources/<id>`). */
  actionUrl?: string;
  /** What it is about, when people can follow it. */
  subject?: { type: FollowableType; id: string; name: string | null };
  to: readonly AudienceEntry[];
  /** Who caused it. They know, so they are not told unless `tellActor`. */
  actorRef?: string | null;
  tellActor?: boolean;
  isImportant?: boolean;
  sourceId?: string;
  runnerId?: string;
  findingId?: string;
  metadata?: Record<string, unknown>;
  /** The same key again within these minutes is not told again. */
  once?: { key: string; minutes: number };
  /** Names the decision asked for; {@link NotificationsService.settle} ends it. */
  actionKey?: string;
}

/** Query parameters arrive as text, where "false" would count as true. */
const isOn = (value: unknown): boolean => value === true || value === 'true';
const MAX_TAKE = 200;
const MAX_SKIP = 1_000_000;
/** There is no global ValidationPipe, so nothing else bounds them. */
function bounded(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const number = Math.trunc(Number(value ?? fallback));
  return Number.isNaN(number) ? fallback : Math.min(Math.max(number, min), max);
}

/** Asks for something, and nobody has done it yet. */
const WAITING: Prisma.NotificationWhereInput = {
  kind: { in: ACTION_KINDS },
  resolvedAt: null,
};

/**
 * Notifications (docs/prd/NT-notifications.md). `notify` writes down what
 * happened and who is meant; a worker hands it to each of them
 * (notification.worker.ts), so a request never waits for the identity
 * server or a mail server. Everyone reads only what was handed to them.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    private readonly queue: NotificationQueue,
    @Optional()
    @Inject(NotificationEventsGateway)
    private readonly notificationEventsGateway?: NotificationEventsGateway,
    @Optional() private readonly events?: DomainEventsService,
  ) {}

  /** A notification as one of its people sees it. */
  toResponse(notification: NotificationRow): NotificationResponseDto {
    const own = notification.recipients[0];
    const kind = isNotificationKind(notification.kind)
      ? notification.kind
      : null;
    return {
      id: notification.id,
      type: notification.type as NotificationType,
      event: notification.event,
      kind,
      reason: isNotificationReason(own?.reason) ? own.reason : null,
      needsAction:
        kind !== null &&
        kindDefinition(kind).needsAction &&
        notification.resolvedAt === null,
      severity: notification.severity,
      title: notification.title,
      message: notification.message,
      actionUrl: qualifiedPath(
        notification.actionUrl,
        this.cls.get<string>(CLS_SLUG),
      ),
      subjectType: notification.subjectType,
      subjectId: notification.subjectId,
      subjectName: notification.subjectName,
      sourceId: notification.sourceId,
      sourceName: notification.source?.name ?? null,
      runnerId: notification.runnerId,
      findingId: notification.findingId,
      triggeredBy: notification.triggeredBy,
      read: Boolean(own?.readAt),
      readAt: own?.readAt ?? null,
      important: own?.important ?? notification.isImportant,
      metadata: notification.metadata as Record<string, unknown> | null,
      createdAt: notification.createdAt,
      updatedAt: notification.updatedAt,
    };
  }

  /** What was handed to the person and not dismissed. */
  private visibleTo(person: ClsPerson): Prisma.NotificationWhereInput {
    return {
      recipients: {
        some: { actorRef: person.actorRef, inApp: true, dismissedAt: null },
      },
    };
  }

  private filtersOf(
    filters: Partial<MarkAllReadDto & QueryNotificationsDto>,
    person: ClsPerson,
  ): Prisma.NotificationWhereInput[] {
    const and: Prisma.NotificationWhereInput[] = [];
    if (filters.type) and.push({ type: filters.type });
    if (filters.event) and.push({ event: filters.event });
    if (filters.severity) and.push({ severity: filters.severity });
    if (filters.sourceId) and.push({ sourceId: filters.sourceId });
    if (filters.runnerId) and.push({ runnerId: filters.runnerId });
    if (filters.findingId) and.push({ findingId: filters.findingId });
    if (isOn(filters.needsAction)) {
      and.push(WAITING);
    }
    if (isOn(filters.importantOnly)) {
      and.push({
        OR: [
          {
            recipients: {
              some: { actorRef: person.actorRef, important: true },
            },
          },
          {
            isImportant: true,
            recipients: {
              none: { actorRef: person.actorRef, important: false },
            },
          },
        ],
      });
    }
    return and;
  }

  private unread(person: ClsPerson): Prisma.NotificationWhereInput {
    return {
      recipients: {
        none: { actorRef: person.actorRef, readAt: { not: null } },
      },
    };
  }

  private includeFor(person: ClsPerson) {
    return {
      source: { select: { id: true, name: true } },
      recipients: { where: { actorRef: person.actorRef } },
    } as const;
  }

  /**
   * Tells the people and groups in `to`, and whoever follows the subject.
   * Never fails or delays the change it reports.
   */
  async notify(input: NotifyInput): Promise<void> {
    try {
      await this.write(input);
    } catch (error) {
      this.logger.warn(`Notification ${input.event} lost: ${String(error)}`);
    }
    // Webhooks and other consumers hear of it whoever is told in the app.
    await this.recordDomainEvent(input);
  }

  private async write(input: NotifyInput): Promise<void> {
    const to = normalizeAudience(input.to);
    const { subject, once } = input;
    const kind = EVENT_KINDS[input.event];
    const followers =
      subject && isFollowed(kind) && (await this.hasFollowers(subject));
    if (!to.length && !followers) return;
    if (once && (await this.toldWithin(once))) return;
    const except = input.tellActor ? null : personOf(input.actorRef);
    const stored: StoredAudience = { to, except };
    const { id } = await this.prisma.notification.create({
      data: {
        type: input.type ?? NotificationType.GOVERNANCE,
        event: input.event,
        kind,
        severity: input.severity ?? 'INFO',
        title: input.title,
        message: input.message,
        emailMessage: input.emailMessage,
        actionUrl: input.actionUrl,
        subjectType: subject?.type,
        subjectId: subject?.id,
        subjectName: subject?.name,
        sourceId: input.sourceId,
        runnerId: input.runnerId,
        findingId: input.findingId,
        triggeredBy: input.actorRef,
        isImportant: input.isImportant ?? false,
        audience: stored as unknown as Prisma.InputJsonObject,
        coalesceKey: once?.key,
        actionKey: input.actionKey,
        metadata: input.metadata as Prisma.InputJsonObject | undefined,
      },
      select: { id: true },
    });
    await this.queue.fanOut(id);
  }

  private async hasFollowers(subject: {
    type: FollowableType;
    id: string;
  }): Promise<boolean> {
    const found = await this.prisma.notificationFollow.findFirst({
      where: {
        subjectType: subject.type,
        subjectId: subject.id,
        level: 'follow',
      },
      select: { actorRef: true },
    });
    return found !== null;
  }

  private async toldWithin({
    key,
    minutes,
  }: {
    key: string;
    minutes: number;
  }): Promise<boolean> {
    const found = await this.prisma.notification.findFirst({
      where: {
        coalesceKey: key,
        createdAt: { gte: new Date(Date.now() - minutes * 60_000) },
      },
      select: { id: true },
    });
    return found !== null;
  }

  /** Whoever adds something hears about it, until they say otherwise. */
  async followOwn(
    ref: string | null | undefined,
    type: FollowableType,
    id: string,
  ): Promise<void> {
    const actorRef = personOf(ref);
    if (!actorRef) return;
    try {
      await this.prisma.notificationFollow.createMany({
        data: [{ actorRef, subjectType: type, subjectId: id, level: 'follow' }],
        skipDuplicates: true,
      });
    } catch (error) {
      this.logger.warn(`${type} ${id} not followed: ${String(error)}`);
    }
  }

  /**
   * What `actionKey` asked for was decided (or withdrawn): nobody has to act
   * on it any more, and emails not sent yet are not.
   */
  async settle(actionKey: string): Promise<void> {
    try {
      await this.prisma.notification.updateMany({
        where: { actionKey, resolvedAt: null },
        data: { resolvedAt: new Date() },
      });
    } catch (error) {
      this.logger.warn(`Notification ${actionKey} not ended: ${String(error)}`);
    }
  }

  /**
   * Notifications that are domain events (events/domain-event-catalog.ts)
   * become one, for webhooks and other consumers: the dozen places that
   * notify about scans, spikes, escalations, matches and governance are the
   * sources of those events, with one change here.
   */
  private async recordDomainEvent(input: NotifyInput): Promise<void> {
    const type = NOTIFICATION_EVENT_TYPES[input.event];
    const definition = type ? domainEvent(type) : undefined;
    if (!type || !definition || !this.events) return;
    const metadata = primitiveMetadata(input.metadata);
    const subjectId =
      definition.subjectType === 'scan'
        ? (input.runnerId ?? null)
        : definition.subjectType === 'source'
          ? (input.sourceId ?? null)
          : definition.subjectType === 'case'
            ? asString(metadata.caseId)
            : definition.subjectType === 'inquiry'
              ? asString(metadata.inquiryId)
              : asString(metadata.assetId);
    // A role can be on a source too; only the notification knows which.
    const about =
      definition.subjectType === 'asset' && input.subject
        ? input.subject
        : null;
    await this.events.record({
      type,
      subject: about ?? {
        id: subjectId,
        name: asString(metadata.caseTitle),
      },
      data: {
        notificationEvent: input.event,
        severity: input.severity ?? 'INFO',
        // "You are now steward of …" is for one person; the event is for all.
        ...(type === 'governance.role_assigned'
          ? {}
          : {
              title: input.title,
              message: input.emailMessage ?? input.message,
            }),
        // What a system answered may hold anything: never sent to a webhook
        // (webhook-envelope.ts), only to consumers inside.
        ...(input.emailMessage ? { internalMessage: input.message } : {}),
        ...(input.sourceId ? { sourceId: input.sourceId } : {}),
        ...(input.runnerId ? { runnerId: input.runnerId } : {}),
        ...metadata,
      },
    });
  }

  private count(
    person: ClsPerson,
    filters: Prisma.NotificationWhereInput[],
  ): Promise<number> {
    return this.prisma.notification.count({
      where: { AND: [this.visibleTo(person), ...filters] },
    });
  }

  /** One page of what a person was told, and how much waits for them. */
  private async inbox(
    person: ClsPerson,
    filters: Prisma.NotificationWhereInput[],
    skip: number,
    take: number,
  ) {
    const [rows, total, waiting] = await Promise.all([
      this.prisma.notification.findMany({
        where: { AND: [this.visibleTo(person), ...filters] },
        include: this.includeFor(person),
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.count(person, filters),
      this.count(person, [WAITING]),
    ]);
    return { rows, total, waiting };
  }

  async findAll(query: QueryNotificationsDto) {
    const person = signedInPerson(this.cls);
    const and = this.filtersOf(query, person);
    const onlyUnread = isOn(query.unreadOnly) ? [this.unread(person)] : [];
    const skip = bounded(query.skip, 0, 0, MAX_SKIP);
    const take = bounded(query.take, 50, 1, MAX_TAKE);
    const [page, unreadCount] = await Promise.all([
      this.inbox(person, [...and, ...onlyUnread], skip, take),
      this.count(person, [...and, this.unread(person)]),
    ]);

    return {
      notifications: page.rows.map((row) => this.toResponse(row)),
      total: page.total,
      unreadCount,
      needsActionCount: page.waiting,
      skip,
      take,
    };
  }

  /**
   * For the agent a person connected (MCP): only what helps it act, with
   * links it can hand on. Raw answers of other systems are left out, as in
   * emails: they may hold anything.
   */
  async listForAgent(
    show: 'needs_me' | 'unread' | 'important' | 'all',
    limit: number,
  ) {
    const person = signedInPerson(this.cls);
    const shown = {
      needs_me: [WAITING],
      unread: [this.unread(person)],
      important: this.filtersOf({ importantOnly: true }, person),
      all: [],
    }[show];
    const [{ rows, total, waiting }, unread] = await Promise.all([
      this.inbox(person, shown, 0, limit),
      this.count(person, [this.unread(person)]),
    ]);
    const base = publicAppUrl() ?? '';
    return {
      needsMe: waiting,
      unread,
      total,
      notifications: rows.map((row) => {
        const item = this.toResponse(row);
        return {
          id: item.id,
          at: item.createdAt.toISOString(),
          kind: item.kind,
          title: item.title,
          message: row.emailMessage ?? item.message,
          needsMe: item.needsAction,
          read: item.read,
          important: item.important,
          why: reasonSentence(item.reason ?? null, item.subjectName ?? null),
          about: item.subjectId
            ? {
                type: item.subjectType,
                id: item.subjectId,
                name: item.subjectName,
              }
            : null,
          link: item.actionUrl ? `${base}${item.actionUrl}` : null,
        };
      }),
    };
  }

  /** Writes one person's state on notifications they can see. */
  private async setState(
    person: ClsPerson,
    ids: string[],
    data: Pick<
      Prisma.NotificationRecipientUncheckedCreateInput,
      'readAt' | 'important' | 'dismissedAt'
    >,
  ): Promise<void> {
    if (!ids.length) return;
    await this.prisma.notificationRecipient.updateMany({
      where: { actorRef: person.actorRef, notificationId: { in: ids } },
      data,
    });
  }

  private async visibleOne(person: ClsPerson, id: string) {
    const found = await this.prisma.notification.findFirst({
      where: { AND: [{ id }, this.visibleTo(person)] },
      select: { id: true },
    });
    if (!found) {
      throw new NotFoundException(`Notification with ID ${id} not found`);
    }
  }

  private async reload(
    person: ClsPerson,
    id: string,
  ): Promise<NotificationResponseDto> {
    const notification = await this.prisma.notification.findUniqueOrThrow({
      where: { id },
      include: this.includeFor(person),
    });
    return this.toResponse(notification);
  }

  async markAllRead(filters: MarkAllReadDto) {
    const person = signedInPerson(this.cls);
    const rows = await this.prisma.notification.findMany({
      where: {
        AND: [
          this.visibleTo(person),
          ...this.filtersOf(filters, person),
          this.unread(person),
        ],
      },
      select: { id: true },
    });
    const ids = rows.map((row) => row.id);
    // Only unread ones were picked, so their state rows have no readAt yet.
    await this.setState(person, ids, { readAt: new Date() });
    if (ids.length > 0) {
      this.notificationEventsGateway?.emitNotificationsChanged(
        person.actorRef,
        { updated: ids.length },
      );
    }
    return { updated: ids.length };
  }

  /** One visible notification → new own state → fresh response. */
  private async transitionOne(
    person: ClsPerson,
    id: string,
    data: Pick<
      Prisma.NotificationRecipientUncheckedCreateInput,
      'readAt' | 'important' | 'dismissedAt'
    >,
  ): Promise<NotificationResponseDto> {
    await this.visibleOne(person, id);
    await this.setState(person, [id], data);
    return this.reload(person, id);
  }

  async markRead(id: string): Promise<NotificationResponseDto> {
    const person = signedInPerson(this.cls);
    const response = await this.transitionOne(person, id, {
      readAt: new Date(),
    });
    this.notificationEventsGateway?.emitNotificationUpdated(
      person.actorRef,
      response,
    );
    return response;
  }

  async setImportant(
    id: string,
    important: boolean,
  ): Promise<NotificationResponseDto> {
    const person = signedInPerson(this.cls);
    const response = await this.transitionOne(person, id, { important });
    this.notificationEventsGateway?.emitNotificationUpdated(
      person.actorRef,
      response,
    );
    return response;
  }

  /** Hides it for this person only; everyone else told keeps it. */
  async dismiss(id: string) {
    const person = signedInPerson(this.cls);
    await this.visibleOne(person, id);
    await this.setState(person, [id], { dismissedAt: new Date() });
    this.notificationEventsGateway?.emitNotificationDeleted(
      person.actorRef,
      id,
    );
    return { deleted: true };
  }
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

/**
 * The plain values of a notification's metadata (ids, counts, short texts),
 * for its domain event. Nested objects and long texts (error details) stay
 * in the app.
 */
function primitiveMetadata(
  metadata: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata ?? {})) {
    if (typeof value === 'number' || typeof value === 'boolean') {
      out[key] = value;
    } else if (typeof value === 'string' && value.length <= 500) {
      out[key] = value;
    } else if (
      Array.isArray(value) &&
      value.length <= 50 &&
      value.every((item) => typeof item === 'string' && item.length <= 200)
    ) {
      out[key] = value;
    }
  }
  return out;
}

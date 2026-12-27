import { Injectable, OnModuleInit } from '@nestjs/common';
import {
  DomainEventConsumerRegistry,
  type DomainEventConsumer,
  type DomainEventRecord,
} from '../events/domain-event-consumer';
import { ActorDirectoryService } from '../identity/actor-directory.service';
import { personOf } from '../identity/actor-ref';
import { PrismaService } from '../prisma.service';
import {
  NotificationEvent,
  NotificationType,
} from '../types/notification.types';
import { NotificationAudienceService } from './notification-audience.service';
import { subjectPagePath } from './notification-catalog';
import { NotificationsService } from './notifications.service';

/** The events this consumer waits for; they keep a workspace's worker awake. */
export const SOURCE_CHANGE_EVENTS = [
  'source.created',
  'source.updated',
  'source.deleted',
];

/**
 * Tells people that somebody changed or deleted a source of theirs, whichever
 * way it was done (web, REST, MCP): from the event log, where all of them
 * pass. Whoever adds a source follows it from then on.
 */
@Injectable()
export class SourceChangesConsumer
  implements DomainEventConsumer, OnModuleInit
{
  readonly name = 'source-change-notifications';

  constructor(
    private readonly registry: DomainEventConsumerRegistry,
    private readonly prisma: PrismaService,
    private readonly directory: ActorDirectoryService,
    private readonly audience: NotificationAudienceService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async consume(events: DomainEventRecord[]): Promise<void> {
    for (const event of events) {
      // Written by a notification itself (a bulk change of sampling).
      if (event.data.notificationEvent || !event.subjectId) continue;
      if (event.type === 'source.created') {
        await this.notifications.followOwn(
          event.actorRef,
          'source',
          event.subjectId,
        );
      }
      if (event.type === 'source.updated') await this.changed(event, false);
      if (event.type === 'source.deleted') await this.changed(event, true);
    }
  }

  private async changed(
    event: DomainEventRecord,
    deleted: boolean,
  ): Promise<void> {
    const id = event.subjectId!;
    const source = await this.prisma.source.findUnique({
      where: { id },
      select: { name: true },
    });
    // Changed and then deleted: only the second is news.
    if (!deleted && !source) return;
    const name = source?.name ?? event.subjectName ?? 'A source';
    const who = await this.nameOf(event.actorRef);
    await this.notifications.notify({
      to: await this.audience.participants('source', id),
      type: NotificationType.SOURCE,
      event: deleted
        ? NotificationEvent.SOURCE_DELETED
        : NotificationEvent.SOURCE_CHANGED,
      severity: deleted ? 'MEDIUM' : 'INFO',
      title: deleted ? `${name} was deleted` : `${name} was changed`,
      message: deleted
        ? `${who} deleted this source. Its tables can no longer be read here.`
        : `${who} changed the settings of this source.`,
      actionUrl: deleted ? '/sources' : subjectPagePath('source', id),
      subject: { type: 'source', id, name },
      // A foreign key: a deleted source cannot be pointed at.
      ...(deleted ? {} : { sourceId: id }),
      actorRef: event.actorRef,
      // Several saves in a row are one change to everybody else. The same
      // event handed out again (consumers may get it twice) is, too.
      once: {
        key: `${event.type}|${id}|${personOf(event.actorRef) ?? event.actorRef}`,
        minutes: 30,
      },
    });
  }

  private async nameOf(actorRef: string | null): Promise<string> {
    const ref = personOf(actorRef) ?? actorRef;
    if (!ref) return 'Somebody';
    const [actor] = await this.directory.resolve([ref]);
    return actor?.displayName ?? 'Somebody';
  }
}

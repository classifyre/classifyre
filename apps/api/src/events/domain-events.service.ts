import { Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { ActorContextService } from '../identity/actor-context.service';
import type { Actor, ActorKind } from '../identity/actor';
import { CLS_NAMESPACE_ID, CLS_SCHEMA } from '../namespace/namespace.constants';
import { PrismaService } from '../prisma.service';
import { PgBossService } from '../scheduler/pg-boss.service';
import { domainEvent, type DomainEventType } from './domain-event-catalog';
import {
  DOMAIN_EVENTS_COALESCE_SECONDS,
  DOMAIN_EVENTS_DISPATCH_QUEUE,
} from './domain-events.constants';

export type DomainEventChannel =
  'rest' | 'mcp' | 'sql' | 'agent' | 'workflow' | 'system';

export interface DomainEventInput {
  type: DomainEventType;
  /** Who did it; the current request's actor when left out. */
  actor?: Pick<Actor, 'ref' | 'kind'> & { via?: Actor['via'] };
  /** How it arrived; derived from the actor when left out. */
  channel?: DomainEventChannel;
  /** What it is about. `type` defaults to the catalogue's subject type. */
  subject?: {
    type?: string | null;
    id?: string | null;
    name?: string | null;
  };
  /** Thin: ids, names, counts. Never a matched value. */
  data?: Record<string, unknown>;
}

/** A Prisma client or transaction that can write domain events. */
type EventWriter = Pick<Prisma.TransactionClient, 'domainEvent'>;

/** `data` larger than this is replaced by a note: events stay small. */
const MAX_DATA_BYTES = 16_384;

/** Dispatch is asked for at most this often per workspace and process. */
const ASK_EVERY_MS = 1_000;

/**
 * Workspace-relative pages of event subjects, for links in payloads. The web
 * app routes them under `/<slug>`; the slug is added on the way out because
 * it can be renamed.
 */
const SUBJECT_PAGES: Record<string, (id: string) => string> = {
  source: (id) => `/sources/${id}`,
  scan: (id) => `/scans/${id}`,
  detector: (id) => `/detectors/${id}`,
  case: (id) => `/incidents/${id}`,
  inquiry: (id) => `/incidents/watches/${id}`,
  workflow: (id) => `/workflows/${id}`,
  asset: (id) => `/assets/${id}`,
  finding: (id) => `/findings/${id}`,
  data_product: (id) => `/data-products/${id}`,
  agent: (id) => `/settings/agents/${id}`,
  data_connection: (id) => `/settings?tab=sql-connections&connection=${id}`,
};

export function subjectPath(
  subjectType: string | null | undefined,
  subjectId: string | null | undefined,
): string | null {
  if (subjectType === 'workspace') return '/settings';
  if (!subjectType || !subjectId) return null;
  return SUBJECT_PAGES[subjectType]?.(encodeURIComponent(subjectId)) ?? null;
}

/** No actor at all: the platform itself (a scheduled scan, a sweep). */
function actorKind(actor: { kind: ActorKind } | undefined): string {
  if (!actor) return 'system';
  return actor.kind === 'visitor' ? 'person' : actor.kind;
}

function channelOf(actor: DomainEventInput['actor']): DomainEventChannel {
  switch (actor?.via) {
    case 'mcp-token':
      return 'mcp';
    case 'sql-connection':
      return 'sql';
    case 'agent':
      return 'agent';
    case 'workflow':
      return 'workflow';
    case 'oidc':
      return 'rest';
    default:
      return actor?.kind === 'person' ? 'rest' : 'system';
  }
}

/** JSON-safe, bounded `data`. */
function boundedData(data: Record<string, unknown> | undefined) {
  if (!data) return {};
  let json: string;
  try {
    json = JSON.stringify(data);
  } catch {
    return { note: 'data could not be serialised' };
  }
  if (Buffer.byteLength(json, 'utf8') > MAX_DATA_BYTES) {
    return { note: 'data too large; read the subject over the API' };
  }
  return JSON.parse(json) as Prisma.InputJsonObject;
}

/**
 * Records domain events (docs/prd/G3 F1) in the current workspace's
 * `domain_events` and asks for them to be dispatched to their consumers
 * ({@link DomainEventsWorker}). Recording never fails the change it
 * describes: outside a transaction, errors are logged and swallowed.
 */
@Injectable()
export class DomainEventsService {
  private readonly logger = new Logger(DomainEventsService.name);
  private readonly asked = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    private readonly pgBoss: PgBossService,
    @Optional() private readonly actors?: ActorContextService,
  ) {}

  inWorkspace(): boolean {
    return this.cls.isActive() && Boolean(this.cls.get<string>(CLS_SCHEMA));
  }

  /**
   * Records one event. Pass `writer` (a transaction client) to record it
   * with the change it describes; it then commits or rolls back with it, and
   * errors are the caller's.
   */
  async record(input: DomainEventInput, writer?: EventWriter): Promise<void> {
    if (!this.inWorkspace()) return;
    const definition = domainEvent(input.type);
    if (!definition) {
      this.logger.warn(`Unknown domain event type '${input.type}' ignored.`);
      return;
    }
    const actor = input.actor ?? this.actors?.current();
    const subjectType = input.subject?.type ?? definition.subjectType;
    const subjectId = input.subject?.id ?? null;
    const subjectName =
      input.subject?.name ?? (await this.nameOf(subjectType, subjectId));
    const row: Prisma.DomainEventUncheckedCreateInput = {
      type: input.type,
      actorRef: actor?.ref ?? null,
      actorKind: actorKind(actor),
      channel: input.channel ?? channelOf(actor),
      subjectType,
      subjectId,
      subjectName,
      // What was deleted has no page any more.
      subjectPath: input.type.endsWith('.deleted')
        ? null
        : subjectPath(subjectType, subjectId),
      data: boundedData(input.data),
    };
    if (writer) {
      await writer.domainEvent.create({ data: row });
      void this.requestDispatch();
      return;
    }
    try {
      await this.prisma.domainEvent.create({ data: row });
    } catch (error) {
      this.logger.warn(
        `Domain event ${input.type} not recorded: ${String(error)}`,
      );
      return;
    }
    await this.requestDispatch();
  }

  /**
   * What a subject is called, when whoever recorded the event did not say: a
   * REST route and an MCP tool know only an id. Null when it is gone, has no
   * name, or its name could hold a matched value (a finding).
   */
  async nameOf(type: string | null, id: string | null): Promise<string | null> {
    if (!type || !id) return null;
    const where = { id };
    const named = { where, select: { name: true } };
    const titled = { where, select: { title: true } };
    try {
      switch (type) {
        case 'source':
          return (await this.prisma.source.findUnique(named))?.name ?? null;
        case 'detector':
          return (
            (await this.prisma.customDetector.findUnique(named))?.name ?? null
          );
        case 'asset':
          return (await this.prisma.asset.findUnique(named))?.name ?? null;
        case 'case':
          return (await this.prisma.case.findUnique(titled))?.title ?? null;
        case 'inquiry':
          return (await this.prisma.inquiry.findUnique(titled))?.title ?? null;
        case 'scan': {
          const run = await this.prisma.runner.findUnique({
            where,
            select: { source: { select: { name: true } } },
          });
          return run?.source?.name ?? null;
        }
        default:
          return null;
      }
    } catch (error) {
      this.logger.debug(`${type} ${id} not named: ${String(error)}`);
      return null;
    }
  }

  /**
   * Asks the worker to dispatch this workspace's new events, coalesced. A
   * lost ask costs only latency: the worker's sweep catches up.
   */
  async requestDispatch(): Promise<void> {
    const namespaceId = this.cls.isActive()
      ? this.cls.get<string>(CLS_NAMESPACE_ID)
      : undefined;
    if (!namespaceId) return;
    const now = Date.now();
    const last = this.asked.get(namespaceId);
    if (last !== undefined && now - last < ASK_EVERY_MS) return;
    this.asked.set(namespaceId, now);
    try {
      const boss = await this.pgBoss.getBossAsync();
      await boss.send(
        DOMAIN_EVENTS_DISPATCH_QUEUE,
        {},
        {
          singletonKey: 'dispatch',
          singletonSeconds: DOMAIN_EVENTS_COALESCE_SECONDS,
          singletonNextSlot: true,
          // A transaction that recorded the event may not have committed yet.
          startAfter: 1,
          expireInSeconds: 600,
          retryLimit: 3,
          retryDelay: 15,
          retryBackoff: true,
        },
      );
    } catch (error) {
      this.logger.debug(`Domain event dispatch not queued: ${String(error)}`);
    }
  }
}

import { Injectable, Logger, Optional } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { CLS_NAMESPACE_ID, CLS_SCHEMA } from '../namespace/namespace.constants';
import { PrismaService } from '../prisma.service';
import {
  AUDIT_EVENT_RULES,
  domainEvent,
  type DomainEventType,
} from '../events/domain-event-catalog';
// Value import: the @Optional() injection resolves from emitted metadata.
import { DomainEventsService } from '../events/domain-events.service';
import type { Actor, ActorVia } from './actor';
import { parseActorRef } from './actor-ref';
import type { Capability } from './capabilities';

/** How an audited action came: the app or API, an MCP token, a SQL connection, or an automated agent. */
export const AUDIT_CHANNELS = [
  'rest',
  'mcp',
  'sql',
  'agent',
  'workflow',
] as const;
export type AuditChannel = (typeof AUDIT_CHANNELS)[number];

/** A stored channel value as a known channel (`rest` for anything else). */
export function asAuditChannel(value: string | null | undefined): AuditChannel {
  return AUDIT_CHANNELS.find((channel) => channel === value) ?? 'rest';
}

/** The channel an actor reference acted through (`user:x@sql:c` → `sql`, `user:x@agent:a` → `agent`). */
export function channelOfRef(ref: string | null | undefined): AuditChannel {
  return ref ? (parseActorRef(ref).via?.kind ?? 'rest') : 'rest';
}

/** How a person's action arrived, for the actor of a channel. */
export function viaOfChannel(channel: AuditChannel): ActorVia {
  return channel === 'sql'
    ? 'sql-connection'
    : channel === 'mcp'
      ? 'mcp-token'
      : channel === 'agent' || channel === 'workflow'
        ? channel
        : 'oidc';
}

export interface AuditEventInput {
  actor: Actor;
  /** `sql`: a SQL connection (a BI tool or driver, docs/prd/DQ §5.7). */
  channel: AuditChannel;
  capability: Capability;
  operation: string;
  entityType: string | null;
  entityId: string | null;
  /** Display name of the entity at record time (names only, never secrets). */
  entityName?: string | null;
  /** What it touched beyond the entity (identity/audit-resources.ts). */
  resources?: string[];
  fields: string[];
  /**
   * What changed, for changes whose values are not secret (governance):
   * `{field, from, to}`, each value cut to 200 characters.
   */
  changes?: AuditChange[];
  status?: number;
}

export interface AuditChange {
  field: string;
  from?: string | null;
  to?: string | null;
}

const CHANGE_VALUE_MAX = 200;
const cut = (value: string | null | undefined) =>
  value === null || value === undefined
    ? null
    : value.length > CHANGE_VALUE_MAX
      ? `${value.slice(0, CHANGE_VALUE_MAX - 1)}…`
      : value;

export interface AuditEventQuery {
  entityType?: string;
  entityId?: string;
  actor?: string;
  channel?: AuditChannel;
  capability?: string;
  operation?: string;
  /**
   * Entries of `audit_events.resources` (`data`, `source:<id>`, `asset:<id>`):
   * events that touched any of them.
   */
  resources?: string[];
  search?: string;
  /** Only events from this moment on, and only before that one. */
  since?: Date;
  until?: Date;
  /** Return events older than this id's event (keyset paging). */
  before?: string;
  limit?: number;
  skip?: number;
  sortBy?: 'OCCURRED_AT' | 'ACTOR' | 'OPERATION' | 'ENTITY_TYPE' | 'CAPABILITY';
  sortOrder?: 'ASC' | 'DESC';
}

export interface AuditEventsPage {
  items: Awaited<ReturnType<PrismaService['auditEvent']['findMany']>>;
  total: number;
  skip: number;
  limit: number;
}

const CLS_AUDIT_DETAIL = 'classifyre.audit.detail';
/** What a service knows about a change and the route or tool does not. */
export interface AuditDetail {
  entityName: string;
  changes?: AuditChange[];
  /** The domain event it is, when the route or tool alone would say another. */
  eventType?: DomainEventType;
}

const MAX_FIELDS = 50;
const MAX_LIMIT = 200;

/** Top-level keys of an input object, never its values. */
export function inputFields(input: unknown): string[] {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return [];
  return Object.keys(input).sort().slice(0, MAX_FIELDS);
}

/**
 * The workspace audit trail (docs/prd/IAM-access-management.md §11.1).
 * Recording never fails the change it records: a lost audit row is logged,
 * the user's request still succeeds.
 */
@Injectable()
export class AuditTrailService {
  private readonly logger = new Logger(AuditTrailService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    // Last and optional: specs construct this class positionally.
    @Optional() private readonly events?: DomainEventsService,
  ) {}

  /** Only workspace requests have an audit trail; registry routes do not (yet). */
  inWorkspace(): boolean {
    return this.cls.isActive() && Boolean(this.cls.get<string>(CLS_SCHEMA));
  }

  /** The workspace the current request runs in, for access-grant entities. */
  workspaceId(): string | null {
    if (!this.cls.isActive()) return null;
    return this.cls.get<string>(CLS_NAMESPACE_ID) ?? null;
  }

  /**
   * Names the entity of the change going on, and what changed, for the event
   * its REST route or MCP tool records once it is done. Names only, as ever.
   */
  describe(entityId: string, detail: AuditDetail): void {
    if (!this.cls.isActive()) return;
    this.cls.set(CLS_AUDIT_DETAIL, { entityId, ...detail });
  }

  /**
   * Reads the name of what a call is about to delete, for the event it records
   * afterwards, when nobody can look it up any more.
   */
  async nameBeforeDelete(
    operation: string,
    entityId: string | null | undefined,
  ): Promise<void> {
    const type = AUDIT_EVENT_RULES[operation];
    if (!type?.endsWith('.deleted') || !entityId || !this.events) return;
    const entityName = await this.events.nameOf(
      domainEvent(type)?.subjectType ?? null,
      entityId,
    );
    if (entityName) this.describe(entityId, { entityName });
  }

  private detailOf(event: AuditEventInput): AuditDetail | undefined {
    const detail = this.cls.get<
      (AuditDetail & { entityId: string }) | undefined
    >(CLS_AUDIT_DETAIL);
    return detail?.entityId === event.entityId ? detail : undefined;
  }

  private described(event: AuditEventInput): AuditEventInput {
    const detail = this.detailOf(event);
    if (!detail) return event;
    return {
      ...event,
      entityName: event.entityName ?? detail.entityName,
      changes: event.changes ?? detail.changes,
    };
  }

  async record(given: AuditEventInput): Promise<void> {
    if (!this.inWorkspace()) return;
    const event = this.described(given);
    try {
      await this.prisma.auditEvent.create({
        data: {
          actor: event.actor.ref ?? null,
          via: event.actor.via,
          channel: event.channel,
          capability: event.capability,
          operation: event.operation,
          entityType: event.entityType,
          entityId: event.entityId,
          entityName: event.entityName ?? null,
          resources: event.resources ?? [],
          fields: event.fields,
          ...(event.changes?.length
            ? {
                changes: event.changes.map((change) => ({
                  field: change.field,
                  from: cut(change.from),
                  to: cut(change.to),
                })),
              }
            : {}),
          status: event.status ?? null,
        },
      });
    } catch (error) {
      this.logger.warn(
        `Audit event for ${event.operation} not recorded: ${String(error)}`,
      );
    }
    await this.recordDomainEvent(event);
  }

  /**
   * Changes that are domain events (events/domain-event-catalog.ts) become
   * one, for webhooks and other consumers: the trail is where every change
   * over REST and MCP already passes, once.
   */
  private async recordDomainEvent(event: AuditEventInput): Promise<void> {
    const type =
      this.detailOf(event)?.eventType ?? AUDIT_EVENT_RULES[event.operation];
    if (!type || !this.events) return;
    if (event.status !== undefined && event.status >= 400) return;
    await this.events.record({
      type,
      actor: event.actor,
      channel: event.channel,
      subject: { id: event.entityId, name: event.entityName ?? null },
      data: {
        operation: event.operation,
        fields: event.fields,
        ...(event.resources?.length ? { resources: event.resources } : {}),
        ...(event.changes?.length
          ? {
              changes: event.changes.map((change) => ({
                field: change.field,
                from: cut(change.from),
                to: cut(change.to),
              })),
            }
          : {}),
      },
    });
  }

  async list(query: AuditEventQuery): Promise<AuditEventsPage> {
    const take = Math.min(Math.max(query.limit ?? 50, 1), MAX_LIMIT);
    const skip = Math.max(query.skip ?? 0, 0);
    const cursor = query.before
      ? await this.prisma.auditEvent.findUnique({
          where: { id: query.before },
          select: { occurredAt: true },
        })
      : null;
    const needle = query.search?.trim() ?? '';
    const where = {
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(query.actor ? { actor: query.actor } : {}),
      ...(query.channel ? { channel: query.channel } : {}),
      ...(query.capability ? { capability: query.capability } : {}),
      ...(query.operation ? { operation: query.operation } : {}),
      ...(query.resources?.length
        ? { resources: { hasSome: query.resources } }
        : {}),
      ...(needle
        ? {
            OR: [
              { operation: { contains: needle, mode: 'insensitive' as const } },
              {
                capability: { contains: needle, mode: 'insensitive' as const },
              },
              {
                entityType: { contains: needle, mode: 'insensitive' as const },
              },
              { entityId: { contains: needle, mode: 'insensitive' as const } },
              {
                entityName: { contains: needle, mode: 'insensitive' as const },
              },
              { actor: { contains: needle, mode: 'insensitive' as const } },
            ],
          }
        : {}),
      ...(query.since || query.until || cursor
        ? {
            AND: [
              ...(query.since ? [{ occurredAt: { gte: query.since } }] : []),
              ...(query.until ? [{ occurredAt: { lt: query.until } }] : []),
              ...(cursor ? [{ occurredAt: { lt: cursor.occurredAt } }] : []),
            ],
          }
        : {}),
    };
    // Sorting on the occurred-at primary path stays index-served; every other
    // column sorts client-visible values only (dense table, bounded pages).
    // Prisma validates `orderBy` strictly at runtime: one object per key, in an
    // array, even for the tie-break. A single combined object 500s (field
    // report: the deployed build refused `{ occurredAt, id }` as one value).
    const sortDir: 'asc' | 'desc' = query.sortOrder === 'ASC' ? 'asc' : 'desc';
    const tie: { occurredAt: 'asc' | 'desc' }[] =
      query.sortBy && query.sortBy !== 'OCCURRED_AT'
        ? [{ occurredAt: 'desc' }]
        : [{ occurredAt: sortDir }];
    const primary: { actor: 'asc' | 'desc' }[] =
      query.sortBy === 'ACTOR' ? [{ actor: sortDir }] : [];
    const byOperation: { operation: 'asc' | 'desc' }[] =
      query.sortBy === 'OPERATION' ? [{ operation: sortDir }] : [];
    const byEntity: { entityType: 'asc' | 'desc' }[] =
      query.sortBy === 'ENTITY_TYPE' ? [{ entityType: sortDir }] : [];
    const byCapability: { capability: 'asc' | 'desc' }[] =
      query.sortBy === 'CAPABILITY' ? [{ capability: sortDir }] : [];
    const orderBy = [
      ...primary,
      ...byOperation,
      ...byEntity,
      ...byCapability,
      ...tie,
      { id: sortDir } as const,
    ];
    const [items, total] = await Promise.all([
      this.prisma.auditEvent.findMany({
        where,
        orderBy,
        skip,
        take,
      }),
      this.prisma.auditEvent.count({ where }),
    ]);
    return { items, total, skip, limit: take };
  }
}

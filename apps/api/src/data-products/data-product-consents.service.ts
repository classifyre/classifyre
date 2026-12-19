import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma, type DataProductInputConsent } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { ACCESS_POLICY, type AccessPolicy } from '../identity/access-policy';
import { ActorContextService } from '../identity/actor-context.service';
import { ActorDirectoryService } from '../identity/actor-directory.service';
import { AuditTrailService } from '../identity/audit-trail.service';
import {
  DATA_RESOURCE,
  assetResource,
  dataProductResource,
  governanceResources,
} from '../identity/audit-resources';
import { DomainEventsService } from '../events/domain-events.service';
import type { GovernancePerson, RoleRow } from '../governance/governance-rules';
import { GovernanceNotifier } from '../governance/governance-notifier';
import { QueryCatalogService } from '../data-query/query-catalog.service';
import { DataProductResolver } from '../data-query/data-product-resolver';
import {
  CONSENT_GIVEN,
  consentBasis,
  deciders,
  evaluateConsent,
  mayDecideConsent,
  type ConsentEvaluation,
  type ConsentSubject,
} from './data-product-consent-rules';

export interface ConsentProduct {
  id: string;
  slug: string;
  name: string;
  ownerUserRef: string;
  stewardUserRefs: string[];
  owningGroupId: string | null;
}

/**
 * What an owner is asked about, kept on the consent row: for a first question
 * the columns and the owning group, for an approved table the change the
 * approval does not cover (it keeps serving what is live). `refused*` is set
 * when the owner said no to that change.
 */
export interface PendingConsentChange {
  reason: string;
  columns: string[] | null;
  owningGroupId: string | null;
  requestedBy: string | null;
  requestedAt: string;
  note: string | null;
  refusedBy?: string | null;
  refusedAt?: string | null;
  refusedNote?: string | null;
}

/** One input's consent, as computed now, and the answer on record. */
export interface ConsentState extends ConsentEvaluation {
  assetId: string;
  subject: ConsentSubject;
  row: DataProductInputConsent | null;
  /** The question on record, if one is open (or was refused). */
  pendingChange: PendingConsentChange | null;
}

/** The longest an approval may run for: two years. */
const MAX_APPROVAL_DAYS = 730;

export function parseApprovedColumns(value: unknown): string[] | null {
  return Array.isArray(value)
    ? value.filter((c): c is string => typeof c === 'string')
    : null;
}

export function parsePendingChange(
  value: unknown,
): PendingConsentChange | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.reason !== 'string') return null;
  const text = (x: unknown) => (typeof x === 'string' ? x : null);
  return {
    reason: v.reason,
    columns: parseApprovedColumns(v.columns),
    owningGroupId: text(v.owningGroupId),
    requestedBy: text(v.requestedBy),
    requestedAt: text(v.requestedAt) ?? new Date(0).toISOString(),
    note: text(v.note),
    refusedBy: text(v.refusedBy),
    refusedAt: text(v.refusedAt),
    refusedNote: text(v.refusedNote),
  };
}

const sameColumns = (
  a: readonly string[] | null,
  b: readonly string[] | null,
) =>
  a === null || b === null
    ? a === b
    : a.length === b.length && a.every((c, i) => c === b[i]);

/**
 * Owner consent for the inputs of Data Products (design 2026-12-17): who is
 * asked, what they answered and why a table needed no question. Every answer,
 * automatic ones too, is written to the activity log of the product and of
 * the table.
 */
@Injectable()
export class DataProductConsentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly actors: ActorContextService,
    private readonly directory: ActorDirectoryService,
    private readonly audit: AuditTrailService,
    private readonly catalog: QueryCatalogService,
    private readonly resolver: DataProductResolver,
    private readonly notifier: GovernanceNotifier,
    @Inject(ACCESS_POLICY) private readonly policy: AccessPolicy,
    @Optional() private readonly events?: DomainEventsService,
  ) {}

  /** Who answers for each table, read in one go. */
  async subjects(
    assetIds: readonly string[],
  ): Promise<Map<string, ConsentSubject>> {
    const ids = [...new Set(assetIds)];
    const out = new Map<string, ConsentSubject>();
    if (!ids.length) return out;
    const { tables } = await this.catalog.tables();
    const wanted = new Set(ids);
    const sourceOf = new Map(
      tables
        .filter((t) => wanted.has(t.assetId))
        .map((t) => [t.assetId, t.sourceId]),
    );
    const sourceIds = [...new Set(sourceOf.values())];
    const [roles, ports] = await Promise.all([
      this.prisma.governanceRole.findMany({
        where: {
          dateOut: null,
          OR: [
            { scopeType: 'ASSET', scopeId: { in: ids } },
            { scopeType: 'SOURCE', scopeId: { in: sourceIds } },
          ],
        },
      }),
      this.prisma.dataProductOutputPort.findMany({
        where: { backingAssetId: { in: ids } },
        select: {
          backingAssetId: true,
          owningGroupId: true,
          dataProduct: {
            select: {
              id: true,
              ownerUserRef: true,
              stewardUserRefs: true,
              owningGroupId: true,
            },
          },
        },
      }),
    ]);
    const portOf = new Map(ports.map((p) => [p.backingAssetId, p]));
    const rowsOf = new Map<string, RoleRow[]>();
    for (const role of roles as RoleRow[]) {
      const key = `${role.scopeType}:${role.scopeId}`;
      rowsOf.set(key, [...(rowsOf.get(key) ?? []), role]);
    }
    for (const id of ids) {
      const port = portOf.get(id);
      out.set(id, {
        assetId: id,
        roles: [
          ...(rowsOf.get(`ASSET:${id}`) ?? []),
          ...(rowsOf.get(`SOURCE:${sourceOf.get(id)}`) ?? []),
        ],
        upstreamProduct: port
          ? {
              ownerUserRef: port.dataProduct.ownerUserRef,
              stewardUserRefs: port.dataProduct.stewardUserRefs,
              owningGroupId:
                port.dataProduct.owningGroupId ?? port.owningGroupId,
            }
          : null,
      });
    }
    return out;
  }

  /** The state of each input; writes nothing. Without a product: a new one. */
  async evaluate(
    product: { id: string | null; owningGroupId: string | null },
    assetIds: readonly string[],
    person: GovernancePerson | null,
    askAgain = false,
    /** The columns of each table the SQL returns (`columnsUsed`), when known. */
    usage?: ReadonlyMap<string, string[] | null>,
  ): Promise<Map<string, ConsentState>> {
    const [subjects, rows, group] = await Promise.all([
      this.subjects(assetIds),
      product.id && assetIds.length
        ? this.prisma.dataProductInputConsent.findMany({
            where: {
              dataProductId: product.id,
              assetId: { in: [...new Set(assetIds)] },
            },
          })
        : Promise.resolve([] as DataProductInputConsent[]),
      this.lineage(product.owningGroupId),
    ]);
    const rowOf = new Map(rows.map((row) => [row.assetId, row]));
    const out = new Map<string, ConsentState>();
    const now = new Date();
    for (const [assetId, subject] of subjects) {
      const row = rowOf.get(assetId) ?? null;
      const pendingChange = parsePendingChange(row?.pendingChange);
      const evaluation = evaluateConsent({
        subject,
        person,
        owningGroupIds: group,
        existing: row
          ? {
              status: row.status,
              reason: row.reason,
              basisRole: row.basisRole,
              basisRef: row.basisRef,
              approvedColumns: parseApprovedColumns(row.approvedColumns),
              approvedOwningGroupId: row.approvedOwningGroupId,
              expiresAt: row.expiresAt,
            }
          : null,
        askAgain,
        columns: usage?.has(assetId) ? usage.get(assetId) : undefined,
        owningGroupId: product.owningGroupId,
        now,
      });
      // The owner said no to this very change: the draft waits for a new
      // question, the live version keeps its approval.
      if (
        evaluation.change &&
        !askAgain &&
        pendingChange?.refusedAt &&
        sameColumns(pendingChange.columns, evaluation.change.columns)
      ) {
        evaluation.status = 'rejected';
        evaluation.reason = 'owner_decision';
      }
      out.set(assetId, {
        ...evaluation,
        assetId,
        subject,
        row,
        pendingChange,
      });
    }
    return out;
  }

  /**
   * The state as a page shows it. What is on record wins: a question that was
   * asked stays open until it is answered, also for the owner reading it. The
   * reader's own role only counts when the reader is one of the people who
   * build the product.
   */
  async shown(
    product: ConsentProduct,
    assetIds: readonly string[],
    person: GovernancePerson | null,
  ): Promise<Map<string, ConsentState>> {
    const builds =
      person !== null &&
      (product.ownerUserRef === person.actorRef ||
        product.stewardUserRefs.includes(person.actorRef) ||
        (product.owningGroupId !== null &&
          person.groupIds.includes(product.owningGroupId)));
    const states = await this.evaluate(
      product,
      assetIds,
      builds ? person : null,
    );
    for (const state of states.values()) {
      if (!state.row || state.status === 'not_required') continue;
      const { status, reason, basisRole, basisRef } = state.row;
      Object.assign(state, { status, reason, basisRole, basisRef });
    }
    return states;
  }

  /** The owning group and the groups above it; a role of those is its own. */
  private async lineage(groupId: string | null): Promise<string[]> {
    if (!groupId) return [];
    const principal = await this.resolver.principalForGroup(groupId);
    return [...(principal?.person?.groupIds ?? [groupId])];
  }

  /**
   * Write down what needs no question, and (`ask`) put the open questions to
   * the owners. A question already waiting is not sent twice. Returns the
   * state after it.
   */
  async record(
    product: ConsentProduct,
    assetIds: readonly string[],
    person: GovernancePerson,
    options: {
      ask: boolean;
      note?: string | null;
      usage?: ReadonlyMap<string, string[] | null>;
    } = { ask: false },
  ): Promise<Map<string, ConsentState>> {
    const states = await this.evaluate(
      product,
      assetIds,
      person,
      options.ask,
      options.usage,
    );
    const actorRef = this.actors.current().ref ?? person.actorRef;
    for (const state of states.values()) {
      if (state.change && state.row) {
        // An approved table the change goes beyond: ask about the change, keep
        // the approval for the live version.
        if (!options.ask) continue;
        const open = state.pendingChange;
        if (
          open &&
          !open.refusedAt &&
          open.reason === state.change.reason &&
          sameColumns(open.columns, state.change.columns)
        ) {
          continue;
        }
        const note = options.note?.trim().slice(0, 2000) || null;
        const pendingChange: PendingConsentChange = {
          reason: state.change.reason,
          columns: state.change.columns,
          owningGroupId: product.owningGroupId,
          requestedBy: actorRef,
          requestedAt: new Date().toISOString(),
          note,
        };
        state.row = await this.prisma.dataProductInputConsent.update({
          where: { id: state.row.id },
          data: {
            pendingChange: pendingChange as unknown as Prisma.InputJsonValue,
          },
        });
        state.pendingChange = pendingChange;
        await this.log(product, state, actorRef, note);
        await this.notifier.dataProductConsentRequested({
          dataProductId: product.id,
          dataProductName: product.name,
          inputAssetId: state.assetId,
          inputName: await this.nameOf(state.assetId),
          isPort: state.kind === 'upstream_output_port',
          ownerRefs: deciders(state.subject),
          actorRef,
          actorName: await this.personName(actorRef),
          note,
        });
        continue;
      }
      // Given automatically, or given again to a team that answers for the
      // table itself after a move.
      const automatic =
        state.status === 'auto_approved' &&
        (state.row?.status !== 'auto_approved' ||
          Boolean(
            state.row.approvedOwningGroupId &&
            state.row.approvedOwningGroupId !== product.owningGroupId,
          ));
      const question =
        options.ask &&
        state.status === 'pending' &&
        state.row?.status !== 'pending';
      if (!automatic && !question) continue;
      const now = new Date();
      const data = {
        status: state.status,
        reason: state.reason,
        basisRole: state.basisRole,
        basisRef: state.basisRef,
        requestedBy: actorRef,
        requestedAt: now,
        // Asked again after a no: the no stays on record, and reads stay
        // refused, until there is a new answer (consentRefused).
        decidedBy: question ? (state.row?.decidedBy ?? null) : null,
        decidedAt: automatic ? now : (state.row?.decidedAt ?? null),
        // An automatic approval is for this team: a move asks again.
        ...(automatic
          ? { approvedOwningGroupId: product.owningGroupId ?? null }
          : {}),
        note: question ? options.note?.trim().slice(0, 2000) || null : null,
        // What the owner is asked about: on a yes it becomes what they agreed to.
        pendingChange: question
          ? ({
              reason: state.reason,
              columns: options.usage?.get(state.assetId) ?? null,
              owningGroupId: product.owningGroupId,
              requestedBy: actorRef,
              requestedAt: now.toISOString(),
              note: options.note?.trim().slice(0, 2000) || null,
            } satisfies PendingConsentChange as unknown as Prisma.InputJsonValue)
          : Prisma.DbNull,
      };
      state.row = await this.prisma.dataProductInputConsent.upsert({
        where: {
          dataProductId_assetId: {
            dataProductId: product.id,
            assetId: state.assetId,
          },
        },
        create: { dataProductId: product.id, assetId: state.assetId, ...data },
        update: data,
      });
      await this.log(product, state, actorRef);
      if (question) {
        await this.notifier.dataProductConsentRequested({
          dataProductId: product.id,
          dataProductName: product.name,
          inputAssetId: state.assetId,
          inputName: await this.nameOf(state.assetId),
          isPort: state.kind === 'upstream_output_port',
          ownerRefs: deciders(state.subject),
          actorRef,
          actorName: await this.personName(actorRef),
          note: data.note,
        });
      }
    }
    return states;
  }

  /** An owner or steward answers, or takes back an answer. */
  async decide(
    product: ConsentProduct,
    assetId: string,
    person: GovernancePerson,
    decision: 'approve' | 'reject',
    note: string | null,
    /** For an approval: until when it holds (at most two years); none for no end. */
    expiresAt: Date | null = null,
  ): Promise<void> {
    const state = (await this.evaluate(product, [assetId], person)).get(
      assetId,
    );
    if (!state?.row) {
      throw new NotFoundException(
        'This Data Product did not ask to use this table.',
      );
    }
    if (!(await this.mayDecide(state.subject, person))) {
      throw new ForbiddenException(
        'Only an owner or a steward of this table (or its source) can decide whether a Data Product uses it.',
      );
    }
    if (decision !== 'approve' && decision !== 'reject') {
      throw new BadRequestException(
        'Decision must be either "approve" or "reject".',
      );
    }
    const reason = note?.trim().slice(0, 2000) || null;
    if (decision === 'reject' && !reason) {
      throw new BadRequestException(
        'Say why, so the team knows what to change.',
      );
    }
    if (decision === 'approve' && expiresAt) {
      const days = (expiresAt.getTime() - Date.now()) / 86_400_000;
      if (!Number.isFinite(days) || days <= 0 || days > MAX_APPROVAL_DAYS) {
        throw new BadRequestException(
          'An approval ends on a date in the future, at most two years from now.',
        );
      }
    }
    const actorRef = this.actors.current().ref ?? person.actorRef;
    const open = state.pendingChange;
    // A change to a table that is approved already: the answer is about the
    // change; the live version keeps its approval either way.
    const aboutChange =
      CONSENT_GIVEN.includes(state.row.status) &&
      open !== null &&
      !open.refusedAt;
    if (aboutChange && decision === 'reject') {
      const refused: PendingConsentChange = {
        ...open,
        refusedBy: actorRef,
        refusedAt: new Date().toISOString(),
        refusedNote: reason,
      };
      const changed = await this.prisma.dataProductInputConsent.updateMany({
        where: { id: state.row.id, status: state.row.status },
        data: { pendingChange: refused as unknown as Prisma.InputJsonValue },
      });
      if (!changed.count) {
        throw new ConflictException(
          'Someone else just decided this. Reload to see their answer.',
        );
      }
      await this.log(
        product,
        {
          ...state,
          status: 'rejected',
          reason: 'owner_decision',
          basisRef: null,
        },
        actorRef,
        reason,
      );
      await this.notifyDecided(
        product,
        assetId,
        state,
        false,
        reason,
        actorRef,
        true,
      );
      return;
    }
    state.status = decision === 'approve' ? 'approved' : 'rejected';
    state.reason = 'owner_decision';
    const approvedColumns =
      open?.columns ?? parseApprovedColumns(state.row.approvedColumns);
    const changed = await this.prisma.dataProductInputConsent.updateMany({
      // The row as it was shown: two owners deciding at once must not
      // silently overwrite each other.
      where: { id: state.row.id, status: state.row.status },
      data: {
        status: state.status,
        reason: state.reason,
        basisRole: null,
        basisRef: null,
        decidedBy: actorRef,
        decidedAt: new Date(),
        note: reason,
        ...(decision === 'approve'
          ? {
              approvedColumns:
                approvedColumns === null
                  ? Prisma.DbNull
                  : (approvedColumns as Prisma.InputJsonValue),
              approvedOwningGroupId:
                open?.owningGroupId ?? product.owningGroupId,
              expiresAt,
              remindedAt: null,
              pendingChange: Prisma.DbNull,
            }
          : {}),
      },
    });
    if (!changed.count) {
      throw new ConflictException(
        'Someone else just decided this. Reload to see their answer.',
      );
    }
    await this.log(product, { ...state, basisRef: null }, actorRef, reason);
    await this.notifyDecided(
      product,
      assetId,
      state,
      decision === 'approve',
      reason,
      actorRef,
      aboutChange,
    );
  }

  private async notifyDecided(
    product: ConsentProduct,
    assetId: string,
    state: ConsentState,
    approved: boolean,
    note: string | null,
    deciderRef: string,
    /** The answer is about a change to an approval that stays. */
    change = false,
  ): Promise<void> {
    const requester =
      state.pendingChange?.requestedBy ?? state.row?.requestedBy ?? null;
    await this.notifier.dataProductConsentDecided({
      dataProductId: product.id,
      dataProductName: product.name,
      inputName: await this.nameOf(assetId),
      approved,
      change,
      note,
      ownerRefs: [
        ...new Set([
          product.ownerUserRef,
          ...product.stewardUserRefs,
          ...(requester ? [requester] : []),
        ]),
      ],
      deciderRef,
    });
  }

  async mayDecide(
    subject: ConsentSubject,
    person: GovernancePerson | null,
  ): Promise<boolean> {
    if (mayDecideConsent(subject, person)) return true;
    return (await this.policy.check(this.actors.current(), 'asset.govern'))
      .allow;
  }

  /** The tables one product may read because their owners agreed. */
  async givenTo(productId: string): Promise<string[]> {
    const rows = await this.prisma.dataProductInputConsent.findMany({
      where: {
        dataProductId: productId,
        status: { in: [...CONSENT_GIVEN] },
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      select: { assetId: true },
    });
    return rows.map((row) => row.assetId);
  }

  /** Open questions this person can answer, oldest first. */
  async pendingFor(
    person: GovernancePerson,
  ): Promise<(DataProductInputConsent & { dataProduct: ConsentProduct })[]> {
    const rows = await this.prisma.dataProductInputConsent.findMany({
      where: {
        // A first question, or a change to an approved table.
        OR: [
          { status: 'pending' },
          {
            status: { in: [...CONSENT_GIVEN] },
            pendingChange: { not: Prisma.DbNull },
          },
        ],
        dataProduct: { lifecycleStatus: { not: 'retired' } },
      },
      include: {
        dataProduct: {
          select: {
            id: true,
            slug: true,
            name: true,
            ownerUserRef: true,
            stewardUserRefs: true,
            owningGroupId: true,
          },
        },
      },
      orderBy: { requestedAt: 'asc' },
      take: 500,
    });
    const subjects = await this.subjects(rows.map((row) => row.assetId));
    // Named owners and stewards only: a workspace admin may decide anything,
    // but is not waited for.
    return rows.filter((row) => {
      if (CONSENT_GIVEN.includes(row.status)) {
        const open = parsePendingChange(row.pendingChange);
        if (!open || open.refusedAt) return false;
      }
      const subject = subjects.get(row.assetId);
      return subject ? mayDecideConsent(subject, person) : false;
    });
  }

  /**
   * Consent was given to the team that asked. Handing the product to another
   * group must not hand over the tables too: the new group, or the person
   * moving it, has to be entitled to each one.
   */
  async assertGroupChange(
    product: ConsentProduct,
    nextGroupId: string,
    person: GovernancePerson,
  ): Promise<void> {
    if (nextGroupId === product.owningGroupId) return;
    const given = await this.givenTo(product.id);
    if (!given.length) return;
    if (
      (await this.policy.check(this.actors.current(), 'asset.govern')).allow
    ) {
      return;
    }
    const [subjects, group, catalog] = await Promise.all([
      this.subjects(given),
      this.lineage(nextGroupId),
      this.resolver.catalogForGroup(nextGroupId),
    ]);
    const queryable = new Set(
      (catalog?.sources ?? []).flatMap((s) =>
        s.tables.filter((t) => t.canQuery).map((t) => t.assetId),
      ),
    );
    const open = given.filter((id) => {
      if (queryable.has(id)) return false;
      const subject = subjects.get(id);
      return subject ? !consentBasis(subject, person, group) : false;
    });
    if (!open.length) return;
    const names = await Promise.all(open.map((id) => this.nameOf(id)));
    throw new ConflictException({
      statusCode: 409,
      error: 'Conflict',
      code: 'CONSENT_NOT_TRANSFERABLE',
      message: `The owners of ${names.join(', ')} agreed to the current owning group. Give the new group access to these tables first, or ask their owners to move the Data Product.`,
    });
  }

  private async nameOf(assetId: string): Promise<string> {
    const { tables } = await this.catalog.tables();
    return tables.find((t) => t.assetId === assetId)?.sqlName ?? assetId;
  }

  private async personName(ref: string): Promise<string> {
    try {
      const [actor] = await this.directory.resolve([ref]);
      return actor?.displayName ?? 'Someone';
    } catch {
      return 'Someone';
    }
  }

  private async log(
    product: ConsentProduct,
    state: ConsentState,
    actorRef: string,
    note?: string | null,
  ): Promise<void> {
    const inputName = await this.nameOf(state.assetId);
    const operation =
      state.status === 'pending'
        ? 'data-products.consent.request'
        : state.status === 'auto_approved'
          ? 'data-products.consent.auto-approve'
          : state.status === 'approved'
            ? 'data-products.consent.approve'
            : 'data-products.consent.reject';
    const changes = [
      { field: 'input', to: inputName },
      { field: 'status', to: state.status },
      { field: 'reason', to: state.reason },
      ...(state.basisRole ? [{ field: 'role', to: state.basisRole }] : []),
      ...(state.basisRef ? [{ field: 'heldBy', to: state.basisRef }] : []),
      ...(note ? [{ field: 'note', to: note }] : []),
    ];
    void this.audit.record({
      actor: this.actors.current(),
      channel: 'rest',
      capability: 'data_product.view',
      operation,
      entityType: 'data-product',
      entityId: product.id,
      entityName: `products.${product.slug}`,
      resources: [
        DATA_RESOURCE,
        dataProductResource(product.id),
        assetResource(state.assetId),
        ...governanceResources({ assetId: state.assetId }),
      ],
      fields: changes.map((c) => c.field),
      changes,
    });
    void this.events?.record({
      type:
        state.status === 'pending'
          ? 'data_product.consent_requested'
          : 'data_product.consent_decided',
      actor: this.actors.current(),
      channel: 'rest',
      subject: { id: product.id, name: product.name },
      data: {
        dataProductId: product.id,
        inputAssetId: state.assetId,
        // The governed table: a GOVERNED agent of its owner reacts to it.
        assetId: state.assetId,
        inputName,
        ...(state.change ? { change: state.change.reason } : {}),
        status: state.status,
        reason: state.reason,
        ...(state.basisRole ? { basisRole: state.basisRole } : {}),
        by: actorRef,
      },
    });
  }
}

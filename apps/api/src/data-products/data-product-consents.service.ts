import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { DataProductInputConsent } from '@prisma/client';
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

/** One input's consent, as computed now, and the answer on record. */
export interface ConsentState extends ConsentEvaluation {
  assetId: string;
  subject: ConsentSubject;
  row: DataProductInputConsent | null;
}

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
    for (const [assetId, subject] of subjects) {
      const row = rowOf.get(assetId) ?? null;
      out.set(assetId, {
        ...evaluateConsent({
          subject,
          person,
          owningGroupIds: group,
          existing: row,
          askAgain,
        }),
        assetId,
        subject,
        row,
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
    options: { ask: boolean; note?: string | null } = { ask: false },
  ): Promise<Map<string, ConsentState>> {
    const states = await this.evaluate(product, assetIds, person, options.ask);
    const actorRef = this.actors.current().ref ?? person.actorRef;
    for (const state of states.values()) {
      const automatic =
        state.status === 'auto_approved' &&
        state.row?.status !== 'auto_approved';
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
        note: question ? options.note?.trim().slice(0, 2000) || null : null,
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
    const actorRef = this.actors.current().ref ?? person.actorRef;
    state.status = decision === 'approve' ? 'approved' : 'rejected';
    state.reason = 'owner_decision';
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
      },
    });
    if (!changed.count) {
      throw new ConflictException(
        'Someone else just decided this. Reload to see their answer.',
      );
    }
    await this.log(product, { ...state, basisRef: null }, actorRef, reason);
    await this.notifier.dataProductConsentDecided({
      dataProductId: product.id,
      dataProductName: product.name,
      inputName: await this.nameOf(assetId),
      approved: decision === 'approve',
      note: reason,
      ownerRefs: [
        ...new Set([
          product.ownerUserRef,
          ...product.stewardUserRefs,
          ...(state.row.requestedBy ? [state.row.requestedBy] : []),
        ]),
      ],
      deciderRef: actorRef,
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
      where: { dataProductId: productId, status: { in: [...CONSENT_GIVEN] } },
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
        status: 'pending',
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
        inputName,
        status: state.status,
        reason: state.reason,
        ...(state.basisRole ? { basisRole: state.basisRole } : {}),
        by: actorRef,
      },
    });
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import type { Severity } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { NotificationsService } from '../notifications.service';
import {
  NotificationEvent,
  NotificationType,
} from '../types/notification.types';
import { parseActorRef } from '../identity/actor-ref';
import { effectiveRoles, type GovernanceRoleKind } from './governance-rules';

const ROLE_WORD: Record<GovernanceRoleKind, string> = {
  OWNER: 'owner',
  STEWARD: 'steward',
  CUSTODIAN: 'custodian',
};

/** Split principal refs into people (`user:`) and groups (`group:<id>` → id). */
export function audienceOf(refs: readonly string[], except?: string | null) {
  const personRefs: string[] = [];
  const groupIds: string[] = [];
  for (const ref of new Set(refs)) {
    if (ref === except) continue;
    const parsed = parseActorRef(ref);
    if (parsed.kind === 'user') personRefs.push(ref);
    if (parsed.kind === 'group') groupIds.push(parsed.id);
  }
  return { personRefs, groupIds };
}

/**
 * Tells the people who answer for data what concerns them (GOV G-5): that
 * they were named owner, steward or custodian; that a quality rule of their
 * asset started failing; that someone else changed its lifecycle. Sent to
 * people by name and to groups, never to the workspace at large. Never fails
 * the change it reports.
 */
@Injectable()
export class GovernanceNotifier {
  private readonly logger = new Logger(GovernanceNotifier.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleRef: ModuleRef,
  ) {}

  /** Provided by the app module; looked up so this module need not own it. */
  private notifications(): NotificationsService | null {
    try {
      return this.moduleRef.get(NotificationsService, { strict: false });
    } catch {
      return null;
    }
  }

  private async send(
    to: { personRefs: string[]; groupIds: string[] },
    note: {
      event: NotificationEvent;
      title: string;
      message: string;
      actionUrl: string;
      severity?: Severity;
      findingId?: string;
      sourceId?: string;
      triggeredBy?: string | null;
      metadata?: Record<string, unknown>;
    },
  ): Promise<void> {
    try {
      await this.notifications()?.createFor(
        {
          type: NotificationType.GOVERNANCE,
          event: note.event,
          severity: note.severity ?? 'INFO',
          title: note.title,
          message: note.message,
          actionUrl: note.actionUrl,
          ...(note.findingId ? { findingId: note.findingId } : {}),
          ...(note.sourceId ? { sourceId: note.sourceId } : {}),
          ...(note.triggeredBy ? { triggeredBy: note.triggeredBy } : {}),
          ...(note.metadata ? { metadata: note.metadata } : {}),
        },
        to,
      );
    } catch (error) {
      this.logger.warn(`Governance notification not sent: ${String(error)}`);
    }
  }

  /** Owners and stewards of an asset (its own, else its source's). */
  async answerFor(assetId: string): Promise<string[]> {
    const asset = await this.prisma.asset.findUnique({
      where: { id: assetId },
      select: { sourceId: true },
    });
    if (!asset) return [];
    const [own, source] = await Promise.all([
      this.prisma.governanceRole.findMany({
        where: { scopeType: 'ASSET', scopeId: assetId },
      }),
      this.prisma.governanceRole.findMany({
        where: { scopeType: 'SOURCE', scopeId: asset.sourceId },
      }),
    ]);
    return effectiveRoles(own, source)
      .filter((role) => role.role === 'OWNER' || role.role === 'STEWARD')
      .map((role) => role.principalRef);
  }

  async roleAssigned(input: {
    scope: 'asset' | 'source';
    id: string;
    name: string;
    role: GovernanceRoleKind;
    principalRef: string;
    actorRef: string | null;
  }): Promise<void> {
    const to = audienceOf([input.principalRef], input.actorRef);
    const word = ROLE_WORD[input.role];
    const isGroup = to.groupIds.length > 0;
    await this.send(to, {
      event: NotificationEvent.GOVERNANCE_ROLE_ASSIGNED,
      title: isGroup
        ? `Your group is now ${word} of ${input.name}`
        : `You are now ${word} of ${input.name}`,
      message:
        input.role === 'OWNER'
          ? `You answer for this ${input.scope}: you can describe and certify it, query its tables, and decide who else may read them.`
          : input.role === 'STEWARD'
            ? `You keep this ${input.scope}'s description, meaning, columns and quality up to date.`
            : `You are the technical contact for this ${input.scope}.`,
      actionUrl: `/${input.scope === 'asset' ? 'assets' : 'sources'}/${input.id}?tab=governance`,
      ...(input.scope === 'source' ? { sourceId: input.id } : {}),
      triggeredBy: input.actorRef,
      metadata: { [`${input.scope}Id`]: input.id, role: input.role },
    });
  }

  /** A rule that was passing (or never measured) now fails. */
  async qualityFailing(input: {
    assetId: string;
    assetName: string;
    sourceId: string;
    ruleKey: string;
    ruleName: string;
    severity: Severity;
    text: string;
    findingId: string;
  }): Promise<void> {
    await this.send(audienceOf(await this.answerFor(input.assetId)), {
      event: NotificationEvent.GOVERNANCE_QUALITY_FAILING,
      severity: input.severity,
      title: `Quality rule failing on ${input.assetName}`,
      message: input.text,
      actionUrl: `/assets/${input.assetId}?tab=governance`,
      findingId: input.findingId,
      sourceId: input.sourceId,
      metadata: { assetId: input.assetId, ruleKey: input.ruleKey },
    });
  }

  /**
   * A SQL connection of someone's changed by someone else (DQ §5.7): given to
   * them, revoked, or blocked on a table or source. Only its person hears.
   */
  async connectionChanged(input: {
    kind: 'issued' | 'revoked' | 'blocked' | 'unblocked';
    connectionId: string;
    connectionName: string;
    personRef: string;
    actorRef: string | null;
    scopeName?: string;
    reason?: string | null;
  }): Promise<void> {
    if (input.personRef === input.actorRef) return;
    const text = {
      issued: {
        event: NotificationEvent.GOVERNANCE_CONNECTION_ISSUED,
        title: `You were given the SQL connection ${input.connectionName}`,
        message:
          'Open it to get its password, once. It reads what you may query, nothing more.',
      },
      revoked: {
        event: NotificationEvent.GOVERNANCE_CONNECTION_REVOKED,
        title: `Your SQL connection ${input.connectionName} was revoked`,
        message: input.reason ?? 'Tools using it can no longer sign in.',
      },
      blocked: {
        event: NotificationEvent.GOVERNANCE_CONNECTION_BLOCKED,
        title: `${input.scopeName ?? 'A table'} is closed to your SQL connection ${input.connectionName}`,
        message:
          input.reason ??
          'Its owner closed it to this connection; the rest of the connection still works.',
      },
      unblocked: {
        event: NotificationEvent.GOVERNANCE_CONNECTION_BLOCKED,
        title: `${input.scopeName ?? 'A table'} is open again to your SQL connection ${input.connectionName}`,
        message: 'Its owner lifted the block.',
      },
    }[input.kind];
    await this.send(audienceOf([input.personRef]), {
      ...text,
      actionUrl: `/settings?tab=sql-connections&connection=${input.connectionId}`,
      triggeredBy: input.actorRef,
      metadata: { connectionId: input.connectionId, kind: input.kind },
    });
  }

  /**
   * Someone asks for access (DQ §5.9): the owner hears, else the stewards;
   * with neither, the groups chosen for governance notifications here (the
   * workspace's owning group by default), whose admins decide.
   */
  async accessRequested(input: {
    to: string[];
    requestId: string;
    targetName: string;
    targetPath: string;
    sourceId: string;
    requesterName: string;
    requesterRef: string;
    reason: string;
  }): Promise<void> {
    const note = {
      event: NotificationEvent.GOVERNANCE_ACCESS_REQUESTED,
      title: `${input.requesterName} asks to query ${input.targetName}`,
      message: input.reason.slice(0, 500),
      actionUrl: `${input.targetPath}?tab=governance&request=${input.requestId}`,
      sourceId: input.sourceId,
      triggeredBy: input.requesterRef,
      metadata: { requestId: input.requestId },
    };
    const to = audienceOf(input.to, input.requesterRef);
    if (to.personRefs.length || to.groupIds.length) {
      await this.send(to, note);
      return;
    }
    try {
      await this.notifications()?.create({
        type: NotificationType.GOVERNANCE,
        severity: 'INFO',
        ...note,
      });
    } catch (error) {
      this.logger.warn(
        `Access request notification not sent: ${String(error)}`,
      );
    }
  }

  /** The requester hears how their request was decided. */
  async accessDecided(input: {
    requesterRef: string;
    approved: boolean;
    targetName: string;
    targetPath: string;
    sourceId: string;
    deciderRef: string;
    note: string | null;
    expiresAt?: Date;
    groupName?: string;
    requestId: string;
  }): Promise<void> {
    await this.send(audienceOf([input.requesterRef]), {
      event: NotificationEvent.GOVERNANCE_ACCESS_DECIDED,
      title: input.approved
        ? `You can now query ${input.targetName}`
        : `Your request to query ${input.targetName} was declined`,
      message: input.approved
        ? `Given to ${input.groupName ?? 'your group'} until ${input.expiresAt?.toISOString().slice(0, 10)}.${input.note ? ` ${input.note}` : ''}`
        : (input.note ?? 'Ask its owner if you need to know why.'),
      actionUrl: `${input.targetPath}?tab=data`,
      sourceId: input.sourceId,
      triggeredBy: input.deciderRef,
      metadata: { requestId: input.requestId, approved: input.approved },
    });
  }

  /**
   * A Data Product Output Port reads an Input Port table (RFC-DP-001): the
   * table's owners and stewards hear who linked it and can block it.
   */
  async dataProductInputLinked(input: {
    inputAssetId: string;
    inputName: string;
    dataProductId: string;
    dataProductName: string;
    outputPortSqlName: string;
    audience: string;
    actorRef: string | null;
    actorName: string;
  }): Promise<void> {
    await this.send(
      audienceOf(await this.answerFor(input.inputAssetId), input.actorRef),
      {
        event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_INPUT_LINKED,
        title: `${input.inputName} is linked as an Input Port of ${input.dataProductName}`,
        message: `${input.actorName} exposes columns of ${input.inputName} via ${input.outputPortSqlName} for ${input.audience}. Strict-floor masks and classifications carry over; you can block it anytime.`,
        actionUrl: `/assets/${input.inputAssetId}?tab=governance&step=access`,
        triggeredBy: input.actorRef,
        metadata: {
          dataProductId: input.dataProductId,
          outputPortSqlName: input.outputPortSqlName,
        },
      },
    );
  }

  /** An Input Port owner blocked or lifted a block: the Data Product's owners hear. */
  async dataProductBlocked(input: {
    dataProductId: string;
    dataProductName: string;
    outputPortSqlName: string;
    inputName: string;
    ownerRefs: string[];
    blocked: boolean;
    reason: string | null;
    actorRef: string | null;
  }): Promise<void> {
    await this.send(audienceOf(input.ownerRefs, input.actorRef), {
      event: input.blocked
        ? NotificationEvent.GOVERNANCE_DATA_PRODUCT_BLOCKED
        : NotificationEvent.GOVERNANCE_DATA_PRODUCT_UNBLOCKED,
      severity: input.blocked ? 'HIGH' : 'INFO',
      title: input.blocked
        ? `${input.outputPortSqlName} was blocked by the owner of ${input.inputName}`
        : `${input.outputPortSqlName} is no longer blocked by ${input.inputName}`,
      message: input.blocked
        ? (input.reason ??
          'All reads against this Output Port fail closed until the block is lifted.')
        : 'Reads against this Output Port are allowed again.',
      actionUrl: `/data-products/${input.dataProductId}?tab=inputs`,
      triggeredBy: input.actorRef,
      metadata: { dataProductId: input.dataProductId },
    });
  }

  /** The owning group lost an Input Port: the Data Product's owners hear, once. */
  async dataProductUnavailable(input: {
    dataProductId: string;
    outputPortSqlName: string;
    ownerRefs: string[];
    reason: string;
  }): Promise<void> {
    await this.send(audienceOf(input.ownerRefs), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_UNAVAILABLE,
      severity: 'HIGH',
      title: `${input.outputPortSqlName} cannot be read`,
      message: input.reason,
      actionUrl: `/data-products/${input.dataProductId}?tab=inputs`,
      metadata: { dataProductId: input.dataProductId },
    });
  }

  /**
   * The first run of its workflow succeeded, but the port stays a draft. Does
   * not name the workflow: who hears of it may have no right to see it.
   */
  async dataProductHeld(input: {
    dataProductId: string;
    outputPortSqlName: string;
    ownerRefs: string[];
    reason: string;
  }): Promise<void> {
    await this.send(audienceOf(input.ownerRefs), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_UNAVAILABLE,
      title: `${input.outputPortSqlName} was not published`,
      message: `Its workflow made the table. ${input.reason}`,
      actionUrl: `/data-products/${input.dataProductId}`,
      metadata: { dataProductId: input.dataProductId },
    });
  }

  /** A consumer requested access to a Data Product: its owner and stewards hear. */
  async dataProductAccessRequested(input: {
    dataProductId: string;
    dataProductName: string;
    requesterRef: string;
    requesterName: string;
    groupName: string;
    reason: string;
    ownerRefs: string[];
  }): Promise<void> {
    await this.send(audienceOf(input.ownerRefs, input.requesterRef), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_ACCESS_REQUESTED,
      title: `${input.requesterName} requested access to ${input.dataProductName}`,
      message: `Group ${input.groupName}: ${input.reason}`,
      actionUrl: `/data-products/${input.dataProductId}?tab=access`,
      triggeredBy: input.requesterRef,
      metadata: { dataProductId: input.dataProductId },
    });
  }

  /** A Data Product access request was approved or denied: the requester hears. */
  async dataProductAccessDecided(input: {
    dataProductId: string;
    dataProductName: string;
    requesterRef: string;
    groupName: string;
    approved: boolean;
    note: string | null;
    deciderRef: string | null;
  }): Promise<void> {
    await this.send(audienceOf([input.requesterRef]), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_ACCESS_DECIDED,
      title: input.approved
        ? `Access approved for ${input.dataProductName}`
        : `Access request declined for ${input.dataProductName}`,
      message: input.approved
        ? `${input.groupName} now has Data reader access to ${input.dataProductName}.${input.note ? ` Note: ${input.note}` : ''}`
        : (input.note ?? `Your request for ${input.groupName} was declined.`),
      actionUrl: `/data-products/${input.dataProductId}`,
      triggeredBy: input.deciderRef,
      metadata: {
        dataProductId: input.dataProductId,
        approved: input.approved,
      },
    });
  }

  /** A Data Product asks to use a governed table: whoever decides hears. */
  async dataProductConsentRequested(input: {
    dataProductId: string;
    dataProductName: string;
    inputAssetId: string;
    inputName: string;
    isPort: boolean;
    ownerRefs: string[];
    actorRef: string | null;
    actorName: string;
    note: string | null;
  }): Promise<void> {
    await this.send(audienceOf(input.ownerRefs, input.actorRef), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_CONSENT_REQUESTED,
      title: `${input.dataProductName} asks to use ${input.inputName}`,
      message: `${input.actorName} needs your approval before the Data Product can read it. Masks stay on and nobody gets the table itself.${input.note ? ` Note: ${input.note}` : ''}`,
      actionUrl: `/assets/${input.inputAssetId}?tab=governance&step=access`,
      triggeredBy: input.actorRef,
      metadata: {
        dataProductId: input.dataProductId,
        inputAssetId: input.inputAssetId,
      },
    });
  }

  /** An owner answered: the team building the Data Product hears. */
  async dataProductConsentDecided(input: {
    dataProductId: string;
    dataProductName: string;
    inputName: string;
    approved: boolean;
    /** About a change to an approval that stays either way. */
    change?: boolean;
    note: string | null;
    ownerRefs: string[];
    deciderRef: string | null;
  }): Promise<void> {
    const title = input.change
      ? input.approved
        ? `${input.dataProductName} may use the change to ${input.inputName}`
        : `The owner of ${input.inputName} did not agree to the change of ${input.dataProductName}`
      : input.approved
        ? `${input.dataProductName} may use ${input.inputName}`
        : `${input.dataProductName} may not use ${input.inputName}`;
    const fallback =
      input.change && !input.approved
        ? 'Readers keep the approved version. Undo the change, or ask again.'
        : 'The table can be read by this Data Product once it is published.';
    await this.send(audienceOf(input.ownerRefs, input.deciderRef), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_CONSENT_DECIDED,
      title,
      message: input.note ?? fallback,
      actionUrl: `/data-products/${input.dataProductId}?tab=inputs`,
      triggeredBy: input.deciderRef,
      metadata: {
        dataProductId: input.dataProductId,
        approved: input.approved,
      },
    });
  }

  /** A team took a proposal on: whoever proposed it hears. */
  async dataProductClaimed(input: {
    dataProductId: string;
    dataProductName: string;
    proposerRef: string;
    groupName: string;
    actorRef: string | null;
  }): Promise<void> {
    await this.send(audienceOf([input.proposerRef], input.actorRef), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_CLAIMED,
      title: `${input.groupName} is building ${input.dataProductName}`,
      message: 'Your proposal now has a team.',
      actionUrl: `/data-products/${input.dataProductId}`,
      triggeredBy: input.actorRef,
      metadata: { dataProductId: input.dataProductId },
    });
  }

  /**
   * A Data Product is deprecated, or retires soon or now: its reader groups
   * and the teams of products built on it hear, with the end date and what to
   * use instead.
   */
  async dataProductSunset(input: {
    kind: 'deprecated' | 'soon' | 'retired';
    dataProductId: string;
    dataProductName: string;
    sunsetAt: Date | null;
    replacementName: string | null;
    note: string | null;
    audienceRefs: string[];
    actorRef: string | null;
  }): Promise<void> {
    const date = input.sunsetAt?.toISOString().slice(0, 10) ?? null;
    const instead = input.replacementName
      ? ` Use ${input.replacementName} instead.`
      : '';
    await this.send(audienceOf(input.audienceRefs, input.actorRef), {
      event:
        input.kind === 'deprecated'
          ? NotificationEvent.GOVERNANCE_DATA_PRODUCT_DEPRECATED
          : input.kind === 'soon'
            ? NotificationEvent.GOVERNANCE_DATA_PRODUCT_SUNSET_SOON
            : NotificationEvent.GOVERNANCE_DATA_PRODUCT_RETIRED,
      title:
        input.kind === 'retired'
          ? `${input.dataProductName} is retired`
          : input.kind === 'soon'
            ? `${input.dataProductName} retires on ${date}`
            : `${input.dataProductName} is deprecated${date ? `: it ends on ${date}` : ''}`,
      message:
        (input.kind === 'retired'
          ? 'It can no longer be read.'
          : 'Queries and dashboards that read it stop working on that day.') +
        instead +
        (input.note ? ` ${input.note}` : ''),
      actionUrl: `/data-products/${input.dataProductId}`,
      triggeredBy: input.actorRef,
      metadata: {
        dataProductId: input.dataProductId,
        sunsetAt: input.sunsetAt?.toISOString() ?? null,
      },
    });
  }

  /** An owner's approval for a Data Product to use their table ends soon. */
  async dataProductConsentEnding(input: {
    dataProductId: string;
    dataProductName: string;
    inputName: string;
    expiresAt: Date;
    audienceRefs: string[];
  }): Promise<void> {
    const date = input.expiresAt.toISOString().slice(0, 10);
    await this.send(audienceOf(input.audienceRefs), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_CONSENT_ENDING,
      title: `${input.dataProductName} may use ${input.inputName} until ${date}`,
      message:
        'After that day the product cannot read the table until its owner approves again. Ask for approval in time.',
      actionUrl: `/data-products/${input.dataProductId}`,
      triggeredBy: null,
      metadata: { dataProductId: input.dataProductId },
    });
  }

  /** Readers now get another version of a Data Product. */
  async dataProductMainVersion(input: {
    dataProductId: string;
    dataProductName: string;
    version: string;
    previous: string | null;
    previousAddress: string | null;
    audienceRefs: string[];
    actorRef: string | null;
  }): Promise<void> {
    await this.send(audienceOf(input.audienceRefs, input.actorRef), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_MAIN_VERSION,
      title: `${input.dataProductName} now gives version ${input.version}`,
      message: input.previousAddress
        ? `Version ${input.previous} can still be read at ${input.previousAddress}.`
        : 'Check the queries and dashboards that read it.',
      actionUrl: `/data-products/${input.dataProductId}?tab=versions`,
      triggeredBy: input.actorRef,
      metadata: { dataProductId: input.dataProductId, version: input.version },
    });
  }

  /** Certification was suspended, came back, or needs to be given again. */
  async dataProductCertification(input: {
    dataProductId: string;
    dataProductName: string;
    state: 'active' | 'suspended' | 'recertify';
    reason: string | null;
    audienceRefs: string[];
  }): Promise<void> {
    await this.send(audienceOf(input.audienceRefs), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_CERTIFICATION,
      title:
        input.state === 'active'
          ? `${input.dataProductName} is certified again`
          : input.state === 'suspended'
            ? `Certification of ${input.dataProductName} is suspended`
            : `${input.dataProductName} needs to be certified again`,
      message:
        input.reason ??
        (input.state === 'active'
          ? 'Its health is back to healthy.'
          : 'Readers see it is not certified right now.'),
      actionUrl: `/data-products/${input.dataProductId}`,
      triggeredBy: null,
      metadata: { dataProductId: input.dataProductId, state: input.state },
    });
  }

  /** Someone changed the lifecycle: the others who answer for it hear of it. */
  async statusChanged(input: {
    assetId: string;
    assetName: string;
    status: string;
    actorRef: string | null;
  }): Promise<void> {
    const word: Record<string, string> = {
      ACTIVE: 'certified',
      DRAFT: 'set back to draft',
      DEPRECATED: 'deprecated',
      RETIRED: 'retired',
    };
    await this.send(
      audienceOf(await this.answerFor(input.assetId), input.actorRef),
      {
        event: NotificationEvent.GOVERNANCE_STATUS_CHANGED,
        title: `${input.assetName} was ${word[input.status] ?? input.status.toLowerCase()}`,
        message:
          input.status === 'DEPRECATED' || input.status === 'RETIRED'
            ? 'Work built on it should move elsewhere.'
            : 'Its governance changed.',
        actionUrl: `/assets/${input.assetId}?tab=governance`,
        triggeredBy: input.actorRef,
        metadata: { assetId: input.assetId, status: input.status },
      },
    );
  }
}

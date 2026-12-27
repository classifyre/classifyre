import { Injectable } from '@nestjs/common';
import type { Severity } from '@prisma/client';
import { parseActorRef } from '../identity/actor-ref';
import {
  audience,
  NotificationAudienceService,
  type AudienceEntry,
} from '../notifications/notification-audience.service';
import {
  subjectPagePath,
  type FollowableType,
} from '../notifications/notification-catalog';
import {
  NotificationsService,
  type NotifyInput,
} from '../notifications/notifications.service';
import { PrismaService } from '../prisma.service';
import { NotificationEvent } from '../types/notification.types';
import type { GovernanceRoleKind } from './governance-rules';

const ROLE_WORD: Record<GovernanceRoleKind, string> = {
  OWNER: 'owner',
  STEWARD: 'steward',
  CUSTODIAN: 'custodian',
};

/** Why a Data Product is not healthy, as its readers are told. */
export interface HealthProblem {
  kind: 'upstream_quality' | 'not_measured';
  table: string;
  rule: string;
}

/** A group is stored by its path (`/sales/dach`); people know it without the first slash. */
const plain = (group: string) => group.replace(/^\//, '');

/**
 * Tells people what concerns them about governed data (GOV G-5) and Data
 * Products: who answers for them, who reads them, who asked, who decides.
 * One method per thing that happens, so the words are in one place. Never
 * fails the change it reports.
 */
@Injectable()
export class GovernanceNotifier {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly people: NotificationAudienceService,
  ) {}

  private async send(
    to: readonly AudienceEntry[],
    note: Omit<NotifyInput, 'to' | 'type'>,
  ): Promise<void> {
    await this.notifications.notify({ ...note, to });
  }

  /** What was asked was decided or withdrawn: nobody has to act any more. */
  async settled(actionKey: string): Promise<void> {
    await this.notifications.settle(actionKey);
  }

  /** The team of a Data Product; `extra` are people who asked for this. */
  private async team(
    productId: string,
    extra: (string | null)[] = [],
  ): Promise<AudienceEntry[]> {
    return [
      ...(await this.people.teamOf(productId)),
      ...audience(extra, 'requester'),
    ];
  }

  /** Owners and stewards of an asset (its own, else its source's). */
  private async answerFor(assetId: string): Promise<AudienceEntry[]> {
    return (await this.people.rolesOfAsset(assetId)).filter(
      ({ reason }) => reason === 'owner' || reason === 'steward',
    );
  }

  async roleAssigned(input: {
    scope: 'asset' | 'source';
    id: string;
    name: string;
    role: GovernanceRoleKind;
    principalRef: string;
    actorRef: string | null;
  }): Promise<void> {
    const word = ROLE_WORD[input.role];
    const isGroup = parseActorRef(input.principalRef).kind === 'group';
    await this.send(audience([input.principalRef], 'named'), {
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
      subject: { type: input.scope, id: input.id, name: input.name },
      ...(input.scope === 'source' ? { sourceId: input.id } : {}),
      actorRef: input.actorRef,
      metadata: { [`${input.scope}Id`]: input.id, role: input.role },
    });
  }

  /**
   * A rule that was passing (or never measured) now fails. When a healthy Data
   * Product gives readers this very table, its people hear about the product
   * a moment later ({@link dataProductHealth}) instead of twice.
   */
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
    const [to, products] = await Promise.all([
      this.people.participants('asset', input.assetId),
      this.prisma.dataProduct.findMany({
        where: {
          healthStatus: 'healthy',
          lifecycleStatus: { in: ['active', 'deprecated'] },
          outputPorts: {
            some: {
              backingAssetId: input.assetId,
              isRequiredForHealth: true,
            },
          },
        },
        select: { id: true },
      }),
    ]);
    const told = new Set(
      (
        await Promise.all(
          products.map(({ id }) =>
            this.people.participants('data_product', id),
          ),
        )
      )
        .flat()
        .map((entry) => entry.ref),
    );
    await this.send(
      to.filter((entry) => !told.has(entry.ref)),
      {
        event: NotificationEvent.GOVERNANCE_QUALITY_FAILING,
        severity: input.severity,
        title: `Quality rule failing on ${input.assetName}`,
        message: input.text,
        emailMessage: `The rule "${input.ruleName}" fails. Open the asset to see what it measured.`,
        actionUrl: `/assets/${input.assetId}?tab=governance`,
        subject: { type: 'asset', id: input.assetId, name: input.assetName },
        findingId: input.findingId,
        sourceId: input.sourceId,
        metadata: { assetId: input.assetId, ruleKey: input.ruleKey },
      },
    );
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
    await this.send(audience([input.personRef], 'named'), {
      ...text,
      actionUrl: `/settings?tab=sql-connections&connection=${input.connectionId}`,
      actorRef: input.actorRef,
      metadata: { connectionId: input.connectionId, kind: input.kind },
    });
  }

  /**
   * Someone asks for access (DQ §5.9): the owner hears, else the stewards;
   * with neither, the workspace's owning group, whose admins decide.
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
    const deciders = input.to.length
      ? input.to
      : (await this.people.workspaceOwners()).map(({ ref }) => ref);
    await this.send(audience(deciders, 'decider'), {
      event: NotificationEvent.GOVERNANCE_ACCESS_REQUESTED,
      title: `${input.requesterName} asks to query ${input.targetName}`,
      message: `Their reason: "${input.reason.slice(0, 500)}"`,
      actionUrl: `${input.targetPath}?tab=governance&request=${input.requestId}`,
      sourceId: input.sourceId,
      actorRef: input.requesterRef,
      actionKey: dataAccessKey(input.requestId),
      metadata: { requestId: input.requestId },
    });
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
    await this.settled(dataAccessKey(input.requestId));
    await this.send(audience([input.requesterRef], 'requester'), {
      event: NotificationEvent.GOVERNANCE_ACCESS_DECIDED,
      title: input.approved
        ? `You can now query ${input.targetName}`
        : `Your request to query ${input.targetName} was declined`,
      message: input.approved
        ? `Given to ${input.groupName ? plain(input.groupName) : 'your group'} until ${input.expiresAt?.toISOString().slice(0, 10)}.${input.note ? ` ${input.note}` : ''}`
        : input.note
          ? `The answer: "${input.note}"`
          : 'Ask its owner if you need to know why.',
      actionUrl: `${input.targetPath}?tab=data`,
      sourceId: input.sourceId,
      actorRef: input.deciderRef,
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
    await this.send(await this.answerFor(input.inputAssetId), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_INPUT_LINKED,
      title: `${input.inputName} is linked as an Input Port of ${input.dataProductName}`,
      message: `${input.actorName} exposes columns of ${input.inputName} via ${input.outputPortSqlName} for ${input.audience}. Strict-floor masks and classifications carry over; you can block it anytime.`,
      actionUrl: `/assets/${input.inputAssetId}?tab=governance&step=access`,
      subject: {
        type: 'asset',
        id: input.inputAssetId,
        name: input.inputName,
      },
      actorRef: input.actorRef,
      metadata: {
        dataProductId: input.dataProductId,
        outputPortSqlName: input.outputPortSqlName,
      },
    });
  }

  /** An Input Port owner blocked or lifted a block: the Data Product's owners hear. */
  async dataProductBlocked(input: {
    dataProductId: string;
    dataProductName: string;
    outputPortSqlName: string;
    inputName: string;
    blocked: boolean;
    reason: string | null;
    actorRef: string | null;
  }): Promise<void> {
    await this.send(await this.team(input.dataProductId), {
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
      subject: product(input),
      actorRef: input.actorRef,
      metadata: { dataProductId: input.dataProductId },
    });
  }

  /** The owning group lost an Input Port: the Data Product's owners hear, once. */
  async dataProductUnavailable(input: {
    dataProductId: string;
    dataProductName: string;
    outputPortSqlName: string;
    reason: string;
  }): Promise<void> {
    await this.send(await this.team(input.dataProductId), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_UNAVAILABLE,
      severity: 'HIGH',
      title: `${input.outputPortSqlName} cannot be read`,
      message: input.reason,
      actionUrl: `/data-products/${input.dataProductId}?tab=inputs`,
      subject: product(input),
      metadata: { dataProductId: input.dataProductId },
    });
  }

  /**
   * The first run of its workflow succeeded, but the port stays a draft. Does
   * not name the workflow: who hears of it may have no right to see it.
   */
  async dataProductHeld(input: {
    dataProductId: string;
    dataProductName: string;
    outputPortSqlName: string;
    /** Whoever wanted it published. */
    publisherRef: string;
    reason: string;
  }): Promise<void> {
    await this.send(
      await this.team(input.dataProductId, [input.publisherRef]),
      {
        event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_UNAVAILABLE,
        title: `${input.outputPortSqlName} was not published`,
        message: `Its workflow made the table. ${input.reason}`,
        actionUrl: `/data-products/${input.dataProductId}`,
        subject: product(input),
        metadata: { dataProductId: input.dataProductId },
      },
    );
  }

  /** A consumer requested access to a Data Product: its owner and stewards hear. */
  async dataProductAccessRequested(input: {
    dataProductId: string;
    dataProductName: string;
    requesterRef: string;
    requesterName: string;
    groupName: string;
    reason: string;
    requestId: string;
  }): Promise<void> {
    const deciders = (await this.team(input.dataProductId)).map((e) => e.ref);
    await this.send(audience(deciders, 'decider'), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_ACCESS_REQUESTED,
      title: `${input.requesterName} requested access to ${input.dataProductName}`,
      message: `For the group ${plain(input.groupName)}. Their reason: "${input.reason}"`,
      actionUrl: `/data-products/${input.dataProductId}?tab=access`,
      subject: product(input),
      actorRef: input.requesterRef,
      actionKey: productAccessKey(input.requestId),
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
    requestId: string;
  }): Promise<void> {
    await this.settled(productAccessKey(input.requestId));
    await this.send(audience([input.requesterRef], 'requester'), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_ACCESS_DECIDED,
      title: input.approved
        ? `Access approved for ${input.dataProductName}`
        : `Access request declined for ${input.dataProductName}`,
      message: input.approved
        ? `${plain(input.groupName)} now has Data reader access to ${input.dataProductName}.${input.note ? ` Note: ${input.note}` : ''}`
        : `Your request for ${plain(input.groupName)} was declined.${input.note ? ` The answer: "${input.note}"` : ''}`,
      actionUrl: `/data-products/${input.dataProductId}`,
      subject: product(input),
      actorRef: input.deciderRef,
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
    const actionKey = consentKey(input.dataProductId, input.inputAssetId);
    // Asked again: the question before is no longer the one to answer.
    await this.settled(actionKey);
    await this.send(audience(input.ownerRefs, 'decider'), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_CONSENT_REQUESTED,
      title: `${input.dataProductName} asks to use ${input.inputName}`,
      message: `${input.actorName} needs your approval before the Data Product can read it. Masks stay on and nobody gets the table itself.${input.note ? ` Note: ${input.note}` : ''}`,
      actionUrl: `/assets/${input.inputAssetId}?tab=governance&step=access`,
      subject: {
        type: 'asset',
        id: input.inputAssetId,
        name: input.inputName,
      },
      actorRef: input.actorRef,
      actionKey,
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
    inputAssetId: string;
    /** Whoever asked, besides the team. */
    requesterRef: string | null;
    deciderRef: string | null;
  }): Promise<void> {
    await this.settled(consentKey(input.dataProductId, input.inputAssetId));
    const title = input.change
      ? input.approved
        ? `${input.dataProductName} may use the change to ${input.inputName}`
        : `The owner of ${input.inputName} did not agree to the change of ${input.dataProductName}`
      : input.approved
        ? `${input.dataProductName} may use ${input.inputName}`
        : `${input.dataProductName} may not use ${input.inputName}`;
    const outcome = input.approved
      ? 'The table can be read by this Data Product once it is published.'
      : input.change
        ? 'Readers keep the approved version. Undo the change, or ask again.'
        : 'Remove the table, or ask again.';
    await this.send(
      await this.team(input.dataProductId, [input.requesterRef]),
      {
        event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_CONSENT_DECIDED,
        title,
        message: input.note
          ? `${outcome} The answer: "${input.note}"`
          : outcome,
        actionUrl: `/data-products/${input.dataProductId}?tab=inputs`,
        subject: product(input),
        actorRef: input.deciderRef,
        metadata: {
          dataProductId: input.dataProductId,
          approved: input.approved,
        },
      },
    );
  }

  /** A team took a proposal on: whoever proposed it hears. */
  async dataProductClaimed(input: {
    dataProductId: string;
    dataProductName: string;
    proposerRef: string;
    groupName: string;
    actorRef: string | null;
  }): Promise<void> {
    await this.send(audience([input.proposerRef], 'requester'), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_CLAIMED,
      title: `${plain(input.groupName)} is building ${input.dataProductName}`,
      message: 'Your proposal now has a team.',
      actionUrl: `/data-products/${input.dataProductId}`,
      subject: product(input),
      actorRef: input.actorRef,
      metadata: { dataProductId: input.dataProductId },
    });
  }

  /**
   * A Data Product is deprecated, or retires soon or now: everyone it
   * concerns hears, with the end date and what to use instead.
   */
  async dataProductSunset(input: {
    kind: 'deprecated' | 'soon' | 'retired';
    dataProductId: string;
    dataProductName: string;
    sunsetAt: Date | null;
    replacementName: string | null;
    note: string | null;
    actorRef: string | null;
  }): Promise<void> {
    const date = input.sunsetAt?.toISOString().slice(0, 10) ?? null;
    const instead = input.replacementName
      ? ` Use ${input.replacementName} instead.`
      : '';
    await this.send(
      await this.people.participants('data_product', input.dataProductId),
      {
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
        subject: product(input),
        actorRef: input.actorRef,
        metadata: {
          dataProductId: input.dataProductId,
          sunsetAt: input.sunsetAt?.toISOString() ?? null,
        },
      },
    );
  }

  /** An owner's approval for a Data Product to use their table ends soon. */
  async dataProductConsentEnding(input: {
    dataProductId: string;
    dataProductName: string;
    inputName: string;
    expiresAt: Date;
  }): Promise<void> {
    const date = input.expiresAt.toISOString().slice(0, 10);
    await this.send(await this.team(input.dataProductId), {
      event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_CONSENT_ENDING,
      title: `${input.dataProductName} may use ${input.inputName} until ${date}`,
      message:
        'After that day the product cannot read the table until its owner approves again. Ask for approval in time.',
      actionUrl: `/data-products/${input.dataProductId}`,
      subject: product(input),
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
    actorRef: string | null;
  }): Promise<void> {
    await this.send(
      await this.people.participants('data_product', input.dataProductId),
      {
        event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_MAIN_VERSION,
        title: `${input.dataProductName} now gives version ${input.version}`,
        message: input.previousAddress
          ? `Version ${input.previous} can still be read at ${input.previousAddress}.`
          : 'Check the queries and dashboards that read it.',
        actionUrl: `/data-products/${input.dataProductId}?tab=versions`,
        subject: product(input),
        actorRef: input.actorRef,
        metadata: {
          dataProductId: input.dataProductId,
          version: input.version,
        },
      },
    );
  }

  /**
   * Certification was suspended, came back, or needs to be given again: that
   * last one is for its team to do.
   */
  async dataProductCertification(input: {
    dataProductId: string;
    dataProductName: string;
    state: 'active' | 'suspended' | 'recertify';
    reason: string | null;
  }): Promise<void> {
    await this.send(
      input.state === 'recertify'
        ? await this.team(input.dataProductId)
        : await this.people.participants('data_product', input.dataProductId),
      {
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
        subject: product(input),
        metadata: { dataProductId: input.dataProductId, state: input.state },
      },
    );
  }

  /**
   * A Data Product broke or is healthy again: everyone it concerns hears, in
   * one message with what that did to its certification.
   */
  async dataProductHealth(input: {
    dataProductId: string;
    dataProductName: string;
    status: 'healthy' | 'degraded' | 'blocked' | 'unavailable';
    problems: readonly HealthProblem[];
    certification: 'active' | 'suspended' | null;
    /** The team was told more exactly already. */
    teamTold: boolean;
  }): Promise<void> {
    const everyone = await this.people.participants(
      'data_product',
      input.dataProductId,
    );
    const healthy = input.status === 'healthy';
    const lines = healthy
      ? ['Its data can be used again.']
      : input.problems.length
        ? [...new Set(input.problems.map(problemText))].slice(0, 5)
        : [
            input.status === 'degraded'
              ? 'Some of its data does not meet its quality rules.'
              : 'It cannot be read right now.',
          ];
    if (input.certification) {
      lines.push(
        input.certification === 'active'
          ? 'It is certified again.'
          : 'Its certification is suspended until then.',
      );
    }
    await this.send(
      input.teamTold
        ? everyone.filter(
            ({ reason }) => reason !== 'owner' && reason !== 'steward',
          )
        : everyone,
      {
        event: NotificationEvent.GOVERNANCE_DATA_PRODUCT_HEALTH,
        severity: healthy
          ? 'INFO'
          : input.status === 'degraded'
            ? 'MEDIUM'
            : 'HIGH',
        title: healthy
          ? `${input.dataProductName} is healthy again`
          : input.status === 'degraded'
            ? `${input.dataProductName} has a quality problem`
            : `${input.dataProductName} cannot be read`,
        message: lines.join('\n'),
        actionUrl: subjectPagePath('data_product', input.dataProductId),
        subject: product(input),
        // Two checks at the same moment see the same change.
        once: {
          key: `health|${input.dataProductId}|${input.status}`,
          minutes: 1,
        },
        metadata: {
          dataProductId: input.dataProductId,
          status: input.status,
        },
      },
    );
  }

  /** Someone changed the lifecycle: the others who answer for it or read it hear. */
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
    await this.send(await this.people.participants('asset', input.assetId), {
      event: NotificationEvent.GOVERNANCE_STATUS_CHANGED,
      title: `${input.assetName} was ${word[input.status] ?? input.status.toLowerCase()}`,
      message:
        input.status === 'DEPRECATED' || input.status === 'RETIRED'
          ? 'Work built on it should move elsewhere.'
          : 'Its governance changed.',
      actionUrl: `/assets/${input.assetId}?tab=governance`,
      subject: { type: 'asset', id: input.assetId, name: input.assetName },
      actorRef: input.actorRef,
      metadata: { assetId: input.assetId, status: input.status },
    });
  }
}

function product(input: { dataProductId: string; dataProductName: string }): {
  type: FollowableType;
  id: string;
  name: string;
} {
  return {
    type: 'data_product',
    id: input.dataProductId,
    name: input.dataProductName,
  };
}

function problemText({ kind, table, rule }: HealthProblem): string {
  return kind === 'not_measured'
    ? `"${rule}" could not be measured on ${table}.`
    : `${table} fails "${rule}".`;
}

/** Names of what is asked, to end the ask once decided. */
const dataAccessKey = (requestId: string) => `data-access:${requestId}`;
const productAccessKey = (requestId: string) => `product-access:${requestId}`;
const consentKey = (productId: string, assetId: string) =>
  `consent:${productId}:${assetId}`;
export const governanceActionKeys = {
  dataAccess: dataAccessKey,
  productAccess: productAccessKey,
  consent: consentKey,
};

import { Injectable, Logger, Optional } from '@nestjs/common';
import { CaseActivityType, Prisma } from '@prisma/client';
import { CaseActivityService } from '../case-activity.service';
import { CasesService } from '../cases.service';
import { DomainEventsService } from '../events/domain-events.service';
import { I18nService } from '../i18n/i18n.service';
import { InstanceSettingsService } from '../instance-settings.service';
import {
  NotificationAudienceService,
  type AudienceEntry,
} from '../notifications/notification-audience.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma.service';
import {
  NotificationEvent,
  NotificationType,
} from '../types/notification.types';
import { IncidentRelationsService } from './incident-relations.service';
import {
  INCIDENTS_ACTOR,
  isPlatformActor,
  observe,
  opens,
  pickIncident,
  REOPEN_WINDOW_MS,
  resolvesItself,
  subjectKey,
  type IncidentCandidate,
  type IncidentEvent,
  type IncidentSignalKind,
  type IncidentSubjectType,
  type Observation,
  type SubjectRef,
} from './incident-rules';
import {
  IncidentSubjectsService,
  signalData,
  type SubjectInfo,
} from './incident-subjects.service';
import { MAX_EVIDENCE, OPEN_INCIDENT } from './incidents.constants';

type Db = Prisma.TransactionClient;

/** Open incidents looked at when one is chosen; the newest ones. */
const MAX_CANDIDATES = 200;
/** Affected objects an event names. */
const MAX_NAMED = 50;
/** What the platform does shows as nobody's doing in webhooks and logs. */
const PLATFORM = { ref: INCIDENTS_ACTOR, kind: 'system' } as const;

/**
 * Incidents that open, grow and resolve by themselves: what a failure or a
 * recovery does (the rules are in incident-rules.ts). Runs one signal at a
 * time per workspace ({@link IncidentSignalsWorker}), so two failures at once
 * cannot open two incidents about the same thing.
 */
@Injectable()
export class IncidentsService {
  private readonly logger = new Logger(IncidentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cases: CasesService,
    private readonly subjects: IncidentSubjectsService,
    private readonly relations: IncidentRelationsService,
    private readonly activity: CaseActivityService,
    private readonly settings: InstanceSettingsService,
    private readonly i18n: I18nService,
    private readonly audience: NotificationAudienceService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly events?: DomainEventsService,
  ) {}

  async handle(event: IncidentEvent): Promise<void> {
    const seen = observe(event);
    if (!seen) return;
    if (seen.state === 'recovered') return this.recovered(seen);
    const info = (await this.subjects.describe([seen.subject])).get(
      subjectKey(seen.subject),
    );
    // Deleted meanwhile, or the hidden source of a workflow's results.
    if (info) await this.failing(seen, info);
  }

  // ─── Something is wrong ───────────────────────────────────────────────────

  private async failing(seen: Observation, info: SubjectInfo): Promise<void> {
    const ofSubject = { subjectType: info.type, subjectId: info.id };
    const last = await this.prisma.caseSignal.findFirst({
      where: { kind: seen.kind, subject: ofSubject },
      orderBy: { lastSeenAt: 'desc' },
      select: {
        lastSeenAt: true,
        recoveredAt: true,
        subject: { select: { investigation: { select: { status: true } } } },
      },
    });
    // Delivered again, or overtaken by what happened since.
    if (last && (last.recoveredAt ?? last.lastSeenAt) >= seen.at) return;

    const holding = await this.prisma.caseSubject.findMany({
      where: { ...ofSubject, investigation: { status: { in: OPEN_INCIDENT } } },
      select: {
        id: true,
        caseId: true,
        investigation: { select: { createdBy: true } },
      },
    });
    if (holding.length) {
      for (const entry of holding) {
        const began = await this.prisma.$transaction((tx) =>
          this.raise(tx, entry, seen, info.name),
        );
        if (began && entry.investigation.createdBy === INCIDENTS_ACTOR)
          await this.bringEvidence(entry.caseId, seen);
        await this.subjects.tellBoards(
          entry.caseId,
          INCIDENTS_ACTOR,
          'updated what is affected',
        );
      }
      return;
    }

    // Somebody resolved it while it still failed: they know. It opens again
    // once it has worked and fails anew. Every spike is news of its own.
    const dismissed =
      seen.kind !== 'findings_spike' &&
      last &&
      !last.recoveredAt &&
      !OPEN_INCIDENT.includes(last.subject.investigation.status);
    if (dismissed) return;
    const { incidentRules } = await this.settings.getSettings();
    if (!opens(seen, incidentRules)) return;
    // Waited in the queue while it was repaired: nothing to open.
    if (
      seen.kind !== 'findings_spike' &&
      !(await this.subjects.wrongNow(seen.subject))
    )
      return;

    const candidates = await this.candidates(seen);
    const connected = await this.relations.connected(
      seen.subject,
      distinct(candidates.flatMap((c) => c.subjects)),
    );
    const home = pickIncident(seen, candidates, connected);
    if (home?.how === 'reopen') {
      await this.cases.reopen(home.id, { reopenedBy: INCIDENTS_ACTOR });
    }
    const caseId = home ? home.id : await this.open(seen, info);
    if (home) await this.join(home.id, seen, info);
    if (home?.how === 'reopen') await this.record('case.reopened', home.id);
    await this.bringEvidence(caseId, seen);
    await this.subjects.tellBoards(
      caseId,
      INCIDENTS_ACTOR,
      'added what is affected',
    );
    if (!home || home.how === 'reopen') await this.tell('opened', caseId);
  }

  /** The open incidents, and those that resolved themselves lately. */
  private async candidates(seen: Observation): Promise<IncidentCandidate[]> {
    const rows = await this.prisma.case.findMany({
      where: {
        subjects: { some: {} },
        OR: [
          { status: { in: OPEN_INCIDENT } },
          {
            status: 'CLOSED',
            closedBy: INCIDENTS_ACTOR,
            closedAt: { gte: new Date(seen.at.getTime() - REOPEN_WINDOW_MS) },
          },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: MAX_CANDIDATES,
      select: {
        id: true,
        status: true,
        createdBy: true,
        createdAt: true,
        closedAt: true,
        closedBy: true,
        subjects: {
          select: {
            subjectType: true,
            subjectId: true,
            signals: {
              select: {
                kind: true,
                firstSeenAt: true,
                recoveredAt: true,
                details: true,
              },
            },
          },
        },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      open: OPEN_INCIDENT.includes(row.status),
      automatic: row.createdBy === INCIDENTS_ACTOR,
      resolvedItself: row.closedBy === INCIDENTS_ACTOR,
      createdAt: row.createdAt,
      closedAt: row.closedAt,
      subjects: row.subjects.map((s) => ({
        type: s.subjectType as IncidentSubjectType,
        id: s.subjectId,
      })),
      signals: row.subjects.flatMap((s) =>
        s.signals.map((signal) => ({
          kind: signal.kind as IncidentSignalKind,
          firstSeenAt: signal.firstSeenAt,
          active: signal.recoveredAt === null,
          reason: reasonOf(signal.details),
        })),
      ),
    }));
  }

  private async open(seen: Observation, info: SubjectInfo): Promise<string> {
    const title = await this.i18n.t(`incidents.opened.${seen.kind}`, {
      name: info.name.slice(0, 200),
    });
    const id = await this.prisma.$transaction(async (tx) => {
      const incident = await tx.case.create({
        data: { title, severity: seen.severity, createdBy: INCIDENTS_ACTOR },
        select: { id: true },
      });
      await this.activity.record(
        incident.id,
        CaseActivityType.CASE_CREATED,
        { title },
        INCIDENTS_ACTOR,
        tx,
      );
      await this.attach(tx, incident.id, seen, info);
      return incident.id;
    });
    await this.record('case.created', id);
    return id;
  }

  private async join(
    caseId: string,
    seen: Observation,
    info: SubjectInfo,
  ): Promise<void> {
    await this.prisma.$transaction((tx) => this.attach(tx, caseId, seen, info));
  }

  /** The object, if it is not on the incident yet, and what is wrong with it. */
  private async attach(
    tx: Db,
    caseId: string,
    seen: Observation,
    info: SubjectInfo,
  ): Promise<void> {
    const key = { subjectType: info.type, subjectId: info.id };
    let entry = await tx.caseSubject.findFirst({
      where: { caseId, ...key },
      select: { id: true },
    });
    if (!entry) {
      entry = await tx.caseSubject.create({
        data: { caseId, ...key, name: info.name, addedBy: INCIDENTS_ACTOR },
        select: { id: true },
      });
      await this.activity.record(
        caseId,
        CaseActivityType.SUBJECT_ADDED,
        { ...key, name: info.name },
        INCIDENTS_ACTOR,
        tx,
      );
    }
    await this.raise(tx, { id: entry.id, caseId }, seen, info.name);
  }

  /** Count it to what already lasts, or start a new one. True when it is new. */
  private async raise(
    tx: Db,
    entry: { id: string; caseId: string },
    seen: Observation,
    name: string,
  ): Promise<boolean> {
    const lasting = await tx.caseSignal.findFirst({
      where: { subjectId: entry.id, kind: seen.kind, recoveredAt: null },
      select: { id: true, occurrences: true },
    });
    if (lasting) {
      await tx.caseSignal.update({
        where: { id: lasting.id },
        data: {
          severity: seen.severity,
          details: seen.details,
          path: seen.path,
          lastSeenAt: seen.at,
          occurrences: seen.failures ?? lasting.occurrences + 1,
        },
      });
      return false;
    }
    await tx.caseSignal.create({
      data: {
        subjectId: entry.id,
        ...signalData(seen),
        firstSeenAt: await this.subjects.failingSince(seen, tx),
      },
    });
    await this.activity.record(
      entry.caseId,
      CaseActivityType.SIGNAL_RAISED,
      this.signalEntry(seen, name),
      INCIDENTS_ACTOR,
      tx,
    );
    await this.subjects.touch(entry.caseId, tx);
    return true;
  }

  private signalEntry(seen: Observation, name: string) {
    return {
      subjectType: seen.subject.type,
      subjectId: seen.subject.id,
      name,
      kind: seen.kind,
      ...(seen.state === 'failing'
        ? { details: seen.details, path: seen.path }
        : {}),
    };
  }

  // ─── It works again ───────────────────────────────────────────────────────

  private async recovered(seen: Observation): Promise<void> {
    const over = await this.prisma.caseSignal.findMany({
      where: {
        kind: seen.kind,
        recoveredAt: null,
        lastSeenAt: { lte: seen.at },
        subject: {
          subjectType: seen.subject.type,
          subjectId: seen.subject.id,
        },
      },
      select: {
        id: true,
        subject: {
          select: {
            name: true,
            caseId: true,
            investigation: { select: { status: true } },
          },
        },
      },
    });
    for (const { id, subject } of over) {
      const open = OPEN_INCIDENT.includes(subject.investigation.status);
      await this.prisma.$transaction(async (tx) => {
        await tx.caseSignal.update({
          where: { id },
          data: { recoveredAt: seen.at },
        });
        // A resolved incident is a record: it only learns that it is over.
        if (!open) return;
        await this.activity.record(
          subject.caseId,
          CaseActivityType.SIGNAL_RECOVERED,
          this.signalEntry(seen, subject.name),
          INCIDENTS_ACTOR,
          tx,
        );
        await this.subjects.touch(subject.caseId, tx);
      });
      if (!open) continue;
      await this.settle(subject.caseId);
      await this.subjects.tellBoards(
        subject.caseId,
        INCIDENTS_ACTOR,
        'something works again',
      );
    }
  }

  /** Resolve the incident if it is over and nobody touched it. */
  private async settle(caseId: string): Promise<void> {
    const incident = await this.prisma.case.findUnique({
      where: { id: caseId },
      select: {
        title: true,
        status: true,
        assignee: true,
        createdBy: true,
        subjects: { select: { signals: { select: { recoveredAt: true } } } },
        activities: { distinct: ['actor'], select: { actor: true } },
      },
    });
    if (!incident) return;
    const signals = incident.subjects.flatMap((s) =>
      s.signals.map((signal) => ({ active: signal.recoveredAt === null })),
    );
    if (signals.some((s) => s.active)) return;
    if (
      resolvesItself({
        status: incident.status,
        automatic: incident.createdBy === INCIDENTS_ACTOR,
        assignee: incident.assignee,
        worked: incident.activities.some((a) => !isPlatformActor(a.actor)),
        signals,
      })
    ) {
      await this.cases.close(caseId, {
        conclusion: await this.i18n.t('incidents.recovered'),
        closedBy: INCIDENTS_ACTOR,
        keepInquiries: true,
      });
      await this.record('case.closed', caseId);
    }
    await this.tell('recovered', caseId);
  }

  // ─── What it brings along, and who hears ──────────────────────────────────

  /**
   * The findings behind it: of a spike the most important new ones of that
   * scan, of an unhealthy Data Product the failing checks of its tables. Best
   * effort: an incident without them is still an incident.
   */
  private async bringEvidence(
    caseId: string,
    seen: Observation,
  ): Promise<void> {
    try {
      const where = await this.evidenceOf(seen);
      if (!where) return;
      const findings = await this.prisma.finding.findMany({
        where: { ...where, status: 'OPEN' },
        orderBy: [{ importanceScore: 'desc' }, { id: 'asc' }],
        take: MAX_EVIDENCE,
        select: { id: true },
      });
      if (!findings.length) return;
      await this.cases.attachFindings(caseId, {
        findingIds: findings.map((f) => f.id),
        addedBy: INCIDENTS_ACTOR,
      });
    } catch (error) {
      this.logger.warn(`No evidence for incident ${caseId}: ${String(error)}`);
    }
  }

  private async evidenceOf(
    seen: Observation,
  ): Promise<Prisma.FindingWhereInput | null> {
    if (seen.kind === 'findings_spike') {
      const scan = seen.runnerId
        ? await this.prisma.runner.findUnique({
            where: { id: seen.runnerId },
            select: { triggeredAt: true },
          })
        : null;
      if (!scan) return null;
      return {
        sourceId: seen.subject.id,
        firstDetectedAt: { gte: scan.triggeredAt },
      };
    }
    if (seen.kind === 'data_product_health') {
      const ports = await this.prisma.dataProductOutputPort.findMany({
        where: { dataProductId: seen.subject.id },
        select: { backingAssetId: true, inputs: true, lineageInputs: true },
      });
      const assetIds = ports.flatMap((p) => [
        ...(p.backingAssetId ? [p.backingAssetId] : []),
        ...p.inputs,
        ...p.lineageInputs,
      ]);
      return assetIds.length
        ? { assetId: { in: assetIds }, detectorType: 'QUALITY' }
        : null;
    }
    return null;
  }

  /** The people who answer for what is affected hear of it, in the app. */
  private async tell(
    what: 'opened' | 'recovered',
    caseId: string,
  ): Promise<void> {
    const incident = await this.prisma.case.findUnique({
      where: { id: caseId },
      select: {
        title: true,
        severity: true,
        status: true,
        subjects: { select: { subjectType: true, subjectId: true } },
      },
    });
    if (!incident) return;
    const to: AudienceEntry[] = [];
    for (const { subjectType, subjectId } of incident.subjects) {
      try {
        to.push(...(await this.responsibleFor(subjectType, subjectId)));
      } catch (error) {
        this.logger.warn(
          `Who answers for ${subjectType} ${subjectId}: ${String(error)}`,
        );
      }
    }
    const resolved = !OPEN_INCIDENT.includes(incident.status);
    await this.notifications.notify({
      to,
      type: NotificationType.GOVERNANCE,
      ...(what === 'opened'
        ? {
            event: NotificationEvent.CASE_OPENED,
            severity: incident.severity,
            title: `Incident opened: ${incident.title}`,
            message: 'It opened by itself and shows what is affected.',
          }
        : {
            event: NotificationEvent.CASE_RECOVERED,
            title: `${resolved ? 'Incident resolved' : 'Everything works again'}: ${incident.title}`,
            message: resolved
              ? 'Everything on it works again, and nobody had worked on it.'
              : 'The incident stays open until someone resolves it.',
          }),
      actionUrl: `/incidents/${caseId}`,
      actorRef: INCIDENTS_ACTOR,
      metadata: { caseId, caseTitle: incident.title },
    });
  }

  private responsibleFor(type: string, id: string): Promise<AudienceEntry[]> {
    switch (type) {
      case 'source':
        return this.audience.responsibleFor(id);
      case 'data_product':
        return this.audience.teamOf(id);
      default:
        return this.audience.participants('workflow', id);
    }
  }

  /** Webhooks and agents hear of it, and how bad it is and what it affects. */
  private async record(
    type: 'case.created' | 'case.closed' | 'case.reopened',
    caseId: string,
  ): Promise<void> {
    if (!this.events) return;
    const incident = await this.prisma.case.findUnique({
      where: { id: caseId },
      select: {
        title: true,
        severity: true,
        subjects: {
          orderBy: { createdAt: 'asc' },
          take: MAX_NAMED,
          select: { subjectType: true, subjectId: true, name: true },
        },
      },
    });
    await this.events.record({
      type,
      actor: PLATFORM,
      subject: { id: caseId, name: incident?.title ?? null },
      data: {
        automatic: true,
        severity: incident?.severity ?? null,
        affected: (incident?.subjects ?? []).map((s) => ({
          type: s.subjectType,
          id: s.subjectId,
          name: s.name,
        })),
      },
    });
  }
}

function reasonOf(details: Prisma.JsonValue): string | null {
  const reason = (details as { reason?: unknown } | null)?.reason;
  return typeof reason === 'string' ? reason : null;
}

function distinct(subjects: readonly SubjectRef[]): SubjectRef[] {
  return [...new Map(subjects.map((s) => [subjectKey(s), s])).values()];
}

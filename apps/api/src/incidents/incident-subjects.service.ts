import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { CaseActivityType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { CaseActivityService } from '../case-activity.service';
import {
  CASE_BOARD_EVENTS,
  type CaseBoardEvents,
} from '../case-board/case-board.events';
import { knownScanError } from '../cli-runner/known-scan-error';
import { parseHealthSummary } from '../data-products/data-product-health';
import { failedRunsInARow, failingRunsSince } from '../workflows/failed-runs';
import type { CaseSignalDto, CaseSubjectDto } from '../dto/case-subjects.dto';
import {
  isIncidentSubjectType,
  observe,
  subjectKey,
  type IncidentSignalKind,
  type IncidentSubjectType,
  type Observation,
  type SubjectRef,
} from './incident-rules';
import { MAX_SUBJECTS } from './incidents.constants';

type Db = Prisma.TransactionClient;

/** An affected object as it is now. */
export interface SubjectInfo extends SubjectRef {
  name: string;
  /** Of a source: its type. */
  sourceType: string | null;
}

/** Their own objects stand for these; the source behind them is never shown. */
const HIDDEN_SOURCES = new Set(['WORKFLOW', 'DATA_PRODUCT']);

/** Affected objects from a request body. No global ValidationPipe. */
export function parseSubjects(value: unknown): SubjectRef[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value))
    throw new BadRequestException('Affected objects must be a list.');
  const refs = new Map<string, SubjectRef>();
  for (const entry of value as unknown[]) {
    const { type, id } = (entry ?? {}) as { type?: unknown; id?: unknown };
    if (!isIncidentSubjectType(type) || typeof id !== 'string' || !id)
      throw new BadRequestException(
        'Each affected object needs a type (source, workflow or data_product) and an id.',
      );
    refs.set(subjectKey({ type, id }), { type, id });
  }
  if (refs.size > MAX_SUBJECTS)
    throw new BadRequestException(
      `An incident lists at most ${MAX_SUBJECTS} affected objects.`,
    );
  return [...refs.values()];
}

/**
 * What an incident affects: the sources, workflows and Data Products on it,
 * and how each is doing.
 */
@Injectable()
export class IncidentSubjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: CaseActivityService,
    @Optional()
    @Inject(CASE_BOARD_EVENTS)
    private readonly boards?: CaseBoardEvents,
  ) {}

  /** The objects as they are now, by key; deleted and hidden ones are absent. */
  async describe(
    subjects: readonly SubjectRef[],
    db: Db = this.prisma,
  ): Promise<Map<string, SubjectInfo>> {
    const where = (type: IncidentSubjectType) => ({
      id: { in: subjects.filter((s) => s.type === type).map((s) => s.id) },
    });
    const [sources, workflows, products] = await Promise.all([
      db.source.findMany({
        where: where('source'),
        select: { id: true, name: true, type: true },
      }),
      db.workflow.findMany({
        where: where('workflow'),
        select: { id: true, name: true },
      }),
      db.dataProduct.findMany({
        where: where('data_product'),
        select: { id: true, name: true },
      }),
    ]);
    const infos: SubjectInfo[] = [
      ...sources
        .filter((s) => !HIDDEN_SOURCES.has(s.type))
        .map((s) => ({
          type: 'source' as const,
          id: s.id,
          name: s.name,
          sourceType: String(s.type),
        })),
      ...workflows.map((w) => ({
        type: 'workflow' as const,
        ...w,
        sourceType: null,
      })),
      ...products.map((p) => ({
        type: 'data_product' as const,
        ...p,
        sourceType: null,
      })),
    ];
    return new Map(infos.map((info) => [subjectKey(info), info]));
  }

  /** What each of these incidents affects, in the order it was added. */
  async ofCases(
    caseIds: readonly string[],
    db: Db = this.prisma,
  ): Promise<Map<string, CaseSubjectDto[]>> {
    const byCase = new Map<string, CaseSubjectDto[]>();
    if (!caseIds.length) return byCase;
    const rows = await db.caseSubject.findMany({
      where: { caseId: { in: [...caseIds] } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { signals: { orderBy: { firstSeenAt: 'desc' }, take: 20 } },
    });
    const refs = rows.map((r) => ({
      type: r.subjectType as IncidentSubjectType,
      id: r.subjectId,
    }));
    const now = await this.describe(refs, db);
    for (const row of rows) {
      const type = row.subjectType as IncidentSubjectType;
      const info = now.get(subjectKey({ type, id: row.subjectId }));
      const signals: CaseSignalDto[] = row.signals.map((s) => ({
        id: s.id,
        kind: s.kind as IncidentSignalKind,
        severity: s.severity,
        details: (s.details ?? {}) as Record<string, unknown>,
        path: s.path,
        occurrences: s.occurrences,
        firstSeenAt: s.firstSeenAt,
        lastSeenAt: s.lastSeenAt,
        recoveredAt: s.recoveredAt,
      }));
      byCase.set(row.caseId, [
        ...(byCase.get(row.caseId) ?? []),
        {
          id: row.id,
          subjectType: type,
          subjectId: row.subjectId,
          name: info?.name ?? row.name,
          sourceType: info?.sourceType ?? null,
          missing: !info,
          state: signals.some((s) => !s.recoveredAt)
            ? 'failing'
            : signals.length
              ? 'recovered'
              : 'none',
          addedBy: row.addedBy,
          createdAt: row.createdAt,
          signals,
        },
      ]);
    }
    return byCase;
  }

  /**
   * Put objects on an incident, with whatever is wrong with them right now.
   * Those already on it stay as they are. Returns the entries it added.
   */
  async add(
    caseId: string,
    subjects: readonly SubjectRef[],
    actor: string | undefined,
    tx?: Db,
  ): Promise<Array<{ id: string; ref: SubjectRef }>> {
    if (!subjects.length) return [];
    const run = async (db: Db) => {
      const infos = await this.describe(subjects, db);
      const unknown = subjects.find((s) => !infos.has(subjectKey(s)));
      if (unknown)
        throw new BadRequestException(
          `No ${unknown.type.replace('_', ' ')} with ID ${unknown.id}.`,
        );
      const held = await db.caseSubject.findMany({
        where: { caseId },
        select: { subjectType: true, subjectId: true },
      });
      const have = new Set(held.map((h) => `${h.subjectType}:${h.subjectId}`));
      const fresh = subjects.filter((s) => !have.has(subjectKey(s)));
      if (have.size + fresh.length > MAX_SUBJECTS)
        throw new BadRequestException(
          `An incident lists at most ${MAX_SUBJECTS} affected objects.`,
        );
      const added: Array<{ id: string; ref: SubjectRef }> = [];
      for (const ref of fresh) {
        const { name } = infos.get(subjectKey(ref))!;
        const row = await db.caseSubject.create({
          data: {
            caseId,
            subjectType: ref.type,
            subjectId: ref.id,
            name,
            addedBy: actor ?? null,
          },
          select: { id: true },
        });
        added.push({ id: row.id, ref });
        await this.activity.record(
          caseId,
          CaseActivityType.SUBJECT_ADDED,
          { subjectType: ref.type, subjectId: ref.id, name },
          actor,
          db,
        );
        const wrong = await this.wrongNow(ref, db);
        if (wrong) {
          await db.caseSignal.create({
            data: {
              subjectId: row.id,
              ...signalData(wrong),
              firstSeenAt: await this.failingSince(wrong, db),
            },
          });
        }
      }
      if (added.length) await this.touch(caseId, db);
      return added;
    };
    const added = tx ? await run(tx) : await this.prisma.$transaction(run);
    if (!tx && added.length)
      await this.tellBoards(caseId, actor, 'added what is affected');
    return added;
  }

  async remove(
    caseId: string,
    caseSubjectId: string,
    actor: string | undefined,
    tx?: Db,
  ): Promise<void> {
    const run = async (db: Db) => {
      const row = await db.caseSubject.findFirst({
        where: { id: caseSubjectId, caseId },
      });
      if (!row)
        throw new NotFoundException(
          `Affected object ${caseSubjectId} is not on this incident`,
        );
      await db.caseSubject.delete({ where: { id: row.id } });
      await this.activity.record(
        caseId,
        CaseActivityType.SUBJECT_REMOVED,
        {
          subjectType: row.subjectType,
          subjectId: row.subjectId,
          name: row.name,
        },
        actor,
        db,
      );
      await this.touch(caseId, db);
    };
    if (tx) return run(tx);
    await this.prisma.$transaction(run);
    await this.tellBoards(caseId, actor, 'took out what was affected');
  }

  /** The list orders by it. */
  async touch(caseId: string, db: Db = this.prisma): Promise<void> {
    await db.case.update({
      where: { id: caseId },
      data: { updatedAt: new Date() },
    });
  }

  /** Open boards of this incident refetch. */
  async tellBoards(
    caseId: string,
    actor: string | undefined,
    summary: string,
  ): Promise<void> {
    const board = await this.prisma.caseBoard.findUnique({
      where: { caseId },
      select: { id: true },
    });
    if (!board) return;
    const { version } = await this.prisma.caseBoard.update({
      where: { id: board.id },
      data: { version: { increment: 1 } },
      select: { version: true },
    });
    this.boards?.emitChanged(caseId, {
      caseId,
      version,
      actor: actor ?? null,
      clientId: 'incidents',
      summary,
    });
  }

  /**
   * Since when it fails: the first failure after the last good run, not the
   * one that reached the threshold.
   */
  async failingSince(seen: Observation, db: Db = this.prisma): Promise<Date> {
    let since: Date | null = null;
    if (seen.kind === 'scan_failed') {
      const sourceId = seen.subject.id;
      const good = await db.runner.findFirst({
        where: { sourceId, status: { in: ['COMPLETED', 'WARNING'] } },
        orderBy: { triggeredAt: 'desc' },
        select: { triggeredAt: true },
      });
      const first = await db.runner.findFirst({
        where: {
          sourceId,
          status: 'ERROR',
          ...(good ? { triggeredAt: { gt: good.triggeredAt } } : {}),
        },
        orderBy: { triggeredAt: 'asc' },
        select: { completedAt: true, triggeredAt: true },
      });
      since = first?.completedAt ?? first?.triggeredAt ?? null;
    } else if (seen.kind === 'workflow_failed') {
      since = await failingRunsSince(db, seen.subject.id);
    }
    return since && since < seen.at ? since : seen.at;
  }

  /** What is wrong with an object at this moment, as its last event said it. */
  async wrongNow(
    ref: SubjectRef,
    db: Db = this.prisma,
  ): Promise<Observation | null> {
    switch (ref.type) {
      case 'source': {
        const source = await db.source.findUnique({
          where: { id: ref.id },
          select: {
            consecutiveFailures: true,
            lastRunAt: true,
            lastErrorMessage: true,
          },
        });
        if (!source?.consecutiveFailures) return null;
        const runner = await db.runner.findFirst({
          where: { sourceId: ref.id, status: 'ERROR' },
          orderBy: { triggeredAt: 'desc' },
          select: { id: true },
        });
        return observe({
          type: 'scan.failed',
          occurredAt: source.lastRunAt ?? new Date(),
          subjectId: runner?.id ?? null,
          data: {
            sourceId: ref.id,
            consecutiveFailures: source.consecutiveFailures,
            reason: knownScanError(source.lastErrorMessage)?.reason,
          },
        });
      }
      case 'workflow': {
        const failures = await failedRunsInARow(db, ref.id);
        if (!failures) return null;
        const last = await db.workflowRun.findFirst({
          where: { workflowId: ref.id, kind: 'RUN', status: 'ERROR' },
          orderBy: { createdAt: 'desc' },
          select: { finishedAt: true, createdAt: true },
        });
        return observe({
          type: 'workflow.failed',
          occurredAt: last?.finishedAt ?? last?.createdAt ?? new Date(),
          subjectId: ref.id,
          data: { consecutiveFailures: failures },
        });
      }
      case 'data_product': {
        const product = await db.dataProduct.findUnique({
          where: { id: ref.id },
          select: {
            lifecycleStatus: true,
            healthStatus: true,
            healthSummary: true,
          },
        });
        if (!product) return null;
        const summary = parseHealthSummary(
          product.healthSummary,
          0,
          product.healthStatus,
        );
        const seen = observe({
          type: 'data_product.health_changed',
          occurredAt: summary.updatedAt
            ? new Date(summary.updatedAt)
            : new Date(),
          subjectId: ref.id,
          data: { lifecycle: product.lifecycleStatus, summary },
        });
        return seen?.state === 'failing' ? seen : null;
      }
    }
  }
}

/** The row of a signal that just began. */
export function signalData(observation: Observation) {
  return {
    kind: observation.kind,
    severity: observation.severity,
    details: observation.details as Prisma.InputJsonObject,
    path: observation.path,
    occurrences: observation.failures ?? 1,
    firstSeenAt: observation.at,
    lastSeenAt: observation.at,
  };
}

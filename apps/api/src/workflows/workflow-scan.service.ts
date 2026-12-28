import { isDeepStrictEqual } from 'node:util';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, TriggerType, type Workflow } from '@prisma/client';
import { CliRunnerService } from '../cli-runner/cli-runner.service';
import { CustomDetectorsService } from '../custom-detectors.service';
import { AuditTrailService } from '../identity/audit-trail.service';
import { PrismaService } from '../prisma.service';
import { ValidationService } from '../validation.service';
import { WorkflowIdentityService } from './workflow-identity.service';
import { storageDetectors, storageOf } from '../storage/storage-detectors';
import type { WorkflowScanDto, WorkflowScanSettingsDto } from './workflows.dto';

interface Detector {
  type: string;
  enabled?: boolean;
  config?: Record<string, unknown>;
}

/**
 * Always on: what they find in a result decides who may read which column of
 * it (rule 5). Their settings may change, as the owner may also reclassify a
 * column; the audit log says so.
 */
const ALWAYS = ['PII', 'SECRETS'];

const DEFAULT_ROWS = 200;

/** With every row, how many the detectors are given at a time. */
const ROWS_AT_A_TIME = 1000;

/** The config of a workflow's own source: how its results are scanned. */
export function resultScanConfig(
  scan: Partial<WorkflowScanDto> = {},
): Prisma.InputJsonObject {
  const chosen = ((scan.detectors ?? []) as unknown as Detector[]).map(
    (detector) => ({ ...detector, type: detector.type.toUpperCase() }),
  );
  const rows = scan.rows === undefined ? DEFAULT_ROWS : scan.rows;
  return {
    type: 'WORKFLOW',
    required: {},
    // Rows from a random place: the detectors read a row at a time, so all of
    // a large result can take days.
    sampling:
      rows === null
        ? { strategy: 'ALL', rows_per_page: ROWS_AT_A_TIME }
        : { strategy: 'RANDOM', rows_per_page: rows },
    detectors: [
      ...ALWAYS.map((type) => ({
        ...chosen.find((detector) => detector.type === type),
        type,
        enabled: true,
      })),
      ...chosen.filter((detector) => !ALWAYS.includes(detector.type)),
    ] as unknown as Prisma.InputJsonArray,
    ...(scan.customDetectors?.length
      ? { custom_detectors: scan.customDetectors }
      : {}),
  };
}

/**
 * How the results of a workflow are scanned, and scanning them again without
 * running it (docs/prd/WF-workflows.md §5c). Its owner decides: a detector
 * reads rows that others may not see.
 */
@Injectable()
export class WorkflowScanService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly who: WorkflowIdentityService,
    private readonly validation: ValidationService,
    private readonly customDetectors: CustomDetectorsService,
    private readonly cliRunner: CliRunnerService,
    private readonly audit: AuditTrailService,
  ) {}

  async settings(id: string): Promise<WorkflowScanSettingsDto> {
    const { sourceId, storagePlaceId } = await this.byId(id);
    const storage = await storageOf(this.prisma, storagePlaceId);
    const given = storageDetectors(storage?.config);
    const source = await this.prisma.source.findUniqueOrThrow({
      where: { id: sourceId },
      select: { config: true },
    });
    const config = source.config as {
      detectors?: Detector[];
      custom_detectors?: string[];
      sampling?: { strategy?: string; rows_per_page?: number };
    };
    return {
      detectors: (config.detectors ??
        []) as unknown as WorkflowScanDto['detectors'],
      customDetectors: config.custom_detectors ?? [],
      rows:
        config.sampling?.strategy === 'ALL'
          ? null
          : (config.sampling?.rows_per_page ?? DEFAULT_ROWS),
      storage: storage && {
        sourceId: storage.id,
        sourceName: storage.name,
        detectors: given.detectors
          .map(({ type }) => String(type).toUpperCase())
          .filter((type) => type !== 'CUSTOM'),
        customDetectors:
          given.custom.length +
          given.detectors.filter(
            ({ type }) => String(type).toUpperCase() === 'CUSTOM',
          ).length,
      },
    };
  }

  async save(
    id: string,
    scan: WorkflowScanDto,
  ): Promise<WorkflowScanSettingsDto> {
    const workflow = await this.owned(id);
    const before = await this.settings(id);
    // The same detectors, settings and limits as a source of uploaded files.
    const config = this.validation.validate('SANDBOX', {
      ...resultScanConfig(scan),
      type: 'SANDBOX',
    });
    await this.customDetectors.sanitizeSourceConfigDetectors(config);
    await this.prisma.source.update({
      where: { id: workflow.sourceId },
      data: {
        config: { ...config, type: 'WORKFLOW' },
      },
    });
    const after = await this.settings(id);
    const titles = await this.titles([
      ...before.customDetectors,
      ...after.customDetectors,
    ]);
    this.audit.describe(id, {
      entityName: workflow.name,
      changes: [
        {
          field: 'detectors',
          from: names(before, titles),
          to: names(after, titles),
        },
        { field: 'rows scanned', from: rows(before), to: rows(after) },
        {
          field: 'detector settings',
          from: null,
          to: reconfigured(before, after),
        },
      ].filter(({ from, to }) => from !== to),
    });
    return after;
  }

  /** Scan what readers see now, once more. */
  async scan(id: string): Promise<{ runnerId: string }> {
    const workflow = await this.owned(id);
    const runner = await this.cliRunner.startRun(
      workflow.sourceId,
      TriggerType.MANUAL,
      this.who.callerRef(),
      false,
      {},
    );
    this.audit.describe(id, { entityName: workflow.name });
    return { runnerId: runner.id };
  }

  /** What people call their own detectors; one that is gone keeps its id. */
  private async titles(ids: string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const found = await this.prisma.customDetector.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    return new Map(found.map(({ id, name }) => [id, name]));
  }

  private async byId(id: string): Promise<Workflow> {
    const workflow = await this.prisma.workflow.findUnique({ where: { id } });
    if (!workflow) throw new NotFoundException('There is no such workflow.');
    return workflow;
  }

  private async owned(id: string): Promise<Workflow> {
    const workflow = await this.byId(id);
    if (workflow.ownerSub !== this.who.callerSubOrThrow()) {
      throw new ForbiddenException(
        'Only its owner decides how the results of a workflow are scanned. You can take it over.',
      );
    }
    return workflow;
  }
}

const names = (scan: WorkflowScanDto, titles: Map<string, string>) =>
  [
    ...(scan.detectors as unknown as Detector[])
      .filter((detector) => detector.enabled !== false)
      .map((detector) => detector.type),
    ...scan.customDetectors.map((id) => titles.get(id) ?? id),
  ].join(', ');

/** Detectors that stayed on with other settings; the settings can be long. */
const reconfigured = (before: WorkflowScanDto, after: WorkflowScanDto) => {
  const old = new Map(
    (before.detectors as unknown as Detector[]).map((detector) => [
      detector.type,
      detector,
    ]),
  );
  return (
    (after.detectors as unknown as Detector[])
      .filter(({ type, enabled, config }) => {
        const was = old.get(type);
        return (
          enabled !== false &&
          was &&
          was.enabled !== false &&
          !isDeepStrictEqual(was.config ?? {}, config ?? {})
        );
      })
      .map(({ type }) => type)
      .join(', ') || null
  );
};

const rows = (scan: WorkflowScanDto) =>
  scan.rows === null ? 'all' : String(scan.rows);

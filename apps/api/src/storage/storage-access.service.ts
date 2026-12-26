import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { keepsFiles } from '@workspace/schemas/storage-sources';
import { AssetType, Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import {
  CliRunnerService,
  type ConnectionTestRecord,
  type RecordedTest,
} from '../cli-runner/cli-runner.service';
import { QueryCatalogService } from '../data-query/query-catalog.service';
import { ActorContextService } from '../identity/actor-context.service';
import {
  AuditTrailService,
  channelOfRef,
} from '../identity/audit-trail.service';
import { PrismaService } from '../prisma.service';
import type {
  SourceStorageDto,
  StorageOptionsDto,
  StoragePlaceDetailDto,
  StoragePlaceDto,
} from './storage.dto';
import type { TablePlace } from './result-tables';
import { StorageProblem } from './storage-errors';
import {
  STORAGE_KINDS,
  STORAGE_TYPES,
  storageRefusal,
  type StorageArea,
} from './storage-kinds';
import { StorageService, type UploadTarget } from './storage.service';
import { storageUse } from './storage-use';

const PROBE_TEXT = 'A Classifyre job checks that it can store files here.';

const PLACE = {
  id: true,
  sourceId: true,
  container: true,
  source: { select: { name: true, type: true } },
} satisfies Prisma.StoragePlaceSelect;

type Hooks = Parameters<RecordedTest['run']>[0];
type TestResult = Awaited<ReturnType<RecordedTest['run']>>;
type PlaceRow = Prisma.StoragePlaceGetPayload<{ select: typeof PLACE }>;

const toPlace = ({ id, sourceId, container, source }: PlaceRow) => ({
  id,
  sourceId,
  sourceName: source.name,
  sourceType: source.type,
  container,
});

interface StorageSource {
  id: string;
  name: string;
  type: AssetType;
  config: unknown;
  usable: boolean;
}

/**
 * Who may keep files and results where (docs/prd/WF-workflows.md §5a). The
 * sign-in of a source was given to read it, so writing with it is a use of its own:
 * people who manage sources may always choose one, everybody else those they
 * may query and where a manager switched it on.
 */
@Injectable()
export class StorageAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly catalog: QueryCatalogService,
    private readonly cli: CliRunnerService,
    private readonly actors: ActorContextService,
    private readonly audit: AuditTrailService,
  ) {}

  private async sources(): Promise<StorageSource[]> {
    const sources = await this.prisma.source.findMany({
      where: { type: { in: STORAGE_TYPES } },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        type: true,
        config: true,
        workflowStorage: true,
      },
    });
    if (!sources.length) return [];
    const { capabilities } = await this.catalog.requestPrincipal();
    const manages = capabilities.has('source.manage');
    const builds = capabilities.has('workflow.manage');
    const scope = manages || !builds ? null : await this.catalog.scope();
    return sources.map(({ workflowStorage, ...source }) => ({
      ...source,
      usable:
        manages ||
        Boolean(
          scope &&
          workflowStorage &&
          (scope.all || scope.sourceIds.has(source.id)),
        ),
    }));
  }

  async options(): Promise<StorageOptionsDto> {
    const sources = await this.sources();
    const usable = sources.filter((source) => source.usable);
    return {
      localUploads: this.storage.hasLocal('uploads'),
      localWorkflows: this.storage.hasLocal('workflows'),
      sources: usable.map(({ id, name, type, config }) => {
        const kind = STORAGE_KINDS[type]!;
        return {
          id,
          name,
          type,
          containerKind: kind.container,
          container: kind.suggested(config),
          keeps: [...kind.areas],
          reason: kind.refusal(config),
        };
      }),
      closed: sources.length - usable.length,
    };
  }

  private async assertSource(sourceId: string): Promise<StorageSource> {
    const source = (await this.sources()).find(({ id }) => id === sourceId);
    if (!source) {
      throw new NotFoundException(
        'There is no such S3, PostgreSQL or Databricks source.',
      );
    }
    if (!source.usable) {
      throw new ForbiddenException(
        'You cannot keep anything in this source. Somebody who manages it can allow it for workflows on its page.',
      );
    }
    const refusal = storageRefusal(source.type, source.config);
    if (refusal) throw new BadRequestException(refusal);
    return source;
  }

  /** One by id, whoever asks: its name says where somebody's files are. */
  async find(id: string | null): Promise<StoragePlaceDto | null> {
    if (!id) return null;
    const place = await this.prisma.storagePlace.findUnique({
      where: { id },
      select: PLACE,
    });
    return place && toPlace(place);
  }

  /** Whether jobs are sent files through it; also of one that is gone, so that it is opened and refused. */
  async sendsFiles(id: string): Promise<boolean> {
    const place = await this.find(id);
    return !place || keepsFiles(place.sourceType);
  }

  async isUsable(id: string): Promise<boolean> {
    const place = await this.find(id);
    if (!place) return false;
    return (await this.sources()).some(
      (source) =>
        source.id === place.sourceId &&
        source.usable &&
        !storageRefusal(source.type, source.config),
    );
  }

  /** For a new choice; what was chosen before is asked again on every run. */
  async assertUsable(id: string, area: StorageArea): Promise<void> {
    const place = await this.find(id);
    if (!place) throw new BadRequestException('There is no such storage.');
    const { type } = await this.assertSource(place.sourceId);
    if (!STORAGE_KINDS[type]!.areas.includes(area)) {
      throw new BadRequestException(
        'Uploaded files can only be kept in an S3 source.',
      );
    }
  }

  /**
   * Before a run writes there, as the workflow's owner: their rights as they
   * are now, a quick try, and an entry in the activity of the source. Throws
   * {@link StorageProblem} with the reason.
   */
  async openForWorkflow(
    id: string,
    workflow: { id: string; name: string },
  ): Promise<void> {
    const place = await this.find(id);
    if (!place) {
      throw new StorageProblem(
        'The storage for the results is gone. Choose another one under "Keep results in".',
      );
    }
    const source = (await this.sources()).find((s) => s.id === place.sourceId);
    const where = `"${place.sourceName}", where its results are kept`;
    if (!source?.usable) {
      throw new StorageProblem(
        `The workflow’s owner may no longer write to ${where}.`,
      );
    }
    const refusal = storageRefusal(source.type, source.config);
    if (refusal) throw new StorageProblem(`${where}: ${refusal}`);
    try {
      await this.storage.checkPlace('workflows', id);
    } catch (error) {
      if (!(error instanceof StorageProblem)) throw error;
      throw new StorageProblem(`${where}: ${error.message}`);
    }
    const actor = this.actors.current();
    await this.audit.record({
      actor,
      channel: channelOfRef(actor.ref),
      capability: 'workflow.manage',
      operation: 'sources.keep-results',
      entityType: 'sources',
      entityId: place.sourceId,
      entityName: place.sourceName,
      resources: [`source:${place.sourceId}`, `workflow:${workflow.id}`],
      fields: [],
      changes: [
        { field: 'workflow', to: workflow.name },
        { field: 'container', to: place.container },
      ],
    });
  }

  // -- testing ---------------------------------------------------------------

  /** Tests a bucket, database or catalog, and remembers it to be chosen. */
  async test(
    sourceId: string,
    container: string,
  ): Promise<StoragePlaceDetailDto> {
    const { type } = await this.assertSource(sourceId);
    const { name, nameRule } = STORAGE_KINDS[type]!;
    // The API has no global ValidationPipe, so names are checked here.
    if (typeof container !== 'string' || !name.test(container)) {
      throw new BadRequestException(nameRule);
    }
    const actor = this.actors.current();
    const place = await this.prisma.storagePlace.upsert({
      where: { sourceId_container: { sourceId, container } },
      create: { sourceId, container, createdBy: actor.ref ?? null },
      update: {},
      select: PLACE,
    });
    this.audit.describe(place.id, {
      entityName: `${place.source.name} · ${container}`,
    });
    const test = await this.cli.startRecordedTest(
      this.placeTest(place),
      actor.ref ?? undefined,
    );
    return { ...toPlace(place), test: withoutDetail(test) };
  }

  async get(id: string): Promise<StoragePlaceDetailDto> {
    const place = await this.usable(id);
    const { test } = await this.prisma.storagePlace.findUniqueOrThrow({
      where: { id },
      select: { test: true },
    });
    const record = this.cli.recordedTest(test);
    return { ...toPlace(place), test: record && withoutDetail(record) };
  }

  async cancelTest(id: string): Promise<StoragePlaceDetailDto> {
    const place = await this.usable(id);
    const test = await this.cli.cancelRecordedTest(this.placeTest(place));
    return { ...toPlace(place), test: withoutDetail(test) };
  }

  private async usable(id: string): Promise<PlaceRow> {
    const place = await this.prisma.storagePlace.findUnique({
      where: { id },
      select: PLACE,
    });
    if (!place) throw new NotFoundException('There is no such storage.');
    await this.assertSource(place.sourceId);
    return place;
  }

  private placeTest(place: PlaceRow): RecordedTest {
    const { id, sourceId } = place;
    const key = `place:${id}`;
    return {
      key,
      sourceId,
      read: async () =>
        (
          await this.prisma.storagePlace.findUniqueOrThrow({
            where: { id },
            select: { test: true },
          })
        ).test,
      write: async (test: ConnectionTestRecord) => {
        await this.prisma.storagePlace.update({
          where: { id },
          data: { test: test as unknown as Prisma.InputJsonValue },
        });
      },
      run: (hooks) =>
        keepsFiles(place.source.type)
          ? this.testBucket(place, key, hooks)
          : this.testTables(place, key, hooks),
    };
  }

  /**
   * The ways files take in a real run: this server writes, reads, moves and
   * deletes one, and a job lists the bucket and uploads one through a signed
   * link (`storage_check`, apps/cli/src/main.py).
   */
  private async testBucket(
    { id, sourceId, container }: PlaceRow,
    key: string,
    hooks: Hooks,
  ): Promise<TestResult> {
    const storage = await this.storage.open('workflows', id);
    await this.storage.check(storage, container);
    hooks.onLog?.('[api] Writing, reading and deleting a file work.');
    const folder = `check/${randomUUID()}`;
    const bytes = Buffer.byteLength(PROBE_TEXT);
    try {
      const target = await storage.uploadTarget(`${folder}/job`, bytes, 3600);
      const result = await this.cli.testConnection(sourceId, hooks, {
        key,
        change: (recipe) => forBucket(recipe, container, target),
      });
      if (result.status !== 'SUCCESS') return result;
      const stat = await storage.store.stat(`${folder}/job`);
      if (stat?.bytes !== bytes) {
        return {
          status: 'FAILURE',
          message: 'A file that a job stored did not arrive in the bucket.',
        };
      }
      return {
        status: 'SUCCESS',
        message: 'Bucket exists. Writing, reading and deleting work.',
        files: Number(result.object_count ?? 0),
      };
    } finally {
      await storage.store.deletePrefix(folder).catch(() => undefined);
    }
  }

  /**
   * The ways tables take: this server creates, fills, renames and drops one,
   * and while it is there a job reads it as a query does.
   */
  private async testTables(
    { id, sourceId }: PlaceRow,
    key: string,
    hooks: Hooks,
  ): Promise<TestResult> {
    const tables = (await this.storage.tables(id))!;
    let failed: TestResult | null = null;
    await tables.check(async (table: TablePlace) => {
      hooks.onLog?.('[api] Writing a table works.');
      const result = await this.cli.testConnection(sourceId, hooks, {
        key,
        change: (recipe) => ({
          ...recipe,
          // Reads that one table only, whatever the source scans.
          storage_check: { table },
        }),
      });
      if (result.status !== 'SUCCESS') failed = result;
    });
    return (
      failed ?? {
        status: 'SUCCESS',
        message: 'Writing, reading and deleting a table work.',
      }
    );
  }

  // -- the source's own page --------------------------------------------------

  async ofSource(sourceId: string): Promise<SourceStorageDto> {
    const source = await this.prisma.source.findUnique({
      where: { id: sourceId },
      select: { type: true, config: true, workflowStorage: true },
    });
    if (!source || !STORAGE_KINDS[source.type]) {
      throw new NotFoundException('Nothing can be kept in this source.');
    }
    const [use, { capabilities }] = await Promise.all([
      storageUse(this.prisma, sourceId),
      this.catalog.requestPrincipal(),
    ]);
    return {
      workflowStorage: source.workflowStorage,
      reason: storageRefusal(source.type, source.config),
      workflows: capabilities.has('workflow.view') ? use.workflows : [],
      sources: use.sources,
    };
  }

  async setWorkflowStorage(
    sourceId: string,
    enabled: boolean,
  ): Promise<SourceStorageDto> {
    const before = await this.prisma.source.findUnique({
      where: { id: sourceId },
      select: { name: true, type: true, workflowStorage: true },
    });
    if (!before || !STORAGE_KINDS[before.type]) {
      throw new NotFoundException('Nothing can be kept in this source.');
    }
    await this.prisma.source.update({
      where: { id: sourceId },
      data: { workflowStorage: enabled },
    });
    this.audit.describe(sourceId, {
      entityName: before.name,
      changes: [
        {
          field: 'workflowStorage',
          from: String(before.workflowStorage),
          to: String(enabled),
        },
      ],
    });
    return this.ofSource(sourceId);
  }
}

/** The source's recipe for one of its buckets, all of it, and nothing scanned. */
function forBucket(
  recipe: Record<string, any>,
  bucket: string,
  target: UploadTarget,
): Record<string, any> {
  const { scope: _scope, ...optional } = (recipe.optional ?? {}) as Record<
    string,
    unknown
  >;
  return {
    ...recipe,
    required: { ...recipe.required, bucket },
    optional,
    storage_check: { target, text: PROBE_TEXT },
  };
}

/** A person who may only write there learns how many files, not which. */
function withoutDetail(record: ConnectionTestRecord): ConnectionTestRecord {
  const files = record.result?.files;
  return {
    ...record,
    logs: record.logs.filter((line) => /^\[(api|k8s|error)\]/.test(line)),
    result: typeof files === 'number' ? { files } : null,
  };
}

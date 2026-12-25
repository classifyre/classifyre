import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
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
import { WorkflowRefused } from '../workflows/workflow-identity.service';
import type {
  SourceStorageDto,
  StorageOptionsDto,
  StoragePlaceDetailDto,
  StoragePlaceDto,
} from './storage.dto';
import {
  bucketOf,
  StorageProblem,
  storageRefusal,
  StorageService,
  type UploadTarget,
} from './storage.service';
import { storageUse } from './storage-use';

/** The API has no global ValidationPipe, so names are checked here. */
const BUCKET_NAME = /^(?!.*\.\.)[A-Za-z0-9][A-Za-z0-9._-]{1,254}$/;

const PROBE_TEXT = 'A Classifyre job checks that it can store files here.';

const PLACE = {
  id: true,
  sourceId: true,
  bucket: true,
  source: { select: { name: true } },
} satisfies Prisma.StoragePlaceSelect;

type PlaceRow = Prisma.StoragePlaceGetPayload<{ select: typeof PLACE }>;

const toPlace = ({ id, sourceId, bucket, source }: PlaceRow) => ({
  id,
  sourceId,
  sourceName: source.name,
  bucket,
});

/**
 * Who may keep files where (docs/prd/WF-workflows.md §5a). The keys of an S3
 * source were given to read it, so writing with them is a use of its own:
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

  private async sources(): Promise<
    { id: string; name: string; config: unknown; usable: boolean }[]
  > {
    const sources = await this.prisma.source.findMany({
      where: { type: AssetType.S3_COMPATIBLE_STORAGE },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, config: true, workflowStorage: true },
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
      sources: usable.map(({ id, name, config }) => ({
        id,
        name,
        bucket: bucketOf(config),
        reason: storageRefusal(config),
      })),
      closed: sources.length - usable.length,
    };
  }

  private async assertSource(sourceId: string): Promise<void> {
    const source = (await this.sources()).find(({ id }) => id === sourceId);
    if (!source) throw new NotFoundException('There is no such S3 source.');
    if (!source.usable) {
      throw new ForbiddenException(
        'You cannot keep files in this source. Somebody who manages it can allow it for workflows on its page.',
      );
    }
    const refusal = storageRefusal(source.config);
    if (refusal) throw new BadRequestException(refusal);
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

  async isUsable(id: string): Promise<boolean> {
    const place = await this.find(id);
    if (!place) return false;
    return (await this.sources()).some(
      (source) =>
        source.id === place.sourceId &&
        source.usable &&
        !storageRefusal(source.config),
    );
  }

  /** For a new choice; what was chosen before is asked again on every run. */
  async assertUsable(id: string): Promise<void> {
    const place = await this.find(id);
    if (!place) throw new BadRequestException('There is no such storage.');
    await this.assertSource(place.sourceId);
  }

  /**
   * Before a run writes there, as the workflow's owner: their rights as they
   * are now, a quick try, and an entry in the activity of the source.
   */
  async openForWorkflow(
    id: string,
    workflow: { id: string; name: string },
  ): Promise<void> {
    const place = await this.find(id);
    if (!place) {
      throw new WorkflowRefused(
        'The storage for the results is gone. Choose another one under "Keep files in".',
      );
    }
    const source = (await this.sources()).find((s) => s.id === place.sourceId);
    const where = `"${place.sourceName}", where its results are kept`;
    if (!source?.usable) {
      throw new WorkflowRefused(
        `The workflow’s owner may no longer write to ${where}.`,
      );
    }
    const refusal = storageRefusal(source.config);
    if (refusal) throw new WorkflowRefused(`${where}: ${refusal}`);
    try {
      await this.storage.checkPlace('workflows', id);
    } catch (error) {
      if (!(error instanceof StorageProblem)) throw error;
      throw new WorkflowRefused(`${where}: ${error.message}`);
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
        { field: 'bucket', to: place.bucket },
      ],
    });
  }

  // -- testing ---------------------------------------------------------------

  /** Tests a bucket of an S3 source, and remembers it to be chosen. */
  async test(sourceId: string, bucket: string): Promise<StoragePlaceDetailDto> {
    if (typeof bucket !== 'string' || !BUCKET_NAME.test(bucket)) {
      throw new BadRequestException(
        'A bucket name has at least two characters: letters, digits, dots, hyphens and underscores only.',
      );
    }
    await this.assertSource(sourceId);
    const actor = this.actors.current();
    const place = await this.prisma.storagePlace.upsert({
      where: { sourceId_bucket: { sourceId, bucket } },
      create: { sourceId, bucket, createdBy: actor.ref ?? null },
      update: {},
      select: PLACE,
    });
    this.audit.describe(place.id, {
      entityName: `${place.source.name} · ${bucket}`,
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

  /**
   * The ways files take in a real run: this server writes, reads, moves and
   * deletes one, and a job lists the bucket and uploads one through a signed
   * link (`storage_check`, apps/cli/src/main.py).
   */
  private placeTest({ id, sourceId, bucket }: PlaceRow): RecordedTest {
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
      run: async (hooks) => {
        const storage = await this.storage.open('workflows', id);
        await this.storage.check(storage, bucket);
        hooks.onLog?.('[api] Writing, reading and deleting a file work.');
        const folder = `check/${randomUUID()}`;
        const bytes = Buffer.byteLength(PROBE_TEXT);
        try {
          const target = await storage.uploadTarget(
            `${folder}/job`,
            bytes,
            3600,
          );
          const result = await this.cli.testConnection(sourceId, hooks, {
            key,
            change: (recipe) => forBucket(recipe, bucket, target),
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
      },
    };
  }

  // -- the S3 source's own page ----------------------------------------------

  async ofSource(sourceId: string): Promise<SourceStorageDto> {
    const source = await this.prisma.source.findUnique({
      where: { id: sourceId },
      select: { type: true, config: true, workflowStorage: true },
    });
    if (source?.type !== AssetType.S3_COMPATIBLE_STORAGE) {
      throw new NotFoundException('There is no such S3 source.');
    }
    const [use, { capabilities }] = await Promise.all([
      storageUse(this.prisma, sourceId),
      this.catalog.requestPrincipal(),
    ]);
    return {
      workflowStorage: source.workflowStorage,
      reason: storageRefusal(source.config),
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
    if (before?.type !== AssetType.S3_COMPATIBLE_STORAGE) {
      throw new NotFoundException('There is no such S3 source.');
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

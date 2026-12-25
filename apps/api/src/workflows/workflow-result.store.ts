import {
  Global,
  Injectable,
  Logger,
  Module,
  OnModuleInit,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as path from 'path';
import { WorkspaceFilesService } from '../registry/workspace-files.service';
import {
  isDirectoryWritable,
  LocalFileBinaryObjectStore,
  S3BinaryObjectStore,
  StoredFileChanged,
  type BinaryObjectStore,
  type StoredFileStat,
} from '../source-file-storage.service';
import {
  createS3ClientFromEnv,
  ensureS3Bucket,
} from '../utils/s3-object-store.utils';
import { presignedGetUrl, presignedPutUrl } from '../utils/s3-presign';

const DEFAULT_PREFIX = 'workflows/';
const DEFAULT_ALLINONE_DIR = '/var/lib/classifyre/workflows';

/** Where a job puts one file: a signed link, or a path in the all-in-one image. */
export type UploadTarget = { url: string } | { path: string };

/** An uploaded file that is not what was announced. */
export class UploadRefused extends Error {}

/** The job is told once; anything else it would try again for minutes. */
function refuseChanged(error: unknown): never {
  throw error instanceof StoredFileChanged
    ? new UploadRefused(
        'The file was replaced or removed while it was taken in.',
      )
    : error;
}

const PARQUET_MARK = Buffer.from('PAR1');

/**
 * The result files of workflows (docs/prd/WF-workflows.md §5):
 * `<prefix><workspace>/<workflow>/<run>/<output>.parquet` in object storage,
 * or in a folder of the all-in-one image. Jobs never get the storage key,
 * only {@link link}: one file, for a while.
 */
@Injectable()
export class WorkflowResultStore implements OnModuleInit {
  private readonly logger = new Logger(WorkflowResultStore.name);

  constructor(
    @Optional() private readonly workspaceFiles?: WorkspaceFilesService,
  ) {}

  private store: BinaryObjectStore | null = null;
  private linkTo: ((key: string, seconds: number) => Promise<string>) | null =
    null;
  private uploadTo:
    | ((key: string, bytes: number, seconds: number) => Promise<UploadTarget>)
    | null = null;

  async onModuleInit(): Promise<void> {
    this.workspaceFiles?.register('workflow results', ({ id }) =>
      this.deletePrefix(id),
    );
    await this.configureFromEnv();
  }

  async configureFromEnv(): Promise<void> {
    this.store = null;
    this.linkTo = null;
    this.uploadTo = null;
    const bucket = process.env.S3_BUCKET?.trim();
    if (bucket && process.env.S3_CONFIGURED !== 'false') {
      const { client, endpoint, region, forcePathStyle } =
        createS3ClientFromEnv();
      const raw = process.env.S3_WORKFLOWS_PREFIX?.trim() || DEFAULT_PREFIX;
      const prefix = raw.endsWith('/') ? raw : `${raw}/`;
      this.store = new S3BinaryObjectStore(client, bucket, prefix);
      const signed = async (key: string, seconds: number) => ({
        endpoint,
        region,
        bucket,
        key: `${prefix}${key}`,
        forcePathStyle,
        credentials: await client.config.credentials(),
        expiresSeconds: seconds,
      });
      this.linkTo = async (key, seconds) =>
        presignedGetUrl(await signed(key, seconds));
      this.uploadTo = async (key, bytes, seconds) => ({
        url: presignedPutUrl({
          ...(await signed(key, seconds)),
          contentLength: bytes,
        }),
      });
      // Once is enough: SourceFileStorageService waits for the same bucket.
      await ensureS3Bucket(client, bucket, this.logger, {
        label: 'workflow results',
        throwOnError: false,
      });
      return;
    }
    const dir =
      process.env.WORKFLOW_RESULTS_DIR?.trim() ||
      (process.env.CLASSIFYRE_ALLINONE === '1' ? DEFAULT_ALLINONE_DIR : '');
    if (dir) {
      const root = path.resolve(dir);
      if (!(await isDirectoryWritable(root))) {
        this.logger.error(
          `The folder for workflow results, ${root}, is not writable: workflows cannot keep results.`,
        );
        return;
      }
      const store = new LocalFileBinaryObjectStore(root);
      this.store = store;
      this.linkTo = (key) => Promise.resolve(path.join(root, key));
      this.uploadTo = async (key) => ({ path: await store.pathFor(key) });
    }
  }

  /** False without object storage on Kubernetes: workflows cannot keep results. */
  get enabled(): boolean {
    return this.store !== null;
  }

  private open(): BinaryObjectStore {
    if (!this.store) {
      throw new ServiceUnavailableException(
        'Workflow results need object storage. Ask your administrator to configure S3-compatible storage for Classifyre.',
      );
    }
    return this.store;
  }

  async put(key: string, data: Buffer): Promise<void> {
    await this.open().put(key, data, 'application/vnd.apache.parquet');
  }

  async deletePrefix(prefix: string): Promise<void> {
    await this.store?.deletePrefix(prefix);
  }

  async delete(key: string): Promise<void> {
    await this.store?.delete(key);
  }

  /**
   * Where a job puts one file of `bytes` bytes. The link stays good for
   * `seconds`, also after the upload: a file code may have put there is only
   * used after {@link accept} moved it.
   */
  async uploadTarget(
    key: string,
    bytes: number,
    seconds: number,
  ): Promise<UploadTarget> {
    this.open();
    return this.uploadTo!(key, bytes, seconds);
  }

  /** Throws {@link UploadRefused} unless a Parquet file of this size is there. */
  async verify(key: string, bytes: number): Promise<StoredFileStat> {
    const store = this.open();
    const stat = await store.stat(key).catch(refuseChanged);
    if (!stat) throw new UploadRefused('The file never arrived in storage.');
    if (stat.bytes !== bytes) {
      throw new UploadRefused(
        `The file has ${stat.bytes} bytes, not the ${bytes} it was announced with.`,
      );
    }
    const marks = async () =>
      (await store.slice(key, 0, 4)).equals(PARQUET_MARK) &&
      (await store.slice(key, -4, 4)).equals(PARQUET_MARK);
    const marked = bytes > 12 && (await marks().catch(refuseChanged));
    if (!marked) throw new UploadRefused('A result must be a Parquet file.');
    return stat;
  }

  /**
   * Take in an uploaded file: checked, then moved to a key no link was ever
   * made for writing to. What readers get is what the scan saw.
   */
  async accept(from: string, to: string, bytes: number): Promise<void> {
    const stat = await this.verify(from, bytes);
    await this.open().move(from, to, stat).catch(refuseChanged);
    try {
      // Once more where nobody can change it: some S3-compatible stores
      // ignore the condition on the copy.
      await this.verify(to, bytes);
    } catch (error) {
      await this.open().delete(to);
      throw error;
    }
  }

  /** Where a job reads one file: a signed link, or a path in the all-in-one image. */
  async link(key: string, seconds: number): Promise<string> {
    this.open();
    return this.linkTo!(key, seconds);
  }
}

/** Global: scans and queries of results need it, not only the workflow pages. */
@Global()
@Module({
  providers: [WorkflowResultStore],
  exports: [WorkflowResultStore],
})
export class WorkflowResultsModule {}

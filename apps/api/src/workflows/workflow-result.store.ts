import {
  Global,
  Injectable,
  Logger,
  Module,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as path from 'path';
import {
  isDirectoryWritable,
  LocalFileBinaryObjectStore,
  S3BinaryObjectStore,
  type BinaryObjectStore,
} from '../source-file-storage.service';
import {
  createS3ClientFromEnv,
  ensureS3Bucket,
} from '../utils/s3-object-store.utils';
import { presignedGetUrl } from '../utils/s3-presign';

const DEFAULT_PREFIX = 'workflows/';
const DEFAULT_ALLINONE_DIR = '/var/lib/classifyre/workflows';

/**
 * The result files of workflows (docs/prd/WF-workflows.md §5):
 * `<prefix><workspace>/<workflow>/<run>/<output>.parquet` in object storage,
 * or in a folder of the all-in-one image. Jobs never get the storage key,
 * only {@link link}: one file, for a while.
 */
@Injectable()
export class WorkflowResultStore implements OnModuleInit {
  private readonly logger = new Logger(WorkflowResultStore.name);
  private store: BinaryObjectStore | null = null;
  private linkTo: ((key: string, seconds: number) => Promise<string>) | null =
    null;

  async onModuleInit(): Promise<void> {
    await this.configureFromEnv();
  }

  async configureFromEnv(): Promise<void> {
    this.store = null;
    this.linkTo = null;
    const bucket = process.env.S3_BUCKET?.trim();
    if (bucket && process.env.S3_CONFIGURED !== 'false') {
      const { client, endpoint, region, forcePathStyle } =
        createS3ClientFromEnv();
      const raw = process.env.S3_WORKFLOWS_PREFIX?.trim() || DEFAULT_PREFIX;
      const prefix = raw.endsWith('/') ? raw : `${raw}/`;
      this.store = new S3BinaryObjectStore(client, bucket, prefix);
      this.linkTo = async (key, seconds) =>
        presignedGetUrl({
          endpoint,
          region,
          bucket,
          key: `${prefix}${key}`,
          forcePathStyle,
          credentials: await client.config.credentials(),
          expiresSeconds: seconds,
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
      this.store = new LocalFileBinaryObjectStore(root);
      this.linkTo = (key) => Promise.resolve(path.join(root, key));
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

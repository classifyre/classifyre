import {
  Global,
  Injectable,
  Module,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { WorkspaceFilesService } from '../registry/workspace-files.service';
import {
  StoredFileChanged,
  type BinaryObjectStore,
  type StoredFileStat,
} from '../storage/object-store';
import {
  splitKey,
  StorageService,
  type UploadTarget,
} from '../storage/storage.service';

export type { UploadTarget } from '../storage/storage.service';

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
 * `<workspace>/<workflow>/<run>/<output>.parquet` in the storage its owner
 * chose. Every key names that place (`placedKey`), so what a run wrote opens
 * from there also after the workflow keeps its results somewhere else. Jobs
 * never get the storage's keys, only {@link link}: one file, for a while.
 */
@Injectable()
export class WorkflowResultStore implements OnModuleInit {
  constructor(
    private readonly storage: StorageService,
    @Optional() private readonly workspaceFiles?: WorkspaceFilesService,
  ) {}

  onModuleInit(): void {
    this.workspaceFiles?.register('workflow results', ({ id, places }) =>
      this.storage.deleteWorkspaceFiles('workflows', id, places),
    );
  }

  /** Whether there is somewhere for results, with this place chosen or none. */
  canKeep(placeId: string | null | undefined): boolean {
    return this.storage.isChosen('workflows', placeId);
  }

  async put(key: string, data: Buffer): Promise<void> {
    const { store, file } = await this.storage.at('workflows', key);
    await store.put(file, data, 'application/vnd.apache.parquet');
  }

  async deletePrefix(prefix: string): Promise<void> {
    // Nothing was ever kept where nothing was chosen.
    if (!this.canKeep(splitKey(prefix).placeId)) return;
    const { store, file } = await this.storage.at('workflows', prefix);
    await store.deletePrefix(file);
  }

  async delete(key: string): Promise<void> {
    const { store, file } = await this.storage.at('workflows', key);
    await store.delete(file);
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
    const storage = await this.storage.at('workflows', key);
    return storage.uploadTarget(storage.file, bytes, seconds);
  }

  /** Throws {@link UploadRefused} unless a Parquet file of this size is there. */
  async verify(key: string, bytes: number): Promise<StoredFileStat> {
    const { store, file } = await this.storage.at('workflows', key);
    return this.verifyIn(store, file, bytes);
  }

  private async verifyIn(
    store: BinaryObjectStore,
    file: string,
    bytes: number,
  ): Promise<StoredFileStat> {
    const stat = await store.stat(file).catch(refuseChanged);
    if (!stat) throw new UploadRefused('The file never arrived in storage.');
    if (stat.bytes !== bytes) {
      throw new UploadRefused(
        `The file has ${stat.bytes} bytes, not the ${bytes} it was announced with.`,
      );
    }
    const marks = async () =>
      (await store.slice(file, 0, 4)).equals(PARQUET_MARK) &&
      (await store.slice(file, -4, 4)).equals(PARQUET_MARK);
    const marked = bytes > 12 && (await marks().catch(refuseChanged));
    if (!marked) throw new UploadRefused('A result must be a Parquet file.');
    return stat;
  }

  /**
   * Take in an uploaded file: checked, then moved to a key no link was ever
   * made for writing to. What readers get is what the scan saw. Both keys are
   * of one run, so they lie in one place.
   */
  async accept(from: string, to: string, bytes: number): Promise<void> {
    const { store, file } = await this.storage.at('workflows', from);
    const target = splitKey(to).file;
    const stat = await this.verifyIn(store, file, bytes);
    await store.move(file, target, stat).catch(refuseChanged);
    try {
      // Once more where nobody can change it: some S3-compatible stores
      // ignore the condition on the copy.
      await this.verifyIn(store, target, bytes);
    } catch (error) {
      await store.delete(target);
      throw error;
    }
  }

  /** Where a job reads one file: a signed link, or a path in the all-in-one image. */
  async link(key: string, seconds: number): Promise<string> {
    const storage = await this.storage.at('workflows', key);
    return storage.link(storage.file, seconds);
  }
}

/** Global: scans and queries of results need it, not only the workflow pages. */
@Global()
@Module({
  providers: [WorkflowResultStore],
  exports: [WorkflowResultStore],
})
export class WorkflowResultsModule {}

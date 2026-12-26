import {
  Global,
  Injectable,
  Module,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import type { Readable } from 'stream';
import { WorkspaceFilesService } from '../registry/workspace-files.service';
import {
  StoredFileChanged,
  type BinaryObjectStore,
  type StoredFileStat,
} from '../storage/object-store';
import {
  resultViewName,
  type ResultColumn,
  type ResultTables,
  type TablePlace,
} from '../storage/result-tables';
import { UploadRefused } from '../storage/storage-errors';
import {
  splitKey,
  StorageService,
  type UploadTarget,
} from '../storage/storage.service';

export type { UploadTarget } from '../storage/storage.service';
export { UploadRefused } from '../storage/storage-errors';

/** The body of a job's rows, which the route reads as a stream (main.ts). */
export const ROWS_MEDIA_TYPE = 'application/vnd.classifyre.rows';

/** A stored result, as a job reads it. */
export type StoredResult =
  /** A signed link, or a path in the all-in-one image. */
  | { kind: 'file'; uri: string }
  /** A table, read with the connection of the source it is kept in. */
  | {
      kind: 'table';
      place: TablePlace;
      sourceId: string;
      recipe: Record<string, unknown>;
    };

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
 * The results of workflows (docs/prd/WF-workflows.md §5) in the storage their
 * owner chose: Parquet files, `<workspace>/<workflow>/<run>/<output>.parquet`,
 * or tables of a database that carry the same key. Every key names that place
 * (`placedKey`), so what a run wrote opens from there also after the workflow
 * keeps its results somewhere else. Jobs never get the storage's keys, only
 * {@link link}: one file, for a while.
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

  /** Whether jobs can be sent files through this storage: not a database. */
  async takesFiles(placeId: string | null): Promise<boolean> {
    return this.canKeep(placeId) && !(await this.storage.tables(placeId));
  }

  private async tablesAt(
    key: string,
  ): Promise<{ tables: ResultTables | null; file: string }> {
    const { placeId, file } = splitKey(key);
    return { tables: await this.storage.tables(placeId), file };
  }

  async put(key: string, data: Buffer): Promise<void> {
    const { store, file } = await this.storage.at('workflows', key);
    await store.put(file, data, 'application/vnd.apache.parquet');
  }

  async deletePrefix(prefix: string): Promise<void> {
    // Nothing was ever kept where nothing was chosen.
    if (!this.canKeep(splitKey(prefix).placeId)) return;
    const { tables, file: path } = await this.tablesAt(prefix);
    if (tables) return tables.deletePrefix(path);
    const { store, file } = await this.storage.at('workflows', prefix);
    await store.deletePrefix(file);
  }

  async delete(key: string): Promise<void> {
    const { tables, file: path } = await this.tablesAt(key);
    if (tables) return tables.delete(path);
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

  /** The same for an output: a database is sent its rows ({@link receive}). */
  async outputTarget(
    key: string,
    { bytes, columns }: { bytes: number; columns: readonly ResultColumn[] },
    seconds: number,
  ): Promise<UploadTarget> {
    const { tables, file } = await this.tablesAt(key);
    return tables
      ? tables.open(file, columns)
      : this.uploadTarget(key, bytes, seconds);
  }

  /** The rows of one output, on their way into a table. */
  async receive(key: string, rows: Readable): Promise<void> {
    const { tables, file } = await this.tablesAt(key);
    if (!tables) {
      throw new UploadRefused('Results of this workflow are kept as files.');
    }
    await tables.receive(file, rows);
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
    const { tables, file: path } = await this.tablesAt(from);
    if (tables) return tables.accept(path, splitKey(to).file);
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

  /** Where a job of Classifyre's own reads one result: a query, or a scan. */
  async locate(key: string, seconds: number): Promise<StoredResult> {
    const { placeId } = splitKey(key);
    const { tables, file } = await this.tablesAt(key);
    if (!tables) return { kind: 'file', uri: await this.link(key, seconds) };
    return {
      kind: 'table',
      place: tables.place(file),
      ...(await this.storage.connection(placeId!)),
    };
  }

  /**
   * Published results under the name of their output, for people who read the
   * database itself. Files have no such names.
   */
  async show(
    workflowId: string,
    results: readonly { name: string; key: string }[],
  ): Promise<void> {
    if (!results.length) return;
    const { tables } = await this.tablesAt(results[0].key);
    await tables?.show(
      results.map(({ name, key }) => ({
        name: resultViewName(name, workflowId),
        key: splitKey(key).file,
      })),
    );
  }
}

/** Global: scans and queries of results need it, not only the workflow pages. */
@Global()
@Module({
  providers: [WorkflowResultStore],
  exports: [WorkflowResultStore],
})
export class WorkflowResultsModule {}

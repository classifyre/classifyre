import { Injectable, OnModuleInit, Optional } from '@nestjs/common';
import { WorkspaceFilesService } from './registry/workspace-files.service';
import type { StoredFileStream } from './storage/object-store';
import { placedKey, splitKey, StorageService } from './storage/storage.service';

function safeSegment(value: string, label: string): string {
  const cleaned = value.trim();
  if (
    !cleaned ||
    !/^[A-Za-z0-9._-]+$/.test(cleaned) ||
    cleaned === '.' ||
    cleaned === '..'
  ) {
    throw new Error(`Invalid storage key ${label}: ${value}`);
  }
  return cleaned;
}

/**
 * Uploaded files of sources (Sandbox, custom notebooks). Their bytes are never
 * in PostgreSQL: they are in the S3 source chosen on the source they belong
 * to, or in the all-in-one image in a folder of its own. Keys name that place,
 * so a file opens from where it was put also after another one was chosen.
 */
@Injectable()
export class SourceFileStorageService implements OnModuleInit {
  constructor(
    private readonly storage: StorageService,
    @Optional() private readonly workspaceFiles?: WorkspaceFilesService,
  ) {}

  onModuleInit(): void {
    this.workspaceFiles?.register('uploads', ({ schemaName, places }) =>
      this.storage.deleteWorkspaceFiles(
        'uploads',
        safeSegment(schemaName, 'workspace'),
        places,
      ),
    );
  }

  /** Whether a source with this place chosen, or none, can take files. */
  canKeep(placeId: string | null | undefined): boolean {
    return this.storage.isChosen('uploads', placeId);
  }

  buildKey(
    placeId: string | null,
    workspaceScope: string,
    sourceId: string,
    fileId: string,
  ): string {
    return placedKey(
      placeId,
      [
        safeSegment(workspaceScope, 'workspace'),
        safeSegment(sourceId, 'sourceId'),
        safeSegment(fileId, 'fileId'),
      ].join('/'),
    );
  }

  async put(key: string, data: Buffer, contentType?: string): Promise<void> {
    const { store, file } = await this.storage.at('uploads', key);
    await store.put(file, data, contentType);
  }

  async get(key: string): Promise<Buffer | null> {
    const { store, file } = await this.storage.at('uploads', key);
    return store.get(file);
  }

  async getStream(key: string): Promise<StoredFileStream | null> {
    const { store, file } = await this.storage.at('uploads', key);
    return store.getStream(file);
  }

  async delete(key: string): Promise<void> {
    if (!this.canKeep(splitKey(key).placeId)) return;
    const { store, file } = await this.storage.at('uploads', key);
    await store.delete(file);
  }
}

/**
 * Loads bytes for an uploaded source file row, preferring object storage
 * (`storageKey`) and falling back to legacy inline PostgreSQL `data`.
 */
export async function resolveUploadedFileBytes(
  file: { storageKey?: string | null; data?: Uint8Array | Buffer | null },
  storage: Pick<SourceFileStorageService, 'get'> | undefined,
  label: string,
): Promise<Buffer> {
  if (file.storageKey) {
    if (!storage) {
      throw new Error(
        `${label} is stored in object storage, which is unavailable.`,
      );
    }
    const stored = await storage.get(file.storageKey);
    if (!stored) {
      throw new Error(`${label} bytes are missing from object storage.`);
    }
    return stored;
  }
  if (file.data) {
    return Buffer.from(file.data);
  }
  throw new Error(`${label} has no stored bytes.`);
}

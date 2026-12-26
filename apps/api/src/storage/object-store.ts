import {
  CopyObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { randomUUID } from 'crypto';
import {
  constants,
  createReadStream,
  createWriteStream,
  promises as fsp,
} from 'fs';
import * as path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { isNotFoundS3Error } from '../utils/s3-object-store.utils';

export interface StoredFileStream {
  stream: Readable;
  contentLength?: number;
}

export interface BinaryObjectStore {
  put(key: string, data: Buffer, contentType?: string): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  getStream(key: string): Promise<StoredFileStream | null>;
  delete(key: string): Promise<void>;
  deletePrefix(prefix: string): Promise<void>;
  /** Size of a stored file, and what tells this content from another. */
  stat(key: string): Promise<StoredFileStat | null>;
  /** Some bytes of a file; negative `from`: that many from its end. */
  slice(key: string, from: number, length: number): Promise<Buffer>;
  /**
   * Give a file another key, where who wrote it cannot change it. Throws
   * {@link StoredFileChanged} when it is not the file `stat` describes.
   */
  move(from: string, to: string, stat: StoredFileStat): Promise<void>;
}

export interface StoredFileStat {
  bytes: number;
  etag?: string;
}

/** Not the plain file that was looked at: gone, replaced, or a link. */
export class StoredFileChanged extends Error {
  constructor() {
    super('The stored file was replaced or removed.');
  }
}

function normalizeRelativeKey(key: string): string {
  const cleaned = key.replace(/^\/+/, '');
  const parts = cleaned.split('/');
  if (
    !cleaned ||
    parts.some((part) => !part || part === '.' || part === '..')
  ) {
    throw new Error(`Invalid storage key: ${key}`);
  }
  return cleaned;
}

async function streamToBuffer(body: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of body) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export class S3BinaryObjectStore implements BinaryObjectStore {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
    private readonly prefix: string,
  ) {}

  private objectKey(key: string): string {
    return `${this.prefix}${normalizeRelativeKey(key)}`;
  }

  async put(key: string, data: Buffer, contentType?: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: this.objectKey(key),
        Body: data,
        ...(contentType ? { ContentType: contentType } : {}),
      }),
    );
  }

  async get(key: string): Promise<Buffer | null> {
    const result = await this.getStream(key);
    if (!result) return null;
    return streamToBuffer(result.stream);
  }

  async getStream(key: string): Promise<StoredFileStream | null> {
    try {
      const obj = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: this.objectKey(key),
        }),
      );
      if (!obj.Body) return null;
      return {
        stream: obj.Body as Readable,
        contentLength:
          typeof obj.ContentLength === 'number' ? obj.ContentLength : undefined,
      };
    } catch (err) {
      if (isNotFoundS3Error(err)) return null;
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: this.objectKey(key),
        }),
      );
    } catch (err) {
      if (isNotFoundS3Error(err)) return;
      throw err;
    }
  }

  async deletePrefix(prefix: string): Promise<void> {
    const normalized = prefix.replace(/^\/+/, '');
    if (!normalized || normalized.includes('..')) {
      throw new Error(`Invalid storage prefix: ${prefix}`);
    }
    const fullPrefix = `${this.prefix}${normalized.endsWith('/') ? normalized : `${normalized}/`}`;
    let continuationToken: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: fullPrefix,
          ContinuationToken: continuationToken,
        }),
      );
      const keys = (page.Contents ?? [])
        .map((obj) => obj.Key)
        .filter((k): k is string => Boolean(k));
      for (let i = 0; i < keys.length; i += 1000) {
        const batch = keys.slice(i, i + 1000);
        const answer = await this.client.send(
          new DeleteObjectsCommand({
            Bucket: this.bucket,
            Delete: {
              Objects: batch.map((Key) => ({ Key })),
              Quiet: true,
            },
          }),
        );
        // A file that could not be deleted is no failed request.
        const failed = answer.Errors?.[0];
        if (failed) {
          throw new Error(
            `${answer.Errors!.length} files under ${fullPrefix} were not deleted: ${failed.Code ?? ''} ${failed.Message ?? ''}`,
          );
        }
      }
      continuationToken = page.IsTruncated
        ? page.NextContinuationToken
        : undefined;
    } while (continuationToken);
  }

  async stat(key: string): Promise<StoredFileStat | null> {
    try {
      const head = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: this.objectKey(key),
        }),
      );
      return { bytes: head.ContentLength ?? 0, etag: head.ETag };
    } catch (err) {
      if (isNotFoundS3Error(err)) return null;
      throw err;
    }
  }

  async slice(key: string, from: number, length: number): Promise<Buffer> {
    const part = await this.client
      .send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: this.objectKey(key),
          Range:
            from < 0 ? `bytes=${from}` : `bytes=${from}-${from + length - 1}`,
        }),
      )
      .catch((err: unknown) => {
        throw isNotFoundS3Error(err) ? new StoredFileChanged() : err;
      });
    return part.Body ? streamToBuffer(part.Body as Readable) : Buffer.alloc(0);
  }

  async move(from: string, to: string, stat: StoredFileStat): Promise<void> {
    try {
      await this.client.send(
        new CopyObjectCommand({
          Bucket: this.bucket,
          Key: this.objectKey(to),
          CopySource: `${this.bucket}/${this.objectKey(from)
            .split('/')
            .map(encodeURIComponent)
            .join('/')}`,
          // Not a file that took its place since it was looked at.
          ...(stat.etag ? { CopySourceIfMatch: stat.etag } : {}),
        }),
      );
    } catch (err) {
      const status = (err as { $metadata?: { httpStatusCode?: number } })
        ?.$metadata?.httpStatusCode;
      if (status === 412 || isNotFoundS3Error(err)) {
        throw new StoredFileChanged();
      }
      throw err;
    }
    await this.delete(from);
  }
}

/** Whether files can be kept in a folder, which is made when missing. */
export async function isDirectoryWritable(dir: string): Promise<boolean> {
  const probe = path.join(
    dir,
    `.classifyre-write-probe-${process.pid}-${randomUUID()}`,
  );
  try {
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(probe, '');
    await fsp.unlink(probe);
    return true;
  } catch {
    await fsp.rm(probe, { force: true }).catch(() => undefined);
    return false;
  }
}

export class LocalFileBinaryObjectStore implements BinaryObjectStore {
  private readonly resolvedRoot: string;

  constructor(rootDir: string) {
    this.resolvedRoot = path.resolve(rootDir);
  }

  private resolvePath(relativePath: string): string {
    const normalized = normalizeRelativeKey(relativePath);
    const full = path.resolve(this.resolvedRoot, normalized);
    if (
      full !== this.resolvedRoot &&
      !full.startsWith(`${this.resolvedRoot}${path.sep}`)
    ) {
      throw new Error(`Path escapes upload storage root: ${relativePath}`);
    }
    return full;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const file = this.resolvePath(key);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${randomUUID()}.tmp`;
    await fsp.writeFile(tmp, data);
    await fsp.rename(tmp, file);
  }

  async get(key: string): Promise<Buffer | null> {
    const file = this.resolvePath(key);
    try {
      return await fsp.readFile(file);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return null;
      throw err;
    }
  }

  async getStream(key: string): Promise<StoredFileStream | null> {
    const file = this.resolvePath(key);
    try {
      const stat = await fsp.stat(file);
      return {
        stream: createReadStream(file),
        contentLength: stat.size,
      };
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return null;
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    const file = this.resolvePath(key);
    await fsp.rm(file, { force: true });
    await this.pruneEmptyParents(path.dirname(file));
  }

  async deletePrefix(prefix: string): Promise<void> {
    const normalized = prefix.replace(/^\/+/, '').replace(/\/+$/, '');
    if (!normalized) {
      throw new Error(`Invalid storage prefix: ${prefix}`);
    }
    const target = this.resolvePath(normalized);
    await fsp.rm(target, { recursive: true, force: true });
    await this.pruneEmptyParents(path.dirname(target));
  }

  async stat(key: string): Promise<StoredFileStat | null> {
    try {
      const stat = await fsp.lstat(this.resolvePath(key));
      if (!stat.isFile()) throw new StoredFileChanged();
      return { bytes: stat.size };
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return null;
      throw err;
    }
  }

  async slice(key: string, from: number, length: number): Promise<Buffer> {
    const file = await this.openPlain(this.resolvePath(key));
    try {
      const start = from < 0 ? (await file.stat()).size + from : from;
      const { buffer, bytesRead } = await file.read(
        Buffer.alloc(length),
        0,
        length,
        Math.max(0, start),
      );
      return buffer.subarray(0, bytesRead);
    } finally {
      await file.close();
    }
  }

  /**
   * A copy, not a rename: whoever wrote the file may still have it open, or a
   * second name for it, and would go on changing what was renamed.
   */
  async move(from: string, to: string, stat: StoredFileStat): Promise<void> {
    const source = this.resolvePath(from);
    const target = this.resolvePath(to);
    await fsp.mkdir(path.dirname(target), { recursive: true });
    const tmp = `${target}.${randomUUID()}.tmp`;
    try {
      const file = await this.openPlain(source);
      try {
        // `end`: a file that grows meanwhile must not fill the disk.
        await pipeline(
          file.createReadStream({ end: stat.bytes, autoClose: false }),
          createWriteStream(tmp, { flags: 'wx', mode: 0o600 }),
        );
      } finally {
        await file.close();
      }
      await fsp.rename(tmp, target);
    } catch (err) {
      await fsp.rm(tmp, { force: true });
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        throw new StoredFileChanged();
      }
      throw err;
    }
    await fsp.rm(source, { force: true });
    await this.pruneEmptyParents(path.dirname(source));
  }

  /** Opens a file that lies where its name says, never what a link leads to. */
  private async openPlain(file: string): Promise<fsp.FileHandle> {
    const folder = path.dirname(file);
    const root = await fsp.realpath(this.resolvedRoot);
    const expected = path.join(root, path.relative(this.resolvedRoot, folder));
    if ((await fsp.realpath(folder)) !== expected) {
      throw new StoredFileChanged();
    }
    try {
      const handle = await fsp.open(
        file,
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
      if ((await handle.stat()).isFile()) return handle;
      await handle.close();
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ELOOP') throw err;
    }
    throw new StoredFileChanged();
  }

  /** Where a process on this machine writes the file itself. */
  async pathFor(key: string): Promise<string> {
    const file = this.resolvePath(key);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    return file;
  }

  /** Prune empty parent directories up to (never including) the root. */
  private async pruneEmptyParents(startDir: string): Promise<void> {
    let dir = startDir;
    while (dir.startsWith(`${this.resolvedRoot}${path.sep}`)) {
      try {
        await fsp.rmdir(dir);
        dir = path.dirname(dir);
      } catch {
        break;
      }
    }
  }
}

import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { S3Client } from '@aws-sdk/client-s3';
import { AssetType } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import * as http from 'http';
import * as https from 'https';
import * as path from 'path';
import { MaskedConfigCryptoService } from '../masked-config-crypto.service';
import { PrismaService } from '../prisma.service';
import { assertTargetUrl, guardedLookup } from '../utils/network-guard';
import { presignedGetUrl, presignedPutUrl } from '../utils/s3-presign';
import {
  isDirectoryWritable,
  LocalFileBinaryObjectStore,
  S3BinaryObjectStore,
  type BinaryObjectStore,
} from './object-store';

/** What is kept: each has a folder of its own, in a bucket or on this server. */
export type StorageArea = 'uploads' | 'workflows';

/**
 * Everything Classifyre writes into a bucket lies under this folder, and scans
 * of S3 sources skip it (apps/cli/src/sources/object_storage/base.py): private
 * results must not come back as files of the source, for all who see it.
 */
export const STORAGE_FOLDER = 'classifyre/';

const LOCAL_DIRS: Record<StorageArea, { env: string; allInOne: string }> = {
  uploads: {
    env: 'UPLOADED_FILES_DIR',
    allInOne: '/var/lib/classifyre/uploads',
  },
  workflows: {
    env: 'WORKFLOW_RESULTS_DIR',
    allInOne: '/var/lib/classifyre/workflows',
  },
};

/** Where a job puts one file: a signed link, or a path in the all-in-one image. */
export type UploadTarget = { url: string } | { path: string };

/** One area of one place, open for reading and writing. */
export interface OpenStorage {
  store: BinaryObjectStore;
  /** Where a job reads one file: a signed link, or a path on this server. */
  link(key: string, seconds: number): Promise<string>;
  uploadTarget(
    key: string,
    bytes: number,
    seconds: number,
  ): Promise<UploadTarget>;
}

/** An S3 source as it is kept (all_input_sources.json). */
interface S3Config {
  required?: { bucket?: string };
  masked?: {
    aws_access_key_id?: string;
    aws_secret_access_key?: string;
    aws_session_token?: string;
  };
  optional?: {
    connection?: {
      region_name?: string;
      endpoint_url?: string;
      verify_ssl?: boolean;
    };
  };
}

/** A place with what opens it, for when its workspace is about to go. */
export interface StoredPlace {
  id: string;
  bucket: string;
  /** As stored: its keys are encrypted. */
  config: Record<string, unknown>;
}

/** Files cannot be kept there; says why, in words for the person choosing. */
export class StorageProblem extends Error {}

/** `<place>:<path>`; a path alone lies in this server's own folder. */
export const placedKey = (placeId: string | null, file: string): string =>
  placeId ? `${placeId}:${file}` : file;

export function splitKey(key: string): {
  placeId: string | null;
  file: string;
} {
  const at = key.indexOf(':');
  return at < 0
    ? { placeId: null, file: key }
    : { placeId: key.slice(0, at), file: key.slice(at + 1) };
}

export const bucketOf = (config: unknown): string =>
  (config as S3Config | null)?.required?.bucket?.trim() ?? '';

export const endpointOf = (config: unknown): string | null =>
  (config as S3Config | null)?.optional?.connection?.endpoint_url?.trim() ||
  null;

/**
 * Why an S3 source cannot keep files, whatever the bucket, or null. Works on
 * the stored configuration: whether keys are there, not what they are.
 */
export function storageRefusal(value: unknown): string | null {
  const config = (value ?? {}) as S3Config;
  const { masked, optional } = config;
  if (!masked?.aws_access_key_id || !masked.aws_secret_access_key) {
    return 'It has no access keys of its own. Add an access key and a secret key to the source.';
  }
  if (masked.aws_session_token) {
    return 'Its keys are temporary, so files would stop opening when they end.';
  }
  if (optional?.connection?.verify_ssl === false) {
    return 'Its certificate checks are switched off.';
  }
  const endpoint = endpointOf(config);
  if (endpoint) {
    try {
      assertTargetUrl(endpoint, 'private-allowed', 'Its address');
    } catch (error) {
      return (error as Error).message;
    }
  }
  return null;
}

/** What an S3 server answered, in plain words. */
export function storageProblem(error: unknown, bucket: string): string {
  if (error instanceof StorageProblem) return error.message;
  const e = error as {
    name?: string;
    Code?: string;
    code?: string;
    message?: string;
    $metadata?: { httpStatusCode?: number };
  };
  const code = e?.Code ?? e?.name ?? '';
  const status = e?.$metadata?.httpStatusCode;
  if (code === 'NoSuchBucket') {
    return `There is no bucket "${bucket}". Create it first, or check the name.`;
  }
  if (code === 'InvalidAccessKeyId' || code === 'SignatureDoesNotMatch') {
    return 'The storage does not accept the access keys of this source.';
  }
  if (code === 'PermanentRedirect' || status === 301) {
    return `The bucket "${bucket}" is in another region than this source says.`;
  }
  if (status === 403 || code === 'AccessDenied') {
    return `The keys of this source may not do that in the bucket "${bucket}". They need to list, read, write and delete files.`;
  }
  if (e?.code === 'EBLOCKEDTARGET') return e.message ?? 'Blocked address.';
  if (!status) {
    return `The storage cannot be reached: ${e?.code ?? e?.message ?? String(error)}.`;
  }
  return e.message ?? String(error);
}

/**
 * Where Classifyre keeps files (docs/prd/WF-workflows.md §5a): in a bucket of
 * an S3 source somebody chose, or in the all-in-one image in a folder of its
 * own. Who may choose which is `StorageAccessService`'s to say.
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly local = new Map<StorageArea, OpenStorage>();
  /** Connections are kept open; a source with new keys gets a new client. */
  private readonly clients = new Map<string, S3Client>();

  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly crypto?: MaskedConfigCryptoService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.local.clear();
    for (const area of Object.keys(LOCAL_DIRS) as StorageArea[]) {
      const { env, allInOne } = LOCAL_DIRS[area];
      const dir =
        process.env[env]?.trim() ||
        (process.env.CLASSIFYRE_ALLINONE === '1' ? allInOne : '');
      if (!dir) continue;
      const root = path.resolve(dir);
      if (!(await isDirectoryWritable(root))) {
        this.logger.error(
          `The folder ${root} is not writable: nothing can be kept on this server (${area}).`,
        );
        continue;
      }
      const store = new LocalFileBinaryObjectStore(root);
      this.local.set(area, {
        store,
        link: (key) => Promise.resolve(path.join(root, key)),
        uploadTarget: async (key) => ({ path: await store.pathFor(key) }),
      });
    }
  }

  /** Whether files can stay on this server: only in the all-in-one image. */
  hasLocal(area: StorageArea): boolean {
    return this.local.has(area);
  }

  /** Whether there is somewhere to keep files at all, given what was chosen. */
  isChosen(area: StorageArea, placeId: string | null | undefined): boolean {
    return Boolean(placeId) || this.hasLocal(area);
  }

  async open(area: StorageArea, placeId: string | null): Promise<OpenStorage> {
    if (!placeId) {
      const local = this.local.get(area);
      if (local) return local;
      throw new ServiceUnavailableException(
        'Choose an S3 source to keep files in first.',
      );
    }
    const place = await this.prisma!.storagePlace.findUnique({
      where: { id: placeId },
      select: {
        bucket: true,
        source: { select: { type: true, config: true } },
      },
    });
    if (!place) {
      throw new NotFoundException('The storage of these files is gone.');
    }
    if (place.source.type !== AssetType.S3_COMPATIBLE_STORAGE) {
      throw new BadRequestException('Files can only be kept in an S3 source.');
    }
    return this.openConfig(
      area,
      place.source.config as Record<string, unknown>,
      place.bucket,
    );
  }

  /** The storage a key leads to, and the key within it. */
  async at(
    area: StorageArea,
    key: string,
  ): Promise<OpenStorage & { file: string }> {
    const { placeId, file } = splitKey(key);
    return { ...(await this.open(area, placeId)), file };
  }

  openConfig(
    area: StorageArea,
    stored: Record<string, unknown>,
    bucket: string,
  ): OpenStorage {
    const refusal = storageRefusal(stored);
    if (refusal) throw new BadRequestException(refusal);
    const config = (this.crypto?.decryptMaskedConfig(stored) ??
      stored) as S3Config;
    const endpoint = endpointOf(config) ?? undefined;
    const region =
      config.optional?.connection?.region_name?.trim() || 'us-east-1';
    // As boto3 does for these sources: names in front of the host only at AWS.
    const forcePathStyle =
      Boolean(endpoint) && !/\.amazonaws\.com(\.cn)?(:|\/|$)/i.test(endpoint!);
    const credentials = {
      accessKeyId: config.masked!.aws_access_key_id!,
      secretAccessKey: config.masked!.aws_secret_access_key!,
    };
    const client = this.client({
      endpoint,
      region,
      forcePathStyle,
      credentials,
    });
    const prefix = `${STORAGE_FOLDER}${area}/`;
    const signed = (key: string, seconds: number) => ({
      endpoint,
      region,
      bucket,
      key: `${prefix}${key}`,
      forcePathStyle,
      credentials,
      expiresSeconds: seconds,
    });
    return {
      store: new S3BinaryObjectStore(client, bucket, prefix),
      link: (key, seconds) =>
        Promise.resolve(presignedGetUrl(signed(key, seconds))),
      uploadTarget: (key, bytes, seconds) =>
        Promise.resolve({
          url: presignedPutUrl({
            ...signed(key, seconds),
            contentLength: bytes,
          }),
        }),
    };
  }

  private client(settings: {
    endpoint?: string;
    region: string;
    forcePathStyle: boolean;
    credentials: { accessKeyId: string; secretAccessKey: string };
  }): S3Client {
    const id = createHash('sha256')
      .update(JSON.stringify(settings))
      .digest('hex');
    const known = this.clients.get(id);
    if (known) return known;
    const agent = { keepAlive: true, lookup: guardedLookup('private-allowed') };
    const client = new S3Client({
      ...settings,
      // Newer checksums are not understood by every S3-compatible server.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      requestHandler: {
        httpAgent: new http.Agent(agent),
        httpsAgent: new https.Agent(agent),
        connectionTimeout: 10_000,
        socketTimeout: 120_000,
      },
    });
    if (this.clients.size >= 50) {
      const [oldest] = this.clients.keys();
      this.clients.get(oldest)?.destroy();
      this.clients.delete(oldest);
    }
    this.clients.set(id, client);
    return client;
  }

  /**
   * Writes, reads, moves and deletes a small file, as keeping files does.
   * Throws {@link StorageProblem} with the reason when one of it fails.
   */
  async check(storage: OpenStorage, bucket: string): Promise<void> {
    const { store } = storage;
    const folder = `check/${randomUUID()}`;
    const body = Buffer.from('Classifyre checks that it can keep files here.');
    try {
      // Lists the bucket first: SeaweedFS makes a missing one on the first write.
      await store.deletePrefix(folder);
      await store.put(`${folder}/in`, body, 'text/plain');
      const stat = await store.stat(`${folder}/in`);
      if (stat?.bytes !== body.length) {
        throw new StorageProblem('A file that was written is not there.');
      }
      await store.move(`${folder}/in`, `${folder}/out`, stat);
      const back = await store.slice(`${folder}/out`, 0, body.length);
      if (!back.equals(body)) {
        throw new StorageProblem('A file reads differently than written.');
      }
      await store.deletePrefix(folder);
      if (await store.stat(`${folder}/out`)) {
        throw new StorageProblem('Files cannot be deleted there.');
      }
    } catch (error) {
      await store.deletePrefix(folder).catch(() => undefined);
      throw new StorageProblem(storageProblem(error, bucket));
    }
  }

  /** The quick check before a run: throws {@link StorageProblem}. */
  async checkPlace(area: StorageArea, placeId: string | null): Promise<void> {
    if (!placeId) return;
    const place = await this.prisma!.storagePlace.findUnique({
      where: { id: placeId },
      select: { bucket: true },
    });
    await this.check(await this.open(area, placeId), place?.bucket ?? '');
  }

  /**
   * Files of a workspace that goes, in every place it had. Somebody else's
   * storage that does not answer must not keep the workspace alive: what
   * stayed is named instead, for whoever owns the bucket.
   */
  async deleteWorkspaceFiles(
    area: StorageArea,
    folder: string,
    places: readonly StoredPlace[],
  ): Promise<void> {
    for (const place of places) {
      try {
        await this.openConfig(
          area,
          place.config,
          place.bucket,
        ).store.deletePrefix(folder);
      } catch (error) {
        this.logger.warn(
          `Files stayed in bucket "${place.bucket}" under ${STORAGE_FOLDER}${area}/${folder}: ${storageProblem(error, place.bucket)}`,
        );
      }
    }
    await this.local.get(area)?.store.deletePrefix(folder);
  }
}

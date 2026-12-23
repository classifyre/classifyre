import { ServiceUnavailableException } from '@nestjs/common';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Readable } from 'stream';
import {
  resolveUploadedFileBytes,
  SourceFileStorageService,
} from './source-file-storage.service';

const ENV_KEYS = [
  'S3_BUCKET',
  'S3_CONFIGURED',
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_FORCE_PATH_STYLE',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
  'S3_UPLOADS_PREFIX',
  'UPLOADED_FILES_DIR',
  'CLASSIFYRE_ALLINONE',
] as const;

describe(SourceFileStorageService.name, () => {
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
  });

  it('disables uploads with s3_not_configured when neither S3 nor local dir is set', async () => {
    const service = new SourceFileStorageService();
    await service.configureFromEnv();

    expect(service.isEnabled).toBe(false);
    expect(service.status).toEqual({
      enabled: false,
      mode: 'disabled',
      reason: 's3_not_configured',
    });
    expect(() => service.assertWritable()).toThrow(ServiceUnavailableException);
  });

  it('uses local filesystem in all-in-one mode when writable and supports put/get/stream/delete/deletePrefix', async () => {
    const tmpDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'classifyre-uploads-'),
    );
    try {
      process.env.CLASSIFYRE_ALLINONE = '1';
      process.env.UPLOADED_FILES_DIR = tmpDir;

      const service = new SourceFileStorageService();
      await service.configureFromEnv();

      expect(service.isEnabled).toBe(true);
      expect(service.status).toEqual({
        enabled: true,
        mode: 'local',
        reason: null,
      });

      const key1 = service.buildKey('ns_abc', 'src-1', 'file-1');
      const key2 = service.buildKey('ns_abc', 'src-1', 'file-2');
      const keyOther = service.buildKey('ns_other', 'src-2', 'file-3');

      await service.put(key1, Buffer.from('hello world'), 'text/plain');
      await service.put(key2, Buffer.from('second file'), 'text/plain');
      await service.put(keyOther, Buffer.from('untouched'), 'text/plain');

      expect((await service.get(key1))?.toString()).toBe('hello world');

      const streamed = await service.getStream(key1);
      expect(streamed?.contentLength).toBe(11);
      const chunks: Buffer[] = [];
      for await (const chunk of streamed!.stream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      expect(Buffer.concat(chunks).toString()).toBe('hello world');

      await service.delete(key1);
      expect(await service.get(key1)).toBeNull();
      expect((await service.get(key2))?.toString()).toBe('second file');

      await service.deletePrefix('ns_abc/');
      expect(await service.get(key2)).toBeNull();
      expect((await service.get(keyOther))?.toString()).toBe('untouched');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('disables uploads with local_dir_unwritable when the local directory cannot be written', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'classifyre-ro-'));
    const blockingFile = path.join(tmpDir, 'not-a-dir');
    fs.writeFileSync(blockingFile, 'x');
    try {
      process.env.CLASSIFYRE_ALLINONE = '1';
      // Passing a regular file path makes mkdir/write probe fail deterministically
      // even when running as root (chmod 0555 would not block root).
      process.env.UPLOADED_FILES_DIR = path.join(blockingFile, 'uploads');

      const service = new SourceFileStorageService();
      await service.configureFromEnv();

      expect(service.isEnabled).toBe(false);
      expect(service.status).toEqual({
        enabled: false,
        mode: 'disabled',
        reason: 'local_dir_unwritable',
      });
      expect(() => service.assertWritable()).toThrow(
        ServiceUnavailableException,
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('prefers S3 over local dir in all-in-one mode when S3_BUCKET is configured', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'classifyre-s3prio-'));
    try {
      process.env.CLASSIFYRE_ALLINONE = '1';
      process.env.UPLOADED_FILES_DIR = tmpDir;
      process.env.S3_BUCKET = 'test-bucket';
      process.env.S3_ENDPOINT = 'http://127.0.0.1:9';
      process.env.S3_ACCESS_KEY_ID = 'key';
      process.env.S3_SECRET_ACCESS_KEY = 'secret';

      const service = new SourceFileStorageService();
      // Skip slow network retry backoff in unit test.
      jest
        .spyOn(
          service as unknown as { retryWithBackoff: () => Promise<void> },
          'retryWithBackoff',
        )
        .mockResolvedValue(undefined);

      await service.configureFromEnv();

      expect(service.isEnabled).toBe(true);
      expect(service.status).toEqual({
        enabled: true,
        mode: 's3',
        reason: null,
      });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rejects unsafe path segments when building keys and prefixes', () => {
    const service = new SourceFileStorageService();
    expect(service.namespacePrefix('ns_1')).toBe('ns_1/');
    expect(service.sourcePrefix('ns_1', 'src-1')).toBe('ns_1/src-1/');
    expect(() => service.buildKey('../escape', 'src-1', 'file-1')).toThrow();
    expect(() => service.buildKey('ns_1', 'src/1', 'file-1')).toThrow();
    expect(() => service.namespacePrefix('../escape')).toThrow();
    expect(() => service.sourcePrefix('ns_1', '../escape')).toThrow();
  });

  it('resolves uploaded file bytes from object storage or legacy Postgres rows', async () => {
    const storage = {
      get: jest
        .fn()
        .mockResolvedValueOnce(Buffer.from('from-s3'))
        .mockResolvedValueOnce(null),
    };

    const s3Bytes = await resolveUploadedFileBytes(
      { storageKey: 'ns_1/s1/f1', data: null },
      storage,
      'File f1',
    );
    expect(s3Bytes.toString()).toBe('from-s3');
    expect(storage.get).toHaveBeenCalledWith('ns_1/s1/f1');

    await expect(
      resolveUploadedFileBytes(
        { storageKey: 'ns_1/s1/missing', data: null },
        storage,
        'File missing',
      ),
    ).rejects.toThrow(/missing from object storage/);

    await expect(
      resolveUploadedFileBytes(
        { storageKey: 'ns_1/s1/f1', data: null },
        undefined,
        'File f1',
      ),
    ).rejects.toThrow(/unavailable/);

    const legacyBytes = await resolveUploadedFileBytes(
      { storageKey: null, data: new Uint8Array(Buffer.from('legacy')) },
      undefined,
      'Legacy file',
    );
    expect(legacyBytes.toString()).toBe('legacy');

    await expect(
      resolveUploadedFileBytes(
        { storageKey: null, data: null },
        storage,
        'Empty',
      ),
    ).rejects.toThrow(/no stored bytes/);
  });

  it('delegates S3 put/getStream/deletePrefix through the underlying store', async () => {
    const service = new SourceFileStorageService();
    const sent: Array<{ name: string; input: unknown }> = [];
    const fakeStore = {
      put: jest.fn((key: string, data: Buffer) => {
        sent.push({ name: 'put', input: { key, size: data.length } });
        return Promise.resolve();
      }),
      get: jest.fn(() => Promise.resolve(Buffer.from('abc'))),
      getStream: jest.fn(() =>
        Promise.resolve({
          stream: Readable.from([Buffer.from('abc')]),
          contentLength: 3,
        }),
      ),
      delete: jest.fn(() => Promise.resolve(undefined)),
      deletePrefix: jest.fn(() => Promise.resolve(undefined)),
    };
    (service as unknown as { store: typeof fakeStore }).store = fakeStore;
    (service as unknown as { mode: string }).mode = 's3';
    (service as unknown as { disabledReason: null }).disabledReason = null;

    await service.put('ns_1/s1/f1', Buffer.from('abc'), 'text/plain');
    expect(fakeStore.put).toHaveBeenCalledWith(
      'ns_1/s1/f1',
      Buffer.from('abc'),
      'text/plain',
    );
    await service.deletePrefix('ns_1/');
    expect(fakeStore.deletePrefix).toHaveBeenCalledWith('ns_1/');
  });
});

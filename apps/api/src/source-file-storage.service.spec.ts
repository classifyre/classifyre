import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  resolveUploadedFileBytes,
  SourceFileStorageService,
} from './source-file-storage.service';
import { StorageService } from './storage/storage.service';

describe(SourceFileStorageService.name, () => {
  const before = process.env.UPLOADED_FILES_DIR;
  let dir: string;
  let gone: (workspace: Record<string, unknown>) => Promise<void>;

  const configured = async () => {
    const storage = new StorageService();
    await storage.onModuleInit();
    const service = new SourceFileStorageService(storage, {
      register: (_what: string, remove: typeof gone) => (gone = remove),
    } as never);
    service.onModuleInit();
    return service;
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'classifyre-uploads-'));
    process.env.UPLOADED_FILES_DIR = dir;
  });
  afterEach(() => {
    if (before === undefined) delete process.env.UPLOADED_FILES_DIR;
    else process.env.UPLOADED_FILES_DIR = before;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('puts, reads, streams and deletes files, and those of a workspace that goes', async () => {
    const service = await configured();
    const key = (workspace: string, file: string) =>
      service.buildKey(null, workspace, 'src-1', file);
    await service.put(key('ns_a', 'f1'), Buffer.from('hello world'));
    await service.put(key('ns_a', 'f2'), Buffer.from('second'));
    await service.put(key('ns_b', 'f3'), Buffer.from('untouched'));

    const streamed = await service.getStream(key('ns_a', 'f1'));
    expect(streamed?.contentLength).toBe(11);
    const chunks: Buffer[] = [];
    for await (const chunk of streamed!.stream) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).toString()).toBe('hello world');

    await service.delete(key('ns_a', 'f1'));
    expect(await service.get(key('ns_a', 'f1'))).toBeNull();

    await gone({ schemaName: 'ns_a', places: [] });
    expect(await service.get(key('ns_a', 'f2'))).toBeNull();
    expect((await service.get(key('ns_b', 'f3')))?.toString()).toBe(
      'untouched',
    );
  });

  it('takes files only where a place was chosen or there is one here', async () => {
    delete process.env.UPLOADED_FILES_DIR;
    const service = await configured();
    expect(service.canKeep(null)).toBe(false);
    expect(service.canKeep('p1')).toBe(true);
    // A source that never had any must still be deletable.
    await expect(service.delete('ns/s/f')).resolves.toBeUndefined();
  });

  it('names the place in keys, and rejects unsafe parts', async () => {
    const service = await configured();
    expect(service.buildKey('p1', 'ns_1', 's', 'f')).toBe('p1:ns_1/s/f');
    expect(() => service.buildKey(null, '../escape', 's', 'f')).toThrow();
    expect(() => service.buildKey(null, 'ns_1', 'src/1', 'f')).toThrow();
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
});

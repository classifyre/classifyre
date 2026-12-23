import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AssetType, RunnerStatus } from '@prisma/client';
import { Readable } from 'stream';
import { SourceFilesService } from './source-files.service';

function sandboxSource(runnerStatus: RunnerStatus = RunnerStatus.COMPLETED) {
  return { id: 'source-1', type: AssetType.SANDBOX, runnerStatus };
}

function customSource(runnerStatus: RunnerStatus = RunnerStatus.COMPLETED) {
  return { id: 'source-1', type: AssetType.CUSTOM, runnerStatus };
}

function createStorage(overrides: Record<string, unknown> = {}) {
  return {
    isEnabled: true,
    status: { enabled: true, mode: 's3' as const, reason: null },
    assertWritable: jest.fn(),
    buildKey: jest.fn(
      (ws: string, sourceId: string, fileId: string) =>
        `${ws}/${sourceId}/${fileId}`,
    ),
    put: jest.fn().mockResolvedValue(undefined),
    get: jest.fn().mockResolvedValue(Buffer.from('from-s3')),
    getStream: jest.fn().mockResolvedValue({
      stream: Readable.from([Buffer.from('from-s3')]),
      contentLength: 7,
    }),
    delete: jest.fn().mockResolvedValue(undefined),
    deletePrefix: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function createPrisma(overrides: Record<string, unknown> = {}) {
  return {
    source: { findUnique: jest.fn().mockResolvedValue(sandboxSource()) },
    uploadedSourceFile: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest
        .fn()
        .mockImplementation(({ data }) => ({ id: data.id ?? 'file-1', ...data })),
      count: jest.fn().mockResolvedValue(1),
    },
    ...overrides,
  };
}

describe(SourceFilesService.name, () => {
  it('lists only metadata and never selects byte data', async () => {
    const prisma = createPrisma();
    const storage = createStorage();
    const service = new SourceFilesService(prisma as never, storage as never);

    await service.list('source-1');

    const call = prisma.uploadedSourceFile.findMany.mock.calls[0][0];
    expect(call.select.data).toBeUndefined();
    expect(call.select.contentHash).toBe(true);
  });

  it('stores bytes in object storage and keeps only metadata + storageKey in Postgres', async () => {
    const prisma = createPrisma();
    const storage = createStorage();
    const cls = {
      isActive: () => true,
      get: (key: string) => (key === 'schemaName' ? 'ns_workspace1' : undefined),
    };
    const service = new SourceFilesService(
      prisma as never,
      storage as never,
      undefined,
      cls as never,
    );

    await service.create({
      sourceId: 'source-1',
      fileName: '../customer.txt',
      declaredMimeType: 'text/plain',
      data: Buffer.from('hello'),
    });

    const data = prisma.uploadedSourceFile.create.mock.calls[0][0].data;
    expect(data.fileName).toBe('customer.txt');
    expect(data.contentHash).toBe(
      '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
    );
    expect(data.data).toBeNull();
    expect(data.storageKey).toBe(`ns_workspace1/source-1/${data.id}`);
    expect(storage.put).toHaveBeenCalledWith(
      data.storageKey,
      Buffer.from('hello'),
      'text/plain',
    );
  });

  it('refuses uploads with 503 when object storage is not configured', async () => {
    const prisma = createPrisma();
    const storage = createStorage({
      isEnabled: false,
      assertWritable: jest.fn(() => {
        throw new ServiceUnavailableException(
          'File uploads require S3-compatible object storage to be configured.',
        );
      }),
    });
    const service = new SourceFilesService(prisma as never, storage as never);

    await expect(
      service.create({
        sourceId: 'source-1',
        fileName: 'a.txt',
        declaredMimeType: 'text/plain',
        data: Buffer.from('hello'),
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(storage.put).not.toHaveBeenCalled();
    expect(prisma.uploadedSourceFile.create).not.toHaveBeenCalled();
  });

  it('cleans up the uploaded object if the Postgres insert fails', async () => {
    const prisma = createPrisma();
    prisma.uploadedSourceFile.create.mockRejectedValueOnce(new Error('db down'));
    const storage = createStorage();
    const service = new SourceFilesService(prisma as never, storage as never);

    await expect(
      service.create({
        sourceId: 'source-1',
        fileName: 'a.txt',
        declaredMimeType: 'text/plain',
        data: Buffer.from('hello'),
      }),
    ).rejects.toThrow('db down');

    expect(storage.put).toHaveBeenCalledTimes(1);
    const key = storage.put.mock.calls[0][0];
    expect(storage.delete).toHaveBeenCalledWith(key);
  });

  it('reads S3-backed files from object storage and legacy rows from Postgres', async () => {
    const prisma = createPrisma();
    const storage = createStorage();
    const service = new SourceFilesService(prisma as never, storage as never);

    prisma.uploadedSourceFile.findFirst.mockResolvedValueOnce({
      fileName: 's3.csv',
      declaredMimeType: 'text/csv',
      fileSizeBytes: 7,
      storageKey: 'ns_1/source-1/file-s3',
    });
    const s3Result = await service.contentStream('source-1', 'file-s3');
    expect(storage.getStream).toHaveBeenCalledWith('ns_1/source-1/file-s3');
    expect(s3Result.contentLength).toBe(7);

    prisma.uploadedSourceFile.findFirst
      .mockResolvedValueOnce({
        fileName: 'legacy.csv',
        declaredMimeType: 'text/csv',
        fileSizeBytes: 6,
        storageKey: null,
      })
      .mockResolvedValueOnce({
        data: new Uint8Array(Buffer.from('legacy')),
      });
    const legacyResult = await service.contentStream('source-1', 'file-legacy');
    expect(Buffer.isBuffer(legacyResult.body)).toBe(true);
    expect((legacyResult.body as Buffer).toString()).toBe('legacy');
  });

  it('rejects duplicate content within a source', async () => {
    const prisma = createPrisma();
    prisma.uploadedSourceFile.findUnique.mockResolvedValue({ id: 'existing' });
    const storage = createStorage();
    const service = new SourceFilesService(prisma as never, storage as never);

    await expect(
      service.create({
        sourceId: 'source-1',
        fileName: 'copy.txt',
        declaredMimeType: 'text/plain',
        data: Buffer.from('same'),
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('stores oversized files instead of rejecting them', async () => {
    const prisma = createPrisma();
    const storage = createStorage();
    const service = new SourceFilesService(prisma as never, storage as never);

    const created = await service.create({
      sourceId: 'source-1',
      fileName: 'large.bin',
      declaredMimeType: 'application/octet-stream',
      data: Buffer.alloc(60 * 1024 * 1024),
    });

    expect(created.fileName).toBe('large.bin');
    expect(storage.put).toHaveBeenCalledTimes(1);
    expect(prisma.uploadedSourceFile.create).toHaveBeenCalled();
  });

  it('rejects a source type that has no use for uploads', async () => {
    const prisma = createPrisma();
    const storage = createStorage();
    const service = new SourceFilesService(prisma as never, storage as never);
    prisma.source.findUnique.mockResolvedValueOnce({
      ...sandboxSource(),
      type: AssetType.POSTGRESQL,
    });
    await expect(service.list('source-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );

    prisma.source.findUnique.mockResolvedValueOnce(
      sandboxSource(RunnerStatus.RUNNING),
    );
    await expect(
      service.create({
        sourceId: 'source-1',
        fileName: 'busy.txt',
        declaredMimeType: 'text/plain',
        data: Buffer.from('busy'),
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('requires at least one upload before test or run', async () => {
    const prisma = createPrisma();
    prisma.uploadedSourceFile.count.mockResolvedValue(0);
    const storage = createStorage();
    const service = new SourceFilesService(prisma as never, storage as never);

    await expect(service.assertHasFiles('source-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  describe('custom notebook sources', () => {
    function createCustomPrisma() {
      const prisma = createPrisma();
      prisma.source.findUnique.mockResolvedValue(customSource());
      return prisma;
    }

    it('accepts uploads, so a notebook can read them as ctx.files', async () => {
      const prisma = createCustomPrisma();
      const storage = createStorage();
      const service = new SourceFilesService(prisma as never, storage as never);

      await service.create({
        sourceId: 'source-1',
        fileName: 'dump.csv',
        declaredMimeType: 'text/csv',
        data: Buffer.from('a,b\n1,2\n'),
      });

      expect(
        prisma.uploadedSourceFile.create.mock.calls[0][0].data.fileName,
      ).toBe('dump.csv');
      expect(storage.put).toHaveBeenCalledTimes(1);
    });

    it('can run with no files at all', async () => {
      const prisma = createCustomPrisma();
      prisma.uploadedSourceFile.count.mockResolvedValue(0);
      const storage = createStorage();
      const service = new SourceFilesService(prisma as never, storage as never);

      await expect(service.assertHasFiles('source-1')).resolves.toBeUndefined();
    });

    it('lets the last file be deleted and removes its object from storage', async () => {
      const prisma = createCustomPrisma();
      prisma.uploadedSourceFile.count.mockResolvedValue(1);
      const tx = {
        uploadedSourceFile: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'file-1',
            storageKey: 'ns_1/source-1/file-1',
          }),
          count: jest.fn().mockResolvedValue(1),
          delete: jest.fn().mockResolvedValue({}),
        },
        asset: { findMany: jest.fn(), updateMany: jest.fn() },
        finding: { findMany: jest.fn(), update: jest.fn() },
      };
      (prisma as unknown as { $transaction: unknown }).$transaction = jest
        .fn()
        .mockImplementation((callback: (t: unknown) => unknown) =>
          callback(tx),
        );
      const storage = createStorage();
      const service = new SourceFilesService(prisma as never, storage as never);

      await service.delete('source-1', 'file-1');

      expect(tx.uploadedSourceFile.delete).toHaveBeenCalled();
      expect(storage.delete).toHaveBeenCalledWith('ns_1/source-1/file-1');
      expect(tx.asset.findMany).not.toHaveBeenCalled();
    });

    it('still refuses to delete the last file of a sandbox without deleting from storage', async () => {
      const prisma = createPrisma();
      const tx = {
        uploadedSourceFile: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'file-1',
            storageKey: 'ns_1/source-1/file-1',
          }),
          count: jest.fn().mockResolvedValue(1),
          delete: jest.fn(),
        },
        asset: {
          findMany: jest.fn().mockResolvedValue([]),
          updateMany: jest.fn(),
        },
        finding: { findMany: jest.fn(), update: jest.fn() },
      };
      (prisma as unknown as { $transaction: unknown }).$transaction = jest
        .fn()
        .mockImplementation((callback: (t: unknown) => unknown) =>
          callback(tx),
        );
      const storage = createStorage();
      const service = new SourceFilesService(prisma as never, storage as never);

      await expect(service.delete('source-1', 'file-1')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(storage.delete).not.toHaveBeenCalled();
    });
  });
});

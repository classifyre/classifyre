import { MaskedConfigCryptoService } from './masked-config-crypto.service';
import { SourceService } from './source.service';
import { MASKED_CONFIG_ENCRYPTED_PREFIX } from './utils/masked-config.utils';

/** What a purge deleted, without the clause that keeps protected assets. */
const purged = (deleteMany: jest.Mock): unknown =>
  (deleteMany.mock.calls[0][0] as { where: { AND: unknown[] } }).where.AND[0];

describe('SourceService', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    process.env.NODE_ENV = 'test';
    process.env.CLASSIFYRE_MASKED_CONFIG_KEY = Buffer.alloc(32, 11).toString(
      'base64',
    );
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  function createService(prismaOverrides?: Partial<any>) {
    const prisma = {
      source: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      runner: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      uploadedSourceFile: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      workflowRun: { findMany: jest.fn().mockResolvedValue([]) },
      storagePlace: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      governanceRole: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      workflow: { findMany: jest.fn().mockResolvedValue([]) },
      $executeRaw: jest.fn().mockResolvedValue(0),
      $transaction: jest.fn(),
      ...prismaOverrides,
    };
    // The transaction hands the callback the same mock client.
    prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
      fn(prisma),
    );
    const runnerLogStorage = {
      deleteRunnerLogs: jest.fn(),
    };
    const maskedConfigCryptoService = new MaskedConfigCryptoService();
    const correlationJobs = { scheduleFull: jest.fn() };
    const sourceFileStorage = {
      delete: jest.fn().mockResolvedValue(undefined),
    };
    const service = new SourceService(
      prisma as any,
      maskedConfigCryptoService,
      runnerLogStorage as any,
      correlationJobs as any,
      sourceFileStorage as any,
    );
    return {
      service,
      prisma,
      maskedConfigCryptoService,
      runnerLogStorage,
      correlationJobs,
      sourceFileStorage,
    };
  }

  it('persists the CUSTOM notebook sampling cursor on the source', async () => {
    const { service, prisma } = createService();
    prisma.source.update.mockImplementation(({ data }: any) => ({
      id: 'source-1',
      ...data,
    }));

    const cursor = { tables: { 'db_#_users': { pk: [7] } } };
    await service.updateSamplingCursor('source-1', cursor);

    expect(prisma.source.update).toHaveBeenCalledWith({
      where: { id: 'source-1' },
      data: { samplingCursor: cursor },
    });
  });

  it('encrypts masked config when creating a source', async () => {
    const { service, prisma } = createService();
    prisma.source.create.mockImplementation(({ data }: any) => ({
      id: 'source-1',
      ...data,
    }));

    const created = await service.createFromConfig({
      type: 'JIRA',
      name: 'Jira Source',
      config: {
        type: 'JIRA',
        required: {
          base_url: 'https://acme.atlassian.net',
          account_email: 'bot@acme.com',
        },
        masked: { api_token: 'xoxb-plain-token' },
      },
    });

    expect(created.id).toBe('source-1');
    expect(prisma.source.create).toHaveBeenCalledTimes(1);
    const savedConfig = prisma.source.create.mock.calls[0][0].data.config;
    const savedToken = savedConfig.masked.api_token as string;
    expect(savedToken.startsWith(MASKED_CONFIG_ENCRYPTED_PREFIX)).toBe(true);
    expect(savedToken).not.toBe('xoxb-plain-token');
  });

  it('creates a separate source for every create, even with an identical config', async () => {
    const { service, prisma } = createService();
    let next = 0;
    prisma.source.create.mockImplementation(({ data }: any) => ({
      id: `source-${++next}`,
      ...data,
    }));
    // A CUSTOM connector notebook is shared by sources that differ only in the
    // files uploaded to them, so identical config must never mean "same source".
    const customConfig = () => ({
      type: 'CUSTOM',
      required: {
        notebook: {
          cells: [{ id: 'connector', type: 'code', source: 'pass' }],
          revision: 1,
        },
      },
    });

    const first = await service.createFromConfig({
      type: 'CUSTOM',
      name: 'Front Desk',
      config: customConfig(),
    });
    const second = await service.createFromConfig({
      type: 'CUSTOM',
      name: 'Back Office',
      config: customConfig(),
    });

    expect(second.id).not.toBe(first.id);
    expect(first.name).toBe('Front Desk');
    expect(second.name).toBe('Back Office');
    expect(prisma.source.create).toHaveBeenCalledTimes(2);
    expect(prisma.source.findMany).not.toHaveBeenCalled();
  });

  it('preserves encrypted values and encrypts updated plaintext on update', async () => {
    const { service, prisma, maskedConfigCryptoService } = createService();
    const alreadyEncrypted = maskedConfigCryptoService.encryptMaskedConfig({
      type: 'JIRA',
      required: {
        base_url: 'https://acme.atlassian.net',
        account_email: 'bot@acme.com',
      },
      masked: { api_token: 'old-token' },
    });
    const encryptedToken = (alreadyEncrypted.masked as Record<string, unknown>)
      .api_token as string;

    prisma.source.update.mockImplementation(({ data }: any) => ({
      id: 'source-1',
      ...data,
    }));

    await service.updateFromConfig('source-1', {
      config: {
        type: 'JIRA',
        required: {
          base_url: 'https://acme.atlassian.net',
          account_email: 'bot@acme.com',
        },
        masked: {
          api_token: encryptedToken,
          user_token: 'new-plain-token',
        },
      },
    });

    const updatePayload = prisma.source.update.mock.calls[0][0].data.config;
    expect(updatePayload.masked.api_token).toBe(encryptedToken);
    expect(
      String(updatePayload.masked.user_token).startsWith(
        MASKED_CONFIG_ENCRYPTED_PREFIX,
      ),
    ).toBe(true);
  });

  it('does not wipe a secret the update payload omits entirely', async () => {
    // Regression test: secret values are write-only, so a full-config update
    // (the web UI's generic "Edit Source" save, or update_source) can never
    // resupply one it isn't actively changing -- that key is simply absent
    // from the payload. Before mergeMaskedConfig, that meant saving anything
    // about a source -- even something unrelated, like renaming a variable --
    // silently deleted every credential on it.
    const { service, prisma, maskedConfigCryptoService } = createService();
    const stored = maskedConfigCryptoService.encryptMaskedConfig({
      type: 'CUSTOM',
      required: { notebook: { revision: 1, cells: [] } },
      masked: { secrets: { GISA_API_KEY: 'super-secret-value' } },
    });
    prisma.source.findUnique.mockResolvedValue({ config: stored });
    prisma.source.update.mockImplementation(({ data }: any) => ({
      id: 'source-1',
      ...data,
    }));

    // A cell-add/delete-style save: touches the notebook, says nothing about
    // secrets at all.
    await service.updateFromConfig('source-1', {
      config: {
        type: 'CUSTOM',
        required: { notebook: { revision: 2, cells: [{ id: 'new-cell' }] } },
        masked: { secrets: {} },
      },
    });

    const updatePayload = prisma.source.update.mock.calls[0][0].data.config;
    const preservedSecret = maskedConfigCryptoService.decryptMaskedConfig(
      updatePayload,
    ).masked as { secrets: Record<string, string> };
    expect(preservedSecret.secrets.GISA_API_KEY).toBe('super-secret-value');
  });

  it('overwrites a secret the update payload supplies a fresh value for', async () => {
    const { service, prisma, maskedConfigCryptoService } = createService();
    const stored = maskedConfigCryptoService.encryptMaskedConfig({
      type: 'CUSTOM',
      required: { notebook: { revision: 1, cells: [] } },
      masked: { secrets: { GISA_API_KEY: 'old-value' } },
    });
    prisma.source.findUnique.mockResolvedValue({ config: stored });
    prisma.source.update.mockImplementation(({ data }: any) => ({
      id: 'source-1',
      ...data,
    }));

    await service.updateFromConfig('source-1', {
      config: {
        type: 'CUSTOM',
        required: { notebook: { revision: 1, cells: [] } },
        masked: { secrets: { GISA_API_KEY: 'new-value' } },
      },
    });

    const updatePayload = prisma.source.update.mock.calls[0][0].data.config;
    const decrypted = maskedConfigCryptoService.decryptMaskedConfig(
      updatePayload,
    ).masked as { secrets: Record<string, string> };
    expect(decrypted.secrets.GISA_API_KEY).toBe('new-value');
  });

  it('deletes runner log directories when source is deleted', async () => {
    const { service, prisma, runnerLogStorage } = createService();
    prisma.source.findUnique.mockResolvedValue({ id: 'source-1' });
    prisma.runner.findMany.mockResolvedValue([
      { id: 'runner-1' },
      { id: 'runner-2' },
    ]);
    prisma.source.delete.mockResolvedValue({
      id: 'source-1',
      name: 'Deleted source',
      type: 'CONFLUENCE',
      config: {},
      currentRunnerId: null,
      runnerStatus: 'PENDING',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.deleteSource({ id: 'source-1' });

    expect(prisma.runner.findMany).toHaveBeenCalledWith({
      where: { sourceId: 'source-1' },
      select: { id: true },
    });
    expect(runnerLogStorage.deleteRunnerLogs).toHaveBeenCalledWith(
      'source-1',
      'runner-1',
    );
    expect(runnerLogStorage.deleteRunnerLogs).toHaveBeenCalledWith(
      'source-1',
      'runner-2',
    );
  });

  it('removes stored uploaded source files when a source is deleted', async () => {
    const { service, prisma, sourceFileStorage } = createService();
    prisma.source.findUnique.mockResolvedValue({ id: 'source-1' });
    prisma.uploadedSourceFile.findMany.mockImplementation(
      ({ where }: { where: { sourceId?: string } }) =>
        Promise.resolve(
          where.sourceId
            ? [
                { storageKey: 'ns_test/source-1/file-1' },
                { storageKey: 'ns_test/source-1/file-2' },
              ]
            : [],
        ),
    );
    prisma.source.delete.mockResolvedValue({ id: 'source-1' });

    await service.deleteSource({ id: 'source-1' });

    expect(sourceFileStorage.delete).toHaveBeenCalledWith(
      'ns_test/source-1/file-1',
    );
    expect(sourceFileStorage.delete).toHaveBeenCalledWith(
      'ns_test/source-1/file-2',
    );
    expect(prisma.storagePlace.deleteMany).toHaveBeenCalledWith({
      where: { sourceId: 'source-1' },
    });
  });

  it('keeps an S3 source that files are still kept in, and says whose', async () => {
    const storagePlace = { bucket: 'results' };
    const { service, prisma } = createService();
    prisma.source.findUnique.mockResolvedValue({ id: 'source-1' });
    prisma.workflowRun.findMany.mockResolvedValue([
      { workflow: { id: 'w1', name: 'Revenue' }, storagePlace },
    ]);
    prisma.uploadedSourceFile.findMany.mockResolvedValue([
      { source: { id: 's2', name: 'Contracts' }, storagePlace },
    ]);
    await expect(service.deleteSource({ id: 'source-1' })).rejects.toThrow(
      'results of Revenue; uploads of Contracts',
    );
    expect(prisma.source.delete).not.toHaveBeenCalled();
  });

  describe('a source that keeps results', () => {
    const postgres = (over: Record<string, unknown> = {}) => ({
      type: 'POSTGRESQL',
      required: { host: 'db.example.com', port: 5432 },
      masked: { username: 'u', password: 'p' },
      ...over,
    });
    const world = (kept: boolean) => {
      const made = createService();
      made.prisma.source.findUnique.mockResolvedValue({
        id: 'source-1',
        type: 'POSTGRESQL',
        config: made.maskedConfigCryptoService.encryptMaskedConfig(postgres()),
      });
      made.prisma.source.update.mockResolvedValue({ id: 'source-1' });
      if (kept) {
        made.prisma.workflowRun.findMany.mockResolvedValue([
          {
            workflow: { id: 'w1', name: 'Revenue' },
            storagePlace: { container: 'analytics' },
          },
        ]);
      }
      return made;
    };

    it.each([
      ['host', { config: postgres({ required: { host: 'other' } }) }],
      [
        'port',
        {
          config: postgres({
            required: { host: 'db.example.com', port: 6432 },
          }),
        },
      ],
      ['type', { type: 'MYSQL' }],
    ])('is not pointed elsewhere by its %s', async (_what, change) => {
      const { service, prisma } = world(true);
      await expect(
        service.updateFromConfig('source-1', change),
      ).rejects.toThrow('This source keeps results of Revenue');
      expect(prisma.source.update).not.toHaveBeenCalled();
    });

    it('takes a new password, another scope and the same host written out', async () => {
      const { service, prisma } = world(true);
      await service.updateFromConfig('source-1', {
        config: postgres({
          required: { host: 'DB.example.com' },
          masked: { password: 'new' },
          optional: { scope: { database: 'other' } },
        }),
      });
      expect(prisma.source.update).toHaveBeenCalledTimes(1);
    });

    it('is free to change while nothing is kept in it', async () => {
      const { service, prisma } = world(false);
      await service.updateFromConfig('source-1', {
        config: postgres({ required: { host: 'other' } }),
      });
      expect(prisma.source.update).toHaveBeenCalledTimes(1);
    });
  });

  it('removes the edges that named the source assets with the source', async () => {
    const { service, prisma } = createService();
    prisma.source.findUnique.mockResolvedValue({ id: 'source-1' });
    prisma.source.delete.mockResolvedValue({ id: 'source-1' });

    await service.deleteSource({ id: 'source-1' });

    // Both endpoint sides, then what its notebooks linked elsewhere, inside
    // the transaction that deletes the source.
    const statements = prisma.$executeRaw.mock.calls.map((call: any[]) =>
      (call[0] as string[]).join('?').replace(/\s+/g, ' '),
    );
    expect(statements).toHaveLength(3);
    expect(statements[0]).toContain(
      "e.from_type = 'asset' AND e.from_id = a.id",
    );
    expect(statements[1]).toContain("e.to_type = 'asset' AND e.to_id = a.id");
    expect(statements[2]).toContain('asserted_by_source_id = ?');
    expect(prisma.$executeRaw.mock.calls[0][1]).toBe('source-1');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('does not delete source when runner log cleanup fails', async () => {
    const { service, prisma, runnerLogStorage } = createService();
    prisma.source.findUnique.mockResolvedValue({ id: 'source-1' });
    prisma.runner.findMany.mockResolvedValue([{ id: 'runner-1' }]);
    runnerLogStorage.deleteRunnerLogs.mockRejectedValue(
      new Error('disk error'),
    );

    await expect(service.deleteSource({ id: 'source-1' })).rejects.toThrow(
      'disk error',
    );

    expect(prisma.source.delete).not.toHaveBeenCalled();
  });

  // Governed assets (GOV §4: an owner on them or their source) are never
  // hard-deleted; their owners are removed first, deliberately.
  describe('governed sources', () => {
    const owners = (rows: Array<{ scopeType: string; scopeId: string }>) =>
      jest.fn().mockResolvedValue(rows);

    it('refuses to delete a source that has an owner', async () => {
      const { service, prisma } = createService({
        governanceRole: {
          findMany: owners([{ scopeType: 'SOURCE', scopeId: 'source-1' }]),
          count: jest.fn().mockResolvedValue(1),
        },
        asset: { count: jest.fn().mockResolvedValue(0) },
      });
      prisma.source.findUnique.mockResolvedValue({ id: 'source-1' });

      await expect(service.deleteSource({ id: 'source-1' })).rejects.toThrow(
        'This source has an owner',
      );
      expect(prisma.source.delete).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses to delete a Spark source workflows run on, and names them', async () => {
      const { service } = createService({
        workflow: {
          findMany: jest
            .fn()
            .mockResolvedValue([{ name: 'Revenue' }, { name: 'Totals' }]),
        },
      });
      await expect(service.assertSourceDeletable('source-1')).rejects.toThrow(
        'Workflows run on this source: Revenue, Totals.',
      );
    });

    it('refuses to delete a source with owned assets', async () => {
      const assetCount = jest.fn().mockResolvedValue(2);
      const { service, prisma } = createService({
        governanceRole: {
          findMany: owners([{ scopeType: 'ASSET', scopeId: 'asset-1' }]),
          count: jest.fn().mockResolvedValue(0),
        },
        asset: { count: assetCount },
      });

      await expect(service.assertSourceDeletable('source-1')).rejects.toThrow(
        '2 asset(s) of this source have an owner',
      );
      expect(assetCount).toHaveBeenCalledWith({
        where: {
          AND: [
            { sourceId: 'source-1' },
            {
              OR: [{ id: { in: ['asset-1'] } }, { sourceId: { in: [] } }],
            },
          ],
        },
      });
      expect(prisma.source.delete).not.toHaveBeenCalled();
    });

    it('deletes a source when nothing in the workspace is owned', async () => {
      const { service, prisma } = createService();
      prisma.source.findUnique.mockResolvedValue({ id: 'source-1' });
      prisma.source.delete.mockResolvedValue({ id: 'source-1' });

      await service.deleteSource({ id: 'source-1' });

      expect(prisma.governanceRole.count).not.toHaveBeenCalled();
      expect(prisma.source.delete).toHaveBeenCalled();
    });
  });

  describe('searchSources', () => {
    it('reports a queued run as PENDING even though the source is claimed as RUNNING', async () => {
      const runner = {
        id: 'runner-1',
        status: 'PENDING',
        startedAt: null,
        completedAt: null,
        durationMs: null,
        assetsCreated: 0,
        assetsUpdated: 0,
        assetsUnchanged: 0,
        assetsDeleted: 0,
        totalFindings: 0,
        errorMessage: null,
        triggeredAt: new Date(),
      };
      const { service } = createService({
        source: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'src-1',
              name: 'Queued source',
              description: null,
              type: 'CONFLUENCE',
              runnerStatus: 'RUNNING',
              runners: [runner],
              createdAt: new Date(),
              updatedAt: new Date(),
              scheduleEnabled: false,
              scheduleCron: null,
              scheduleTimezone: null,
            },
          ]),
          count: jest.fn().mockResolvedValue(1),
          groupBy: jest
            .fn()
            .mockResolvedValue([
              { runnerStatus: 'RUNNING', _count: { id: 1 } },
            ]),
        },
      });

      const response = await service.searchSources({});

      expect(response.items[0].runnerStatus).toBe('PENDING');
      expect(response.items[0].latestRunner?.status).toBe('PENDING');
    });
  });

  describe('searchSources totals', () => {
    it('counts only connected sources, and only claimed ones as running', async () => {
      const groupBy = jest.fn().mockResolvedValue([
        { runnerStatus: 'PENDING', _count: { id: 2 } },
        { runnerStatus: 'RUNNING', _count: { id: 1 } },
        { runnerStatus: 'COMPLETED', _count: { id: 3 } },
      ]);
      const { service } = createService({
        source: {
          findMany: jest.fn().mockResolvedValue([]),
          count: jest.fn().mockResolvedValue(0),
          groupBy,
        },
      });

      const response = await service.searchSources({});

      expect(groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            type: { notIn: ['DATA_PRODUCT', 'WORKFLOW', 'SPARK_CONNECT'] },
          },
        }),
      );
      expect(response.totals).toMatchObject({
        total: 6,
        healthy: 3,
        errors: 0,
        running: 1,
      });
    });
  });

  describe('searchSources with a source that runs code', () => {
    it('lists it with its address, and counts what can be scanned apart', async () => {
      const count = jest.fn().mockResolvedValue(0);
      const { service } = createService({
        source: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'src-2',
              name: 'Analytics',
              type: 'SPARK_CONNECT',
              runners: [],
              config: {
                required: {
                  address: 'spark.example.test:443',
                  spark_version: '4.0',
                },
                masked: { token: 'enc:1' },
              },
            },
          ]),
          count,
          groupBy: jest.fn().mockResolvedValue([]),
        },
      });

      const response = await service.searchSources({
        filters: { scanned: true },
      });

      expect(response.items[0].engineConnection).toEqual({
        address: 'spark.example.test:443',
        version: '4.0',
      });
      expect(JSON.stringify(response)).not.toContain('enc:1');
      const scanned = {
        type: { notIn: ['DATA_PRODUCT', 'WORKFLOW', 'SPARK_CONNECT'] },
      };
      expect(count.mock.calls.map(([args]) => args.where)).toEqual([
        { type: { notIn: ['DATA_PRODUCT', 'WORKFLOW'] }, AND: [scanned] },
        {
          AND: [
            { type: { notIn: ['DATA_PRODUCT', 'WORKFLOW'] }, AND: [scanned] },
            scanned,
          ],
        },
      ]);
    });
  });

  describe('purgeFindings', () => {
    it('deletes every finding of the source and schedules a correlation recompute', async () => {
      const deleteMany = jest.fn().mockResolvedValue({ count: 42 });
      const { service, correlationJobs } = createService({
        source: { findUnique: jest.fn().mockResolvedValue({ id: 'src-1' }) },
        finding: { deleteMany },
      });

      const result = await service.purgeFindings('src-1');

      expect(result).toEqual({ purgedFindings: 42 });
      expect(deleteMany).toHaveBeenCalledWith({
        where: { sourceId: 'src-1' },
      });
      expect(correlationJobs.scheduleFull).toHaveBeenCalledWith(
        'source findings purged',
      );
    });

    it('404s for an unknown source without deleting anything', async () => {
      const deleteMany = jest.fn();
      const { service } = createService({
        source: { findUnique: jest.fn().mockResolvedValue(null) },
        finding: { deleteMany },
      });

      await expect(service.purgeFindings('missing')).rejects.toThrow(
        'Source with ID missing not found',
      );
      expect(deleteMany).not.toHaveBeenCalled();
    });

    it('returns the purge result after best-effort scheduling', async () => {
      const deleteMany = jest.fn().mockResolvedValue({ count: 3 });
      const { service } = createService({
        source: { findUnique: jest.fn().mockResolvedValue({ id: 'src-1' }) },
        finding: { deleteMany },
      });

      await expect(service.purgeFindings('src-1')).resolves.toEqual({
        purgedFindings: 3,
      });
    });
  });

  // A connector that narrows its scope leaves orphans no scan can ever clear:
  // retirement requires a run that covered the WHOLE scope and found the asset
  // gone, and a rotating-sample connector never has one. When financial-year
  // records moved out of one source into another, 372 of them stayed behind,
  // got re-paired by the correlation engine (correctly — they really were
  // duplicates now), and the only remedy was all-or-nothing: destroying 1,352
  // good document assets to retire 372 stale ones.
  describe('purgeAssets predicate', () => {
    const arrange = (count = 7, type = 'LOCAL_FOLDER') => {
      const deleteMany = jest.fn().mockResolvedValue({ count });
      const sourceUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
      // First the protected assets among the matches (none), then the rest.
      const assetCount = jest
        .fn()
        .mockResolvedValueOnce(0)
        .mockResolvedValue(count);
      // The purge collects the ids it is about to destroy so it can clear the
      // edges naming them: `edges` has no foreign key to `assets`, so an
      // orphan survives the delete and permanently fails the review rebuild.
      const assetFindMany = jest.fn().mockResolvedValue(
        Array.from({ length: Math.min(count, 3) }, (_, i) => ({
          id: `doomed-${i}`,
        })),
      );
      const edgeDeleteMany = jest.fn().mockResolvedValue({ count: 0 });
      const built = createService({
        source: {
          findUnique: jest.fn().mockResolvedValue({ id: 'src-1', type }),
          updateMany: sourceUpdateMany,
        },
        asset: { deleteMany, count: assetCount, findMany: assetFindMany },
        edge: { deleteMany: edgeDeleteMany },
      });
      return {
        ...built,
        sourceUpdateMany,
        deleteMany,
        assetCount,
        assetFindMany,
        edgeDeleteMany,
      };
    };

    it('deletes everything when no predicate is given', async () => {
      const { service, deleteMany } = arrange(1352);

      const result = await service.purgeAssets('src-1');

      expect(purged(deleteMany)).toEqual({ sourceId: 'src-1' });
      expect(result).toMatchObject({
        purgedAssets: 1352,
        dryRun: false,
        predicate: {},
      });
    });

    it('retires only the assets an external-id prefix names', async () => {
      const { service, deleteMany } = arrange(372);

      const result = await service.purgeAssets('src-1', {
        externalIdPrefix: 'fin-',
      });

      expect(purged(deleteMany)).toEqual({
        sourceId: 'src-1',
        metadata: { path: ['external_id'], string_starts_with: 'fin-' },
      });
      expect(result.purgedAssets).toBe(372);
      expect(result.predicate).toEqual({ externalIdPrefix: 'fin-' });
    });

    it('counts without deleting for a dry run', async () => {
      const { service, deleteMany, assetCount } = arrange(372);

      const result = await service.purgeAssets('src-1', {
        externalIdPrefix: 'fin-',
        dryRun: true,
      });

      expect(assetCount).toHaveBeenCalled();
      expect(deleteMany).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        purgedAssets: 0,
        matchedAssets: 372,
        dryRun: true,
      });
    });

    it('ANDs kind, name, urn and staleness together', async () => {
      const { service, deleteMany } = arrange(3);

      await service.purgeAssets('src-1', {
        assetKind: 'record',
        namePrefix: 'Jahresabschluss',
        urnPrefix: 'document://at/firmenbuch/',
        notScannedSince: '2026-08-01T00:00:00Z',
      });

      expect(purged(deleteMany)).toEqual({
        sourceId: 'src-1',
        assetType: 'record',
        name: { startsWith: 'Jahresabschluss' },
        urn: { startsWith: 'document://at/firmenbuch/' },
        // Uses lastDiscoveredAt first so active SKIPPED assets (discovered
        // today, lastScannedAt=null) and still-listed older-scanned assets are
        // kept; falls back to lastScannedAt only when lastDiscoveredAt is null.
        OR: [
          { lastDiscoveredAt: { lt: new Date('2026-08-01T00:00:00Z') } },
          {
            lastDiscoveredAt: null,
            lastScannedAt: { lt: new Date('2026-08-01T00:00:00Z') },
          },
          { lastDiscoveredAt: null, lastScannedAt: null },
        ],
      });
    });

    it('keeps governed assets and says how many', async () => {
      const deleteMany = jest.fn().mockResolvedValue({ count: 5 });
      const assetCount = jest.fn().mockResolvedValue(2);
      const { service } = createService({
        source: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ id: 'src-1', type: 'LOCAL_FOLDER' }),
          updateMany: jest.fn(),
        },
        asset: {
          deleteMany,
          count: assetCount,
          findMany: jest.fn().mockResolvedValue([]),
        },
        edge: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
        governanceRole: {
          findMany: jest
            .fn()
            .mockResolvedValue([{ scopeType: 'ASSET', scopeId: 'owned-1' }]),
        },
      });

      const result = await service.purgeAssets('src-1');

      const governed = {
        OR: [{ id: { in: ['owned-1'] } }, { sourceId: { in: [] } }],
      };
      // Governed, tagged by a person, or carrying a protection a purge would drop.
      const kept = {
        OR: [
          { rowPolicy: { isNot: null } },
          { tagAssignments: { some: { origin: 'PERSON' } } },
          { tagAssignmentsFrom: { some: { origin: 'PERSON' } } },
          { tagAssignmentsTo: { some: { origin: 'PERSON' } } },
          {
            columnAnnotations: {
              some: {
                OR: [
                  { access: { not: null } },
                  { maskKind: { not: null } },
                  { classification: { not: null } },
                ],
              },
            },
          },
          governed,
          governed,
        ],
      };
      expect(assetCount).toHaveBeenCalledWith({
        where: { AND: [{ sourceId: 'src-1' }, kept] },
      });
      expect(deleteMany).toHaveBeenCalledWith({
        where: { AND: [{ sourceId: 'src-1' }, { NOT: kept }] },
      });
      expect(result).toMatchObject({
        purgedAssets: 5,
        matchedAssets: 7,
        keptGoverned: 2,
      });
    });

    it('counts governed assets apart in a dry run', async () => {
      const assetCount = jest
        .fn()
        .mockResolvedValueOnce(4) // governed among the matches
        .mockResolvedValueOnce(10); // purgeable
      const deleteMany = jest.fn();
      const { service } = createService({
        source: {
          findUnique: jest.fn().mockResolvedValue({ id: 'src-1', type: 'S3' }),
        },
        asset: { deleteMany, count: assetCount, findMany: jest.fn() },
        governanceRole: {
          findMany: jest
            .fn()
            .mockResolvedValue([{ scopeType: 'SOURCE', scopeId: 'src-1' }]),
        },
      });

      const result = await service.purgeAssets('src-1', { dryRun: true });

      expect(deleteMany).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        purgedAssets: 0,
        matchedAssets: 14,
        keptGoverned: 4,
        dryRun: true,
      });
    });

    it('rejects an unparseable timestamp rather than deleting everything', async () => {
      const { service, deleteMany } = arrange();

      await expect(
        service.purgeAssets('src-1', { notScannedSince: 'last tuesday' }),
      ).rejects.toThrow('ISO-8601');
      expect(deleteMany).not.toHaveBeenCalled();
    });

    it('ignores blank predicate fields instead of matching on empty strings', async () => {
      const { service, deleteMany } = arrange();

      const result = await service.purgeAssets('src-1', {
        externalIdPrefix: '   ',
        assetKind: '',
      });

      expect(purged(deleteMany)).toEqual({ sourceId: 'src-1' });
      expect(result.predicate).toEqual({});
    });

    it('404s for an unknown source without deleting anything', async () => {
      const deleteMany = jest.fn();
      const { service } = createService({
        source: { findUnique: jest.fn().mockResolvedValue(null) },
        asset: { deleteMany, count: jest.fn(), findMany: jest.fn() },
        edge: { deleteMany: jest.fn() },
      });

      await expect(service.purgeAssets('missing')).rejects.toThrow(
        'Source with ID missing not found',
      );
      expect(deleteMany).not.toHaveBeenCalled();
    });

    it.each(['CONFLUENCE', 'CUSTOM'] as const)(
      'leaves samplingCursor untouched when purging a %s source',
      async (type) => {
        const { service, sourceUpdateMany } = arrange(3, type);

        await service.purgeAssets('src-1');

        expect(sourceUpdateMany).not.toHaveBeenCalled();
      },
    );

    it('clears the edges that named the purged assets', async () => {
      const { service, edgeDeleteMany } = arrange(3);

      await service.purgeAssets('src-1');

      expect(edgeDeleteMany).toHaveBeenCalledWith({
        where: {
          OR: [
            {
              fromType: 'asset',
              fromId: { in: ['doomed-0', 'doomed-1', 'doomed-2'] },
            },
            {
              toType: 'asset',
              toId: { in: ['doomed-0', 'doomed-1', 'doomed-2'] },
            },
          ],
        },
      });
    });
  });
});

import { CliRunnerService } from './cli-runner.service';
import { MaskedConfigCryptoService } from '../masked-config-crypto.service';
import * as fs from 'fs/promises';
import { randomBytes } from 'crypto';
import { gunzipSync } from 'zlib';
import { MAX_ENV_VALUE_BYTES, encodeSamplingCursor } from './sampling-cursor';
import {
  AssetType,
  RunnerAssetStatus,
  RunnerExecutionMode,
  RunnerStatus,
} from '@prisma/client';
import { computeScopeFingerprint } from '../utils/scope-fingerprint';

jest.mock('@kubernetes/client-node', () => ({
  KubeConfig: class {
    loadFromFile() {}
    loadFromCluster() {}
    makeApiClient() {
      return {};
    }
  },
  BatchV1Api: class {},
  CoreV1Api: class {},
}));

describe('CliRunnerService', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    process.env.NODE_ENV = 'test';
    process.env.CLASSIFYRE_INTERNAL_API_URL = 'http://api.internal:8000/prefix';
    process.env.CLASSIFYRE_MASKED_CONFIG_KEY = Buffer.alloc(32, 19).toString(
      'base64',
    );
    // These tests are about what a run carries, not about rationing, so take
    // the machine-wide scan budget out of the picture (0 means unlimited).
    process.env.MAX_CONCURRENT_RUNNERS = '0';
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  function createService(options?: {
    prismaSource?: any;
    kubernetesCliJobService?: any;
    customDetectorsService?: Record<string, unknown>;
    pgBossService?: any;
  }) {
    const prisma = {
      source: {
        findUnique: jest.fn().mockResolvedValue(options?.prismaSource ?? null),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      customDetectorFeedback: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      instanceSettings: {
        findUnique: jest.fn().mockResolvedValue({}),
      },
      runner: {
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn(),
      },
      asset: {
        count: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      customDetector: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      finding: {
        count: jest.fn(),
      },
      runnerAsset: {
        count: jest.fn().mockResolvedValue(0),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
        groupBy: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        // No recorded detector outcomes by default, so runs stay COMPLETED
        // unless a test opts into a detector failure.
        findMany: jest.fn().mockResolvedValue([]),
      },
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation((arg: any) =>
      Array.isArray(arg) ? Promise.all(arg) : arg(prisma),
    );
    const notificationsService = {
      notify: jest.fn(),
    };
    const customDetectorsService = {
      buildRuntimeCustomDetectors: jest.fn().mockResolvedValue([]),
      buildRuntimeCustomDetectorsByKeys: jest.fn().mockResolvedValue([]),
      buildRuntimeTagDetectors: jest.fn().mockResolvedValue([]),
      switchedOffTags: jest.fn().mockResolvedValue([]),
      ...(options?.customDetectorsService ?? {}),
    };
    const runnerLogStorage = {
      initializeRunner: jest.fn().mockResolvedValue(undefined),
      appendChunk: jest.fn(),
      finalizeRunner: jest.fn().mockResolvedValue(undefined),
      // Output that reaches the API after the CLI reported its own completion.
      flushLateChunks: jest.fn().mockResolvedValue(0),
      lateEntries: jest.fn().mockReturnValue([]),
      deleteRunnerLogs: jest.fn().mockResolvedValue(undefined),
      listLogs: jest.fn().mockResolvedValue({
        runnerId: 'runner-1',
        entries: [],
        nextCursor: null,
        cursor: '0',
        hasMore: false,
        take: 200,
      }),
    };
    const maskedConfigCryptoService = new MaskedConfigCryptoService();
    const cls = {
      get: jest.fn((key: string) =>
        key === 'namespaceId' ? 'namespace-id' : undefined,
      ),
    };
    const service = new CliRunnerService(
      prisma as any,
      notificationsService as any,
      maskedConfigCryptoService,
      customDetectorsService as any,
      runnerLogStorage as any,
      options?.kubernetesCliJobService,
      undefined,
      options?.pgBossService,
      cls as any,
    );

    return {
      service,
      prisma,
      maskedConfigCryptoService,
      runnerLogStorage,
      customDetectorsService,
      notificationsService,
    };
  }

  it('decrypts masked config before writing local CLI recipe', async () => {
    const { maskedConfigCryptoService } = createService();
    const plainConfig = {
      type: 'JIRA',
      required: {
        base_url: 'https://acme.atlassian.net',
        account_email: 'bot@acme.com',
      },
      masked: { api_token: 'plain-bot-token' },
    };
    const encryptedConfig =
      maskedConfigCryptoService.encryptMaskedConfig(plainConfig);
    const source = {
      id: 'source-1',
      config: encryptedConfig,
    };
    const { service, prisma } = createService({ prismaSource: source });

    jest
      .spyOn(service as any, 'isKubernetesExecutionEnabled')
      .mockReturnValue(false);
    const createTempRecipeFileSpy = jest
      .spyOn(service as any, 'createTempRecipeFile')
      .mockResolvedValue('/tmp/recipe-spec.json');
    jest.spyOn(service as any, 'buildCliTestCommand').mockReturnValue('echo');
    jest.spyOn(service as any, 'executeCli').mockResolvedValue({
      stdout: '',
      stderr: '',
      exitCode: 0,
    });

    await service.testConnection('source-1');

    expect(prisma.source.findUnique).toHaveBeenCalledWith({
      where: { id: 'source-1' },
    });
    expect(createTempRecipeFileSpy).toHaveBeenCalledWith(plainConfig);
  });

  describe('registerDiscoveredAssets scan cache', () => {
    const runnerId = 'runner-cache';
    const sourceId = 'source-cache';
    const scopeFingerprint = 'scope-current';

    it('returns the checksum atomically bound to the completed state', async () => {
      const { service, prisma } = createService();
      prisma.runner.findUnique.mockResolvedValue({
        id: runnerId,
        sourceId,
        scopeFingerprint,
      });
      prisma.asset.findMany.mockResolvedValue([
        {
          hash: 'asset-1',
          // These mutable columns were advanced by a later discovery pass that
          // failed. They must not be presented as completed cache evidence.
          checksum: 'checksum-from-failed-run',
          contentHash: 'content-from-column',
          scopeFingerprint,
          scanCache: {
            complete: true,
            completed_checksum: 'checksum-from-successful-run',
            scope_fingerprint: scopeFingerprint,
            content_hash: 'content-from-successful-run',
            detectors: { PII: 'fingerprint-1' },
          },
        },
      ]);

      const result = await service.registerDiscoveredAssets(
        runnerId,
        ['asset-1'],
        true,
      );

      expect(result.cache).toEqual([
        expect.objectContaining({
          hash: 'asset-1',
          checksum: 'checksum-from-successful-run',
          contentHash: 'content-from-successful-run',
          scopeFingerprint,
        }),
      ]);
    });

    it('withholds incomplete and differently scoped states', async () => {
      const { service, prisma } = createService();
      prisma.runner.findUnique.mockResolvedValue({
        id: runnerId,
        sourceId,
        scopeFingerprint,
      });
      prisma.asset.findMany.mockResolvedValue([
        {
          hash: 'incomplete',
          scanCache: {
            complete: false,
            completed_checksum: 'checksum-1',
            scope_fingerprint: scopeFingerprint,
          },
        },
        {
          hash: 'old-scope',
          scanCache: {
            complete: true,
            completed_checksum: 'checksum-2',
            scope_fingerprint: 'scope-old',
          },
        },
      ]);

      const result = await service.registerDiscoveredAssets(
        runnerId,
        ['incomplete', 'old-scope'],
        true,
      );

      expect(result.cache).toEqual([]);
    });
  });

  describe('registerDiscoveredAssets column checksums', () => {
    const runnerId = 'runner-cursor';
    const sourceId = 'source-cursor';

    const withRunner = () => {
      const created = createService();
      created.prisma.runner.findUnique.mockResolvedValue({
        id: runnerId,
        sourceId,
        scopeFingerprint: 'scope-current',
      });
      return created;
    };

    it('returns stored checksums for assets that already have persisted columns when includeColumnChecksums is true', async () => {
      const { service, prisma } = withRunner();
      const queryRaw = jest
        .fn()
        .mockResolvedValue([{ hash: 'h-with-cols', checksum: 'ck-1' }]);
      (prisma as unknown as { $queryRaw: jest.Mock }).$queryRaw = queryRaw;

      const result = await service.registerDiscoveredAssets(
        runnerId,
        ['h-with-cols', 'h-missing-cols'],
        false,
        true,
      );

      expect(result.columnChecksums).toEqual({ 'h-with-cols': 'ck-1' });
      expect(queryRaw).toHaveBeenCalledTimes(1);
    });
  });

  it('decrypts masked config before submitting kubernetes test job', async () => {
    const { maskedConfigCryptoService } = createService();
    const plainConfig = {
      type: 'POSTGRESQL',
      required: { host: 'db.local', port: 5432 },
      masked: { username: 'postgres', password: 'plain-db-password' },
    };
    const encryptedConfig =
      maskedConfigCryptoService.encryptMaskedConfig(plainConfig);
    const source = {
      id: 'source-2',
      config: encryptedConfig,
    };
    const kubernetesCliJobService = {
      isEnabled: jest.fn().mockReturnValue(true),
      runTestJob: jest.fn().mockResolvedValue({
        exitCode: 0,
        output: JSON.stringify({
          status: 'SUCCESS',
          message: 'Connection test completed.',
        }),
      }),
    };
    const { service } = createService({
      prismaSource: source,
      kubernetesCliJobService,
    });

    jest
      .spyOn(service as any, 'isKubernetesExecutionEnabled')
      .mockReturnValue(true);

    await service.testConnection('source-2');

    expect(kubernetesCliJobService.runTestJob).toHaveBeenCalledWith(
      'source-2',
      plainConfig,
      'http://api.internal:8000/prefix/namespace-id',
      expect.objectContaining({
        trackingKey: 'test:source-2',
        onLogChunk: expect.any(Function),
        onStatusUpdate: expect.any(Function),
      }),
    );
  });

  it('writes temporary recipe files with owner-only permissions', async () => {
    const { service } = createService();
    const recipe = {
      type: 'POSTGRESQL',
      required: { host: 'localhost', port: 5432 },
      masked: { username: 'postgres', password: 'secret' },
    };

    const filepath = await (service as any).createTempRecipeFile(recipe);
    try {
      const [content, stat] = await Promise.all([
        fs.readFile(filepath, 'utf8'),
        fs.stat(filepath),
      ]);

      expect(JSON.parse(content)).toEqual(recipe);
      expect(stat.mode & 0o777).toBe(0o600);
    } finally {
      await fs.unlink(filepath).catch(() => undefined);
    }
  });

  it('builds extract CLI command with REST output flags', () => {
    const { service } = createService();
    const command = (service as any).buildCliCommand(
      '/tmp/cli',
      '/tmp/cli/.venv',
      '/tmp/recipe.json',
      'source-1',
      'runner-1',
      'http://localhost:8000',
      false,
    );

    expect(command).toContain('CLASSIFYRE_SOURCE_HAS_SUCCESSFUL_RUN=0');
    expect(command).toContain('--output-type rest');
    expect(command).toContain('--output-rest-url');
    expect(command).toContain('--source-id');
    expect(command).toContain('--runner-id');
    expect(command).toContain('--managed-runner');
    // No cursor passed → env var is absent.
    expect(command).not.toContain('CLASSIFYRE_SAMPLING_CURSOR');
  });

  it('injects the CUSTOM sampling cursor env var when provided', () => {
    const { service } = createService();
    const cursorB64 = Buffer.from(
      JSON.stringify({ tables: { 'db_#_users': { pk: [42] } } }),
      'utf8',
    ).toString('base64');
    const command = (service as any).buildCliCommand(
      '/tmp/cli',
      '/tmp/cli/.venv',
      '/tmp/recipe.json',
      'source-1',
      'runner-1',
      'http://localhost:8000',
      false,
      cursorB64,
    );

    // The value is shell-escaped, so assert the env name and the (quote-free)
    // base64 payload appear, rather than an exact unquoted match.
    expect(command).toContain('CLASSIFYRE_SAMPLING_CURSOR=');
    expect(command).toContain(cursorB64);
  });

  describe('the sampling cursor against the source settings', () => {
    const config = {
      type: 'CUSTOM',
      required: { notebook: { cells: [] } },
      sampling: { strategy: 'ALL' },
      detectors: [
        { type: 'CUSTOM', enabled: true, custom_detector_key: 'contracts' },
      ],
    };
    const cursor = { objects: { v: 2 } };
    const detectorRow = (definition: unknown) => ({
      key: 'contracts',
      isActive: true,
      pipelineSchema: definition,
      lastTrainedAt: null,
      files: [],
    });
    const resolve = (service: unknown, source: Record<string, unknown>) =>
      (service as any).resolveSamplingState(source);

    it('returns no sampling cursor state for built-in sources', async () => {
      const { service, prisma } = createService();
      const state = await resolve(service, {
        id: 'source-1',
        type: 'LOCAL_FOLDER',
        config: {
          type: 'LOCAL_FOLDER',
          required: { path: '/data' },
          sampling: { strategy: 'LATEST' },
        },
        samplingCursor: cursor,
        samplingCursorFingerprint: 'anything',
      });

      expect(state).toEqual({ samplingCursor: null, samplingReset: false });
      expect(prisma.source.update).not.toHaveBeenCalled();
    });

    it('keeps a notebook cursor without reset while nothing has changed', async () => {
      const { service, prisma } = createService();
      prisma.customDetector.findMany.mockResolvedValue([detectorRow({ a: 1 })]);
      const first = await resolve(service, {
        id: 'source-1',
        type: 'CUSTOM',
        config,
        samplingCursor: null,
        samplingCursorFingerprint: null,
      });

      const second = await resolve(service, {
        id: 'source-1',
        type: 'CUSTOM',
        config,
        samplingCursor: cursor,
        samplingCursorFingerprint: first.samplingFingerprint,
      });

      expect(second).toEqual({
        samplingCursor: cursor,
        samplingFingerprint: first.samplingFingerprint,
        samplingReset: false,
      });
      expect(prisma.source.update).not.toHaveBeenCalled();
    });

    it('signals reset when a custom detector the notebook uses is edited', async () => {
      const { service, prisma } = createService();
      const source = {
        id: 'source-1',
        type: 'CUSTOM',
        config,
        samplingCursor: cursor,
      };
      prisma.customDetector.findMany.mockResolvedValue([detectorRow({ a: 1 })]);
      const before = await resolve(service, {
        ...source,
        samplingCursorFingerprint: null,
      });

      prisma.customDetector.findMany.mockResolvedValue([detectorRow({ a: 2 })]);
      const after = await resolve(service, {
        ...source,
        samplingCursorFingerprint: before.samplingFingerprint,
      });

      expect(prisma.customDetector.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { OR: [{ key: { in: ['contracts'] } }, { id: { in: [] } }] },
        }),
      );
      expect(after.samplingFingerprint).not.toBe(before.samplingFingerprint);
      expect(after.samplingCursor).toEqual(cursor);
      expect(after.samplingReset).toBe(true);
    });

    it('tells a notebook source instead of taking its cursor', async () => {
      const { service, prisma } = createService();
      const notebook = {
        type: 'CUSTOM',
        required: { notebook: { cells: [] } },
      };

      const state = await resolve(service, {
        id: 'source-1',
        type: 'CUSTOM',
        config: notebook,
        samplingCursor: cursor,
        samplingCursorFingerprint: 'fingerprint-of-the-old-settings',
      });

      expect(state.samplingCursor).toEqual(cursor);
      expect(state.samplingReset).toBe(true);
      expect(prisma.source.update).not.toHaveBeenCalled();
      expect((service as any).samplingRunEnv(state)).toEqual({
        CLASSIFYRE_SAMPLING_FINGERPRINT: state.samplingFingerprint,
        CLASSIFYRE_SAMPLING_RESET: '1',
      });

      // Never compared before: a baseline, not a change.
      const first = await resolve(service, {
        id: 'source-1',
        type: 'CUSTOM',
        config: notebook,
        samplingCursor: cursor,
        samplingCursorFingerprint: null,
      });
      expect(first.samplingReset).toBe(false);
    });

    it('keeps the cursor when the comparison itself fails', async () => {
      const { service, prisma } = createService();
      prisma.customDetector.findMany.mockRejectedValue(new Error('db down'));

      const state = await resolve(service, {
        id: 'source-1',
        type: 'CUSTOM',
        config,
        samplingCursor: cursor,
        samplingCursorFingerprint: 'anything',
      });

      expect(state).toEqual({ samplingCursor: cursor, samplingReset: false });
    });

    it('leaves a notebook source cursor alone on a forced full rescan', async () => {
      const { service, prisma } = createService();
      const state = await (service as any).resolveSamplingState(
        {
          id: 'source-1',
          type: 'CUSTOM',
          config: { type: 'CUSTOM', required: {} },
          samplingCursor: cursor,
          samplingCursorFingerprint: 'fingerprint-of-the-old-settings',
        },
        { restartSweep: true },
      );

      expect(state.samplingCursor).toEqual(cursor);
      expect(prisma.source.update).not.toHaveBeenCalled();
    });

    it('tells a notebook source to start over on a forced full rescan of unchanged settings', async () => {
      // A notebook keeps its own position (ctx.newest_first) in the cursor. With
      // its settings unchanged, nothing told it a full rescan was asked for, and
      // the forced run read nothing; it now hears it as ctx.config_changed.
      const { service, prisma } = createService();
      const notebook = { type: 'CUSTOM', required: {} };
      const first = await resolve(service, {
        id: 'source-1',
        type: 'CUSTOM',
        config: notebook,
        samplingCursor: null,
        samplingCursorFingerprint: null,
      });

      const state = await (service as any).resolveSamplingState(
        {
          id: 'source-1',
          type: 'CUSTOM',
          config: notebook,
          samplingCursor: cursor,
          samplingCursorFingerprint: first.samplingFingerprint,
        },
        { restartSweep: true },
      );

      expect(state.samplingReset).toBe(true);
      expect(state.samplingCursor).toEqual(cursor);
      expect(prisma.source.update).not.toHaveBeenCalled();
    });

    it('passes the fingerprint to the scan', () => {
      const { service } = createService();
      const command = (service as any).buildCliCommand(
        '/tmp/cli',
        '/tmp/cli/.venv',
        '/tmp/recipe.json',
        'source-1',
        'runner-1',
        'http://localhost:8000',
        false,
        undefined,
        { CLASSIFYRE_SAMPLING_FINGERPRINT: 'abc123' },
      );
      expect(command).toContain('CLASSIFYRE_SAMPLING_FINGERPRINT=');
      expect(command).toContain('abc123');
      expect(command).not.toContain('CLASSIFYRE_SAMPLING_RESET');
    });
  });

  it('encodes a non-empty sampling cursor and skips empty/missing ones', () => {
    const { service } = createService();
    const cursor = { tables: { 'db_#_users': { pk: [1] } } };
    const encoded = (service as any).encodeSamplingCursor({
      samplingCursor: cursor,
    });

    expect(
      JSON.parse(gunzipSync(Buffer.from(encoded, 'base64')).toString('utf8')),
    ).toEqual(cursor);
    expect(
      (service as any).encodeSamplingCursor({ samplingCursor: {} }),
    ).toBeUndefined();
    expect(
      (service as any).encodeSamplingCursor({ samplingCursor: null }),
    ).toBeUndefined();
    expect((service as any).encodeSamplingCursor({})).toBeUndefined();
  });

  it('hands over a cursor that is too large as plain base64', () => {
    // The shape that broke a production source: a connector carried a
    // person -> companies map in its cursor. 100 KB of JSON is 133 KB as plain
    // base64, over the 128 KiB a single environment variable may hold, and the
    // pod died with `exec /bin/sh: argument list too long` on every retry.
    const personCompanies: Record<string, string[]> = {};
    for (let i = 0; i < 2400; i += 1) {
      const n = String(i).padStart(6, '0');
      personCompanies[
        `person-${n}--19${String(i % 100).padStart(2, '0')}-01-01`
      ] = [`${n}a`, `${n}b`];
    }
    const cursor = { person_companies: personCompanies };
    const json = JSON.stringify(cursor);
    expect(Buffer.from(json, 'utf8').toString('base64').length).toBeGreaterThan(
      MAX_ENV_VALUE_BYTES,
    );

    const encoded = encodeSamplingCursor(cursor);

    expect(encoded!.length).toBeLessThan(MAX_ENV_VALUE_BYTES);
    expect(
      JSON.parse(gunzipSync(Buffer.from(encoded!, 'base64')).toString('utf8')),
    ).toEqual(cursor);
  });

  it('refuses a cursor that would not fit even compressed, naming it', () => {
    const cursor: Record<string, string> = {};
    for (let i = 0; i < 12000; i += 1) {
      cursor[String(i)] = randomBytes(12).toString('base64');
    }

    expect(() => encodeSamplingCursor(cursor)).toThrow(
      /cursor this source saved on its last run is \d+ bytes compressed/,
    );
  });

  it('passes successful-run state into CLI execution context', async () => {
    const { service, prisma, runnerLogStorage, maskedConfigCryptoService } =
      createService();
    const plainConfig = {
      type: 'POSTGRESQL',
      required: { host: 'db.local', port: 5432 },
      sampling: {
        strategy: 'RANDOM',
        limit: 10,
      },
    };
    const encryptedConfig =
      maskedConfigCryptoService.encryptMaskedConfig(plainConfig);
    const executeCliAsyncSpy = jest
      .spyOn(service as any, 'executeCliAsync')
      .mockResolvedValue(undefined);
    jest.spyOn(service as any, 'getRunnerStatus').mockResolvedValue(null);

    prisma.$transaction.mockImplementation((callback: any) =>
      callback({
        source: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'source-1',
            runnerStatus: 'PENDING',
            currentRunnerId: null,
            config: encryptedConfig,
          }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          update: jest.fn().mockResolvedValue({}),
        },
        runner: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({
            id: 'runner-1',
            sourceId: 'source-1',
            status: 'PENDING',
          }),
        },
      }),
    );

    await service.startRun('source-1');

    expect(runnerLogStorage.initializeRunner).toHaveBeenCalledWith(
      'source-1',
      'runner-1',
    );
    expect(executeCliAsyncSpy).toHaveBeenCalledWith(
      'runner-1',
      expect.objectContaining({
        id: 'source-1',
        config: expect.objectContaining({
          type: 'POSTGRESQL',
          required: { host: 'db.local', port: 5432 },
          sampling: {
            strategy: 'RANDOM',
            limit: 10,
          },
        }),
      }),
      false,
      'namespace-id',
    );
  });

  it('marks orphaned running runners as error on bootstrap', async () => {
    const { service, prisma } = createService();
    // Stranded by a previous incarnation: triggered well before this process,
    // and long past the launch window.
    const strandedAt = new Date(Date.now() - 60 * 60 * 1000);
    prisma.runner.findMany.mockResolvedValue([
      {
        id: 'runner-1',
        sourceId: 'source-1',
        status: RunnerStatus.RUNNING,
        executionMode: RunnerExecutionMode.LOCAL,
        jobName: null,
        jobNamespace: null,
        triggeredAt: strandedAt,
        startedAt: strandedAt,
      },
      {
        id: 'runner-2',
        sourceId: 'source-2',
        status: RunnerStatus.RUNNING,
        executionMode: RunnerExecutionMode.LOCAL,
        jobName: null,
        jobNamespace: null,
        triggeredAt: strandedAt,
        startedAt: strandedAt,
      },
    ]);
    prisma.source.findMany.mockResolvedValue([]);
    prisma.runner.update.mockResolvedValue({});
    prisma.source.updateMany.mockResolvedValue({ count: 1 });

    await service.reconcileOnStartup();

    expect(prisma.runner.findMany).toHaveBeenCalledWith({
      where: {
        status: { in: ['PENDING', 'RUNNING'] },
        triggeredAt: { lt: expect.any(Date) },
      },
      select: {
        id: true,
        sourceId: true,
        status: true,
        executionMode: true,
        jobName: true,
        jobNamespace: true,
        triggeredAt: true,
        startedAt: true,
      },
    });
    expect(prisma.runner.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'runner-1' },
      data: expect.objectContaining({
        status: 'ERROR',
        errorMessage:
          'Runner was orphaned (application restarted while running)',
        completedAt: expect.any(Date),
      }),
    });
    expect(prisma.runner.update).toHaveBeenNthCalledWith(2, {
      where: { id: 'runner-2' },
      data: expect.objectContaining({
        status: 'ERROR',
        errorMessage:
          'Runner was orphaned (application restarted while running)',
        completedAt: expect.any(Date),
      }),
    });
    expect(prisma.source.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: 'source-1', currentRunnerId: 'runner-1' },
      data: { runnerStatus: 'ERROR', currentRunnerId: null },
    });
    expect(prisma.source.updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: 'source-2', currentRunnerId: 'runner-2' },
      data: { runnerStatus: 'ERROR', currentRunnerId: null },
    });
  });

  it('bounds the startup sweep at process start, not at "now"', async () => {
    // This pass runs when a namespace is first RESOLVED, not at boot -- which
    // is the same request a client's very first scan arrives on. Unbounded, it
    // selected the runner created milliseconds earlier and failed it with
    // "application restarted while running". The bound has to be process start
    // specifically: the pass can fire hours into an uptime, and everything
    // created since is this process's own live work, not a restart's leftovers.
    const { service, prisma } = createService();
    prisma.runner.findMany.mockResolvedValue([]);
    prisma.source.findMany.mockResolvedValue([]);

    await service.reconcileOnStartup();

    const bound = prisma.runner.findMany.mock.calls[0][0].where.triggeredAt
      .lt as Date;
    const processStartedAt = Date.now() - process.uptime() * 1000;
    expect(bound.getTime()).toBeGreaterThan(processStartedAt - 5_000);
    expect(bound.getTime()).toBeLessThanOrEqual(processStartedAt + 5_000);
  });

  it('spares a just-created runner that slipped past the query bound', async () => {
    // Second guard, for the same race under a skewed clock. `triggered_at` is
    // written by the database (`DEFAULT CURRENT_TIMESTAMP`) while the bound
    // above is read from this process; on Kubernetes those are two machines,
    // and a Postgres clock running a second behind puts a brand-new runner back
    // inside the window. LOCAL runners never carry a jobName, so the launch
    // grace is the only thing standing between them and a bogus ERROR.
    const { service, prisma } = createService();
    prisma.runner.findMany.mockResolvedValue([
      {
        id: 'runner-just-started',
        sourceId: 'source-1',
        status: RunnerStatus.RUNNING,
        executionMode: RunnerExecutionMode.LOCAL,
        jobName: null,
        jobNamespace: null,
        triggeredAt: new Date(),
        startedAt: null,
      },
    ]);
    prisma.source.findMany.mockResolvedValue([]);

    await service.reconcileOnStartup();

    expect(prisma.runner.update).not.toHaveBeenCalled();
    expect(prisma.source.updateMany).not.toHaveBeenCalled();
  });

  it('keeps a local scan it launched through reconciliation, for as long as it runs', async () => {
    // The registry is what vouches for a local scan, so what matters is that
    // the real launch path fills it and the real settle clears it -- not that a
    // hand-seeded map gets read. Long past the launch grace, a scan still
    // running must survive the reconcile startRun does before admitting the
    // next one; once it settles, a row still marked RUNNING is genuinely
    // stranded and has to be reapable.
    const { service, prisma } = createService();
    let finishScan!: () => void;
    jest.spyOn(service as any, 'executeCliAsync').mockReturnValue(
      new Promise<void>((resolve) => {
        finishScan = resolve;
      }),
    );
    const runningSince = new Date(Date.now() - 30 * 60 * 1000);
    prisma.runner.findMany.mockResolvedValue([
      {
        id: 'runner-1',
        sourceId: 'source-1',
        status: RunnerStatus.RUNNING,
        executionMode: RunnerExecutionMode.LOCAL,
        jobName: null,
        jobNamespace: null,
        triggeredAt: runningSince,
        startedAt: runningSince,
      },
    ]);
    prisma.runner.update.mockResolvedValue({});

    (service as any).startTrackedExecution(
      'runner-1',
      { id: 'source-1' },
      false,
    );

    await expect(service.reconcileStaleInFlight()).resolves.toBe(0);
    expect(prisma.runner.update).not.toHaveBeenCalled();

    finishScan();
    await new Promise((resolve) => setImmediate(resolve));

    await expect(service.reconcileStaleInFlight()).resolves.toBe(1);
    expect(prisma.runner.update).toHaveBeenCalledWith({
      where: { id: 'runner-1' },
      data: expect.objectContaining({
        status: 'ERROR',
        errorMessage: 'Runner was orphaned (its execution no longer exists)',
      }),
    });
  });

  it('does not fail a queued runner in the gap between claiming and launching it', async () => {
    // dequeueNextPendingRunner flips the row to RUNNING several awaits before
    // the execution that vouches for it exists. The launch grace covers that
    // gap only if it measures from the claim: measured from triggeredAt, a run
    // that had queued for ten minutes was already outside it, so a reconcile
    // landing mid-launch failed it before it had started.
    //
    // The row the mid-launch reconcile sees is built from what the claim
    // actually wrote, so this fails if the claim stops recording its moment.
    const { service, prisma, maskedConfigCryptoService } = createService();
    const queuedAt = new Date(Date.now() - 10 * 60 * 1000);
    const source = {
      id: 'source-1',
      config: maskedConfigCryptoService.encryptMaskedConfig({
        type: 'POSTGRESQL',
        required: { host: 'db.local', port: 5432 },
      }),
    };
    prisma.runner.findFirst
      .mockResolvedValueOnce({
        id: 'runner-queued',
        sourceId: 'source-1',
        status: RunnerStatus.PENDING,
        triggeredAt: queuedAt,
        startedAt: null,
        source,
      })
      // hasSuccessfulRuns
      .mockResolvedValueOnce(null);
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    (prisma.runner as any).updateMany = updateMany;
    const executeCliAsync = jest
      .spyOn(service as any, 'executeCliAsync')
      .mockResolvedValue(undefined);

    let reconciledMidLaunch: number | undefined;
    jest
      .spyOn(service as any, 'hydrateCustomDetectorsForRun')
      .mockImplementation(async (_sourceId: unknown, config: unknown) => {
        const claim = updateMany.mock.calls[0][0].data;
        prisma.runner.findMany.mockResolvedValueOnce([
          {
            id: 'runner-queued',
            sourceId: 'source-1',
            status: claim.status,
            executionMode: RunnerExecutionMode.LOCAL,
            jobName: null,
            jobNamespace: null,
            triggeredAt: queuedAt,
            startedAt: claim.startedAt ?? null,
          },
        ]);
        reconciledMidLaunch = await service.reconcileStaleInFlight();
        return config;
      });

    await (service as any).dequeueNextPendingRunner();

    expect(reconciledMidLaunch).toBe(0);
    expect(prisma.runner.update).not.toHaveBeenCalled();
    expect(executeCliAsync).toHaveBeenCalledWith(
      'runner-queued',
      expect.objectContaining({ id: 'source-1' }),
      false,
      'namespace-id',
    );
  });

  it('repairs sources stuck in RUNNING when the current runner record is missing', async () => {
    const { service, prisma } = createService();
    prisma.runner.findMany.mockResolvedValue([]);
    prisma.source.findMany.mockResolvedValue([
      {
        id: 'source-1',
        name: 'Source 1',
        currentRunnerId: 'missing-runner',
      },
    ]);
    prisma.runner.findUnique.mockResolvedValue(null);
    prisma.source.update.mockResolvedValue({});

    await service.reconcileOnStartup();

    expect(prisma.source.update).toHaveBeenCalledWith({
      where: { id: 'source-1' },
      data: {
        runnerStatus: 'ERROR',
        currentRunnerId: null,
      },
    });
  });

  it('returns paginated runner logs for existing runner', async () => {
    const { service, prisma, runnerLogStorage } = createService();
    prisma.runner.findUnique.mockResolvedValue({
      id: 'runner-1',
      sourceId: 'source-1',
    });
    runnerLogStorage.listLogs.mockResolvedValue({
      runnerId: 'runner-1',
      entries: [
        {
          cursor: '0',
          timestamp: '2026-02-13T09:00:00.000Z',
          stream: 'stderr',
          message: 'hello',
        },
      ],
      nextCursor: null,
      cursor: '17',
      hasMore: false,
      take: 1,
    });

    const result = await service.getRunnerLogs({
      runnerId: 'runner-1',
      take: 1,
    });

    expect(prisma.runner.findUnique).toHaveBeenCalledWith({
      where: { id: 'runner-1' },
      select: { id: true, sourceId: true },
    });
    expect(runnerLogStorage.listLogs).toHaveBeenCalledWith({
      sourceId: 'source-1',
      runnerId: 'runner-1',
      take: 1,
      // A failed run's kept error log, read only when the whole log is gone.
      errorLog: expect.any(Function),
    });
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].message).toBe('hello');
  });

  it('deletes runner and filesystem logs', async () => {
    const { service, prisma, runnerLogStorage } = createService();
    prisma.runner.findUnique.mockResolvedValue({
      id: 'runner-1',
      sourceId: 'source-1',
      status: 'COMPLETED',
    });
    prisma.$transaction.mockImplementation((callback: any) => {
      const tx = {
        runner: {
          delete: jest.fn().mockResolvedValue({ id: 'runner-1' }),
        },
        source: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ currentRunnerId: 'runner-1' }),
          update: jest.fn().mockResolvedValue({}),
        },
      };
      return callback(tx);
    });

    const result = await service.deleteRunner('runner-1');

    expect(prisma.runner.findUnique).toHaveBeenCalledWith({
      where: { id: 'runner-1' },
      select: { id: true, sourceId: true, status: true },
    });
    expect(runnerLogStorage.deleteRunnerLogs).toHaveBeenCalledWith(
      'source-1',
      'runner-1',
    );
    expect(result).toEqual({ message: 'Runner deleted' });
  });

  it('does not delete runner record when log cleanup fails', async () => {
    const { service, prisma, runnerLogStorage } = createService();
    prisma.runner.findUnique.mockResolvedValue({
      id: 'runner-1',
      sourceId: 'source-1',
      status: 'COMPLETED',
    });
    runnerLogStorage.deleteRunnerLogs.mockRejectedValue(
      new Error('cleanup failed'),
    );

    await expect(service.deleteRunner('runner-1')).rejects.toThrow(
      'cleanup failed',
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  describe('bulk runner operations', () => {
    it('requires either ids or filters, but not both', async () => {
      const { service } = createService();

      await expect(service.bulkStopRunners({})).rejects.toThrow(
        'Provide either runner ids or filters, but not both.',
      );
      await expect(
        service.bulkStopRunners({ ids: ['r1'], filters: {} }),
      ).rejects.toThrow('Provide either runner ids or filters, but not both.');
      await expect(service.bulkDeleteRunners({})).rejects.toThrow(
        'Provide either runner ids or filters, but not both.',
      );
      await expect(service.bulkRerunScans({})).rejects.toThrow(
        'Provide either runner ids or filters, but not both.',
      );
    });

    it('stops each selected run and reports the rest as skipped', async () => {
      const { service, prisma } = createService();
      prisma.runner.findMany.mockResolvedValue([
        { id: 'r1', sourceId: 's1', source: { name: 'One' } },
        { id: 'r2', sourceId: 's2', source: { name: 'Two' } },
      ]);
      const stopRunner = jest
        .spyOn(service, 'stopRunner')
        .mockResolvedValueOnce({ message: 'Runner stopped' })
        .mockRejectedValueOnce(new Error('already terminal'));

      const result = await service.bulkStopRunners({ ids: ['r1', 'r2'] });

      expect(result).toEqual({
        stoppedCount: 1,
        ids: ['r1'],
        skipped: [{ id: 'r2', name: 'Two', reason: 'already terminal' }],
      });
      expect(stopRunner).toHaveBeenCalledTimes(2);
      stopRunner.mockRestore();
    });

    it('deletes each selected run and skips the ones still in flight', async () => {
      const { service, prisma } = createService();
      prisma.runner.findMany.mockResolvedValue([
        { id: 'r1', sourceId: 's1', source: { name: 'One' } },
        { id: 'r2', sourceId: 's2', source: { name: 'Two' } },
      ]);
      const deleteRunner = jest
        .spyOn(service, 'deleteRunner')
        .mockResolvedValueOnce({ message: 'Runner deleted' })
        .mockRejectedValueOnce(
          new Error('is running. Stop it before deleting.'),
        );

      const result = await service.bulkDeleteRunners({
        filters: { status: ['COMPLETED', 'RUNNING'] as any },
      });

      expect(result).toEqual({
        deletedCount: 1,
        ids: ['r1'],
        skipped: [
          {
            id: 'r2',
            name: 'Two',
            reason: 'is running. Stop it before deleting.',
          },
        ],
      });
      deleteRunner.mockRestore();
    });

    it('reruns start a fresh run per selected scan under one actor', async () => {
      const { service, prisma } = createService();
      prisma.runner.findMany.mockResolvedValue([
        { id: 'r1', sourceId: 's1', source: { name: 'One' } },
        { id: 'r2', sourceId: 's2', source: null },
      ]);
      const startRun = jest
        .spyOn(service, 'startRun')
        .mockResolvedValueOnce({ id: 'new-1' } as any)
        .mockRejectedValueOnce(new Error('already has a running scan'));

      const result = await service.bulkRerunScans(
        { ids: ['r1', 'r2'] },
        { triggeredBy: 'operator' },
      );

      expect(result).toEqual({
        startedCount: 1,
        ids: ['new-1'],
        skipped: [
          { id: 'r2', name: 's2', reason: 'already has a running scan' },
        ],
      });
      expect(startRun).toHaveBeenCalledWith('s1', 'MANUAL', 'operator', false);
      startRun.mockRestore();
    });
  });

  it('creates external runner without launching CLI process', async () => {
    const { service, prisma, runnerLogStorage } = createService();
    prisma.source.findUnique.mockResolvedValue({
      id: 'source-1',
      runnerStatus: 'COMPLETED',
      type: AssetType.CONFLUENCE,
      config: { required: { url: 'https://example.test' } },
    });
    prisma.source.updateMany.mockResolvedValue({ count: 1 });
    prisma.runner.create.mockResolvedValue({
      id: 'runner-ext-1',
      sourceId: 'source-1',
      status: 'RUNNING',
    });

    await service.createExternalRunner('source-1', 'cli-user');

    expect(prisma.runner.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          sourceId: 'source-1',
          status: 'RUNNING',
          triggeredBy: 'cli-user',
          scopeFingerprint: computeScopeFingerprint(AssetType.CONFLUENCE, {
            required: { url: 'https://example.test' },
          }),
        }),
      }),
    );
    expect(runnerLogStorage.initializeRunner).toHaveBeenCalledWith(
      'source-1',
      'runner-ext-1',
    );
    expect(prisma.source.updateMany).toHaveBeenCalledWith({
      where: { id: 'source-1', runnerStatus: { not: 'RUNNING' } },
      data: { runnerStatus: 'RUNNING' },
    });
    expect(prisma.source.update).toHaveBeenCalledWith({
      where: { id: 'source-1' },
      data: { currentRunnerId: 'runner-ext-1' },
    });
  });

  it('refuses to scan a source that runs the code of workflows', async () => {
    const { service, prisma } = createService();
    const create = jest.fn();
    prisma.$transaction.mockImplementation((callback: any) =>
      callback({
        source: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ id: 'source-1', type: 'SPARK_CONNECT' }),
        },
        runner: { create },
      }),
    );
    await expect(service.startRun('source-1')).rejects.toThrow(
      'there is nothing to scan',
    );
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects startRun when source already has a running scan', async () => {
    const { service, prisma } = createService();
    prisma.$transaction.mockImplementation((callback: any) => {
      const tx = {
        source: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'source-1',
            runnerStatus: 'RUNNING',
            currentRunnerId: 'runner-active-1',
            config: {},
          }),
          updateMany: jest.fn(),
          update: jest.fn(),
        },
        runner: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'runner-active-1',
            status: RunnerStatus.RUNNING,
          }),
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn(),
        },
      };
      return callback(tx);
    });

    await expect(service.startRun('source-1')).rejects.toThrow(
      'already has a running scan',
    );
  });

  it('repairs a missing current runner reference before creating a new run', async () => {
    const { runnerLogStorage, maskedConfigCryptoService } = createService();
    const plainConfig = {
      type: 'POSTGRESQL',
      required: { host: 'db.local', port: 5432 },
    };
    const encryptedConfig =
      maskedConfigCryptoService.encryptMaskedConfig(plainConfig);

    const tx = {
      source: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'source-1',
          runnerStatus: RunnerStatus.RUNNING,
          currentRunnerId: 'missing-runner',
          type: AssetType.POSTGRESQL,
          config: encryptedConfig,
        }),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      runner: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: 'runner-2',
          sourceId: 'source-1',
          status: RunnerStatus.PENDING,
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      runnerAsset: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        count: jest.fn().mockResolvedValue(0),
        // No recorded detector outcomes by default, so runs stay COMPLETED
        // unless a test opts into a detector failure.
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const prisma = {
      source: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      customDetectorFeedback: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      instanceSettings: {
        findUnique: jest.fn().mockResolvedValue({}),
      },
      runner: {
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn(),
      },
      asset: {
        count: jest.fn(),
      },
      finding: {
        count: jest.fn(),
      },
      runnerAsset: {
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn().mockResolvedValue(null),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        // No recorded detector outcomes by default, so runs stay COMPLETED
        // unless a test opts into a detector failure.
        findMany: jest.fn().mockResolvedValue([]),
      },
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation((arg: any) =>
      Array.isArray(arg) ? Promise.all(arg) : arg(tx),
    );
    const service = new CliRunnerService(
      prisma as any,
      { create: jest.fn() } as any,
      maskedConfigCryptoService,
      { buildRuntimeCustomDetectors: jest.fn().mockResolvedValue([]) } as any,
      runnerLogStorage as any,
      undefined,
      undefined,
    );
    jest.spyOn(service as any, 'executeCliAsync').mockResolvedValue(undefined);
    jest.spyOn(service as any, 'getRunnerStatus').mockResolvedValue(null);

    await service.startRun('source-1');

    expect(tx.source.update).toHaveBeenCalledWith({
      where: { id: 'source-1' },
      data: {
        runnerStatus: RunnerStatus.ERROR,
        currentRunnerId: null,
      },
    });
    expect(tx.runner.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        sourceId: 'source-1',
        status: RunnerStatus.PENDING,
        scopeFingerprint: computeScopeFingerprint(
          AssetType.POSTGRESQL,
          encryptedConfig,
        ),
      }),
    });
    expect(runnerLogStorage.initializeRunner).toHaveBeenCalledWith(
      'source-1',
      'runner-2',
    );
    expect((service as any).executeCliAsync).toHaveBeenCalledWith(
      'runner-2',
      expect.objectContaining({ id: 'source-1' }),
      false,
      undefined,
    );
  });

  it("keeps the end of a failed run's log with the run, secrets hidden", async () => {
    const { service, prisma, runnerLogStorage } = createService();
    prisma.runner.findUnique.mockResolvedValue({
      id: 'runner-1',
      sourceId: 'source-1',
      status: RunnerStatus.RUNNING,
    });
    runnerLogStorage.finalizeRunner.mockResolvedValue([
      {
        timestamp: '2026-12-16T10:00:00.000Z',
        stream: 'combined',
        message:
          'ERROR:src.main: connect to db with password hunter2-secret failed',
      },
    ]);
    jest
      .spyOn(service as any, 'sourceSecretValues')
      .mockResolvedValue(['hunter2-secret']);
    const transition = jest
      .spyOn(service as any, 'transitionRunnerToTerminalState')
      .mockResolvedValue(undefined);

    await service.updateRunnerStatus(
      'runner-1',
      RunnerStatus.ERROR,
      'connection refused',
    );

    expect(transition).toHaveBeenCalledWith(
      expect.objectContaining({
        runnerData: expect.objectContaining({
          status: RunnerStatus.ERROR,
          errorLog: [
            {
              timestamp: '2026-12-16T10:00:00.000Z',
              stream: 'combined',
              message: expect.not.stringContaining('hunter2-secret'),
            },
          ],
        }),
      }),
    );
  });

  it('recomputes stats from per-run change types when marking runner completed', async () => {
    const { service, prisma, runnerLogStorage } = createService();
    prisma.runner.findUnique.mockResolvedValue({
      id: 'runner-1',
      sourceId: 'source-1',
      startedAt: new Date('2026-02-18T10:00:00.000Z'),
      source: { id: 'source-1', name: 'Source', type: 'CONFLUENCE' },
    });
    prisma.runnerAsset.count
      .mockResolvedValueOnce(3) // CREATED
      .mockResolvedValueOnce(2) // UPDATED
      .mockResolvedValueOnce(5) // UNCHANGED
      .mockResolvedValueOnce(1) // DELETED
      .mockResolvedValueOnce(0); // without text
    prisma.finding.count.mockResolvedValue(7);
    prisma.runner.update.mockResolvedValue({});
    prisma.source.update.mockResolvedValue({});

    await service.updateRunnerStatus('runner-1', RunnerStatus.COMPLETED);

    expect(runnerLogStorage.finalizeRunner).toHaveBeenCalledWith(
      'source-1',
      'runner-1',
    );
    expect(prisma.runner.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'runner-1' },
        data: expect.objectContaining({
          status: 'COMPLETED',
          assetsCreated: 3,
          assetsUpdated: 2,
          assetsUnchanged: 5,
          assetsDeleted: 1,
          totalFindings: 7,
        }),
      }),
    );
    expect(prisma.source.updateMany).toHaveBeenCalledWith({
      where: { id: 'source-1', currentRunnerId: 'runner-1' },
      data: { runnerStatus: 'COMPLETED', currentRunnerId: null },
    });
  });

  describe('who hears about a scan', () => {
    const arrange = (type = 'CONFLUENCE') => {
      const { service, prisma, notificationsService } = createService();
      const source = { id: 's1', name: 'Orders', type, consecutiveFailures: 0 };
      prisma.runner.findUnique.mockResolvedValue({
        id: 'r1',
        sourceId: 's1',
        status: 'RUNNING',
        triggeredBy: 'user:ines',
        startedAt: new Date(),
        source,
      });
      prisma.runner.update.mockResolvedValue({});
      prisma.finding.count.mockResolvedValue(0);
      (service as any).notificationAudience = {
        responsibleFor: jest
          .fn()
          .mockResolvedValue([{ ref: 'user:ann', reason: 'steward' }]),
        // Nobody answers for this source.
        participants: jest.fn().mockResolvedValue([]),
      };
      const fail = (count: number) => {
        prisma.source.update.mockResolvedValue({ consecutiveFailures: count });
        return service.updateRunnerStatus(
          'r1',
          RunnerStatus.ERROR,
          'row "Jane Doe" is not a number',
        );
      };
      const last = () => notificationsService.notify.mock.calls.at(-1)?.[0];
      return { service, fail, last };
    };

    it('tells who answers for the source once, and only the event log after', async () => {
      const { fail, last } = arrange();
      await fail(1);
      expect(last()).toMatchObject({
        event: 'scan.failed',
        to: [
          { ref: 'user:ann', reason: 'steward' },
          { ref: 'user:ines', reason: 'starter' },
        ],
        subject: { type: 'source', id: 's1', name: 'Orders' },
      });
      expect(last().emailMessage).not.toContain('Jane Doe');
      await fail(2);
      expect(last()).toMatchObject({ event: 'scan.failed', to: [] });
      expect(last()).not.toHaveProperty('subject');
    });

    it('asks the owners of the workspace about failures only', async () => {
      const { service, last } = arrange();
      await (service as any).tellAboutScan(
        {
          id: 'r1',
          sourceId: 's1',
          triggeredBy: 'user:ines',
          source: { name: 'Orders', type: 'CONFLUENCE' },
        },
        'participants',
        { event: 'findings.spike' },
      );
      expect(last()).toMatchObject({
        to: [{ ref: 'user:ines', reason: 'starter' }],
        subject: { type: 'source', id: 's1' },
      });
    });

    it('keeps quiet about the hidden source of a workflow', async () => {
      const { fail, last } = arrange('WORKFLOW');
      await fail(1);
      expect(last()).toMatchObject({ to: [] });
    });
  });

  // G-014. Run status was derived only from runnerAsset ERROR counts. A
  // detector crashing on every page never flips an asset to ERROR — the asset
  // fetched and ingested fine, only the detection failed — so a run in which
  // PII produced nothing at all still reported COMPLETED with "0 errors".
  describe('detector failures in run status (G-014)', () => {
    const arrangeRun = (prisma: any) => {
      prisma.runner.findUnique.mockResolvedValue({
        id: 'runner-1',
        sourceId: 'source-1',
        startedAt: new Date('2026-02-18T10:00:00.000Z'),
        source: { id: 'source-1', name: 'Source', type: 'CONFLUENCE' },
      });
      prisma.asset.count.mockResolvedValue(0);
      prisma.finding.count.mockResolvedValue(0);
      prisma.runner.update.mockResolvedValue({});
      prisma.source.update.mockResolvedValue({});
    };

    it('marks the run WARNING when a detector failed, despite zero asset errors', async () => {
      const { service, prisma } = createService();
      arrangeRun(prisma);
      prisma.runnerAsset.count.mockResolvedValue(0); // no asset ever errored
      prisma.runnerAsset.findMany.mockResolvedValue([
        {
          assetHash: 'asset-a',
          detectorOutcomes: [
            {
              detector_type: 'PII',
              custom_detector_key: null,
              status: 'ERROR',
              error: "unsupported operand type(s) for -: 'ChunkSize'",
            },
          ],
        },
      ]);

      await service.updateRunnerStatus('runner-1', RunnerStatus.COMPLETED);

      expect(prisma.runner.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'WARNING',
            errorMessage: expect.stringContaining('PII'),
          }),
        }),
      );
    });

    it('names a failing custom detector by its stable key', async () => {
      const { service, prisma } = createService();
      arrangeRun(prisma);
      prisma.runnerAsset.count.mockResolvedValue(0);
      prisma.runnerAsset.findMany.mockResolvedValue([
        {
          assetHash: 'asset-a',
          detectorOutcomes: [
            {
              detector_type: 'CUSTOM',
              custom_detector_key: 'entities_v1',
              status: 'ERROR',
              error: 'model.classify does not exist',
            },
          ],
        },
      ]);

      await service.updateRunnerStatus('runner-1', RunnerStatus.COMPLETED);

      expect(prisma.runner.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'WARNING',
            errorMessage: expect.stringContaining('entities_v1'),
          }),
        }),
      );
    });

    it('stays COMPLETED when every detector outcome is OK', async () => {
      const { service, prisma } = createService();
      arrangeRun(prisma);
      prisma.runnerAsset.count.mockResolvedValue(0);
      prisma.runnerAsset.findMany.mockResolvedValue([
        {
          assetHash: 'asset-a',
          detectorOutcomes: [
            { detector_type: 'PII', custom_detector_key: null, status: 'OK' },
          ],
        },
      ]);

      await service.updateRunnerStatus('runner-1', RunnerStatus.COMPLETED);

      expect(prisma.runner.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'COMPLETED' }),
        }),
      );
    });

    it('marks the run WARNING and persists structured text coverage when OCR is unavailable', async () => {
      const { service, prisma } = createService();
      arrangeRun(prisma);
      prisma.runnerAsset.count.mockResolvedValue(0);
      prisma.runnerAsset.groupBy.mockResolvedValue([
        {
          textExtractionStatus: 'ENGINE_UNAVAILABLE',
          _count: { _all: 2 },
        },
        { textExtractionStatus: 'EMPTY', _count: { _all: 1 } },
      ]);

      await service.updateRunnerStatus('runner-1', RunnerStatus.COMPLETED);

      expect(prisma.runner.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'WARNING',
            errorMessage: expect.stringContaining('2 engine unavailable'),
            textCoverage: expect.objectContaining({
              engineUnavailable: 2,
              empty: 1,
            }),
          }),
        }),
      );
    });

    it('counts each failing asset once even when several detectors fail on it', async () => {
      const { service, prisma } = createService();
      arrangeRun(prisma);
      prisma.runnerAsset.count.mockResolvedValue(0);
      prisma.runnerAsset.findMany.mockResolvedValue([
        {
          assetHash: 'asset-a',
          detectorOutcomes: [
            {
              detector_type: 'PII',
              custom_detector_key: null,
              status: 'ERROR',
            },
            {
              detector_type: 'CUSTOM',
              custom_detector_key: 'entities_v1',
              status: 'ERROR',
            },
          ],
        },
      ]);

      await service.updateRunnerStatus('runner-1', RunnerStatus.COMPLETED);

      const call = prisma.runner.update.mock.calls.at(-1)?.[0];
      expect(call.data.status).toBe('WARNING');
      expect(call.data.errorMessage).toContain('1 of');
      expect(call.data.errorMessage).toContain('PII');
      expect(call.data.errorMessage).toContain('entities_v1');
    });
  });

  // Lineage is output, not a side effect. A connector's relationships() can
  // raise, or its edges can fail to send, while every asset lands perfectly —
  // invisible to asset errors and to detector outcomes alike. That is how a run
  // shipped 920 assets, ZERO edges, and a COMPLETED status whose cause was only
  // ever in a Kubernetes job log.
  describe('lineage failures in run status', () => {
    const arrangeRun = (prisma: any, lineage: Record<string, number> = {}) => {
      prisma.runner.findUnique.mockResolvedValue({
        id: 'runner-1',
        sourceId: 'source-1',
        startedAt: new Date('2026-02-18T10:00:00.000Z'),
        source: { id: 'source-1', name: 'Source', type: 'CONFLUENCE' },
        relationshipsEmitted: 0,
        relationshipsFailed: 0,
        relationshipsLost: 0,
        relationshipsDropped: 0,
        ...lineage,
      });
      prisma.asset.count.mockResolvedValue(0);
      prisma.finding.count.mockResolvedValue(0);
      prisma.runnerAsset.count.mockResolvedValue(0);
      prisma.runner.update.mockResolvedValue({});
      prisma.source.update.mockResolvedValue({});
    };

    it('marks the run WARNING when a relationship pass failed, despite zero asset errors', async () => {
      const { service, prisma } = createService();
      arrangeRun(prisma, { relationshipsFailed: 1 });

      await service.updateRunnerStatus('runner-1', RunnerStatus.COMPLETED);

      const call = prisma.runner.update.mock.calls.at(-1)?.[0];
      expect(call.data.status).toBe('WARNING');
      expect(call.data.errorMessage).toContain('lineage incomplete');
      expect(call.data.errorMessage).toContain(
        '1 relationship pass(es) failed',
      );
    });

    it('marks the run WARNING when assembled edges could not be sent', async () => {
      const { service, prisma } = createService();
      arrangeRun(prisma, { relationshipsLost: 42 });

      await service.updateRunnerStatus('runner-1', RunnerStatus.COMPLETED);

      const call = prisma.runner.update.mock.calls.at(-1)?.[0];
      expect(call.data.status).toBe('WARNING');
      expect(call.data.errorMessage).toContain('42 edge(s) could not be sent');
    });

    it('leaves the run COMPLETED when edges were only unresolved', async () => {
      // The other half of a cross-source edge may simply not be ingested yet.
      // Making that amber would teach operators to ignore the colour.
      const { service, prisma } = createService();
      arrangeRun(prisma, { relationshipsEmitted: 10, relationshipsDropped: 3 });

      await service.updateRunnerStatus('runner-1', RunnerStatus.COMPLETED);

      const call = prisma.runner.update.mock.calls.at(-1)?.[0];
      expect(call.data.status).toBe('COMPLETED');
    });

    it('leaves a clean lineage pass COMPLETED', async () => {
      const { service, prisma } = createService();
      arrangeRun(prisma, { relationshipsEmitted: 920 });

      await service.updateRunnerStatus('runner-1', RunnerStatus.COMPLETED);

      const call = prisma.runner.update.mock.calls.at(-1)?.[0];
      expect(call.data.status).toBe('COMPLETED');
    });
  });

  describe('problems with tags in run status', () => {
    const finish = async (tagProblems: Record<string, unknown>[] | null) => {
      const { service, prisma } = createService();
      prisma.runner.findUnique.mockResolvedValue({
        id: 'runner-1',
        sourceId: 'source-1',
        startedAt: new Date('2027-01-02T10:00:00.000Z'),
        source: { id: 'source-1', name: 'Source', type: 'CUSTOM' },
        tagProblems,
      });
      prisma.asset.count.mockResolvedValue(0);
      prisma.finding.count.mockResolvedValue(0);
      prisma.runnerAsset.count.mockResolvedValue(0);
      prisma.runner.update.mockResolvedValue({});
      prisma.source.update.mockResolvedValue({});
      await service.updateRunnerStatus('runner-1', RunnerStatus.COMPLETED);
      return prisma.runner.update.mock.calls.at(-1)?.[0].data;
    };

    it('ends as WARNING, never as an error, when tags were skipped', async () => {
      const data = await finish([
        { reason: 'unknown', tag: 'departmnt', count: 412, text: '…' },
        { reason: 'person_set', tag: 'department', count: 2, text: '…' },
      ]);
      expect(data.status).toBe('WARNING');
      expect(data.errorMessage).toBe('one problem with a tag');
    });

    it('stays COMPLETED when a person only decided otherwise', async () => {
      // As it should be, on every scan from now on: amber would teach people
      // to ignore the colour.
      const data = await finish([
        { reason: 'person_set', tag: 'department', count: 2, text: '…' },
        { reason: 'person_removed', tag: 'department', count: 1, text: '…' },
      ]);
      expect(data.status).toBe('COMPLETED');
    });
  });

  it('updates source runnerStatus when stopping a running runner', async () => {
    const bossSend = jest.fn().mockResolvedValue(undefined);
    const { service, prisma, runnerLogStorage } = createService({
      pgBossService: {
        getBossAsync: jest.fn().mockResolvedValue({ send: bossSend }),
      },
    });
    prisma.runner.findUnique
      .mockResolvedValueOnce({
        id: 'runner-1',
        sourceId: 'source-1',
        status: 'RUNNING',
        executionMode: RunnerExecutionMode.LOCAL,
        jobName: null,
        jobNamespace: null,
      })
      .mockResolvedValueOnce({
        id: 'runner-1',
        sourceId: 'source-1',
        status: 'STOPPED',
      });

    const tx = {
      runner: {
        update: jest.fn().mockResolvedValue({}),
      },
      source: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      runnerAsset: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    prisma.$transaction.mockImplementation((callback: any) => callback(tx));

    await expect(service.stopRunner('runner-1')).resolves.toEqual({
      message: 'Runner stopped',
    });

    expect(runnerLogStorage.finalizeRunner).toHaveBeenCalledWith(
      'source-1',
      'runner-1',
    );
    // STOPPED, not ERROR: an operator's decision is not a failed scan, and as
    // ERROR it counted against the source's failure streak (field report P8).
    expect(tx.runner.update).toHaveBeenCalledWith({
      where: { id: 'runner-1' },
      data: expect.objectContaining({
        status: 'STOPPED',
        errorMessage: 'Manually stopped',
      }),
    });
    expect(tx.source.updateMany).toHaveBeenCalledWith({
      where: { id: 'source-1', currentRunnerId: 'runner-1' },
      data: { runnerStatus: 'STOPPED', currentRunnerId: null },
    });
    // A run that started consumed its window: the last-run clock advances.
    expect(prisma.source.update).toHaveBeenCalledWith({
      where: { id: 'source-1' },
      data: expect.objectContaining({
        lastRunStatus: 'STOPPED',
        lastErrorMessage: 'Manually stopped',
        lastRunAt: expect.any(Date),
      }),
    });
  });

  it('cancels a queued PENDING runner without advancing its last-run clock', async () => {
    const bossSend = jest.fn().mockResolvedValue(undefined);
    const { service, prisma, runnerLogStorage } = createService({
      pgBossService: {
        getBossAsync: jest.fn().mockResolvedValue({ send: bossSend }),
      },
    });
    prisma.runner.findUnique
      .mockResolvedValueOnce({
        id: 'runner-1',
        sourceId: 'source-1',
        status: 'PENDING',
        executionMode: RunnerExecutionMode.LOCAL,
        jobName: null,
        jobNamespace: null,
      })
      .mockResolvedValueOnce({
        id: 'runner-1',
        sourceId: 'source-1',
        status: 'STOPPED',
      });

    const tx = {
      runner: {
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      source: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      runnerAsset: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    prisma.$transaction.mockImplementation((callback: any) => callback(tx));

    await expect(service.stopRunner('runner-1')).resolves.toEqual({
      message: 'Runner stopped',
    });

    // Conditional on still being queued: the queue may promote the row first.
    expect(tx.runner.updateMany).toHaveBeenCalledWith({
      where: { id: 'runner-1', status: 'PENDING' },
      data: expect.objectContaining({
        status: 'STOPPED',
        errorMessage: 'Manually stopped',
      }),
    });
    expect(tx.runner.update).not.toHaveBeenCalled();
    expect(tx.source.updateMany).toHaveBeenCalledWith({
      where: { id: 'source-1', currentRunnerId: 'runner-1' },
      data: { runnerStatus: 'STOPPED', currentRunnerId: null },
    });
    expect(runnerLogStorage.finalizeRunner).toHaveBeenCalledWith(
      'source-1',
      'runner-1',
    );
    // A queued run never started, so its window stays unserved: lastRunAt is
    // left alone while the decision itself is still recorded.
    expect(prisma.source.update).toHaveBeenCalledWith({
      where: { id: 'source-1' },
      data: {
        lastRunStatus: 'STOPPED',
        lastErrorMessage: 'Manually stopped',
      },
    });
  });

  it('stops the launched execution when a queued runner promotes mid-stop', async () => {
    const { service, prisma } = createService();
    prisma.runner.findUnique
      .mockResolvedValueOnce({
        id: 'runner-1',
        sourceId: 'source-1',
        status: 'PENDING',
        executionMode: RunnerExecutionMode.LOCAL,
        jobName: null,
        jobNamespace: null,
      })
      // The queue claimed the row between the stop's read and its write.
      .mockResolvedValueOnce({
        id: 'runner-1',
        sourceId: 'source-1',
        status: 'RUNNING',
        executionMode: RunnerExecutionMode.LOCAL,
        jobName: null,
        jobNamespace: null,
      })
      .mockResolvedValue({
        id: 'runner-1',
        sourceId: 'source-1',
        status: 'STOPPED',
      });

    const tx = {
      runner: {
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      source: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      runnerAsset: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    prisma.$transaction.mockImplementation((callback: any) => callback(tx));

    await expect(service.stopRunner('runner-1')).resolves.toEqual({
      message: 'Runner stopped',
    });

    // The queued claim lost, so the run stops through the RUNNING path: the
    // launched execution is torn down and the row transitions unconditionally.
    expect(tx.runner.update).toHaveBeenCalledWith({
      where: { id: 'runner-1' },
      data: expect.objectContaining({
        status: 'STOPPED',
        errorMessage: 'Manually stopped',
      }),
    });
    expect(prisma.source.update).toHaveBeenCalledWith({
      where: { id: 'source-1' },
      data: expect.objectContaining({
        lastRunStatus: 'STOPPED',
        lastRunAt: expect.any(Date),
      }),
    });
  });

  it('drains the queue after a stop, so a PENDING runner cannot block on itself', async () => {
    // Regression: stopRunner freed the slot but never promoted the next queued
    // runner, leaving a queued runner stranded until the next restart.
    const { service, prisma } = createService();
    const dequeue = jest
      .spyOn(service as any, 'dequeueNextPendingRunner')
      .mockResolvedValue(undefined);

    // PENDING on purpose: the queued runner is the one that deadlocks.
    prisma.runner.findUnique
      .mockResolvedValueOnce({
        id: 'runner-1',
        sourceId: 'source-1',
        status: 'PENDING',
        executionMode: RunnerExecutionMode.LOCAL,
        jobName: null,
        jobNamespace: null,
      })
      .mockResolvedValueOnce({
        id: 'runner-1',
        sourceId: 'source-1',
        status: 'ERROR',
      });

    const tx = {
      runner: {
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      source: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      runnerAsset: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };
    prisma.$transaction.mockImplementation((callback: any) => callback(tx));

    await service.stopRunner('runner-1');

    expect(dequeue).toHaveBeenCalled();
    dequeue.mockRestore();
  });

  it('does not overwrite a terminal runner state after kubernetes job exit', async () => {
    const kubernetesCliJobService = {
      isEnabled: jest.fn().mockReturnValue(true),
      runExtractJob: jest.fn().mockResolvedValue({
        exitCode: 1,
        output: 'job output',
        jobName: 'job-1',
        namespace: 'classifyre',
      }),
    };
    const { service, prisma } = createService({
      kubernetesCliJobService,
    });
    prisma.runner.findUnique.mockResolvedValue({
      status: RunnerStatus.COMPLETED,
    });

    const completeRunnerSpy = jest.spyOn(service as any, 'completeRunner');
    const failRunnerSpy = jest.spyOn(service as any, 'failRunner');

    await (service as any).executeCliInKubernetes(
      'runner-1',
      { id: 'source-1' },
      false,
    );

    const runExtractJobCall =
      kubernetesCliJobService.runExtractJob.mock.calls[0];
    expect(runExtractJobCall[0]).toBe('runner-1');
    expect(runExtractJobCall[1]).toBe('source-1');
    expect(runExtractJobCall[2]).toBeUndefined();
    expect(runExtractJobCall[4]).toBe(false);
    expect(runExtractJobCall[5]).toEqual(expect.any(Function));
    expect(runExtractJobCall[6]).toEqual(expect.any(Function));
    expect(prisma.runner.findUnique).toHaveBeenCalledWith({
      where: { id: 'runner-1' },
      select: { status: true },
    });
    expect(completeRunnerSpy).not.toHaveBeenCalled();
    expect(failRunnerSpy).not.toHaveBeenCalled();
  });

  it('terminates tracked local process when stopping a running runner', async () => {
    jest.useFakeTimers();
    try {
      const { service, prisma } = createService();
      prisma.runner.findUnique
        .mockResolvedValueOnce({
          id: 'runner-1',
          sourceId: 'source-1',
          status: 'RUNNING',
          executionMode: RunnerExecutionMode.LOCAL,
          jobName: null,
          jobNamespace: null,
        })
        .mockResolvedValueOnce({
          id: 'runner-1',
          sourceId: 'source-1',
          status: 'ERROR',
        });

      const tx = {
        runner: {
          update: jest.fn().mockResolvedValue({}),
        },
        source: {
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        runnerAsset: {
          updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        },
      };
      prisma.$transaction.mockImplementation((callback: any) => callback(tx));

      const child = {
        pid: 12345,
        exitCode: null,
        signalCode: null,
        kill: jest.fn().mockReturnValue(true),
      };
      (service as any).runningProcessesByRunnerId.set('runner-1', child);

      const terminateSpy = jest
        .spyOn(service as any, 'terminateProcessTree')
        .mockReturnValue(true);

      await service.stopRunner('runner-1');
      expect(terminateSpy).toHaveBeenCalledWith(child, 'SIGTERM');

      jest.advanceTimersByTime(5000);
      expect(terminateSpy).toHaveBeenCalledWith(child, 'SIGKILL');
    } finally {
      jest.useRealTimers();
    }
  });

  it('passes persisted kubernetes job identity into stopRunner reconciliation', async () => {
    const kubernetesCliJobService = {
      isEnabled: jest.fn().mockReturnValue(true),
      stopRunnerJob: jest.fn().mockResolvedValue(undefined),
    };
    const { service, prisma } = createService({
      kubernetesCliJobService,
    });
    prisma.runner.findUnique
      .mockResolvedValueOnce({
        id: 'runner-1',
        sourceId: 'source-1',
        status: RunnerStatus.RUNNING,
        executionMode: RunnerExecutionMode.KUBERNETES,
        jobName: 'job-1',
        jobNamespace: 'classifyre',
      })
      .mockResolvedValueOnce({
        id: 'runner-1',
        sourceId: 'source-1',
        status: 'ERROR',
      });

    const tx = {
      runner: {
        update: jest.fn().mockResolvedValue({}),
      },
      source: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      runnerAsset: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    prisma.$transaction.mockImplementation((callback: any) => callback(tx));

    await service.stopRunner('runner-1');

    expect(kubernetesCliJobService.stopRunnerJob).toHaveBeenCalledWith(
      'runner-1',
      {
        jobName: 'job-1',
        namespace: 'classifyre',
      },
    );
  });

  it('buckets feedback rows by current detector key when detector ID matches', async () => {
    const { service, prisma } = createService();
    prisma.customDetectorFeedback.findMany.mockResolvedValue([
      {
        customDetectorId: 'detector-id-1',
        customDetectorKey: 'legacy-key',
        matchedContent: 'example text',
        status: 'RESOLVED',
        label: 'label-1',
      },
    ]);

    const recipe = {
      detectors: [
        {
          type: 'CUSTOM',
          config: {
            method: 'CLASSIFIER',
            custom_detector_key: 'current-key',
            classifier: {
              labels: [{ id: 'label-1' }],
            },
          },
        },
      ],
    };

    const result = await (service as any).injectCustomDetectorFeedbackExamples(
      'source-1',
      recipe,
      new Map([['current-key', 'detector-id-1']]),
    );

    expect(result.detectors[0].config.classifier.training_examples).toEqual([
      {
        text: 'example text',
        label: 'label-1',
        accepted: true,
        source: 'feedback',
      },
    ]);
  });

  it('falls back to row key when detector ID does not map to an active detector', async () => {
    const { service, prisma } = createService();
    prisma.customDetectorFeedback.findMany.mockResolvedValue([
      {
        customDetectorId: 'stale-id',
        customDetectorKey: 'current-key',
        matchedContent: 'example text',
        status: 'FALSE_POSITIVE',
        label: 'label-1',
      },
    ]);

    const recipe = {
      detectors: [
        {
          type: 'CUSTOM',
          config: {
            method: 'CLASSIFIER',
            custom_detector_key: 'current-key',
            classifier: {
              labels: [{ id: 'label-1' }],
            },
          },
        },
      ],
    };

    const result = await (service as any).injectCustomDetectorFeedbackExamples(
      'source-1',
      recipe,
      new Map([['current-key', 'detector-id-1']]),
    );

    expect(result.detectors[0].config.classifier.training_examples).toEqual([
      {
        text: 'example text',
        label: 'label-1',
        accepted: false,
        source: 'feedback',
      },
    ]);
  });

  it('terminates tracked local runners before a namespace schema is dropped', async () => {
    const { service, prisma } = createService();
    prisma.runner.findMany.mockResolvedValue([
      {
        id: 'runner-local',
        executionMode: RunnerExecutionMode.LOCAL,
        jobName: null,
        jobNamespace: null,
      },
    ]);
    (service as any).runningProcessesByRunnerId.set('runner-local', {});
    const stop = jest
      .spyOn(service as any, 'stopLocalRunnerProcess')
      .mockImplementation(() => undefined);

    await service.stopForSchema('ns_acme');

    expect(stop).toHaveBeenCalledWith('runner-local');
    expect(prisma.runner.findMany).toHaveBeenCalledWith({
      where: { status: RunnerStatus.RUNNING },
      select: {
        id: true,
        executionMode: true,
        jobName: true,
        jobNamespace: true,
      },
    });
  });

  describe('tag detectors in the recipe', () => {
    const tagEntry = {
      id: 'det-tag',
      key: 'cardholder_data',
      name: 'Cardholder Data',
      detector: {
        type: 'CUSTOM' as const,
        enabled: true as const,
        config: {
          custom_detector_key: 'cardholder_data',
          name: 'Cardholder Data',
          pipeline_schema: { type: 'TAG', label: 'Cardholder data' },
        },
      },
    };

    async function hydrate(
      recipe: Record<string, any>,
      entries: unknown[] = [tagEntry],
      off: unknown[] = [],
    ) {
      const { service, customDetectorsService } = createService({
        customDetectorsService: {
          buildRuntimeTagDetectors: jest.fn().mockResolvedValue(entries),
          switchedOffTags: jest.fn().mockResolvedValue(off),
        },
      });
      const merged = await (service as any).hydrateCustomDetectorsForRun(
        'source-1',
        recipe,
      );
      return { merged, customDetectorsService };
    }

    it('adds every active tag detector to a CUSTOM source recipe', async () => {
      // Nothing in a source config can name a tag detector, so if the runner
      // does not add them the key a notebook writes resolves to nothing.
      const { merged } = await hydrate({ type: 'CUSTOM', detectors: [] });

      expect(merged.detectors).toHaveLength(1);
      expect(merged.detectors[0].config.custom_detector_key).toBe(
        'cardholder_data',
      );
    });

    it('names switched-off tags too, so that a scan can say why one was skipped', async () => {
      const off = { type: 'CUSTOM', enabled: false, config: {} };
      const { merged } = await hydrate(
        { type: 'CUSTOM', detectors: [] },
        undefined,
        [off],
      );
      expect(merged.detectors).toEqual([tagEntry.detector, off]);
    });

    it('leaves a non-CUSTOM source alone', async () => {
      const { merged, customDetectorsService } = await hydrate({
        type: 'POSTGRESQL',
        detectors: [],
      });

      expect(
        customDetectorsService.buildRuntimeTagDetectors,
      ).not.toHaveBeenCalled();
      expect(merged.detectors).toEqual([]);
    });

    it('hydrates tag detectors for a known source with augmentation on', async () => {
      // Without this the tag path is dead on both ends for a known source:
      // the notebook asserts the tag, nothing resolves it, and every tag
      // silently becomes a "matches no Tag detector" warning.
      const { merged } = await hydrate({
        type: 'POSTGRESQL',
        detectors: [],
        augmentation: { enabled: true, notebook: { revision: 1, cells: [] } },
      });

      expect(merged.detectors).toHaveLength(1);
      expect(merged.detectors[0].config.custom_detector_key).toBe(
        'cardholder_data',
      );
    });

    it('still leaves a known source alone when augmentation is disabled', async () => {
      const { merged, customDetectorsService } = await hydrate({
        type: 'POSTGRESQL',
        detectors: [],
        augmentation: { enabled: false },
      });

      expect(
        customDetectorsService.buildRuntimeTagDetectors,
      ).not.toHaveBeenCalled();
      expect(merged.detectors).toEqual([]);
    });

    it('keeps built-in detectors alongside the tag detectors', async () => {
      const { merged } = await hydrate({
        type: 'CUSTOM',
        detectors: [{ type: 'SECRETS', enabled: true }],
      });

      expect(merged.detectors).toHaveLength(2);
      expect(merged.detectors[0].type).toBe('SECRETS');
    });

    it('sends the hydrated recipe to a preview_augment notebook job', async () => {
      process.env.ENVIRONMENT = 'kubernetes';
      const { service, customDetectorsService } = createService({
        prismaSource: {
          id: 'source-1',
          config: {
            type: 'POSTGRESQL',
            detectors: [],
            augmentation: {
              enabled: true,
              notebook: { revision: 1, cells: [] },
            },
          },
        },
        kubernetesCliJobService: { isEnabled: () => true },
        customDetectorsService: {
          buildRuntimeTagDetectors: jest.fn().mockResolvedValue([tagEntry]),
          switchedOffTags: jest.fn().mockResolvedValue([]),
        },
      });
      jest.spyOn(service as any, 'notebookInputFiles').mockResolvedValue([]);
      const runJob = jest
        .spyOn(service as any, 'runNotebookInKubernetes')
        .mockResolvedValue({ payload: null, stderr: '', exitCode: 0 });

      await service.runNotebookExecution({
        sourceId: 'source-1',
        request: { mode: 'preview_augment' },
      });

      expect(
        customDetectorsService.buildRuntimeTagDetectors,
      ).toHaveBeenCalled();
      expect(runJob).toHaveBeenCalledWith(
        'source-1',
        expect.objectContaining({
          recipe: expect.objectContaining({
            detectors: [
              expect.objectContaining({
                config: expect.objectContaining({
                  custom_detector_key: 'cardholder_data',
                }),
              }),
            ],
          }),
        }),
        undefined,
        [],
      );
    });

    it('leaves other notebook modes on the stored recipe', async () => {
      process.env.ENVIRONMENT = 'kubernetes';
      const { service, customDetectorsService } = createService({
        prismaSource: {
          id: 'source-1',
          config: { type: 'POSTGRESQL', detectors: [] },
        },
        kubernetesCliJobService: { isEnabled: () => true },
      });
      jest.spyOn(service as any, 'notebookInputFiles').mockResolvedValue([]);
      const runJob = jest
        .spyOn(service as any, 'runNotebookInKubernetes')
        .mockResolvedValue({ payload: null, stderr: '', exitCode: 0 });

      await service.runNotebookExecution({
        sourceId: 'source-1',
        request: { mode: 'preview_extract' },
      });

      expect(
        customDetectorsService.buildRuntimeTagDetectors,
      ).not.toHaveBeenCalled();
      expect(runJob).toHaveBeenCalledWith(
        'source-1',
        expect.objectContaining({
          recipe: expect.objectContaining({ detectors: [] }),
        }),
        undefined,
        [],
      );
    });
  });

  /**
   * The runner cap counts across namespaces; the queue did not. A run finishing
   * in one namespace promoted only that namespace's queue, so a run queued
   * anywhere else waited for a completion in its own namespace that nothing
   * would ever produce.
   */
  describe('cross-namespace queue', () => {
    const originalCap = process.env.MAX_CONCURRENT_RUNNERS;
    afterEach(() => {
      if (originalCap === undefined) delete process.env.MAX_CONCURRENT_RUNNERS;
      else process.env.MAX_CONCURRENT_RUNNERS = originalCap;
    });

    const build = (oldest: unknown, running = 0) => {
      process.env.MAX_CONCURRENT_RUNNERS = '1';
      let store: Record<string, unknown> = {
        schemaName: 'ns_a',
        namespaceId: 'a',
      };
      const cls = {
        get: jest.fn((key: string) => store[key]),
        set: jest.fn((key: string, value: unknown) => {
          store[key] = value;
        }),
        run: jest.fn(async (fn: () => Promise<unknown>) => {
          const saved = store;
          store = {};
          try {
            return await fn();
          } finally {
            store = saved;
          }
        }),
      };
      const registry = {
        countRowsAcrossNamespaces: jest.fn().mockResolvedValue(running),
        findNextPendingRunner: jest.fn().mockResolvedValue(oldest),
      };
      const service = new CliRunnerService(
        {} as any,
        {} as any,
        new MaskedConfigCryptoService(),
        {} as any,
        {} as any,
        undefined,
        undefined,
        undefined,
        cls as any,
        registry as any,
      );
      const seen: Array<{ runnerId?: string; schema: unknown; slug: unknown }> =
        [];
      jest
        .spyOn(service as any, 'dequeuePendingRunnerInCurrentNamespace')
        .mockImplementation((runnerId?: unknown) => {
          seen.push({
            runnerId: runnerId as string | undefined,
            schema: cls.get('schemaName'),
            slug: cls.get('slug'),
          });
          return Promise.resolve();
        });
      return { service, cls, registry, seen };
    };

    const namespace = (id: string) => ({
      id,
      slug: `ws-${id}`,
      schemaName: `ns_${id}`,
    });

    it('promotes the oldest queued run from another namespace, inside that namespace', async () => {
      const { service, seen } = build({
        namespace: namespace('b'),
        runnerId: 'runner-b',
        triggeredAt: new Date('2026-09-14T11:36:44Z'),
      });

      await service.promotePendingRunners();

      expect(seen).toEqual([
        { runnerId: 'runner-b', schema: 'ns_b', slug: 'ws-b' },
      ]);
    });

    it('stays in the current context when the oldest queued run is local', async () => {
      const { service, cls, seen } = build({
        namespace: namespace('a'),
        runnerId: 'runner-a',
        triggeredAt: new Date(),
      });

      await service.promotePendingRunners();

      expect(cls.run).not.toHaveBeenCalled();
      expect(seen).toEqual([
        { runnerId: 'runner-a', schema: 'ns_a', slug: undefined },
      ]);
    });

    it('starts nothing while the instance-wide slots are full', async () => {
      const { service, registry, seen } = build(
        {
          namespace: namespace('b'),
          runnerId: 'runner-b',
          triggeredAt: new Date(),
        },
        1,
      );

      await service.promotePendingRunners();

      expect(registry.findNextPendingRunner).not.toHaveBeenCalled();
      expect(seen).toEqual([]);
    });

    it('does nothing when no namespace has a queued run', async () => {
      const { service, seen } = build(null);

      await service.promotePendingRunners();

      expect(seen).toEqual([]);
    });

    /**
     * A worker process that has just restarted, over an in-memory runners
     * table. Reconciliation, the instance-wide count and the queue lookup all
     * read the same rows, so a runner that promotion claims holds its slot
     * immediately, as it does in Postgres.
     */
    const restartedWorker = (options: {
      cap: number;
      runners: Array<Record<string, any>>;
      liveJobs?: string[];
    }) => {
      process.env.MAX_CONCURRENT_RUNNERS = String(options.cap);
      const rows = options.runners;
      const liveJobs = new Set(options.liveJobs ?? []);
      const crypto = new MaskedConfigCryptoService();
      const matches = (row: Record<string, any>, where: Record<string, any>) =>
        Object.entries(where).every(([key, expected]) => {
          if (expected && typeof expected === 'object') {
            if ('in' in expected) return expected.in.includes(row[key]);
            if ('lt' in expected) return row[key] < expected.lt;
          }
          return row[key] === expected;
        });
      const oldestFirst = (a: any, b: any) => a.triggeredAt - b.triggeredAt;
      // Answers asynchronously, like the client it stands in for.
      const query = <T>(fn: (args: any) => T) =>
        jest.fn((args: any) => Promise.resolve(fn(args)));
      const prisma: Record<string, any> = {
        runner: {
          findMany: query(({ where }) =>
            rows.filter((r) => matches(r, where)).map((r) => ({ ...r })),
          ),
          findUnique: query(({ where }) => {
            const found = rows.find((r) => r.id === where.id);
            return found ? { ...found } : null;
          }),
          findFirst: query(({ where, include }) => {
            const [head] = rows
              .filter((r) => matches(r, where))
              .sort(oldestFirst);
            if (!head) return null;
            return include?.source
              ? {
                  ...head,
                  source: {
                    id: head.sourceId,
                    config: crypto.encryptMaskedConfig({
                      type: 'POSTGRESQL',
                      required: { host: 'db.local', port: 5432 },
                    }),
                  },
                }
              : { ...head };
          }),
          update: query(({ where, data }) =>
            Object.assign(
              rows.find((r) => r.id === where.id)!,
              data,
            ),
          ),
          updateMany: query(({ where, data }) => {
            const hit = rows.filter((r) => matches(r, where));
            hit.forEach((r) => Object.assign(r, data));
            return { count: hit.length };
          }),
        },
        source: {
          // startRun marks a source RUNNING as soon as its run exists, queued
          // or not, and a terminal runner releases it.
          findMany: query(() =>
            rows
              .filter((r) =>
                [RunnerStatus.PENDING, RunnerStatus.RUNNING].includes(r.status),
              )
              .map((r) => ({
                id: r.sourceId,
                name: r.sourceId,
                currentRunnerId: r.id,
              })),
          ),
          update: jest.fn(),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
      };
      const store: Record<string, unknown> = {
        schemaName: 'ns_a',
        namespaceId: 'a',
      };
      const registry = {
        countRowsAcrossNamespaces: query(
          () => rows.filter((r) => r.status === RunnerStatus.RUNNING).length,
        ),
        findNextPendingRunner: query(() => {
          const [head] = rows
            .filter((r) => r.status === RunnerStatus.PENDING && !r.startedAt)
            .sort(oldestFirst);
          return head
            ? {
                namespace: namespace('a'),
                runnerId: head.id,
                triggeredAt: head.triggeredAt,
              }
            : null;
        }),
      };
      const service = new CliRunnerService(
        prisma as any,
        {} as any,
        crypto,
        {} as any,
        {
          initializeRunner: jest.fn().mockResolvedValue(undefined),
          finalizeRunner: jest.fn().mockResolvedValue(undefined),
        } as any,
        {
          isEnabled: () => true,
          isJobActive: query((jobName: string) => liveJobs.has(jobName)),
        } as any,
        undefined,
        undefined,
        { get: jest.fn((key: string) => store[key]) } as any,
        registry as any,
      );
      jest
        .spyOn(service as any, 'hydrateCustomDetectorsForRun')
        .mockImplementation((_sourceId: unknown, config: unknown) =>
          Promise.resolve(config),
        );
      const launched: string[] = [];
      jest
        .spyOn(service as any, 'executeCliAsync')
        .mockImplementation((runnerId: unknown) => {
          launched.push(runnerId as string);
          return Promise.resolve();
        });
      const row = (id: string) => rows.find((r) => r.id === id)!;
      return { service, launched, row };
    };

    const hoursAgo = (hours: number) =>
      new Date(Date.now() - hours * 60 * 60 * 1000);
    const queuedRunner = (id: string, queuedHoursAgo: number) => ({
      id,
      sourceId: `source-${id}`,
      status: RunnerStatus.PENDING,
      executionMode: RunnerExecutionMode.KUBERNETES,
      jobName: null,
      jobNamespace: null,
      triggeredAt: hoursAgo(queuedHoursAgo),
      startedAt: null,
    });
    const runningRunner = (id: string, jobName: string) => ({
      ...queuedRunner(id, 3),
      status: RunnerStatus.RUNNING,
      jobName,
      jobNamespace: 'classifyre-dev',
      startedAt: hoursAgo(3),
    });
    // Promotion after startup reconciliation is not awaited by it.
    const settle = () => new Promise((resolve) => setImmediate(resolve));

    it('keeps a run queued across a restart and starts it once a slot frees', async () => {
      // A queued run is only a row waiting for a slot, with no Job or process
      // that a restart could take down, yet startup failed it with "Runner was
      // left pending during application restart". On classifyre-dev a
      // `bun --watch` reload is a restart, so every run queued behind a long
      // scan died on the next API edit.
      const { service, launched, row } = restartedWorker({
        cap: 1,
        runners: [
          runningRunner('running', 'job-running'),
          queuedRunner('queued', 2),
        ],
        liveJobs: ['job-running'],
      });

      await service.reconcileOnStartup();
      await settle();

      expect(row('queued').status).toBe(RunnerStatus.PENDING);
      expect(row('queued').errorMessage).toBeUndefined();
      expect(row('running').status).toBe(RunnerStatus.RUNNING);
      expect(launched).toEqual([]);

      // The scan it was queued behind finishes.
      row('running').status = RunnerStatus.COMPLETED;
      await service.promotePendingRunners();

      expect(row('queued')).toMatchObject({
        status: RunnerStatus.RUNNING,
        startedAt: expect.any(Date),
      });
      expect(launched).toEqual(['queued']);
    });

    it('still fails a RUNNING runner whose Job vanished, and gives its slot to the queue', async () => {
      const { service, launched, row } = restartedWorker({
        cap: 1,
        runners: [runningRunner('lost', 'job-lost'), queuedRunner('queued', 2)],
        liveJobs: [],
      });

      await service.reconcileOnStartup();
      await settle();

      expect(row('lost')).toMatchObject({
        status: RunnerStatus.ERROR,
        errorMessage:
          'Runner was orphaned (application restarted while running)',
      });
      expect(row('queued').status).toBe(RunnerStatus.RUNNING);
      expect(launched).toEqual(['queued']);
    });

    it('fills every slot a restart freed, oldest queued run first', async () => {
      // A restart can free several slots at once -- every local scan dies with
      // the process. Promoting one per call left the others idle while runs
      // waited.
      const { service, launched, row } = restartedWorker({
        cap: 2,
        runners: [
          queuedRunner('newest', 1),
          queuedRunner('oldest', 3),
          queuedRunner('middle', 2),
        ],
      });

      await service.reconcileOnStartup();
      await settle();

      expect(launched).toEqual(['oldest', 'middle']);
      expect(row('newest').status).toBe(RunnerStatus.PENDING);
    });

    it('drops a queued run that has waited past the bound, saying why', async () => {
      const { service, launched, row } = restartedWorker({
        cap: 1,
        runners: [
          runningRunner('running', 'job-running'),
          queuedRunner('abandoned', 80),
          queuedRunner('queued', 2),
        ],
        liveJobs: ['job-running'],
      });

      await service.reconcileOnStartup();
      await settle();

      expect(row('abandoned')).toMatchObject({
        status: RunnerStatus.ERROR,
        completedAt: expect.any(Date),
        errorMessage:
          'Runner expired in the queue (waited more than 72 hours for a free runner slot)',
      });
      expect(row('queued').status).toBe(RunnerStatus.PENDING);
      expect(launched).toEqual([]);
    });

    it('does not fail a queued run when a live reconcile retires another runner', async () => {
      // reconcileStaleInFlight leaves PENDING rows alone, but whenever it
      // retired anything it re-checked every RUNNING source, and a source is
      // RUNNING while its run is queued -- so the queued run was failed there
      // instead, with no restart involved.
      const { service, row } = restartedWorker({
        cap: 1,
        runners: [runningRunner('lost', 'job-lost'), queuedRunner('queued', 2)],
        liveJobs: [],
      });

      await expect(service.reconcileStaleInFlight()).resolves.toBe(1);

      expect(row('lost').status).toBe(RunnerStatus.ERROR);
      expect(row('queued').status).toBe(RunnerStatus.PENDING);
    });
  });

  describe('SKIPPED runner asset status', () => {
    it('bulk-updates plain SKIPPED statuses via updateMany and stamps lastScannedAt only for PROCESSED', async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 2 });
      const update = jest.fn().mockResolvedValue({});
      const assetUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
      const prismaMock: any = {
        runner: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ id: 'run-1', sourceId: 'src-1' }),
        },
        runnerAsset: { updateMany, update },
        asset: { updateMany: assetUpdateMany },
        $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
      };
      const service = new (CliRunnerService as any)(prismaMock);

      await service.updateRunnerAssetStatuses('run-1', [
        { assetHash: 'h-1', status: 'SKIPPED' },
        { assetHash: 'h-2', status: 'SKIPPED' },
        { assetHash: 'h-3', status: 'PROCESSED', findingsTotal: 1 },
      ]);

      expect(updateMany).toHaveBeenCalledTimes(1);
      expect(updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { runnerId: 'run-1', assetHash: { in: ['h-1', 'h-2'] } },
          data: expect.objectContaining({ status: RunnerAssetStatus.SKIPPED }),
        }),
      );
      expect(update).toHaveBeenCalledTimes(1);
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            runnerId_assetHash: { runnerId: 'run-1', assetHash: 'h-3' },
          },
          data: expect.objectContaining({
            status: RunnerAssetStatus.PROCESSED,
          }),
        }),
      );
      // Only PROCESSED asset h-3 gets lastScannedAt stamped; SKIPPED h-1/h-2 never do.
      expect(assetUpdateMany).toHaveBeenCalledTimes(1);
      expect(assetUpdateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { sourceId: 'src-1', hash: { in: ['h-3'] } },
          data: { lastScannedAt: expect.any(Date) },
        }),
      );
    });

    it('reports skipped count alongside other statuses in getRunnerAssetProgress', async () => {
      const prismaMock: any = {
        runner: { findUnique: jest.fn().mockResolvedValue({ id: 'run-1' }) },
        runnerAsset: {
          groupBy: jest.fn().mockResolvedValue([
            { status: RunnerAssetStatus.PROCESSED, _count: 2 },
            { status: RunnerAssetStatus.SKIPPED, _count: 8 },
          ]),
        },
      };
      const service = new (CliRunnerService as any)(prismaMock);

      const progress = await service.getRunnerAssetProgress('run-1');

      expect(progress).toEqual({
        pending: 0,
        processing: 0,
        processed: 2,
        skipped: 8,
        error: 0,
        total: 10,
      });
    });
  });

  describe('writeNotebookFiles', () => {
    it('writes S3-backed and legacy Postgres uploaded files to the notebook directory', async () => {
      const prismaMock: any = {
        uploadedSourceFile: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'file-s3',
              fileName: 'from-s3.csv',
              storageKey: 'ns_1/src-1/file-s3',
              data: null,
            },
            {
              id: 'file-legacy',
              fileName: 'legacy.txt',
              storageKey: null,
              data: new Uint8Array(Buffer.from('legacy-bytes')),
            },
          ]),
        },
      };
      const sourceFileStorage = {
        get: jest.fn().mockResolvedValue(Buffer.from('s3-bytes')),
      };
      const service = new (CliRunnerService as any)(
        prismaMock,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        sourceFileStorage,
      );

      const dir: string = await service.writeNotebookFiles('src-1');
      try {
        expect(sourceFileStorage.get).toHaveBeenCalledWith(
          'ns_1/src-1/file-s3',
        );
        expect(await fs.readFile(`${dir}/from-s3.csv`, 'utf8')).toBe(
          's3-bytes',
        );
        expect(await fs.readFile(`${dir}/legacy.txt`, 'utf8')).toBe(
          'legacy-bytes',
        );
      } finally {
        await fs.rm(dir, { recursive: true, force: true });
      }
    });
  });
});

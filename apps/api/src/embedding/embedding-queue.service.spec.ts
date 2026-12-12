import { EmbeddingQueueService } from './embedding-queue.service';
import { embeddingContentHash } from './embedding-text';

describe('EmbeddingQueueService', () => {
  const boss = {
    createQueue: jest.fn(),
    work: jest.fn(),
    insert: jest.fn(),
    send: jest.fn(),
    getQueueStats: jest.fn(),
    deleteQueue: jest.fn(),
  };
  const prisma = {
    finding: { findMany: jest.fn(), update: jest.fn() },
    assetChunk: { findMany: jest.fn() },
    glossaryTerm: { findMany: jest.fn(), update: jest.fn() },
    embeddingSpace: { findUnique: jest.fn(), findFirst: jest.fn() },
    $queryRaw: jest.fn(),
  };
  const config = {
    enabled: true,
    batchSize: 32,
    workerConcurrency: 1,
    retrySeconds: 30,
    autoBackfill: false,
    provider: 'transformers-js',
    model: 'Xenova/all-MiniLM-L6-v2',
  };
  const provider = {
    embedMany: jest.fn(),
    status: jest.fn().mockReturnValue({
      workerDisabled: false,
      requestErrorCount: 0,
      lastRequestError: null,
      lastRequestErrorAt: null,
    }),
  };
  const embeddings = {
    configuredSpace: jest.fn(),
    missingHashes: jest.fn(),
    putVectors: jest.fn(),
    recalibrateSpace: jest.fn(),
  };
  const pgBoss = { getBossAsync: jest.fn(), work: jest.fn() };
  const capability = { ensureReady: jest.fn() };
  // Simple CLS stub: a single fixed namespace, synchronous run().
  const cls = {
    get: () => 'ns_test',
    set: () => undefined,
    run: (fn: () => unknown) => fn(),
  };

  const service = new EmbeddingQueueService(
    prisma as never,
    config as never,
    provider as never,
    embeddings as never,
    pgBoss as never,
    capability as never,
    cls as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    capability.ensureReady.mockResolvedValue(undefined);
    pgBoss.getBossAsync.mockResolvedValue(boss);
    // The worker registers handlers via PgBossService.work(); delegate to the
    // underlying boss.work mock so existing call-inspection assertions hold.
    pgBoss.work.mockImplementation((q, o, h) => boss.work(q, o, h));
    boss.createQueue.mockResolvedValue(undefined);
    boss.deleteQueue.mockResolvedValue(undefined);
    boss.work.mockResolvedValue(undefined);
    boss.insert.mockResolvedValue([]);
    embeddings.configuredSpace.mockResolvedValue({
      id: '9c85727f-8b6f-4de0-aee6-08a96b57f79b',
    });
    prisma.finding.findMany.mockResolvedValue([]);
    prisma.assetChunk.findMany.mockResolvedValue([]);
    prisma.glossaryTerm.findMany.mockResolvedValue([]);
    embeddings.missingHashes.mockResolvedValue([]);
    embeddings.putVectors.mockResolvedValue({ created: 0, received: 0 });
    embeddings.recalibrateSpace.mockResolvedValue({ analyzed: 0 });
    boss.send.mockResolvedValue('job-id');
    prisma.embeddingSpace.findUnique.mockResolvedValue(null);
    boss.getQueueStats.mockResolvedValue([
      {
        queuedCount: 0,
        activeCount: 0,
        deferredCount: 0,
        totalCount: 0,
        capturedOn: new Date(),
      },
    ]);
  });

  it('probes pgvector before registering the persistent distributed worker', async () => {
    await service.registerForNamespace();

    expect(capability.ensureReady).toHaveBeenCalledTimes(1);
    expect(boss.createQueue).toHaveBeenCalledWith(
      'semantic-embeddings-9c85727f-8b6f-4de0-aee6-08a96b57f79b',
      { policy: 'exclusive' },
    );
    expect(boss.work).toHaveBeenCalledWith(
      'semantic-embeddings-9c85727f-8b6f-4de0-aee6-08a96b57f79b',
      expect.objectContaining({
        batchSize: 32,
        localConcurrency: 1,
        groupConcurrency: 1,
      }),
      expect.any(Function),
    );
    expect(capability.ensureReady.mock.invocationCallOrder[0]).toBeLessThan(
      boss.createQueue.mock.invocationCallOrder[0],
    );
  });

  it('rebinds when the embedding space has been replaced', async () => {
    // A settings change purges every space and binds a new one, and the queue
    // name is derived from the space id. Binding once per process left the
    // enqueuing pod writing to the retired space's queue while the worker
    // listened on the new one: 19,035 jobs accumulated under a name nothing
    // worked and the corpus stayed at zero vectors. Two pods make this
    // unavoidable — the rebuild only clears the cache in the pod that served
    // the request.
    await service.registerForNamespace();
    expect(boss.work).toHaveBeenCalledWith(
      'semantic-embeddings-9c85727f-8b6f-4de0-aee6-08a96b57f79b',
      expect.anything(),
      expect.any(Function),
    );

    embeddings.configuredSpace.mockResolvedValue({ id: 'b'.repeat(8) });
    await service.registerForNamespace();

    expect(boss.createQueue).toHaveBeenCalledWith(
      `semantic-embeddings-${'b'.repeat(8)}`,
      { policy: 'exclusive' },
    );
    // And the orphaned queue goes, so its depth stops being reported as work
    // that is about to happen.
    expect(boss.deleteQueue).toHaveBeenCalledWith(
      'semantic-embeddings-9c85727f-8b6f-4de0-aee6-08a96b57f79b',
    );
  });

  it('does not rebind while the space is unchanged', async () => {
    await service.registerForNamespace();
    boss.createQueue.mockClear();
    boss.deleteQueue.mockClear();

    await service.registerForNamespace();

    expect(boss.deleteQueue).not.toHaveBeenCalled();
  });

  it('persists one deduplicated job per content hash', async () => {
    await service.registerForNamespace();
    service.enqueue([
      { hash: 'a'.repeat(64), text: '  repeated   text ' },
      { hash: 'a'.repeat(64), text: 'repeated text' },
    ]);
    await new Promise((resolve) => setImmediate(resolve));

    // Chunks travel grouped: one queue row carries many hashes, so the
    // backlog stays small enough for pg-boss to fetch cheaply. The text is
    // deliberately absent — the handler reads it back from the row the hash
    // was taken over.
    expect(boss.insert).toHaveBeenCalledWith(
      'semantic-embeddings-9c85727f-8b6f-4de0-aee6-08a96b57f79b',
      [
        expect.objectContaining({
          data: {
            spaceId: '9c85727f-8b6f-4de0-aee6-08a96b57f79b',
            hashes: ['a'.repeat(64)],
          },
          singletonKey: expect.any(String),
        }),
      ],
    );
  });

  it('batches missing jobs through the provider and content-addressed store', async () => {
    await service.registerForNamespace();
    const handler = boss.work.mock.calls[0][2] as (
      jobs: Array<{
        data: { spaceId: string; hash: string; text: string };
      }>,
    ) => Promise<void>;
    embeddings.missingHashes.mockResolvedValue(['b'.repeat(64)]);
    provider.embedMany.mockResolvedValue([[1, 0, 0]]);

    await handler([
      {
        data: {
          spaceId: '9c85727f-8b6f-4de0-aee6-08a96b57f79b',
          hash: 'a'.repeat(64),
          text: 'already stored',
        },
      },
      {
        data: {
          spaceId: '9c85727f-8b6f-4de0-aee6-08a96b57f79b',
          hash: 'b'.repeat(64),
          text: 'needs embedding',
        },
      },
    ]);

    expect(provider.embedMany).toHaveBeenCalledWith(
      ['needs embedding'],
      expect.anything(),
    );
    expect(embeddings.missingHashes).toHaveBeenCalledWith(
      ['a'.repeat(64), 'b'.repeat(64)],
      '9c85727f-8b6f-4de0-aee6-08a96b57f79b',
    );
    expect(embeddings.putVectors).toHaveBeenCalledWith({
      spaceId: '9c85727f-8b6f-4de0-aee6-08a96b57f79b',
      items: [{ contentHash: 'b'.repeat(64), vector: [1, 0, 0] }],
    });
  });

  it('ignores jobs from another model space', async () => {
    await service.registerForNamespace();
    const handler = boss.work.mock.calls[0][2] as (
      jobs: Array<{
        data: { spaceId: string; hash: string; text: string };
      }>,
    ) => Promise<void>;

    await handler([
      {
        data: {
          spaceId: '3e4e92c3-f845-4d89-9f51-d88f8654d307',
          hash: 'c'.repeat(64),
          text: 'wrong coordinate space',
        },
      },
    ]);

    expect(provider.embedMany).not.toHaveBeenCalled();
    expect(embeddings.putVectors).not.toHaveBeenCalled();
  });

  it('schedules a debounced recalibration after new vectors are stored', async () => {
    await service.registerForNamespace();
    const handler = boss.work.mock.calls[0][2] as (
      jobs: Array<{
        data: { spaceId: string; hash: string; text: string };
      }>,
    ) => Promise<void>;
    embeddings.missingHashes.mockResolvedValue(['b'.repeat(64)]);
    provider.embedMany.mockResolvedValue([[1, 0, 0]]);

    await handler([
      {
        data: {
          spaceId: '9c85727f-8b6f-4de0-aee6-08a96b57f79b',
          hash: 'b'.repeat(64),
          text: 'needs embedding',
        },
      },
    ]);
    await new Promise((resolve) => setImmediate(resolve));

    expect(boss.send).toHaveBeenCalledWith(
      'semantic-recalibrate-9c85727f-8b6f-4de0-aee6-08a96b57f79b',
      { spaceId: '9c85727f-8b6f-4de0-aee6-08a96b57f79b' },
      expect.objectContaining({
        singletonKey: '9c85727f-8b6f-4de0-aee6-08a96b57f79b',
        startAfter: expect.any(Number),
      }),
    );
  });

  it('defers recalibration while inference jobs are still pending', async () => {
    await service.registerForNamespace();
    const recalibrate = boss.work.mock.calls[1][2] as () => Promise<void>;
    boss.getQueueStats.mockResolvedValue([
      {
        queuedCount: 3,
        activeCount: 1,
        deferredCount: 0,
        totalCount: 4,
        capturedOn: new Date(),
      },
    ]);

    await recalibrate();

    expect(embeddings.recalibrateSpace).not.toHaveBeenCalled();
    expect(boss.send).toHaveBeenCalledWith(
      'semantic-recalibrate-9c85727f-8b6f-4de0-aee6-08a96b57f79b',
      expect.anything(),
      expect.anything(),
    );
    expect(boss.send.mock.calls.at(-1)?.[2]).not.toHaveProperty('singletonKey');
  });

  /**
   * Waiting for a stable space is right in principle and starved in practice.
   * A source in CATCH_UP finishes a scan every couple of minutes and each one
   * enqueues thousands of embedding jobs, so `pending > 0` was permanently true
   * and the pass deferred itself forever: a live instance sat at 27% evidence
   * coverage (35,667 analyses against 131,905 open findings) with every
   * investigation agent standing down for want of scores.
   */
  // The deferral counter lives on per-namespace runtime state that outlives a
  // single test, so these build their own service rather than inheriting a
  // count from whatever ran before them.
  const backlogged = async () => {
    const own = new EmbeddingQueueService(
      prisma as never,
      config as never,
      provider as never,
      embeddings as never,
      pgBoss as never,
      capability as never,
      cls as never,
    );
    await own.registerForNamespace();
    boss.getQueueStats.mockResolvedValue([
      {
        queuedCount: 5000,
        activeCount: 1,
        deferredCount: 0,
        totalCount: 5001,
        capturedOn: new Date(),
      },
    ]);
    return boss.work.mock.calls.at(-1)?.[2] as () => Promise<void>;
  };

  it('stops deferring once ingestion is outpacing inference', async () => {
    const recalibrate = await backlogged();

    // Five deferrals of grace at the 120s debounce — ten minutes.
    for (let attempt = 0; attempt < 5; attempt++) {
      await recalibrate();
      expect(embeddings.recalibrateSpace).not.toHaveBeenCalled();
    }

    await recalibrate();

    expect(embeddings.recalibrateSpace).toHaveBeenCalledTimes(1);
  });

  it('restores the full grace period after a pass runs', async () => {
    const recalibrate = await backlogged();
    for (let attempt = 0; attempt < 6; attempt++) await recalibrate();
    expect(embeddings.recalibrateSpace).toHaveBeenCalledTimes(1);

    // The counter resets, so the next pass defers again rather than running
    // back-to-back against a queue that is still draining.
    await recalibrate();

    expect(embeddings.recalibrateSpace).toHaveBeenCalledTimes(1);
  });

  it('reports whether recalibration was actually scheduled', async () => {
    await service.registerForNamespace();
    expect(await service.scheduleRecalibration()).toBe(true);

    boss.send.mockResolvedValueOnce(null);
    expect(await service.scheduleRecalibration()).toBe(false);
  });

  it('binds the queues before scheduling from a process that registered no worker', async () => {
    // An `api` pod: the worker owns the queues, the request lands here.
    const apiPod = new EmbeddingQueueService(
      prisma as never,
      config as never,
      provider as never,
      embeddings as never,
      pgBoss as never,
      capability as never,
      cls as never,
    );
    boss.send.mockResolvedValueOnce('job-1');

    expect(await apiPod.scheduleRecalibration()).toBe(true);
    expect(boss.send).toHaveBeenCalledWith(
      'semantic-recalibrate-9c85727f-8b6f-4de0-aee6-08a96b57f79b',
      { spaceId: '9c85727f-8b6f-4de0-aee6-08a96b57f79b' },
      expect.any(Object),
    );
  });

  it('reports the active space and a live worker from a process that registered none', async () => {
    const spaceId = '9c85727f-8b6f-4de0-aee6-08a96b57f79b';
    const registry = {
      listRows: jest
        .fn()
        .mockResolvedValue([
          { queue: `semantic-embeddings-${spaceId}`, status: 'idle' },
        ]),
    };
    const apiPod = new EmbeddingQueueService(
      prisma as never,
      config as never,
      provider as never,
      embeddings as never,
      pgBoss as never,
      capability as never,
      cls as never,
      undefined,
      registry as never,
    );
    prisma.embeddingSpace.findFirst.mockResolvedValue({ id: spaceId });
    prisma.$queryRaw.mockResolvedValue([{ count: 786n }]);
    boss.getQueueStats.mockResolvedValue([
      {
        queuedCount: 0,
        activeCount: 0,
        deferredCount: 0,
        capturedOn: new Date(),
      },
    ]);

    const status = await apiPod.status();

    expect(status.spaceId).toBe(spaceId);
    expect(status.embeddedRows).toBe(786);
    expect(status.workerRegistered).toBe(true);
    expect(registry.listRows).toHaveBeenCalledWith('ns_test');
  });

  it('reports no worker when its heartbeat has gone stale', async () => {
    const spaceId = '9c85727f-8b6f-4de0-aee6-08a96b57f79b';
    const registry = {
      listRows: jest
        .fn()
        .mockResolvedValue([
          { queue: `semantic-embeddings-${spaceId}`, status: 'stale' },
        ]),
    };
    const apiPod = new EmbeddingQueueService(
      prisma as never,
      config as never,
      provider as never,
      embeddings as never,
      pgBoss as never,
      capability as never,
      cls as never,
      undefined,
      registry as never,
    );
    prisma.embeddingSpace.findFirst.mockResolvedValue({ id: spaceId });
    prisma.$queryRaw.mockResolvedValue([{ count: 0n }]);
    boss.getQueueStats.mockResolvedValue([
      {
        queuedCount: 0,
        activeCount: 0,
        deferredCount: 0,
        capturedOn: new Date(),
      },
    ]);

    expect((await apiPod.status()).workerRegistered).toBe(false);
  });

  it('recalibrates the whole space once the inference queue drains', async () => {
    await service.registerForNamespace();
    const recalibrate = boss.work.mock.calls[1][2] as () => Promise<void>;

    await recalibrate();

    expect(embeddings.recalibrateSpace).toHaveBeenCalledWith(
      '9c85727f-8b6f-4de0-aee6-08a96b57f79b',
    );
    expect((await service.status()).lastRecalibratedAt).toBeDefined();
  });

  it('backfills existing glossary terms into the active embedding space', async () => {
    await service.registerForNamespace();
    prisma.glossaryTerm.findMany
      .mockResolvedValueOnce([
        {
          id: 'term-1',
          term: 'Jane Doe',
          aliases: ['J. Doe'],
          notes: 'Person of interest',
          embedContentHash: null,
        },
      ])
      .mockResolvedValueOnce([]);
    embeddings.missingHashes.mockImplementation((hashes) =>
      Promise.resolve(hashes),
    );

    service.requestBackfill();
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));

    expect(prisma.glossaryTerm.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'term-1' },
        data: { embedContentHash: expect.any(String) },
      }),
    );
    // The payload carries the hash, so what is asserted is that the term,
    // its aliases and its notes were joined and normalized into exactly the
    // text the handler will reconstruct when it reads the row back.
    expect(boss.insert).toHaveBeenCalledWith(
      'semantic-embeddings-9c85727f-8b6f-4de0-aee6-08a96b57f79b',
      expect.arrayContaining([
        expect.objectContaining({
          data: expect.objectContaining({
            hashes: expect.arrayContaining([
              embeddingContentHash('Jane Doe J. Doe Person of interest'),
            ]),
          }),
        }),
      ]),
    );
  });
});

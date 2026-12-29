import { WorkflowScanService, resultScanConfig } from './workflow-scan.service';

describe('how results are scanned', () => {
  const build = (caller = 'ada', storage: object | null = null) => {
    const stored: { config: unknown } = { config: resultScanConfig() };
    const startRun = jest.fn(() => Promise.resolve({ id: 'scan-1' }));
    const describeEvent = jest.fn();
    const service = new WorkflowScanService(
      {
        workflow: {
          findUnique: () =>
            Promise.resolve({
              id: 'w1',
              name: 'Revenue',
              ownerSub: 'ada',
              sourceId: 's1',
              storagePlaceId: storage && 'p1',
            }),
        },
        customDetector: {
          findMany: () =>
            Promise.resolve([{ id: 'det-1', name: 'Order number' }]),
        },
        storagePlace: {
          findUnique: () => Promise.resolve({ source: storage }),
        },
        source: {
          findUniqueOrThrow: () => Promise.resolve(stored),
          update: ({ data }: { data: { config: unknown } }) => {
            stored.config = data.config;
            return Promise.resolve(stored);
          },
        },
      } as never,
      {
        callerSubOrThrow: () => caller,
        callerRef: () => `user:${caller}`,
      } as never,
      {
        validate: (_type: string, config: Record<string, unknown>) => config,
      } as never,
      { sanitizeSourceConfigDetectors: jest.fn() } as never,
      { startRun } as never,
      { describe: describeEvent } as never,
    );
    return { service, stored, startRun, describeEvent };
  };

  it('starts with personal data and secrets, in 200 rows', async () => {
    const { service } = build();
    expect(await service.settings('w1')).toEqual({
      detectors: [
        { type: 'PII', enabled: true },
        { type: 'SECRETS', enabled: true },
      ],
      customDetectors: [],
      rows: 200,
      storage: null,
    });
  });

  it('names what the storage of the results adds', async () => {
    const { service } = build('ada', {
      id: 'lake',
      name: 'Lake',
      config: {
        detectors: [
          { type: 'YARA' },
          { type: 'PII', enabled: false },
          { type: 'CUSTOM', custom_detector_key: 'k' },
        ],
        custom_detectors: ['det-9'],
      },
    });
    expect((await service.settings('w1')).storage).toEqual({
      sourceId: 'lake',
      sourceName: 'Lake',
      detectors: ['YARA'],
      customDetectors: 2,
    });
  });

  it('adds detectors and says what changed', async () => {
    const { service, stored, describeEvent } = build();
    const saved = await service.save('w1', {
      detectors: [{ type: 'YARA', enabled: true }],
      customDetectors: ['det-1', 'det-gone'],
      rows: null,
    });
    expect(saved.rows).toBeNull();
    expect(stored.config).toMatchObject({
      type: 'WORKFLOW',
      sampling: { strategy: 'ALL' },
      custom_detectors: ['det-1', 'det-gone'],
    });
    expect(describeEvent).toHaveBeenCalledWith('w1', {
      entityName: 'Revenue',
      changes: [
        {
          field: 'detectors',
          from: 'PII, SECRETS',
          to: 'PII, SECRETS, YARA, Order number, det-gone',
        },
        { field: 'rows scanned', from: '200', to: 'all' },
      ],
    });
  });

  it('never switches personal data and secrets off, and records other settings', async () => {
    const { service, describeEvent } = build();
    const { detectors } = await service.save('w1', {
      detectors: [
        { type: 'pii', enabled: false, config: { confidence_threshold: 0.5 } },
      ],
      customDetectors: [],
      rows: 500,
    });
    expect(detectors).toEqual([
      { type: 'PII', enabled: true, config: { confidence_threshold: 0.5 } },
      { type: 'SECRETS', enabled: true },
    ]);
    expect(describeEvent).toHaveBeenCalledWith('w1', {
      entityName: 'Revenue',
      changes: [
        { field: 'rows scanned', from: '200', to: '500' },
        { field: 'detector settings', from: null, to: 'PII' },
      ],
    });
  });

  it('scans the results again', async () => {
    const { service, startRun } = build();
    expect(await service.scan('w1')).toEqual({ runnerId: 'scan-1' });
    expect(startRun).toHaveBeenCalledWith(
      's1',
      'MANUAL',
      'user:ada',
      false,
      {},
    );
  });

  it('is up to the owner: a detector reads rows others may not see', async () => {
    const { service, startRun } = build('eve');
    await expect(
      service.save('w1', { detectors: [], customDetectors: [], rows: 200 }),
    ).rejects.toThrow('Only its owner');
    await expect(service.scan('w1')).rejects.toThrow('Only its owner');
    expect(startRun).not.toHaveBeenCalled();
  });
});

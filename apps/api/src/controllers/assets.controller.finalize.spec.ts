import { AssetType } from '@prisma/client';
import { SourceAssetsController } from './assets.controller';

describe('SourceAssetsController.finalizeIngest cursor persistence order', () => {
  const buildController = (shouldFail: boolean) => {
    const callOrder: string[] = [];
    const assetService: any = {
      finalizeIngestRun: jest.fn().mockImplementation(() => {
        callOrder.push('finalizeIngestRun');
        if (shouldFail) {
          return Promise.reject(new Error('DB finalize failed'));
        }
        return Promise.resolve({ deleted: 0 });
      }),
      recordRunSamplingCursor: jest.fn().mockImplementation(() => {
        callOrder.push('recordRunSamplingCursor');
        return Promise.resolve();
      }),
      recordScanCacheSavings: jest.fn().mockResolvedValue(undefined),
      recordRelationshipOutcome: jest.fn().mockResolvedValue(undefined),
    };
    const sourceService: any = {
      source: jest.fn().mockResolvedValue({
        id: 'src-1',
        type: AssetType.CUSTOM,
        config: { sampling: { strategy: 'ALL', rows_per_page: 100 } },
        degradedDetectors: null,
      }),
      updateSamplingCursor: jest.fn().mockImplementation(() => {
        callOrder.push('updateSamplingCursor');
        return Promise.resolve();
      }),
      acknowledgeSamplingFingerprint: jest.fn().mockImplementation(() => {
        callOrder.push('acknowledgeSamplingFingerprint');
        return Promise.resolve();
      }),
      updateDegradedDetectors: jest.fn().mockResolvedValue(undefined),
    };
    const controller = new SourceAssetsController(
      assetService,
      sourceService,
      {} as any,
    );
    return { controller, assetService, sourceService, callOrder };
  };

  it('does NOT persist samplingCursor when finalizeIngestRun throws', async () => {
    const { controller, sourceService, assetService } = buildController(true);

    await expect(
      controller.finalizeIngest('src-1', {
        runnerId: 'run-1',
        seenHashes: ['h-1'],
        samplingCursor: { objects: { head: { rank: 10, id: 'a' } } },
        samplingFingerprint: 'fp-1',
      } as any),
    ).rejects.toThrow('DB finalize failed');

    expect(sourceService.updateSamplingCursor).not.toHaveBeenCalled();
    expect(assetService.recordRunSamplingCursor).not.toHaveBeenCalled();
    expect(sourceService.acknowledgeSamplingFingerprint).not.toHaveBeenCalled();
  });

  it('persists samplingCursor only AFTER finalizeIngestRun succeeds', async () => {
    const { controller, sourceService, callOrder } = buildController(false);

    await controller.finalizeIngest('src-1', {
      runnerId: 'run-1',
      seenHashes: ['h-1'],
      samplingCursor: { objects: { head: { rank: 10, id: 'a' } } },
      samplingFingerprint: 'fp-1',
    });

    expect(sourceService.updateSamplingCursor).toHaveBeenCalledTimes(1);
    expect(callOrder.indexOf('finalizeIngestRun')).toBe(0);
    expect(callOrder.indexOf('updateSamplingCursor')).toBeGreaterThan(
      callOrder.indexOf('finalizeIngestRun'),
    );
  });

  it('forgets the cached SQL catalog once the run is in, before the post-scan checks', async () => {
    const { assetService, sourceService, callOrder } = buildController(false);
    const catalog = {
      invalidate: jest.fn(() => callOrder.push('invalidate')),
    };
    const quality = {
      afterScan: jest.fn(() => {
        callOrder.push('afterScan');
        return Promise.resolve();
      }),
    };
    const controller = new SourceAssetsController(
      assetService,
      sourceService,
      {} as any,
      undefined,
      quality as any,
      catalog as any,
    );

    await controller.finalizeIngest('src-1', {
      runnerId: 'run-1',
      seenHashes: [],
    });

    // A table the scan just found is in the catalog at once, not 30 s later.
    expect(catalog.invalidate).toHaveBeenCalledTimes(1);
    expect(callOrder.indexOf('invalidate')).toBeGreaterThan(
      callOrder.indexOf('finalizeIngestRun'),
    );
    expect(callOrder.indexOf('invalidate')).toBeLessThan(
      callOrder.indexOf('afterScan'),
    );
  });
});

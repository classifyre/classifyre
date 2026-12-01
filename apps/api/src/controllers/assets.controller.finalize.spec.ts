import { AssetType } from '@prisma/client';
import { SourceAssetsController } from './assets.controller';

describe('SourceAssetsController.finalizeIngest cursor persistence order', () => {
  const buildController = (shouldFail: boolean) => {
    const callOrder: string[] = [];
    const assetService: any = {
      finalizeIngestRun: jest.fn().mockImplementation(async () => {
        callOrder.push('finalizeIngestRun');
        if (shouldFail) {
          throw new Error('DB finalize failed');
        }
        return { deleted: 0 };
      }),
      recordRunSamplingCursor: jest.fn().mockImplementation(async () => {
        callOrder.push('recordRunSamplingCursor');
      }),
      recordScanCacheSavings: jest.fn().mockResolvedValue(undefined),
      recordRelationshipOutcome: jest.fn().mockResolvedValue(undefined),
    };
    const sourceService: any = {
      source: jest.fn().mockResolvedValue({
        id: 'src-1',
        type: AssetType.S3_COMPATIBLE_STORAGE,
        config: { sampling: { strategy: 'AUTOMATIC', rows_per_page: 100 } },
        degradedDetectors: null,
      }),
      updateSamplingCursor: jest.fn().mockImplementation(async () => {
        callOrder.push('updateSamplingCursor');
      }),
      acknowledgeSamplingFingerprint: jest.fn().mockImplementation(async () => {
        callOrder.push('acknowledgeSamplingFingerprint');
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
    } as any);

    expect(sourceService.updateSamplingCursor).toHaveBeenCalledTimes(1);
    expect(callOrder.indexOf('finalizeIngestRun')).toBe(0);
    expect(callOrder.indexOf('updateSamplingCursor')).toBeGreaterThan(
      callOrder.indexOf('finalizeIngestRun'),
    );
  });
});

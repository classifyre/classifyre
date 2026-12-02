import { Test, TestingModule } from '@nestjs/testing';
import { SourceAssetsController } from './assets.controller';
import { AssetService } from '../asset.service';
import { SourceService } from '../source.service';
import { ValidationService } from '../validation.service';
import { READS_ONLY_KEY } from '../reads-only.decorator';
import { INTERNAL_ONLY_KEY } from '../internal-only.decorator';

describe('SourceAssetsController', () => {
  let controller: SourceAssetsController;

  const assetService = {
    listAssets: jest.fn(),
    bulkIngest: jest.fn(),
    finalizeIngestRun: jest.fn(),
    recordScanCacheSavings: jest.fn(),
    recordRunSamplingCursor: jest.fn().mockResolvedValue(undefined),
    recordRelationshipOutcome: jest.fn().mockResolvedValue({
      failed: 0,
      lost: 0,
      errors: [],
    }),
  };
  const sourceService = {
    source: jest.fn(),
    updateSamplingCursor: jest.fn(),
    updateDegradedDetectors: jest.fn(),
    acknowledgeSamplingFingerprint: jest.fn().mockResolvedValue(undefined),
  };
  const validationService = {
    validateOutput: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SourceAssetsController],
      providers: [
        { provide: AssetService, useValue: assetService },
        { provide: SourceService, useValue: sourceService },
        { provide: ValidationService, useValue: validationService },
      ],
    }).compile();

    controller = module.get(SourceAssetsController);
  });

  it('passes finalizeRun through to bulk ingest service', async () => {
    sourceService.source.mockResolvedValue({
      id: 'source-1',
      type: 'CONFLUENCE',
    });
    assetService.bulkIngest.mockResolvedValue({ created: 1, updated: 0 });

    await controller.bulkIngest('source-1', {
      runnerId: 'runner-1',
      assets: [{ hash: 'h1' }],
      finalizeRun: false,
    });

    expect(validationService.validateOutput).toHaveBeenCalledWith(
      'CONFLUENCE',
      {
        hash: 'h1',
      },
    );
    expect(assetService.bulkIngest).toHaveBeenCalledWith(
      'source-1',
      'runner-1',
      [{ hash: 'h1' }],
      { finalizeRun: false, isFullScan: false },
    );
  });

  it('finalizes ingest run via finalize endpoint', async () => {
    sourceService.source.mockResolvedValue({
      id: 'source-1',
      type: 'CONFLUENCE',
    });
    assetService.finalizeIngestRun.mockResolvedValue({ deleted: 2 });

    await controller.finalizeIngest('source-1', {
      runnerId: 'runner-1',
      seenHashes: ['h1'],
    });

    expect(assetService.finalizeIngestRun).toHaveBeenCalledWith(
      'source-1',
      'runner-1',
      ['h1'],
      false,
      false,
    );
    expect(sourceService.updateSamplingCursor).not.toHaveBeenCalled();
  });

  it('persists the sent sampling cursor on a clean CUSTOM notebook run', async () => {
    sourceService.source.mockResolvedValue({
      id: 'source-1',
      type: 'CUSTOM',
    });
    assetService.finalizeIngestRun.mockResolvedValue({ deleted: 0 });
    const cursor = { objects: { v: 1 } };

    await controller.finalizeIngest('source-1', {
      runnerId: 'runner-1',
      seenHashes: ['h1'],
      samplingCursor: cursor,
    });

    expect(sourceService.updateSamplingCursor).toHaveBeenCalledWith(
      'source-1',
      cursor,
    );
  });

  it('remembers degraded detectors across runs and clears them on a clean run', async () => {
    sourceService.source.mockResolvedValue({
      id: 'source-1',
      type: 'LOCAL_FOLDER',
      degradedDetectors: ['CUSTOM::old_detector'],
    });
    assetService.finalizeIngestRun.mockResolvedValue({ deleted: 0 });

    await controller.finalizeIngest('source-1', {
      runnerId: 'runner-2',
      seenHashes: ['h1'],
      detectorsDegraded: ['CUSTOM::ticket_triage'],
    });

    expect(sourceService.updateDegradedDetectors).toHaveBeenCalledWith(
      'source-1',
      ['CUSTOM::old_detector', 'CUSTOM::ticket_triage'],
    );
    expect(sourceService.updateSamplingCursor).not.toHaveBeenCalled();

    sourceService.source.mockResolvedValue({
      id: 'source-1',
      type: 'LOCAL_FOLDER',
      degradedDetectors: ['CUSTOM::ticket_triage'],
    });

    await controller.finalizeIngest('source-1', {
      runnerId: 'runner-3',
      seenHashes: ['h1'],
    });

    expect(sourceService.updateDegradedDetectors).toHaveBeenLastCalledWith(
      'source-1',
      null,
    );
  });

  it('leaves a notebook source cursor alone across the degraded episode', async () => {
    // A CUSTOM source keeps its own resume state in the cursor; only it can
    // decide what a degraded run means for its position.
    sourceService.source.mockResolvedValue({
      id: 'source-1',
      type: 'CUSTOM',
      degradedDetectors: ['CUSTOM::ticket_triage'],
    });
    assetService.finalizeIngestRun.mockResolvedValue({ deleted: 0 });

    await controller.finalizeIngest('source-1', {
      runnerId: 'runner-1',
      seenHashes: ['h1'],
      samplingCursor: { notebook: { offset: 3 } },
      detectorsDegraded: ['CUSTOM::ticket_triage'],
    });
    expect(sourceService.updateSamplingCursor).toHaveBeenCalledWith(
      'source-1',
      { notebook: { offset: 3 } },
    );

    await controller.finalizeIngest('source-1', {
      runnerId: 'runner-2',
      seenHashes: ['h1'],
      samplingCursor: { notebook: { offset: 4 } },
    });
    expect(sourceService.updateSamplingCursor).toHaveBeenLastCalledWith(
      'source-1',
      { notebook: { offset: 4 } },
    );
    expect(sourceService.updateDegradedDetectors).toHaveBeenLastCalledWith(
      'source-1',
      null,
    );
  });

  it('treats ALL sampling as a full scan (enables deletion)', async () => {
    sourceService.source.mockResolvedValue({
      id: 'source-1',
      type: 'POSTGRESQL',
      config: { sampling: { strategy: 'ALL' } },
    });
    assetService.finalizeIngestRun.mockResolvedValue({ deleted: 3 });

    await controller.finalizeIngest('source-1', {
      runnerId: 'runner-1',
      seenHashes: ['h1'],
    });

    expect(assetService.finalizeIngestRun).toHaveBeenCalledWith(
      'source-1',
      'runner-1',
      ['h1'],
      true,
      true,
    );
  });

  it('a cohort run under ALL retires no absent asset, but its scanned assets were read whole', async () => {
    sourceService.source.mockResolvedValue({
      id: 'source-1',
      type: 'CUSTOM',
      config: { sampling: { strategy: 'ALL' } },
    });
    assetService.finalizeIngestRun.mockResolvedValue({ deleted: 0 });

    await controller.finalizeIngest('source-1', {
      runnerId: 'runner-1',
      seenHashes: ['h1'],
      partialCoverage: true,
    });

    // Not a full scan (absence proves nothing), yet findings a completed
    // detector no longer reports on the assets it did scan may be resolved.
    expect(assetService.finalizeIngestRun).toHaveBeenCalledWith(
      'source-1',
      'runner-1',
      ['h1'],
      false,
      true,
    );
  });

  it('records the settings a finished run was started under', async () => {
    sourceService.source.mockResolvedValue({
      id: 'source-1',
      type: 'CUSTOM',
      config: { sampling: { strategy: 'ALL' } },
    });
    assetService.finalizeIngestRun.mockResolvedValue({ deleted: 0 });

    await controller.finalizeIngest('source-1', {
      runnerId: 'runner-1',
      seenHashes: [],
      samplingFingerprint: 'abc123',
    });
    expect(sourceService.acknowledgeSamplingFingerprint).toHaveBeenCalledWith(
      'source-1',
      'abc123',
    );

    sourceService.acknowledgeSamplingFingerprint.mockClear();
    await controller.finalizeIngest('source-1', {
      runnerId: 'runner-1',
      seenHashes: [],
    });
    expect(sourceService.acknowledgeSamplingFingerprint).not.toHaveBeenCalled();
  });

  it('ignores samplingCursor on non-CUSTOM sources and is not a full scan under LATEST', async () => {
    sourceService.source.mockResolvedValue({
      id: 'source-1',
      type: 'POSTGRESQL',
      config: { sampling: { strategy: 'LATEST' } },
    });
    assetService.finalizeIngestRun.mockResolvedValue({ deleted: 0 });

    const cursor = { tables: { 'db_#_users': { pk: [42] } } };
    await controller.finalizeIngest('source-1', {
      runnerId: 'runner-1',
      seenHashes: ['h1'],
      samplingCursor: cursor,
    });

    expect(sourceService.updateSamplingCursor).not.toHaveBeenCalled();
    expect(assetService.finalizeIngestRun).toHaveBeenCalledWith(
      'source-1',
      'runner-1',
      ['h1'],
      false,
      false,
    );
  });

  it('reserves ingestion callbacks for internal callers', () => {
    // Scheduled and autopilot-triggered scans still write back, but only
    // from a CLI job the API launched: the internal key is what satisfies
    // this guard. Nobody signed in can write, demo mode or not.
    const bulkIngest = Object.getOwnPropertyDescriptor(
      SourceAssetsController.prototype,
      'bulkIngest',
    )?.value;
    const finalizeIngest = Object.getOwnPropertyDescriptor(
      SourceAssetsController.prototype,
      'finalizeIngest',
    )?.value;

    expect(Reflect.getMetadata(INTERNAL_ONLY_KEY, bulkIngest)).toBe(true);
    expect(Reflect.getMetadata(INTERNAL_ONLY_KEY, finalizeIngest)).toBe(true);

    expect(Reflect.getMetadata(READS_ONLY_KEY, bulkIngest)).toBeUndefined();
    expect(Reflect.getMetadata(READS_ONLY_KEY, finalizeIngest)).toBeUndefined();
  });
});

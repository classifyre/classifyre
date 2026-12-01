import { Test, TestingModule } from '@nestjs/testing';
import { AssetService } from './asset.service';
import { PrismaService } from './prisma.service';
import { CustomDetectorExtractionsService } from './custom-detector-extractions.service';
import { CustomDetectorsService } from './custom-detectors.service';
import { EmbeddingService } from './embedding/embedding.service';
import { QueryEmbeddingService } from './embedding/query-embedding.service';
import {
  AssetStatus,
  AssetType,
  DetectorType,
  FindingStatus,
  Prisma,
  Severity,
} from '@prisma/client';
import {
  ConflictException,
  NotFoundException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { generateDetectionIdentity } from './utils/detection-identity';
import { computeScopeFingerprint } from './utils/scope-fingerprint';
import { HistoryEventType } from './types/finding-history.types';
import { lastEntryOfType } from './types/finding-history';
import {
  SearchAssetsSortBy,
  SearchAssetsSortOrder,
} from './dto/search-assets-request.dto';
import { SemanticSearchMode } from './dto/search-findings-request.dto';
import { InquiryMatchingService } from './matching/inquiry-matching.service';
import { CorrelationJobScheduler } from './correlation/correlation-job-scheduler.service';
import { FindingStatsScheduler } from './stats/finding-stats-scheduler.service';

/**
 * The batched resolve of findings, as the per-finding update it replaced: what
 * a test asserts is which findings were resolved and why, not the SQL.
 */
const resolvedInBulk =
  (update: jest.Mock) =>
  (
    _sql: TemplateStringsArray,
    _runnerId: string,
    _at: Date,
    resolutionReason: string,
    entry: string,
    _updatedAt: Date,
    ids: string[],
  ) => {
    for (const id of ids) {
      update({
        where: { id },
        data: {
          status: FindingStatus.RESOLVED,
          resolutionReason,
          history: JSON.parse(entry),
        },
      });
    }
    return Promise.resolve(ids.length);
  };

describe('AssetService', () => {
  let service: AssetService;

  const mockPrismaService = {
    source: {
      findUnique: jest.fn(),
    },
    runner: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    asset: {
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      createMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      findUnique: jest.fn(),
      deleteMany: jest.fn(),
      delete: jest.fn(),
    },
    edge: {
      deleteMany: jest.fn(),
    },
    finding: {
      findMany: jest.fn(),
      groupBy: jest.fn(),
      createMany: jest.fn(),
      update: jest.fn(),
    },
    customDetector: {
      findMany: jest.fn(),
    },
    governanceRole: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    runnerAsset: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
  };

  const mockInquiryMatching = {
    watchersForFindings: jest.fn(),
  };

  const mockCorrelationJobs = {
    scheduleFull: jest.fn(),
  };

  const mockStatsJobs = {
    scheduleFull: jest.fn(),
    scheduleForDays: jest.fn(),
  };

  const mockCustomDetectorExtractionsService = {
    createFromIngestion: jest.fn(),
  };

  const mockCustomDetectorsService = {
    buildRuntimeTagDetectors: jest.fn(),
  };

  const mockEmbeddingService = {
    semanticAssetIds: jest.fn(),
    lexicalAssetIds: jest.fn(),
  };

  const mockQueryEmbeddingService = {
    embed: jest.fn(),
    embedIfAvailable: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AssetService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
        {
          provide: CustomDetectorExtractionsService,
          useValue: mockCustomDetectorExtractionsService,
        },
        {
          provide: CustomDetectorsService,
          useValue: mockCustomDetectorsService,
        },
        { provide: EmbeddingService, useValue: mockEmbeddingService },
        { provide: QueryEmbeddingService, useValue: mockQueryEmbeddingService },
        { provide: InquiryMatchingService, useValue: mockInquiryMatching },
        {
          provide: CorrelationJobScheduler,
          useValue: mockCorrelationJobs,
        },
        {
          provide: FindingStatsScheduler,
          useValue: mockStatsJobs,
        },
      ],
    }).compile();

    service = module.get<AssetService>(AssetService);

    jest.clearAllMocks();
    // Default: no per-detector outcomes recorded, so nothing is resolvable for
    // absence. Tests that exercise resolution opt in explicitly.
    mockPrismaService.runnerAsset.findMany.mockResolvedValue([]);
    // Default: nothing cites or watches anything, so the removed-detector
    // cleanup behaves exactly as it did before the protection existed. The
    // case-citation lookup is a source-scoped SQL join.
    mockPrismaService.$queryRaw.mockResolvedValue([]);
    mockInquiryMatching.watchersForFindings.mockResolvedValue(new Map());
    mockCorrelationJobs.scheduleFull.mockResolvedValue(undefined);
    mockStatsJobs.scheduleFull.mockResolvedValue(undefined);
    mockStatsJobs.scheduleForDays.mockResolvedValue(undefined);
    mockCustomDetectorsService.buildRuntimeTagDetectors.mockResolvedValue([]);
    mockEmbeddingService.lexicalAssetIds.mockResolvedValue([]);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getAssetById status (R-11)', () => {
    const baseAsset = {
      id: 'asset-1',
      hash: 'hash-1',
      checksum: 'chk-1',
      name: 'memo.txt',
      runnerId: 'runner-1',
      status: AssetStatus.UNCHANGED,
      links: [],
      metadata: {},
    };

    beforeEach(() => {
      mockPrismaService.asset.findUnique.mockResolvedValue(baseAsset);
    });

    it('reports NEW for a first-seen asset whose run change_type is CREATED', async () => {
      // Stored status is a stale UNCHANGED (second ingest pass), but the run
      // recorded CREATED — get_asset must agree with the run summary.
      mockPrismaService.runnerAsset.findUnique.mockResolvedValue({
        changeType: 'CREATED',
      });

      const result = await service.getAssetById('asset-1');

      expect(result?.status).toBe(AssetStatus.NEW);
      expect(mockPrismaService.runnerAsset.findUnique).toHaveBeenCalledWith({
        where: {
          runnerId_assetHash: { runnerId: 'runner-1', assetHash: 'hash-1' },
        },
        select: { changeType: true },
      });
    });

    it('falls back to the stored status when there is no runner_asset change_type', async () => {
      mockPrismaService.runnerAsset.findUnique.mockResolvedValue(null);

      const result = await service.getAssetById('asset-1');

      expect(result?.status).toBe(AssetStatus.UNCHANGED);
    });

    it('does not query runner_assets for an asset that was never scanned', async () => {
      mockPrismaService.asset.findUnique.mockResolvedValue({
        ...baseAsset,
        runnerId: null,
        status: AssetStatus.NEW,
      });

      const result = await service.getAssetById('asset-1');

      expect(result?.status).toBe(AssetStatus.NEW);
      expect(mockPrismaService.runnerAsset.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('listAssets', () => {
    it('orders pages totally, so paging with skip returns every asset once', async () => {
      // One run stamps hundreds of assets with the same scan time; sorted on
      // that alone, page N and page N+1 shared a row while another asset was
      // never returned (1,823 filings paged out as 1,822 distinct).
      mockPrismaService.asset.findMany.mockResolvedValue([]);
      mockPrismaService.asset.count.mockResolvedValue(0);

      await service.listAssets({ sourceId: 'source-1', skip: 200, limit: 200 });

      const { orderBy } = mockPrismaService.asset.findMany.mock.calls[0][0];
      expect(orderBy[orderBy.length - 1]).toEqual({ id: 'asc' });
    });
  });

  describe('searchAssets', () => {
    it('ranks asset chunks semantically while preserving asset filters', async () => {
      const now = new Date();
      const asset = {
        id: 'asset-semantic',
        hash: 'hash-semantic',
        checksum: 'checksum-semantic',
        name: 'Unrelated filename.pdf',
        externalUrl: null,
        links: [],
        metadata: null,
        assetType: 'file',
        sourceType: AssetType.LOCAL_FOLDER,
        sourceId: 'source-1',
        runnerId: 'runner-1',
        status: AssetStatus.NEW,
        lastScannedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      mockQueryEmbeddingService.embed.mockResolvedValue([1, 0]);
      mockEmbeddingService.semanticAssetIds.mockResolvedValue([
        {
          id: asset.id,
          score: 0.91,
          page: 74,
          text: 'Net cash flows from operating activities 9 505',
        },
      ]);
      mockPrismaService.asset.findMany
        .mockResolvedValueOnce([{ id: asset.id }])
        .mockResolvedValueOnce([asset]);
      mockPrismaService.finding.findMany.mockResolvedValue([]);

      const result = await service.searchAssets({
        assets: { sourceId: 'source-1', search: 'meaning not filename' },
        semantic: {
          query: 'meaning not filename',
          mode: SemanticSearchMode.VECTOR,
        },
        options: { includeAssetsWithoutFindings: true },
      });

      expect(mockEmbeddingService.semanticAssetIds).toHaveBeenCalledWith(
        [1, 0],
        200,
        'source-1',
      );
      expect(result.items[0]?.asset.id).toBe(asset.id);
      // A long document is found by one passage; the hit says which page.
      expect(result.items[0]?.match).toEqual({
        score: 0.91,
        page: 74,
        text: 'Net cash flows from operating activities 9 505',
        via: 'meaning',
      });
      // Meaning only: the words of the query are not searched.
      expect(mockEmbeddingService.lexicalAssetIds).not.toHaveBeenCalled();
      expect(result.ranking).toEqual({
        mode: SemanticSearchMode.VECTOR,
        query: 'meaning not filename',
        explained: true,
      });
    });

    it('falls back to lexical ranking when hybrid query embedding is unavailable', async () => {
      const now = new Date();
      const asset = {
        id: 'asset-lexical',
        hash: 'hash-lexical',
        checksum: 'checksum-lexical',
        name: 'docket reference.pdf',
        externalUrl: null,
        links: [],
        metadata: null,
        assetType: 'file',
        sourceType: AssetType.LOCAL_FOLDER,
        sourceId: 'source-1',
        runnerId: 'runner-1',
        status: AssetStatus.NEW,
        lastScannedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      mockQueryEmbeddingService.embedIfAvailable.mockResolvedValue(null);
      mockPrismaService.asset.findMany
        .mockResolvedValueOnce([{ id: asset.id }])
        .mockResolvedValueOnce([{ id: asset.id }])
        .mockResolvedValueOnce([asset]);
      mockPrismaService.finding.findMany.mockResolvedValue([]);

      const result = await service.searchAssets({
        assets: { sourceId: 'source-1' },
        semantic: {
          query: 'docket reference',
          mode: SemanticSearchMode.HYBRID,
        },
        options: { includeAssetsWithoutFindings: true },
      });

      expect(mockEmbeddingService.semanticAssetIds).not.toHaveBeenCalled();
      expect(result.items[0]?.asset.id).toBe(asset.id);
      expect(result.ranking?.mode).toBe('lexical-fallback');
    });

    describe('hybrid: the words of the question in the passages of assets', () => {
      const now = new Date();
      const report = (id: string, name: string) => ({
        id,
        hash: `hash-${id}`,
        checksum: `checksum-${id}`,
        name,
        externalUrl: null,
        links: [],
        metadata: null,
        assetType: 'file',
        sourceType: AssetType.LOCAL_FOLDER,
        sourceId: 'source-1',
        runnerId: 'runner-1',
        status: AssetStatus.NEW,
        lastScannedAt: now,
        createdAt: now,
        updatedAt: now,
      });
      const meaningHit = (id: string, score: number, page: number) => ({
        id,
        score,
        page,
        text: `passage by meaning on page ${page}`,
      });
      const wordsHit = (
        id: string,
        page: number,
        exact: boolean,
        score = 9,
      ) => ({
        id,
        score,
        page,
        text: `passage by words on page ${page}`,
        exact,
      });
      const run = (query: string, found: string[]) => {
        mockQueryEmbeddingService.embedIfAvailable.mockResolvedValue([1, 0]);
        // asset names holding the whole query; then, only if anything was
        // found, the permitted ids and the page of assets
        mockPrismaService.asset.findMany.mockResolvedValueOnce([]);
        if (found.length) {
          mockPrismaService.asset.findMany
            .mockResolvedValueOnce(found.map((id) => ({ id })))
            .mockResolvedValueOnce(found.map((id) => report(id, id)));
        }
        mockPrismaService.finding.findMany.mockResolvedValue([]);
        return service.searchAssets({
          assets: { sourceId: 'source-1' },
          semantic: { query, mode: SemanticSearchMode.HYBRID },
          options: { includeAssetsWithoutFindings: true },
        });
      };

      it('searches passages in the same source as the vector half', async () => {
        mockEmbeddingService.semanticAssetIds.mockResolvedValue([]);
        await run('Which page shows 24,483?', []);

        expect(mockEmbeddingService.lexicalAssetIds).toHaveBeenCalledWith(
          'Which page shows 24,483?',
          200,
          'source-1',
        );
      });

      it('finds an asset that only its passages answer, and says which page', async () => {
        // Meaning has no opinion on a bare figure; the words know the page.
        mockEmbeddingService.semanticAssetIds.mockResolvedValue([]);
        mockEmbeddingService.lexicalAssetIds.mockResolvedValue([
          wordsHit('report-a', 116, true),
        ]);

        const result = await run('Which page shows 10,114.8?', ['report-a']);

        expect(result.items.map((item) => item.asset.id)).toEqual(['report-a']);
        expect(result.items[0]?.match).toEqual({
          score: null,
          page: 116,
          text: 'passage by words on page 116',
          via: 'words',
        });
        expect(result.ranking?.mode).toBe(SemanticSearchMode.HYBRID);
      });

      it('ranks an asset both halves found above one only meaning found', async () => {
        mockEmbeddingService.semanticAssetIds.mockResolvedValue([
          meaningHit('only-meaning', 0.9, 3),
          meaningHit('both', 0.8, 5),
        ]);
        mockEmbeddingService.lexicalAssetIds.mockResolvedValue([
          wordsHit('both', 7, false),
        ]);

        const result = await run('operating cash flow', [
          'only-meaning',
          'both',
        ]);

        expect(result.items.map((item) => item.asset.id)).toEqual([
          'both',
          'only-meaning',
        ]);
      });

      it('keeps the passage meaning chose when the words hold no exact figure', async () => {
        mockEmbeddingService.semanticAssetIds.mockResolvedValue([
          meaningHit('report-a', 0.8, 5),
        ]);
        mockEmbeddingService.lexicalAssetIds.mockResolvedValue([
          wordsHit('report-a', 7, false),
        ]);

        const result = await run('operating cash flow', ['report-a']);

        expect(result.items[0]?.match).toEqual({
          score: 0.8,
          page: 5,
          text: 'passage by meaning on page 5',
          via: 'meaning',
        });
      });

      it('takes the passage with the exact figures over the one meaning chose', async () => {
        mockEmbeddingService.semanticAssetIds.mockResolvedValue([
          meaningHit('report-a', 0.8, 185),
        ]);
        mockEmbeddingService.lexicalAssetIds.mockResolvedValue([
          wordsHit('report-a', 116, true),
        ]);

        const result = await run('Which page shows 10,114.8?', ['report-a']);

        expect(result.items[0]?.match).toMatchObject({
          page: 116,
          via: 'words',
          score: null,
        });
      });

      it('still ranks by meaning when the query has no embedding and no passage has its words', async () => {
        mockQueryEmbeddingService.embedIfAvailable.mockResolvedValue(null);
        mockPrismaService.asset.findMany
          .mockResolvedValueOnce([{ id: 'named' }])
          .mockResolvedValueOnce([{ id: 'named' }])
          .mockResolvedValueOnce([report('named', 'docket reference.pdf')]);
        mockPrismaService.finding.findMany.mockResolvedValue([]);

        const result = await service.searchAssets({
          assets: { sourceId: 'source-1' },
          semantic: {
            query: 'docket reference',
            mode: SemanticSearchMode.HYBRID,
          },
          options: { includeAssetsWithoutFindings: true },
        });

        // Words in passages are searched without a vector, so hybrid still has
        // its lexical half when embeddings are unavailable.
        expect(mockEmbeddingService.lexicalAssetIds).toHaveBeenCalled();
        expect(result.items[0]?.asset.id).toBe('named');
        expect(result.items[0]?.match).toBeUndefined();
        expect(result.ranking?.mode).toBe('lexical-fallback');
      });
    });

    it('should return paginated assets with matching findings', async () => {
      const now = new Date();
      const assets = [
        {
          id: 'asset-1',
          hash: 'hash-1',
          checksum: 'checksum-1',
          name: 'Asset One',
          externalUrl: 'https://example.com/1',
          links: ['https://example.com/1/a', 'https://example.com/1/b'],
          assetType: 'URL',
          sourceType: AssetType.CONFLUENCE,
          sourceId: 'source-1',
          runnerId: 'runner-a',
          status: AssetStatus.UPDATED,
          lastScannedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      ];

      mockPrismaService.asset.findMany.mockResolvedValue(assets);
      mockPrismaService.asset.count.mockResolvedValue(1);
      mockPrismaService.$transaction.mockResolvedValue([assets, 1]);
      mockPrismaService.finding.findMany.mockResolvedValue([
        {
          id: 'finding-1',
          detectionIdentity: 'detection-1',
          assetId: 'asset-1',
          sourceId: 'source-1',
          runnerId: 'runner-finding',
          detectorType: 'SECRETS',
          findingType: 'API_KEY',
          category: 'security',
          severity: 'HIGH',
          confidence: 0.91,
          matchedContent: 'secret-value',
          redactedContent: null,
          contextBefore: null,
          contextAfter: null,
          location: null,
          status: FindingStatus.OPEN,
          resolutionReason: null,
          detectedAt: now,
          firstDetectedAt: now,
          lastDetectedAt: now,
          resolvedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ]);

      const result = await service.searchAssets({
        assets: {
          sourceId: 'source-1',
        },
        findings: {
          severity: [Severity.HIGH],
        },
      });

      expect(mockPrismaService.asset.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            sourceId: 'source-1',
            findings: {
              some: expect.objectContaining({
                severity: { in: ['HIGH'] },
                status: { not: FindingStatus.RESOLVED },
              }),
            },
          }),
        }),
      );

      expect(mockPrismaService.finding.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            assetId: { in: ['asset-1'] },
            severity: { in: ['HIGH'] },
            status: { not: FindingStatus.RESOLVED },
          }),
        }),
      );

      expect(result.total).toBe(1);
      expect(result.items).toHaveLength(1);
      expect(result.items[0].asset.id).toBe('asset-1');
      expect(result.items[0].findings).toHaveLength(1);
      expect(result.items[0].findings[0].confidence).toBe(0.91);
    });

    it('narrows to promoted shared datasets', async () => {
      mockPrismaService.asset.findMany.mockResolvedValue([]);
      mockPrismaService.asset.count.mockResolvedValue(0);

      await service.searchAssets({ assets: { promoted: true } });

      expect(mockPrismaService.asset.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              {
                AND: [
                  { sharedDataset: { isNot: null } },
                  { sharedDataset: { promotedAt: { not: null } } },
                ],
              },
            ]),
          }),
        }),
      );
    });

    it('narrows to the asked asset ids, with the other filters', async () => {
      mockPrismaService.asset.findMany.mockResolvedValue([]);
      mockPrismaService.asset.count.mockResolvedValue(0);

      await service.searchAssets({
        assets: { ids: ['a1', 'a2', 'a1', ''], sourceId: 'source-1' },
      });

      expect(mockPrismaService.asset.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: { in: ['a1', 'a2'] },
            sourceId: 'source-1',
          }),
        }),
      );
    });

    it('should skip findings query when paginated assets list is empty', async () => {
      mockPrismaService.asset.findMany.mockResolvedValue([]);
      mockPrismaService.asset.count.mockResolvedValue(0);
      mockPrismaService.$transaction.mockResolvedValue([[], 0]);

      const result = await service.searchAssets({});

      expect(result.items).toEqual([]);
      expect(result.total).toBe(0);
      expect(mockPrismaService.finding.findMany).not.toHaveBeenCalled();
    });

    it('should skip findings joins and findings query when excludeFindings is true', async () => {
      const now = new Date();
      const assets = [
        {
          id: 'asset-1',
          hash: 'hash-1',
          checksum: 'checksum-1',
          name: 'Asset One',
          externalUrl: 'https://example.com/1',
          links: [],
          assetType: 'URL',
          sourceType: AssetType.CONFLUENCE,
          sourceId: 'source-1',
          runnerId: 'runner-a',
          status: AssetStatus.UPDATED,
          lastScannedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      ];

      mockPrismaService.asset.findMany.mockResolvedValue(assets);
      mockPrismaService.asset.count.mockResolvedValue(1);
      mockPrismaService.$transaction.mockResolvedValue([assets, 1]);

      const result = await service.searchAssets({
        assets: {
          sourceId: 'source-1',
        },
        findings: {
          severity: [Severity.HIGH],
        },
        options: {
          excludeFindings: true,
        },
      });

      const assetFindManyCall =
        mockPrismaService.asset.findMany.mock.calls[0][0];
      expect(assetFindManyCall.where.findings).toBeUndefined();
      expect(mockPrismaService.finding.findMany).not.toHaveBeenCalled();
      expect(result.total).toBe(1);
      expect(result.items).toHaveLength(1);
      expect(result.items[0].findings).toEqual([]);
    });

    it('should require asset-level finding match when findings filters are provided', async () => {
      const now = new Date();
      const assets = [
        {
          id: 'asset-1',
          hash: 'hash-1',
          checksum: 'checksum-1',
          name: 'Asset One',
          externalUrl: 'https://example.com/1',
          links: [],
          assetType: 'URL',
          sourceType: AssetType.CONFLUENCE,
          sourceId: 'source-1',
          runnerId: 'runner-a',
          status: AssetStatus.UPDATED,
          lastScannedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      ];

      mockPrismaService.asset.findMany.mockResolvedValue(assets);
      mockPrismaService.asset.count.mockResolvedValue(1);
      mockPrismaService.$transaction.mockResolvedValue([assets, 1]);
      mockPrismaService.finding.findMany.mockResolvedValue([
        {
          id: 'finding-1',
          detectionIdentity: 'detection-1',
          assetId: 'asset-1',
          sourceId: 'source-1',
          runnerId: 'runner-finding',
          detectorType: 'SECRETS',
          findingType: 'API_KEY',
          category: 'security',
          severity: 'HIGH',
          confidence: 0.91,
          matchedContent: 'secret-value',
          redactedContent: null,
          contextBefore: null,
          contextAfter: null,
          location: null,
          status: FindingStatus.OPEN,
          resolutionReason: null,
          detectedAt: now,
          firstDetectedAt: now,
          lastDetectedAt: now,
          resolvedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ]);

      const result = await service.searchAssets({
        findings: {
          severity: [Severity.HIGH],
        },
        options: {
          includeAssetsWithoutFindings: true,
        },
      });

      const assetFindManyCall =
        mockPrismaService.asset.findMany.mock.calls[0][0];
      expect(assetFindManyCall.where.findings).toEqual({
        some: expect.objectContaining({
          severity: { in: ['HIGH'] },
          status: { not: FindingStatus.RESOLVED },
        }),
      });
      expect(mockPrismaService.finding.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            assetId: { in: ['asset-1'] },
            severity: { in: ['HIGH'] },
            status: { not: FindingStatus.RESOLVED },
          }),
        }),
      );

      expect(result.total).toBe(1);
      expect(result.items).toHaveLength(1);
      expect(
        result.items.find((item) => item.asset.id === 'asset-1')?.findings,
      ).toHaveLength(1);
    });

    it('should include assets without findings when includeAssetsWithoutFindings is true and no findings filters are set', async () => {
      const now = new Date();
      const assets = [
        {
          id: 'asset-1',
          hash: 'hash-1',
          checksum: 'checksum-1',
          name: 'Asset One',
          externalUrl: 'https://example.com/1',
          links: [],
          assetType: 'URL',
          sourceType: AssetType.CONFLUENCE,
          sourceId: 'source-1',
          runnerId: 'runner-a',
          status: AssetStatus.UPDATED,
          lastScannedAt: now,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'asset-2',
          hash: 'hash-2',
          checksum: 'checksum-2',
          name: 'Asset Two',
          externalUrl: 'https://example.com/2',
          links: [],
          assetType: 'URL',
          sourceType: AssetType.CONFLUENCE,
          sourceId: 'source-1',
          runnerId: 'runner-a',
          status: AssetStatus.NEW,
          lastScannedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      ];

      mockPrismaService.asset.findMany.mockResolvedValue(assets);
      mockPrismaService.asset.count.mockResolvedValue(2);
      mockPrismaService.$transaction.mockResolvedValue([assets, 2]);
      mockPrismaService.finding.findMany.mockResolvedValue([
        {
          id: 'finding-1',
          detectionIdentity: 'detection-1',
          assetId: 'asset-1',
          sourceId: 'source-1',
          runnerId: 'runner-finding',
          detectorType: 'SECRETS',
          findingType: 'API_KEY',
          category: 'security',
          severity: 'HIGH',
          confidence: 0.91,
          matchedContent: 'secret-value',
          redactedContent: null,
          contextBefore: null,
          contextAfter: null,
          location: null,
          status: FindingStatus.OPEN,
          resolutionReason: null,
          detectedAt: now,
          firstDetectedAt: now,
          lastDetectedAt: now,
          resolvedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ]);

      const result = await service.searchAssets({
        options: {
          includeAssetsWithoutFindings: true,
        },
      });

      const assetFindManyCall =
        mockPrismaService.asset.findMany.mock.calls[0][0];
      expect(assetFindManyCall.where.findings).toBeUndefined();
      expect(mockPrismaService.finding.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            assetId: { in: ['asset-1', 'asset-2'] },
            status: { not: FindingStatus.RESOLVED },
          }),
        }),
      );

      expect(result.total).toBe(2);
      expect(result.items).toHaveLength(2);
      expect(
        result.items.find((item) => item.asset.id === 'asset-2')?.findings,
      ).toEqual([]);
    });

    it('should apply asset status filters in search query', async () => {
      const now = new Date();
      const assets = [
        {
          id: 'asset-new',
          hash: 'hash-new',
          checksum: 'checksum-new',
          name: 'New Asset',
          externalUrl: 'https://example.com/new',
          links: [],
          assetType: 'URL',
          sourceType: AssetType.CONFLUENCE,
          sourceId: 'source-1',
          runnerId: 'runner-a',
          status: AssetStatus.NEW,
          lastScannedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      ];

      mockPrismaService.asset.findMany.mockResolvedValue(assets);
      mockPrismaService.asset.count.mockResolvedValue(1);
      mockPrismaService.$transaction.mockResolvedValue([assets, 1]);

      const result = await service.searchAssets({
        assets: {
          status: [AssetStatus.NEW],
        },
        options: {
          excludeFindings: true,
        },
      });

      expect(mockPrismaService.asset.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: { in: [AssetStatus.NEW] },
          }),
        }),
      );
      expect(result.total).toBe(1);
      expect(result.items).toHaveLength(1);
      expect(result.items[0].asset.status).toBe(AssetStatus.NEW);
    });

    it('should apply requested server-side sort order', async () => {
      const now = new Date();
      const assets = [
        {
          id: 'asset-1',
          hash: 'hash-1',
          checksum: 'checksum-1',
          name: 'Asset One',
          externalUrl: 'https://example.com/1',
          links: [],
          assetType: 'URL',
          sourceType: AssetType.CONFLUENCE,
          sourceId: 'source-1',
          runnerId: 'runner-a',
          status: AssetStatus.UPDATED,
          lastScannedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      ];

      mockPrismaService.asset.findMany.mockResolvedValue(assets);
      mockPrismaService.asset.count.mockResolvedValue(1);
      mockPrismaService.$transaction.mockResolvedValue([assets, 1]);
      mockPrismaService.finding.findMany.mockResolvedValue([]);

      await service.searchAssets({
        page: {
          sortBy: SearchAssetsSortBy.NAME,
          sortOrder: SearchAssetsSortOrder.ASC,
        },
      });

      expect(mockPrismaService.asset.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ name: 'asc' }, { updatedAt: 'desc' }, { id: 'asc' }],
        }),
      );
    });

    it('should apply IN filters for multiple finding fields', async () => {
      const now = new Date();
      const assets = [
        {
          id: 'asset-1',
          hash: 'hash-1',
          checksum: 'checksum-1',
          name: 'Asset One',
          externalUrl: 'https://example.com/1',
          links: [],
          assetType: 'URL',
          sourceType: AssetType.CONFLUENCE,
          sourceId: 'source-1',
          runnerId: 'runner-a',
          status: AssetStatus.UPDATED,
          lastScannedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      ];

      mockPrismaService.asset.findMany.mockResolvedValue(assets);
      mockPrismaService.asset.count.mockResolvedValue(1);
      mockPrismaService.$transaction.mockResolvedValue([assets, 1]);
      mockPrismaService.finding.findMany.mockResolvedValue([]);

      await service.searchAssets({
        findings: {
          detectorType: ['SECRETS', 'PII'],
          runnerId: ['r1', 'r2'],
          findingType: ['API_KEY', 'TOKEN'],
          category: ['security', 'secrets'],
          severity: [Severity.CRITICAL, Severity.HIGH],
          status: [FindingStatus.OPEN, FindingStatus.IGNORED],
          detectionIdentity: ['d1', 'd2'],
        },
      });

      expect(mockPrismaService.asset.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            findings: {
              some: expect.objectContaining({
                detectorType: { in: ['SECRETS', 'PII'] },
                runnerId: { in: ['r1', 'r2'] },
                findingType: { in: ['API_KEY', 'TOKEN'] },
                category: { in: ['security', 'secrets'] },
                severity: { in: ['CRITICAL', 'HIGH'] },
                status: { in: ['OPEN', 'IGNORED'] },
                detectionIdentity: { in: ['d1', 'd2'] },
              }),
            },
          }),
        }),
      );

      expect(mockPrismaService.finding.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            assetId: { in: ['asset-1'] },
            detectorType: { in: ['SECRETS', 'PII'] },
            runnerId: { in: ['r1', 'r2'] },
            findingType: { in: ['API_KEY', 'TOKEN'] },
            category: { in: ['security', 'secrets'] },
            severity: { in: ['CRITICAL', 'HIGH'] },
            status: { in: ['OPEN', 'IGNORED'] },
            detectionIdentity: { in: ['d1', 'd2'] },
          }),
        }),
      );
    });
  });

  describe('searchAssetsCharts', () => {
    it('should return typed chart overview payload from a single query', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([
        {
          totals: {
            totalAssets: 120,
            newAssets: 12,
            updatedAssets: 34,
            unchangedAssets: 74,
          },
          topAssetsByFindings: [
            {
              assetId: 'asset-1',
              assetName: 'Asset One',
              sourceId: 'source-1',
              findingsCount: 25,
              severityScore: 5,
            },
            {
              assetId: 'asset-2',
              assetName: 'Asset Two',
              sourceId: 'source-1',
              findingsCount: 11,
              severityScore: 3,
            },
          ],
          topSourcesByAssetVolume: [
            {
              sourceId: 'source-1',
              sourceName: 'Primary Source',
              assetCount: 77,
            },
          ],
        },
      ]);

      const result = await service.searchAssetsCharts({
        options: {
          topAssetsLimit: 20,
          topSourcesLimit: 10,
        },
      });

      expect(mockPrismaService.$queryRaw).toHaveBeenCalledTimes(1);
      expect(result.totals.totalAssets).toBe(120);
      expect(result.totals.unchangedAssets).toBe(74);
      expect(result.topAssetsByFindings).toHaveLength(2);
      expect(result.topAssetsByFindings[0].highestSeverity).toBe('CRITICAL');
      expect(result.topAssetsByFindings[1].highestSeverity).toBe('MEDIUM');
      expect(result.topSourcesByAssetVolume[0].assetCount).toBe(77);
    });

    it('applies the kind and governance filters the asset list applies', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([{}]);
      mockPrismaService.governanceRole.findMany.mockResolvedValueOnce([
        { scopeType: 'SOURCE', scopeId: 'source-1' },
      ]);

      await service.searchAssetsCharts({
        assets: { kind: 'raw', governance: 'governed' },
      });

      const query = mockPrismaService.$queryRaw.mock.calls.at(-1)?.[0] as {
        sql: string;
        values: unknown[];
      };
      expect(query.sql).toContain('a.source_type::text <>');
      expect(query.values).toContain('SHARED_DATASET');
      expect(query.sql).toContain('a.source_id = ANY(');
      expect(query.values).toContainEqual(['source-1']);
    });

    it('applies the ids and shared dataset filters the asset list applies', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([{}]);

      await service.searchAssetsCharts({
        assets: { ids: ['a1', 'a2', 'a1'], datasetState: 'live' },
      });

      const query = mockPrismaService.$queryRaw.mock.calls.at(-1)?.[0] as {
        sql: string;
        values: unknown[];
      };
      expect(query.sql).toContain('a.id = ANY(');
      expect(query.values).toContainEqual(['a1', 'a2']);
      expect(query.sql).toContain('FROM shared_datasets sd');
      expect(query.sql).toContain('sd.unavailable_at IS NULL');
    });

    it('should default missing datasets to empty arrays and zero totals', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([
        {
          totals: null,
          topAssetsByFindings: null,
          topSourcesByAssetVolume: null,
        },
      ]);

      const result = await service.searchAssetsCharts({});

      expect(mockPrismaService.$queryRaw).toHaveBeenCalledTimes(1);
      expect(result.totals).toEqual({
        totalAssets: 0,
        newAssets: 0,
        updatedAssets: 0,
        unchangedAssets: 0,
      });
      expect(result.topAssetsByFindings).toEqual([]);
      expect(result.topSourcesByAssetVolume).toEqual([]);
    });
  });

  describe('bulkIngest', () => {
    const sourceId = 'source-123';
    const runnerId = 'runner-456';
    const source = {
      id: sourceId,
      name: 'Test Source',
      type: AssetType.CONFLUENCE,
      config: {},
      currentRunnerId: null,
      runnerStatus: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const runner = {
      id: runnerId,
      sourceId,
      triggeredAt: new Date(),
      triggerType: 'MANUAL' as const,
      status: 'RUNNING' as const,
      startedAt: new Date(),
      completedAt: null,
      durationMs: null,
      assetsCreated: 0,
      assetsUpdated: 0,
      assetsUnchanged: 0,
      totalFindings: 0,
      errorMessage: null,
      errorDetails: null,
    };

    beforeEach(() => {
      mockPrismaService.source.findUnique.mockResolvedValue(source);
      mockPrismaService.runner.findUnique.mockResolvedValue(runner);
    });

    it('should throw NotFoundException if source does not exist', async () => {
      mockPrismaService.source.findUnique.mockResolvedValue(null);
      await expect(service.bulkIngest(sourceId, runnerId, [])).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw NotFoundException if runner does not exist', async () => {
      mockPrismaService.runner.findUnique.mockResolvedValue(null);
      await expect(service.bulkIngest(sourceId, runnerId, [])).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw BadRequestException if runner does not belong to source', async () => {
      mockPrismaService.runner.findUnique.mockResolvedValue({
        ...runner,
        sourceId: 'different-source',
      });
      await expect(service.bulkIngest(sourceId, runnerId, [])).rejects.toThrow(
        BadRequestException,
      );
    });

    // A company filing a *correction* for a financial year it has already filed
    // produces two manifest rows whose ids collide, and `@@unique([source_id,
    // hash])` then fails — inside a transaction, after minutes of real network
    // work. The answer was `500 {"code":"P2002"}` naming neither the id nor the
    // asset, with "Unique constraint failed on the fields: (source_id, hash)"
    // left behind in the API log. One repeated id destroyed a 1,140-asset run
    // and told the author nothing about what to change.
    describe('duplicate asset ids in one payload', () => {
      it('rejects before any work, naming the connector-facing id', async () => {
        await expect(
          service.bulkIngest(sourceId, runnerId, [
            {
              hash: 'h1',
              name: 'Jahresabschluss 2024',
              metadata: { external_id: 'fin-352695w-2024' },
            },
            {
              hash: 'h1',
              name: 'Jahresabschluss 2024 (Berichtigung)',
              metadata: { external_id: 'fin-352695w-2024' },
            },
          ]),
        ).rejects.toThrow(ConflictException);

        // Rejected before the prior-row lookup, so nothing is downloaded or
        // written on the way to the error.
        expect(mockPrismaService.asset.findMany).not.toHaveBeenCalled();
      });

      it('puts the id, the hash and the copy count in the message', async () => {
        expect.assertions(4);
        try {
          await service.bulkIngest(sourceId, runnerId, [
            { hash: 'h1', metadata: { external_id: 'fin-352695w-2024' } },
            { hash: 'h1', metadata: { external_id: 'fin-352695w-2024' } },
            { hash: 'h1', metadata: { external_id: 'fin-352695w-2024' } },
          ]);
        } catch (error) {
          const body = (error as ConflictException).getResponse() as {
            message: string;
            duplicates: Array<{
              hash: string;
              externalId: string;
              count: number;
            }>;
          };
          expect(body.message).toContain('fin-352695w-2024');
          expect(body.message).toContain('3 copies');
          expect(body.duplicates).toHaveLength(1);
          expect(body.duplicates[0]).toMatchObject({
            hash: 'h1',
            externalId: 'fin-352695w-2024',
            count: 3,
          });
        }
      });

      it('falls back to the asset name when there is no external id', async () => {
        expect.assertions(1);
        try {
          await service.bulkIngest(sourceId, runnerId, [
            { hash: 'h1', name: 'Jahresabschluss 2024' },
            { hash: 'h1', name: 'Jahresabschluss 2024' },
          ]);
        } catch (error) {
          const body = (error as ConflictException).getResponse() as {
            message: string;
          };
          expect(body.message).toContain('Jahresabschluss 2024');
        }
      });
    });

    // The API repeatedly died with "Ineffective mark-compacts near heap limit"
    // because this path loaded every finding an asset had ever accumulated —
    // full rows, contexts and history included — just to look up the handful
    // being re-reported. Memory must stay proportional to the incoming batch.
    describe('existing-finding lookup (heap regression guards)', () => {
      const buildTx = (findingFindMany: jest.Mock) => ({
        asset: {
          createMany: jest.fn().mockResolvedValue({}),
          update: jest.fn().mockResolvedValue({}),
          updateMany: jest.fn().mockResolvedValue({}),
          findMany: jest
            .fn()
            .mockResolvedValue([{ id: 'db-asset-1', hash: 'asset-1' }]),
        },
        finding: {
          findMany: findingFindMany,
          createMany: jest.fn().mockResolvedValue({}),
          update: jest.fn().mockResolvedValue({}),
        },
        customDetector: { findMany: jest.fn().mockResolvedValue([]) },
        runner: { update: jest.fn().mockResolvedValue({}) },
        runnerAsset: {
          createMany: jest.fn().mockResolvedValue({ count: 1 }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
      });

      it('keeps every column a value is in, across one payload and earlier pages', async () => {
        // One identity per value: without this, the second column would never
        // be classified, so never masked (DQ §5.8).
        const finding = (column: string) => ({
          detector_type: DetectorType.PII,
          finding_type: 'EMAIL_ADDRESS',
          matched_content: 'ana@example.com',
          category: 'pii',
          severity: 'high',
          confidence: 0.9,
          detected_at: new Date().toISOString(),
          metadata: { tabular_column_name: column },
        });
        const identity = generateDetectionIdentity({
          assetId: 'db-asset-1',
          detectorType: DetectorType.PII,
          findingType: 'EMAIL_ADDRESS',
          matchedContent: 'ana@example.com',
          customDetectorKey: undefined,
        });
        const existing = {
          id: 'f-1',
          detectionIdentity: identity,
          status: FindingStatus.OPEN,
          severity: 'HIGH',
          confidence: 0.9,
          matchedContent: 'ana@example.com',
          resolvedAt: null,
          resolutionReason: null,
          history: [],
        };
        const payload = [
          {
            hash: 'asset-1',
            checksum: 'c1',
            name: 'Contact',
            external_url: 'https://example.com/contact',
            links: [],
            asset_type: 'TABLE',
            findings: [finding('Email'), finding('Billing_Email__c')],
          },
        ];
        const run = async (status: FindingStatus) => {
          const tx = {
            ...buildTx(jest.fn().mockResolvedValue([{ ...existing, status }])),
            $queryRaw: jest.fn().mockResolvedValue([
              {
                detection_identity: identity,
                tabular: { tabular_column_name: 'Other_Email__c' },
              },
            ]),
          };
          mockPrismaService.asset.findMany.mockResolvedValue([]);
          mockPrismaService.$transaction.mockImplementation((cb: any) =>
            cb(tx),
          );
          await service.bulkIngest(sourceId, runnerId, payload);
          return tx.finding.update.mock.calls[0][0].data.metadata;
        };

        expect((await run(FindingStatus.OPEN)).tabular_column_names).toEqual([
          'Billing_Email__c',
          'Email',
          'Other_Email__c',
        ]);
        // A finding that went away starts again from what this scan saw.
        expect(
          (await run(FindingStatus.RESOLVED)).tabular_column_names,
        ).toEqual(['Billing_Email__c', 'Email']);
      });

      const assetWithFindings = (count: number) => [
        {
          hash: 'asset-1',
          checksum: 'checksum-1',
          name: 'dense.parquet',
          external_url: 'https://example.com/dense.parquet',
          links: [],
          asset_type: 'TABLE',
          findings: Array.from({ length: count }, (_, i) => ({
            detector_type: DetectorType.SECRETS,
            finding_type: 'Base64 High Entropy String',
            matched_content: `secret-${i}`,
            category: 'secrets',
            severity: 'high',
            confidence: 0.9,
            detected_at: new Date().toISOString(),
          })),
        },
      ];

      it('scopes the lookup by detectionIdentity, never by assetId', async () => {
        const findingFindMany = jest.fn().mockResolvedValue([]);
        mockPrismaService.asset.findMany.mockResolvedValue([]);
        mockPrismaService.$transaction.mockImplementation((cb: any) =>
          cb(buildTx(findingFindMany)),
        );

        await service.bulkIngest(sourceId, runnerId, assetWithFindings(3));

        expect(findingFindMany).toHaveBeenCalled();
        for (const [args] of findingFindMany.mock.calls) {
          expect(args.where).not.toHaveProperty('assetId');
          expect(args.where.detectionIdentity.in).toBeInstanceOf(Array);
          // A narrow select keeps the heavy columns (contexts, metadata,
          // redacted content) out of the process entirely.
          expect(args.select).toBeDefined();
          expect(args.select).not.toHaveProperty('contextBefore');
          expect(args.select).not.toHaveProperty('metadata');
        }
      });

      it('chunks the lookup so one dense page cannot build a giant IN list', async () => {
        const findingFindMany = jest.fn().mockResolvedValue([]);
        mockPrismaService.asset.findMany.mockResolvedValue([]);
        mockPrismaService.$transaction.mockImplementation((cb: any) =>
          cb(buildTx(findingFindMany)),
        );

        await service.bulkIngest(sourceId, runnerId, assetWithFindings(2500));

        const lookups = findingFindMany.mock.calls.filter(
          ([args]) => args.where?.detectionIdentity,
        );
        expect(lookups.length).toBeGreaterThan(1);
        for (const [args] of lookups) {
          expect(args.where.detectionIdentity.in.length).toBeLessThanOrEqual(
            1000,
          );
        }
      });

      it('still re-detects an existing finding and preserves its history', async () => {
        const identity = generateDetectionIdentity({
          assetId: 'db-asset-1',
          detectorType: DetectorType.SECRETS,
          findingType: 'Base64 High Entropy String',
          matchedContent: 'secret-0',
          customDetectorKey: undefined,
        });
        const priorHistory = [
          {
            timestamp: new Date().toISOString(),
            runnerId: 'old-runner',
            eventType: HistoryEventType.DETECTED,
            status: FindingStatus.OPEN,
          },
        ];
        const findingFindMany = jest.fn().mockResolvedValue([
          {
            id: 'existing-finding-1',
            detectionIdentity: identity,
            status: FindingStatus.RESOLVED,
            severity: 'LOW',
            confidence: 0.1,
            matchedContent: 'stale',
            resolvedAt: new Date(),
            resolutionReason: 'was fixed',
            history: priorHistory,
          },
        ]);
        const tx = buildTx(findingFindMany);
        mockPrismaService.asset.findMany.mockResolvedValue([]);
        mockPrismaService.$transaction.mockImplementation((cb: any) => cb(tx));

        await service.bulkIngest(sourceId, runnerId, assetWithFindings(1));

        // Re-opened (auto-resolved, no manual override) with history appended
        // rather than replaced, and not inserted as a duplicate.
        expect(tx.finding.update).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: 'existing-finding-1' },
            data: expect.objectContaining({
              status: FindingStatus.OPEN,
              resolvedAt: null,
              resolutionReason: null,
            }),
          }),
        );
        const history = tx.finding.update.mock.calls[0][0].data.history;
        expect(history[0]).toEqual(priorHistory[0]);
        expect(history.length).toBeGreaterThan(priorHistory.length);
      });
    });

    // Same failure shape as the findings lookup above: `where: { sourceId }`
    // alone loads every asset a source has ever seen — all columns, source
    // metadata JSONB included — to answer questions about the few in this
    // payload, and grows without bound as the corpus grows.
    it('looks up prior assets by incoming hash, not by source', async () => {
      const incomingAssets = Array.from({ length: 1500 }, (_, i) => ({
        hash: `asset-${i}`,
        checksum: `checksum-${i}`,
        name: `Asset ${i}`,
        external_url: `https://example.com/${i}`,
        links: [],
        asset_type: 'TXT',
        findings: [],
      }));

      mockPrismaService.asset.findMany.mockResolvedValue([]);
      mockPrismaService.$transaction.mockImplementation((cb: any) =>
        cb({
          asset: {
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
            updateMany: jest.fn().mockResolvedValue({}),
            findMany: jest.fn().mockResolvedValue([]),
          },
          finding: {
            findMany: jest.fn().mockResolvedValue([]),
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
          },
          customDetector: { findMany: jest.fn().mockResolvedValue([]) },
          runner: { update: jest.fn().mockResolvedValue({}) },
          runnerAsset: {
            createMany: jest.fn().mockResolvedValue({ count: 0 }),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          },
        }),
      );

      await service.bulkIngest(sourceId, runnerId, incomingAssets);

      const lookups = mockPrismaService.asset.findMany.mock.calls;
      expect(lookups.length).toBeGreaterThan(1); // chunked
      for (const [args] of lookups) {
        expect(args.where.sourceId).toBe(sourceId);
        expect(args.where.hash.in).toBeInstanceOf(Array);
        expect(args.where.hash.in.length).toBeLessThanOrEqual(1000);
      }
      // Every incoming hash is still covered exactly once.
      const looked = lookups.flatMap(([args]: any) => args.where.hash.in);
      expect(new Set(looked).size).toBe(1500);
    });

    it('sheds the batch with 503 when the heap is already near its ceiling', async () => {
      const previous = process.env.UNDER_PRESSURE_MAX_HEAP_USED_BYTES;
      // Any real heap usage exceeds a 1-byte threshold.
      process.env.UNDER_PRESSURE_MAX_HEAP_USED_BYTES = '1';
      try {
        await expect(
          service.bulkIngest(sourceId, runnerId, []),
        ).rejects.toThrow(ServiceUnavailableException);
        // Rejected before touching the database at all.
        expect(mockPrismaService.asset.findMany).not.toHaveBeenCalled();
      } finally {
        if (previous === undefined) {
          delete process.env.UNDER_PRESSURE_MAX_HEAP_USED_BYTES;
        } else {
          process.env.UNDER_PRESSURE_MAX_HEAP_USED_BYTES = previous;
        }
      }
    });

    it('should create NEW assets when they do not exist', async () => {
      const incomingAssets = [
        {
          hash: 'asset-1',
          checksum: 'checksum-1',
          name: 'Asset 1',
          external_url: 'https://example.com/1',
          links: [],
          asset_type: 'TXT',
          findings: [],
        },
      ];

      mockPrismaService.asset.findMany.mockResolvedValue([]);

      const mockTransaction = (callback: any) => {
        const tx = {
          asset: {
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
            updateMany: jest.fn().mockResolvedValue({}),
            findMany: jest.fn().mockResolvedValue([
              {
                id: 'db-asset-1',
                hash: 'asset-1',
              },
            ]),
          },
          finding: {
            findMany: jest.fn().mockResolvedValue([]),
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
          },
          runner: {
            update: jest.fn().mockResolvedValue({}),
          },
          runnerAsset: {
            createMany: jest.fn().mockResolvedValue({ count: 0 }),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          },
        };
        return callback(tx);
      };

      mockPrismaService.$transaction.mockImplementation(mockTransaction);

      const result = await service.bulkIngest(
        sourceId,
        runnerId,
        incomingAssets,
      );

      expect(result.created).toBe(1);
      expect(result.updated).toBe(0);
      expect(result.unchanged).toBe(0);
      expect(result.deleted).toBe(0);
    });

    it('renames an unchanged asset when its connection moved', async () => {
      const existingAsset = {
        id: 'db-table-1',
        hash: 'table-1',
        checksum: 'same-checksum',
        urn: 'postgres://db.example.test:6543/shop/core/customers',
        name: 'customers',
        externalUrl: 'https://example.com/customers',
        links: [],
        assetType: 'TABLE',
        sourceType: AssetType.CONFLUENCE,
        status: AssetStatus.NEW,
        runnerId: 'old-runner',
        sourceId,
        lastScannedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockPrismaService.asset.findMany.mockResolvedValue([existingAsset]);

      const txUpdate = jest.fn().mockResolvedValue({});
      mockPrismaService.$transaction.mockImplementation((callback: any) =>
        callback({
          asset: {
            createMany: jest.fn().mockResolvedValue({}),
            update: txUpdate,
            updateMany: jest.fn().mockResolvedValue({}),
            findMany: jest.fn().mockResolvedValue([]),
          },
          finding: {
            findMany: jest.fn().mockResolvedValue([]),
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
          },
          runner: { update: jest.fn().mockResolvedValue({}) },
          runnerAsset: {
            createMany: jest.fn().mockResolvedValue({ count: 0 }),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          },
        }),
      );

      const result = await service.bulkIngest(sourceId, runnerId, [
        {
          hash: 'table-1',
          checksum: 'same-checksum',
          urn: 'postgres://db.example.test/shop/core/customers',
          name: 'customers',
          external_url: 'https://example.com/customers',
          links: [],
          asset_type: 'TABLE',
          findings: [],
        },
      ]);

      expect(result.unchanged).toBe(1);
      expect(txUpdate).toHaveBeenCalledWith({
        where: { id: 'db-table-1' },
        data: { urn: 'postgres://db.example.test/shop/core/customers' },
      });
    });

    it('should append to existing links instead of removing them on update', async () => {
      const existingAsset = {
        id: 'db-parent-1',
        hash: 'parent-1',
        checksum: 'old-checksum',
        name: 'dataset.parquet',
        externalUrl: 'https://example.com/dataset.parquet',
        links: ['child-1'],
        assetType: 'TABLE',
        sourceType: AssetType.CONFLUENCE,
        status: AssetStatus.NEW,
        runnerId: 'old-runner',
        sourceId,
        lastScannedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const incomingAssets = [
        {
          hash: 'parent-1',
          checksum: 'new-checksum',
          name: 'dataset.parquet',
          external_url: 'https://example.com/dataset.parquet',
          links: ['child-2'],
          asset_type: 'TABLE',
          findings: [],
        },
      ];

      mockPrismaService.asset.findMany.mockResolvedValue([existingAsset]);

      const txUpdate = jest.fn().mockResolvedValue({});
      const mockTransaction = (callback: any) => {
        const tx = {
          asset: {
            createMany: jest.fn().mockResolvedValue({}),
            update: txUpdate,
            updateMany: jest.fn().mockResolvedValue({}),
            findMany: jest.fn().mockResolvedValue([]),
          },
          finding: {
            findMany: jest.fn().mockResolvedValue([]),
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
          },
          runner: {
            update: jest.fn().mockResolvedValue({}),
          },
          runnerAsset: {
            createMany: jest.fn().mockResolvedValue({ count: 0 }),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          },
        };
        return callback(tx);
      };

      mockPrismaService.$transaction.mockImplementation(mockTransaction);

      await service.bulkIngest(sourceId, runnerId, incomingAssets);

      // Existing link preserved, new link appended (union, no removal).
      expect(txUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'db-parent-1' },
          data: expect.objectContaining({ links: ['child-1', 'child-2'] }),
        }),
      );
    });

    it('should mark assets as UPDATED when checksum changes', async () => {
      const existingAsset = {
        id: 'db-asset-1',
        hash: 'asset-1',
        checksum: 'old-checksum',
        name: 'Old Name',
        externalUrl: 'https://example.com/1',
        links: [],
        assetType: 'TXT',
        sourceType: AssetType.CONFLUENCE,
        status: AssetStatus.NEW,
        runnerId: 'old-runner',
        sourceId,
        lastScannedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const incomingAssets = [
        {
          hash: 'asset-1',
          checksum: 'new-checksum',
          name: 'Updated Name',
          external_url: 'https://example.com/1',
          links: [],
          asset_type: 'TXT',
          findings: [],
        },
      ];

      mockPrismaService.asset.findMany.mockResolvedValue([existingAsset]);

      const mockTransaction = (callback: any) => {
        const tx = {
          asset: {
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
            updateMany: jest.fn().mockResolvedValue({}),
            findMany: jest.fn().mockResolvedValue([]),
          },
          finding: {
            findMany: jest.fn().mockResolvedValue([]),
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
          },
          runner: {
            update: jest.fn().mockResolvedValue({}),
          },
          runnerAsset: {
            createMany: jest.fn().mockResolvedValue({ count: 0 }),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          },
        };
        return callback(tx);
      };

      mockPrismaService.$transaction.mockImplementation(mockTransaction);

      const result = await service.bulkIngest(
        sourceId,
        runnerId,
        incomingAssets,
      );

      expect(result.created).toBe(0);
      expect(result.updated).toBe(1);
      expect(result.unchanged).toBe(0);
      expect(result.deleted).toBe(0);
    });

    it('persists the asset kind (lowercased) as the asset type', async () => {
      const incomingAssets = [
        {
          hash: 'asset-table-1',
          checksum: 'checksum-table-1',
          name: 'Exported table',
          external_url: 'https://example.com/table.csv',
          links: [],
          asset_type: 'TABLE',
          asset_kind: 'table',
          findings: [],
        },
      ];

      mockPrismaService.asset.findMany.mockResolvedValue([]);

      const txAssetCreateMany = jest.fn().mockResolvedValue({});

      const mockTransaction = (callback: any) => {
        const tx = {
          asset: {
            createMany: txAssetCreateMany,
            update: jest.fn().mockResolvedValue({}),
            updateMany: jest.fn().mockResolvedValue({}),
            findMany: jest.fn().mockResolvedValue([
              {
                id: 'db-asset-table-1',
                hash: 'asset-table-1',
              },
            ]),
          },
          finding: {
            findMany: jest.fn().mockResolvedValue([]),
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
          },
          runner: {
            update: jest.fn().mockResolvedValue({}),
          },
          runnerAsset: {
            createMany: jest.fn().mockResolvedValue({ count: 0 }),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          },
        };
        return callback(tx);
      };

      mockPrismaService.$transaction.mockImplementation(mockTransaction);

      const result = await service.bulkIngest(
        sourceId,
        runnerId,
        incomingAssets,
      );

      expect(result.created).toBe(1);
      expect(txAssetCreateMany).toHaveBeenCalledTimes(1);
      expect(txAssetCreateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.arrayContaining([
            expect.objectContaining({
              hash: 'asset-table-1',
              assetType: 'table',
            }),
          ]),
        }),
      );
    });

    it('should respect manual status and severity overrides on subsequent runs', async () => {
      const incomingAssets = [
        {
          hash: 'asset-override-1',
          checksum: 'checksum-override',
          name: 'Override Asset',
          external_url: 'https://example.com/override',
          links: [],
          asset_type: 'TXT',
          findings: [
            {
              detector_type: 'SECRETS',
              finding_type: 'API_KEY',
              category: 'security',
              severity: 'high',
              confidence: 0.9,
              matched_content: 'api-key-value',
              detected_at: new Date().toISOString(),
            },
          ],
        },
      ];

      const existingAsset = {
        id: 'db-asset-override-1',
        hash: 'asset-override-1',
        checksum: 'checksum-override',
        name: 'Override Asset',
        externalUrl: 'https://example.com/override',
        links: [],
        assetType: 'TXT',
        sourceType: AssetType.CONFLUENCE,
        status: AssetStatus.NEW,
        runnerId: 'old-runner',
        sourceId,
        lastScannedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const detectionIdentity = generateDetectionIdentity({
        assetId: existingAsset.id,
        detectorType: 'SECRETS',
        findingType: 'API_KEY',
        matchedContent: 'api-key-value',
      });

      const existingFinding = {
        id: 'finding-override-1',
        detectionIdentity,
        assetId: existingAsset.id,
        sourceId,
        runnerId,
        detectorType: 'SECRETS',
        findingType: 'API_KEY',
        category: 'security',
        severity: 'LOW',
        confidence: 0.5,
        matchedContent: 'api-key-value',
        status: FindingStatus.RESOLVED,
        history: [
          {
            timestamp: new Date(),
            runnerId,
            eventType: HistoryEventType.STATUS_CHANGED,
            status: FindingStatus.RESOLVED,
          },
          {
            timestamp: new Date(),
            runnerId,
            eventType: HistoryEventType.SEVERITY_CHANGED,
            status: FindingStatus.RESOLVED,
            severity: 'LOW',
          },
        ],
        resolvedAt: new Date(),
        resolutionReason: 'Manual override',
      };

      mockPrismaService.asset.findMany.mockResolvedValue([existingAsset]);

      const txFindingUpdate = jest.fn().mockResolvedValue({});

      const mockTransaction = (callback: any) => {
        const tx = {
          asset: {
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
            updateMany: jest.fn().mockResolvedValue({}),
            findMany: jest.fn().mockResolvedValue([]),
          },
          finding: {
            findMany: jest.fn().mockResolvedValue([existingFinding]),
            createMany: jest.fn().mockResolvedValue({}),
            update: txFindingUpdate,
          },
          runner: {
            update: jest.fn().mockResolvedValue({}),
          },
          runnerAsset: {
            createMany: jest.fn().mockResolvedValue({ count: 0 }),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          },
        };
        return callback(tx);
      };

      mockPrismaService.$transaction.mockImplementation(mockTransaction);

      await service.bulkIngest(sourceId, runnerId, incomingAssets);

      const updateCall = txFindingUpdate.mock.calls[0][0];
      expect(updateCall.data.status).toBe(FindingStatus.RESOLVED);
      expect(updateCall.data.severity).toBe('LOW');
    });

    it('should mark assets as UNCHANGED when checksum is same', async () => {
      const existingAsset = {
        id: 'db-asset-1',
        hash: 'asset-1',
        checksum: 'same-checksum',
        name: 'Asset Name',
        externalUrl: 'https://example.com/1',
        links: [],
        assetType: 'TXT',
        sourceType: AssetType.CONFLUENCE,
        status: AssetStatus.NEW,
        runnerId: 'old-runner',
        sourceId,
        lastScannedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const incomingAssets = [
        {
          hash: 'asset-1',
          checksum: 'same-checksum',
          name: 'Asset Name',
          external_url: 'https://example.com/1',
          links: [],
          asset_type: 'TXT',
          findings: [],
        },
      ];

      mockPrismaService.asset.findMany.mockResolvedValue([existingAsset]);

      const mockTransaction = (callback: any) => {
        const tx = {
          asset: {
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
            updateMany: jest.fn().mockResolvedValue({}),
            findMany: jest.fn().mockResolvedValue([]),
          },
          finding: {
            findMany: jest.fn().mockResolvedValue([]),
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
          },
          runner: {
            update: jest.fn().mockResolvedValue({}),
          },
          runnerAsset: {
            createMany: jest.fn().mockResolvedValue({ count: 0 }),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          },
        };
        return callback(tx);
      };

      mockPrismaService.$transaction.mockImplementation(mockTransaction);

      const result = await service.bulkIngest(
        sourceId,
        runnerId,
        incomingAssets,
      );

      expect(result.created).toBe(0);
      expect(result.updated).toBe(0);
      expect(result.unchanged).toBe(1);
      expect(result.deleted).toBe(0);
    });

    it('should not mark assets as DELETED when they are missing from a sample run', async () => {
      // Assets not in the current run are left untouched (sampling means only a
      // subset of assets appear per run — absence does not mean deletion).
      const existingAssets = [
        {
          id: 'db-asset-1',
          hash: 'asset-1',
          checksum: 'checksum-1',
          name: 'Asset 1',
          externalUrl: 'https://example.com/1',
          links: [],
          assetType: 'TXT',
          sourceType: AssetType.CONFLUENCE,
          status: AssetStatus.NEW,
          runnerId: 'old-runner',
          sourceId,
          lastScannedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: 'db-asset-2',
          hash: 'asset-2',
          checksum: 'checksum-2',
          name: 'Asset 2',
          externalUrl: 'https://example.com/2',
          links: [],
          assetType: 'TXT',
          sourceType: AssetType.CONFLUENCE,
          status: AssetStatus.NEW,
          runnerId: 'old-runner',
          sourceId,
          lastScannedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      const incomingAssets = [
        {
          hash: 'asset-1',
          checksum: 'checksum-1',
          name: 'Asset 1',
          external_url: 'https://example.com/1',
          links: [],
          asset_type: 'TXT',
          findings: [],
        },
      ];

      mockPrismaService.asset.findMany.mockResolvedValue(existingAssets);

      const mockTransaction = (callback: any) => {
        const tx = {
          asset: {
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
            updateMany: jest.fn().mockResolvedValue({ count: 0 }),
            findMany: jest.fn().mockResolvedValue([]),
          },
          finding: {
            findMany: jest.fn().mockResolvedValue([]),
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
          },
          runner: {
            update: jest.fn().mockResolvedValue({}),
          },
          runnerAsset: {
            createMany: jest.fn().mockResolvedValue({ count: 0 }),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          },
        };
        return callback(tx);
      };

      mockPrismaService.$transaction.mockImplementation(mockTransaction);

      const result = await service.bulkIngest(
        sourceId,
        runnerId,
        incomingAssets,
      );

      expect(result.created).toBe(0);
      expect(result.updated).toBe(0);
      expect(result.unchanged).toBe(1);
      expect(result.deleted).toBe(0);
    });

    it('should not mark assets as DELETED when finalization is deferred', async () => {
      const existingAssets = [
        {
          id: 'db-asset-existing',
          hash: 'asset-existing',
          checksum: 'checksum-existing',
          name: 'Existing Asset',
          externalUrl: 'https://example.com/existing',
          links: [],
          assetType: 'TXT',
          sourceType: AssetType.CONFLUENCE,
          status: AssetStatus.NEW,
          runnerId: 'old-runner',
          sourceId,
          lastScannedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      const incomingAssets = [
        {
          hash: 'asset-new',
          checksum: 'checksum-new',
          name: 'New Asset',
          external_url: 'https://example.com/new',
          links: [],
          asset_type: 'TXT',
          findings: [],
        },
      ];

      mockPrismaService.asset.findMany.mockResolvedValue(existingAssets);

      const txRunnerUpdate = jest.fn().mockResolvedValue({});
      const mockTransaction = (callback: any) => {
        const tx = {
          asset: {
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
            updateMany: jest.fn().mockResolvedValue({ count: 0 }),
            findMany: jest.fn().mockResolvedValue([
              {
                id: 'db-asset-new',
                hash: 'asset-new',
              },
            ]),
          },
          finding: {
            findMany: jest.fn().mockResolvedValue([]),
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
          },
          runner: {
            update: txRunnerUpdate,
          },
          runnerAsset: {
            createMany: jest.fn().mockResolvedValue({ count: 0 }),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          },
        };
        return callback(tx);
      };

      mockPrismaService.$transaction.mockImplementation(mockTransaction);

      const result = await service.bulkIngest(
        sourceId,
        runnerId,
        incomingAssets,
        {
          finalizeRun: false,
        },
      );

      expect(result.created).toBe(1);
      expect(result.updated).toBe(0);
      expect(result.unchanged).toBe(0);
      expect(result.deleted).toBe(0);
      expect(txRunnerUpdate).not.toHaveBeenCalled();
      expect(mockPrismaService.$transaction).toHaveBeenCalledTimes(1);
    });

    it('should return zero deleted from finalizeIngestRun (no deletion logic)', async () => {
      const result = await service.finalizeIngestRun(
        sourceId,
        runnerId,
        ['asset-1'],
        false,
      );

      expect(result.deleted).toBe(0);
    });

    describe('finding resolution by sampling strategy', () => {
      const existingAsset = {
        id: 'db-asset-scan-1',
        hash: 'asset-scan-1',
        checksum: 'checksum-scan-1',
        name: 'Scanned Asset',
        externalUrl: 'https://example.com/scan',
        links: [],
        assetType: 'TXT',
        sourceType: AssetType.CONFLUENCE,
        status: AssetStatus.NEW,
        runnerId: 'old-runner',
        sourceId,
        lastScannedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const existingFindingIdentity = generateDetectionIdentity({
        assetId: existingAsset.id,
        detectorType: 'PII',
        findingType: 'EMAIL',
        matchedContent: 'secret@example.com',
      });

      const existingFinding = {
        id: 'finding-to-check',
        detectionIdentity: existingFindingIdentity,
        assetId: existingAsset.id,
        sourceId,
        runnerId: 'old-runner',
        detectorType: 'PII',
        findingType: 'EMAIL',
        category: 'pii',
        severity: 'HIGH',
        confidence: 0.9,
        matchedContent: 'secret@example.com',
        status: FindingStatus.OPEN,
        history: [],
        resolvedAt: null,
        resolutionReason: null,
      };

      // Asset comes in clean (no findings)
      const incomingAssets = [
        {
          hash: 'asset-scan-1',
          checksum: 'checksum-scan-1',
          name: 'Scanned Asset',
          external_url: 'https://example.com/scan',
          links: [],
          asset_type: 'TXT',
          findings: [],
        },
      ];

      function buildMockTransaction(
        findingUpdateFn: jest.Mock,
        existingFindings: any[],
      ) {
        return (callback: any) => {
          const tx = {
            $queryRaw: jest.fn().mockResolvedValue([]),
            asset: {
              createMany: jest.fn().mockResolvedValue({}),
              update: jest.fn().mockResolvedValue({}),
              updateMany: jest.fn().mockResolvedValue({ count: 1 }),
              findMany: jest.fn().mockResolvedValue([]),
            },
            finding: {
              findMany: jest.fn().mockResolvedValue(existingFindings),
              createMany: jest.fn().mockResolvedValue({}),
              update: findingUpdateFn,
            },
            runner: {
              update: jest.fn().mockResolvedValue({}),
            },
            runnerAsset: {
              createMany: jest.fn().mockResolvedValue({ count: 0 }),
              updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            },
          };
          return callback(tx);
        };
      }

      beforeEach(() => {
        mockPrismaService.asset.findMany.mockResolvedValue([existingAsset]);
      });

      it('should NOT resolve findings during bulkIngest (resolution moved to finalizeIngestRun)', async () => {
        const findingUpdate = jest.fn().mockResolvedValue({});
        mockPrismaService.$transaction.mockImplementation(
          buildMockTransaction(findingUpdate, [existingFinding]),
        );

        await service.bulkIngest(sourceId, runnerId, incomingAssets, {
          isFullScan: true,
        });

        const resolveCall = findingUpdate.mock.calls.find(
          ([args]: any) => args?.data?.status === FindingStatus.RESOLVED,
        );
        expect(resolveCall).toBeUndefined();
      });

      it('should still update (re-detect) a matched finding regardless of isFullScan', async () => {
        const matchedFinding = {
          ...existingFinding,
          confidence: 0.5, // Different confidence → triggers update
        };
        const incomingWithFinding = [
          {
            ...incomingAssets[0],
            findings: [
              {
                detector_type: 'PII',
                finding_type: 'EMAIL',
                category: 'pii',
                severity: 'HIGH',
                confidence: 0.9, // Changed confidence
                matched_content: 'secret@example.com',
                detected_at: new Date().toISOString(),
              },
            ],
          },
        ];

        for (const isFullScan of [true, false]) {
          const findingUpdate = jest.fn().mockResolvedValue({});
          mockPrismaService.$transaction.mockImplementation(
            buildMockTransaction(findingUpdate, [matchedFinding]),
          );

          await service.bulkIngest(sourceId, runnerId, incomingWithFinding, {
            isFullScan,
          });

          // The matched finding should be updated (re-detected), not resolved
          expect(findingUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
              where: { id: matchedFinding.id },
              data: expect.not.objectContaining({
                status: FindingStatus.RESOLVED,
              }),
            }),
          );
        }
      });
    });

    describe('finalizeIngestRun finding resolution', () => {
      const staleFinding = {
        id: 'stale-finding-1',
        sourceId,
        assetId: 'asset-1',
        runnerId: 'old-runner',
        status: FindingStatus.OPEN,
        history: [],
        detectorType: DetectorType.PII,
        customDetectorKey: null,
        asset: { hash: 'scanned-hash' },
      };

      /** PII completed cleanly on the scanned asset, so its silence is real. */
      const cleanPiiOutcome = [
        {
          assetHash: 'scanned-hash',
          detectorOutcomes: [
            { detector_type: 'PII', custom_detector_key: null, status: 'OK' },
          ],
        },
      ];

      // The scope the mocked source resolves to. An asset carrying this was
      // ingested under the same scope as the run, so its absence is a real
      // deletion rather than the scope having moved.
      const currentScope = computeScopeFingerprint(
        AssetType.CONFLUENCE,
        undefined,
      );

      beforeEach(() => {
        mockPrismaService.source.findUnique.mockResolvedValue({
          id: sourceId,
          type: AssetType.CONFLUENCE,
        });
        mockPrismaService.runner.findUnique.mockResolvedValue({
          id: runnerId,
          sourceId,
        });
        mockPrismaService.runner.update.mockResolvedValue({});
      });

      function buildFinalizeTx(opts: {
        missingAssets?: any[];
        deletedAssetFindings?: any[];
        staleFindings?: any[];
        findingUpdate?: jest.Mock;
      }) {
        const findingUpdate =
          opts.findingUpdate ?? jest.fn().mockResolvedValue({});
        let findManyCallCount = 0;

        return {
          findingUpdate,
          mockImpl: (callback: any) => {
            const tx = {
              asset: {
                updateMany: jest.fn().mockResolvedValue({}),
              },
              $executeRaw: resolvedInBulk(findingUpdate),
              finding: {
                findMany: jest.fn().mockImplementation(() => {
                  findManyCallCount++;
                  if (findManyCallCount === 1) {
                    return Promise.resolve(opts.deletedAssetFindings ?? []);
                  }
                  return Promise.resolve(opts.staleFindings ?? []);
                }),
                update: findingUpdate,
              },
              runner: {
                update: jest.fn().mockResolvedValue({}),
              },
              runnerAsset: {
                createMany: jest.fn().mockResolvedValue({ count: 0 }),
                updateMany: jest.fn().mockResolvedValue({ count: 1 }),
              },
            };
            return callback(tx);
          },
        };
      }

      it('should resolve stale findings on scanned assets during finalize (isFullScan=true)', async () => {
        mockPrismaService.$queryRaw.mockResolvedValue([
          {
            id: 'missing-asset',
            hash: 'missing-hash',
            scopeFingerprint: currentScope,
          },
        ]);
        mockPrismaService.runnerAsset.findMany.mockResolvedValue(
          cleanPiiOutcome,
        );

        const { findingUpdate, mockImpl } = buildFinalizeTx({
          deletedAssetFindings: [],
          staleFindings: [staleFinding],
        });
        mockPrismaService.$transaction.mockImplementation(mockImpl);

        await service.finalizeIngestRun(
          sourceId,
          runnerId,
          ['seen-hash-1'],
          true,
        );

        expect(findingUpdate).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: staleFinding.id },
            data: expect.objectContaining({
              status: FindingStatus.RESOLVED,
              resolutionReason: 'Detection no longer present in scan',
            }),
          }),
        );
      });

      it('should NOT resolve findings with manual status override during finalize', async () => {
        const manuallyOverriddenFinding = {
          ...staleFinding,
          history: [
            {
              eventType: HistoryEventType.STATUS_CHANGED,
              status: FindingStatus.IGNORED,
            },
          ],
        };

        mockPrismaService.$queryRaw.mockResolvedValue([
          {
            id: 'missing-asset',
            hash: 'missing-hash',
            scopeFingerprint: currentScope,
          },
        ]);
        mockPrismaService.runnerAsset.findMany.mockResolvedValue(
          cleanPiiOutcome,
        );

        const { findingUpdate, mockImpl } = buildFinalizeTx({
          staleFindings: [manuallyOverriddenFinding],
        });
        mockPrismaService.$transaction.mockImplementation(mockImpl);

        await service.finalizeIngestRun(
          sourceId,
          runnerId,
          ['seen-hash-1'],
          true,
        );

        const resolveCall = findingUpdate.mock.calls.find(
          ([args]: any) => args?.data?.status === FindingStatus.RESOLVED,
        );
        expect(resolveCall).toBeUndefined();
      });

      // A cohort connector (a change feed, a resumable sweep) declares partial
      // coverage on every run. Its assets are still read whole, so a finding a
      // completed detector no longer reports on a visited asset is gone — the
      // company filed its overdue accounts. Before this, such a source could
      // never lose a finding, and a case built on one never let a company go.
      it('resolves stale findings on scanned assets of a partial-coverage run, and retires no asset', async () => {
        mockPrismaService.runnerAsset.findMany.mockResolvedValue(
          cleanPiiOutcome,
        );
        const { findingUpdate, mockImpl } = buildFinalizeTx({
          // The only finding.findMany of this path is the stale-findings read.
          deletedAssetFindings: [staleFinding],
        });
        mockPrismaService.$transaction.mockImplementation(mockImpl);

        const result = await service.finalizeIngestRun(
          sourceId,
          runnerId,
          ['scanned-hash'],
          false,
          true,
        );

        expect(result).toMatchObject({ deleted: 0, resolvedForAbsence: 1 });
        expect(mockPrismaService.asset.findMany).not.toHaveBeenCalled();
        expect(findingUpdate).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: staleFinding.id },
            data: expect.objectContaining({
              status: FindingStatus.RESOLVED,
              resolutionReason: 'Detection no longer present in scan',
            }),
          }),
        );
      });

      it('keeps a finding of a partial-coverage run whose detector did not complete on the asset', async () => {
        // Skipped by the scan cache, crashed, or not applicable: no OK outcome.
        mockPrismaService.runnerAsset.findMany.mockResolvedValue([
          { assetHash: 'scanned-hash', detectorOutcomes: [] },
        ]);
        const { findingUpdate, mockImpl } = buildFinalizeTx({
          deletedAssetFindings: [staleFinding],
        });
        mockPrismaService.$transaction.mockImplementation(mockImpl);

        const result = await service.finalizeIngestRun(
          sourceId,
          runnerId,
          ['scanned-hash'],
          false,
          true,
        );

        expect(result.resolvedForAbsence).toBe(0);
        expect(findingUpdate).not.toHaveBeenCalled();
      });

      it('should NOT resolve any findings when isFullScan=false (RANDOM/LATEST)', async () => {
        const result = await service.finalizeIngestRun(
          sourceId,
          runnerId,
          ['hash-1'],
          false,
        );

        expect(result.deleted).toBe(0);
        expect(mockPrismaService.$transaction).not.toHaveBeenCalled();
      });
    });

    // G-019. A full scan used to retire every asset absent from the run, which
    // conflated "the object was deleted from the source" with "the scope moved
    // away from the object" and with "the scan returned nothing at all".
    describe('finalizeIngestRun scope safety (G-019)', () => {
      const currentScope = computeScopeFingerprint(
        AssetType.CONFLUENCE,
        undefined,
      );

      let assetUpdateMany: jest.Mock;
      let runnerTxUpdate: jest.Mock;
      let runnerAssetCreateMany: jest.Mock;

      beforeEach(() => {
        mockPrismaService.source.findUnique.mockResolvedValue({
          id: sourceId,
          type: AssetType.CONFLUENCE,
        });
        mockPrismaService.runner.findUnique.mockResolvedValue({
          id: runnerId,
          sourceId,
        });
        mockPrismaService.runner.update.mockResolvedValue({});
        mockPrismaService.runnerAsset.findMany.mockResolvedValue([]);

        assetUpdateMany = jest.fn().mockResolvedValue({});
        runnerTxUpdate = jest.fn().mockResolvedValue({});
        runnerAssetCreateMany = jest.fn().mockResolvedValue({ count: 0 });
        mockPrismaService.$transaction.mockImplementation((callback: any) =>
          callback({
            asset: { updateMany: assetUpdateMany },
            finding: {
              findMany: jest.fn().mockResolvedValue([]),
              update: jest.fn().mockResolvedValue({}),
            },
            runner: { update: runnerTxUpdate },
            runnerAsset: {
              createMany: runnerAssetCreateMany,
              updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            },
          }),
        );
      });

      it('retires nothing when a full scan reports zero assets seen', async () => {
        const result = await service.finalizeIngestRun(
          sourceId,
          runnerId,
          [],
          true,
        );

        expect(result).toEqual({
          deleted: 0,
          outOfScope: 0,
          resolvedForAbsence: 0,
          resolvedForRemovedDetectors: 0,
          retainedForCitation: 0,
        });
        // The bug: with no seenHashes the `notIn` filter was dropped, so the
        // query matched every asset in the source. Nothing may even be queried.
        expect(mockPrismaService.asset.findMany).not.toHaveBeenCalled();
        expect(mockPrismaService.$transaction).not.toHaveBeenCalled();
      });

      it('retains, not retires, assets ingested under a different scope', async () => {
        mockPrismaService.$queryRaw.mockResolvedValue([
          {
            id: 'out-of-scope-asset',
            hash: 'narrowed-away-hash',
            scopeFingerprint: 'fingerprint-of-a-wider-earlier-scope',
          },
        ]);

        const result = await service.finalizeIngestRun(
          sourceId,
          runnerId,
          ['still-in-scope-hash'],
          true,
        );

        expect(result).toMatchObject({ deleted: 0, outOfScope: 1 });
        // The investigative state survives a scope change: nothing is retired.
        expect(assetUpdateMany).not.toHaveBeenCalled();
        // But the run records that it looked here, so a second scan under the
        // same scope can retire without needing an operator (§14 note).
        expect(mockPrismaService.asset.updateMany).toHaveBeenCalledWith({
          where: { id: { in: ['out-of-scope-asset'] } },
          data: { absentUnderScope: currentScope },
        });
        expect(runnerTxUpdate).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              assetsDeleted: 0,
              assetsOutOfScope: 1,
            }),
          }),
        );
      });

      it('retains assets predating scope fingerprinting (null fingerprint)', async () => {
        mockPrismaService.$queryRaw.mockResolvedValue([
          { id: 'legacy-asset', hash: 'legacy-hash', scopeFingerprint: null },
        ]);

        const result = await service.finalizeIngestRun(
          sourceId,
          runnerId,
          ['seen-hash'],
          true,
        );

        expect(result).toMatchObject({ deleted: 0, outOfScope: 1 });
        expect(assetUpdateMany).not.toHaveBeenCalled();
      });

      it('retires a vanished asset on a catalog run without resolving findings for absence', async () => {
        // Sampled catalog (AUTOMATIC): the listing was whole, the rows were not.
        mockPrismaService.$queryRaw.mockResolvedValue([
          {
            id: 'dropped-table',
            hash: 'dropped-hash',
            scopeFingerprint: currentScope,
          },
        ]);
        mockPrismaService.finding.findMany.mockClear();

        const result = await service.finalizeIngestRun(
          sourceId,
          runnerId,
          ['seen-hash'],
          true,
          false,
        );

        expect(result).toMatchObject({
          deleted: 1,
          resolvedForAbsence: 0,
        });
        expect(assetUpdateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: { in: ['dropped-table'] } },
          }),
        );
        // The not-redetected pass reads the run's manifest; it must not run.
        expect(mockPrismaService.runnerAsset.findMany).not.toHaveBeenCalled();
      });

      it('still retires an asset genuinely gone from an unchanged scope', async () => {
        mockPrismaService.$queryRaw.mockResolvedValue([
          {
            id: 'genuinely-deleted',
            hash: 'deleted-hash',
            scopeFingerprint: currentScope,
          },
        ]);

        const result = await service.finalizeIngestRun(
          sourceId,
          runnerId,
          ['seen-hash'],
          true,
        );

        expect(result).toMatchObject({ deleted: 1, outOfScope: 0 });
        // Its findings are resolved, so its scan-cache state is dropped with it:
        // were the asset to come back unchanged, the CLI must detect it again
        // instead of skipping it as already judged and leaving it bare.
        expect(assetUpdateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: { in: ['genuinely-deleted'] } },
            data: {
              status: AssetStatus.DELETED,
              runnerId,
              scanCache: Prisma.DbNull,
            },
          }),
        );
        // The retired asset was not discovered by this run, so it has no
        // runner_assets row to update. completeRunner counts DELETED rows, and
        // without a created row every run reported assetsDeleted = 0 (P16).
        expect(runnerAssetCreateMany).toHaveBeenCalledWith({
          data: [
            expect.objectContaining({
              runnerId,
              assetHash: 'deleted-hash',
              changeType: 'DELETED',
              status: 'PROCESSED',
            }),
          ],
          skipDuplicates: true,
        });
      });

      it('retires the findings of a gone asset so they re-open if it returns', async () => {
        mockPrismaService.$queryRaw.mockResolvedValue([
          {
            id: 'genuinely-deleted',
            hash: 'deleted-hash',
            scopeFingerprint: currentScope,
          },
        ]);
        const findingUpdate = jest.fn().mockResolvedValue({});
        mockPrismaService.$transaction.mockImplementation((callback: any) =>
          callback({
            asset: { updateMany: assetUpdateMany },
            $executeRaw: resolvedInBulk(findingUpdate),
            finding: {
              findMany: jest
                .fn()
                .mockResolvedValueOnce([
                  {
                    id: 'finding-on-gone-asset',
                    status: FindingStatus.OPEN,
                    history: [],
                  },
                ])
                .mockResolvedValue([]),
              update: findingUpdate,
            },
            runner: { update: runnerTxUpdate },
            runnerAsset: {
              createMany: runnerAssetCreateMany,
              updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            },
          }),
        );

        await service.finalizeIngestRun(
          sourceId,
          runnerId,
          ['seen-hash'],
          true,
        );

        const call = findingUpdate.mock.calls.find(
          ([args]) => args.where.id === 'finding-on-gone-asset',
        );
        expect(call?.[0].data.status).toBe(FindingStatus.RESOLVED);
        // A STATUS_CHANGED entry is what an operator's resolve writes, and the
        // ingest treats it as a pin against re-opening. The system retiring a
        // finding with its asset must leave none, or a returning asset's
        // detections stay resolved for good.
        const history = call?.[0].data.history;
        expect(
          lastEntryOfType(history, HistoryEventType.STATUS_CHANGED),
        ).toBeUndefined();
        expect(lastEntryOfType(history, HistoryEventType.RESOLVED)).toEqual(
          expect.objectContaining({ status: FindingStatus.RESOLVED }),
        );
      });

      // §14 operational note: changing a notebook variable moved the scope, and
      // an asset that vanished in that same run kept the old fingerprint
      // forever — every later run carried the new one, so the two never
      // matched again and it had to be retired by hand.
      it('retires an asset a second scan under the same scope also missed', async () => {
        mockPrismaService.$queryRaw.mockResolvedValue([
          {
            id: 'vanished-at-the-variable-change',
            hash: 'stale-hash',
            // Still the pre-change fingerprint: this asset was never seen again.
            scopeFingerprint: 'scope-before-the-variable-change',
            // But the previous run under the CURRENT scope already looked.
            absentUnderScope: currentScope,
          },
        ]);

        const result = await service.finalizeIngestRun(
          sourceId,
          runnerId,
          ['seen-hash'],
          true,
        );

        expect(result).toMatchObject({ deleted: 1, outOfScope: 0 });
        expect(assetUpdateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: { in: ['vanished-at-the-variable-change'] } },
          }),
        );
      });

      it('does not retire on the first scan after a scope change', async () => {
        // One pass is not evidence: absence in the run that moved the scope
        // may only mean we stopped looking there. Two are.
        mockPrismaService.$queryRaw.mockResolvedValue([
          {
            id: 'vanished-at-the-variable-change',
            hash: 'stale-hash',
            scopeFingerprint: 'scope-before-the-variable-change',
            absentUnderScope: null,
          },
        ]);

        const result = await service.finalizeIngestRun(
          sourceId,
          runnerId,
          ['seen-hash'],
          true,
        );

        expect(result).toMatchObject({ deleted: 0, outOfScope: 1 });
        expect(assetUpdateMany).not.toHaveBeenCalled();
      });

      it('does not retire on a mark left by a different scope', async () => {
        // The mark is only evidence for the exact scope that made it.
        mockPrismaService.$queryRaw.mockResolvedValue([
          {
            id: 'missing-under-a-third-scope',
            hash: 'stale-hash',
            scopeFingerprint: 'scope-a',
            absentUnderScope: 'scope-b',
          },
        ]);

        const result = await service.finalizeIngestRun(
          sourceId,
          runnerId,
          ['seen-hash'],
          true,
        );

        expect(result).toMatchObject({ deleted: 0, outOfScope: 1 });
        expect(assetUpdateMany).not.toHaveBeenCalled();
      });

      it('separates genuine deletions from scope moves in the same run', async () => {
        mockPrismaService.$queryRaw.mockResolvedValue([
          {
            id: 'genuinely-deleted',
            hash: 'deleted-hash',
            scopeFingerprint: currentScope,
          },
          {
            id: 'out-of-scope-asset',
            hash: 'narrowed-away-hash',
            scopeFingerprint: 'older-scope',
          },
        ]);

        const result = await service.finalizeIngestRun(
          sourceId,
          runnerId,
          ['seen-hash'],
          true,
        );

        expect(result).toMatchObject({ deleted: 1, outOfScope: 1 });
        // Only the same-scope asset is retired; the out-of-scope one is untouched.
        expect(assetUpdateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: { in: ['genuinely-deleted'] } },
          }),
        );
        expect(runnerTxUpdate).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              assetsDeleted: 1,
              assetsOutOfScope: 1,
            }),
          }),
        );
      });

      it('uses the runner scope snapshot when source config changes mid-run', async () => {
        const snapshottedScope = 'a'.repeat(64);
        mockPrismaService.runner.findUnique.mockResolvedValue({
          id: runnerId,
          sourceId,
          scopeFingerprint: snapshottedScope,
        });
        mockPrismaService.$queryRaw.mockResolvedValue([
          {
            id: 'deleted-from-original-scope',
            hash: 'deleted-hash',
            scopeFingerprint: snapshottedScope,
          },
        ]);

        const result = await service.finalizeIngestRun(
          sourceId,
          runnerId,
          ['seen-hash'],
          true,
        );

        expect(result).toMatchObject({ deleted: 1, outOfScope: 0 });
        expect(mockPrismaService.runner.update).not.toHaveBeenCalled();
      });

      it('records the scope it covered on the runner', async () => {
        mockPrismaService.$queryRaw.mockResolvedValue([]);

        await service.finalizeIngestRun(sourceId, runnerId, ['seen'], true);

        expect(mockPrismaService.runner.update).toHaveBeenCalledWith({
          where: { id: runnerId },
          data: { scopeFingerprint: currentScope },
        });
      });
    });

    // G-021. Resolution used to key on runnerId staleness alone, so a detector
    // that crashed — or one that was never run — had its silence read as "the
    // finding is gone", auto-resolving live evidence.
    describe('finalizeIngestRun detector-scoped resolution (G-021)', () => {
      const currentScope = computeScopeFingerprint(
        AssetType.CONFLUENCE,
        undefined,
      );

      const findingFrom = (
        overrides: Partial<Record<string, any>> = {},
      ): Record<string, any> => ({
        id: 'finding-1',
        sourceId,
        assetId: 'asset-1',
        runnerId: 'old-runner',
        status: FindingStatus.OPEN,
        history: [],
        detectorType: DetectorType.PII,
        customDetectorKey: null,
        asset: { hash: 'scanned-hash' },
        ...overrides,
      });

      let findingUpdate: jest.Mock;

      const runFinalize = (staleFindings: Record<string, any>[]) => {
        findingUpdate = jest.fn().mockResolvedValue({});
        mockPrismaService.$queryRaw.mockResolvedValue([]);
        mockPrismaService.$transaction.mockImplementation((callback: any) =>
          callback({
            asset: { updateMany: jest.fn().mockResolvedValue({}) },
            $executeRaw: resolvedInBulk(findingUpdate),
            finding: {
              findMany: jest.fn().mockResolvedValue(staleFindings),
              update: findingUpdate,
            },
            runner: { update: jest.fn().mockResolvedValue({}) },
            runnerAsset: {
              createMany: jest.fn().mockResolvedValue({ count: 0 }),
              updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            },
          }),
        );
        return service.finalizeIngestRun(sourceId, runnerId, ['seen'], true);
      };

      beforeEach(() => {
        mockPrismaService.source.findUnique.mockResolvedValue({
          id: sourceId,
          type: AssetType.CONFLUENCE,
        });
        mockPrismaService.runner.findUnique.mockResolvedValue({
          id: runnerId,
          sourceId,
          scopeFingerprint: currentScope,
        });
        mockPrismaService.runner.update.mockResolvedValue({});
      });

      it('resolves a finding whose detector completed cleanly', async () => {
        mockPrismaService.runnerAsset.findMany.mockResolvedValue([
          {
            assetHash: 'scanned-hash',
            detectorOutcomes: [
              { detector_type: 'PII', custom_detector_key: null, status: 'OK' },
            ],
          },
        ]);

        const result = await runFinalize([findingFrom()]);

        expect(result.resolvedForAbsence).toBe(1);
        expect(findingUpdate).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: 'finding-1' },
            data: expect.objectContaining({ status: FindingStatus.RESOLVED }),
          }),
        );
      });

      it('does NOT resolve a finding whose detector crashed', async () => {
        // The G-011 shape: PII raised on every page, emitted nothing, and its
        // prior findings were resolved as "no longer present".
        mockPrismaService.runnerAsset.findMany.mockResolvedValue([
          {
            assetHash: 'scanned-hash',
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

        const result = await runFinalize([findingFrom()]);

        expect(result.resolvedForAbsence).toBe(0);
        expect(findingUpdate).not.toHaveBeenCalled();
      });

      it('does NOT resolve findings of a detector that did not run at all', async () => {
        // Removing a detector from the config must not retroactively resolve
        // the evidence it already found.
        mockPrismaService.runnerAsset.findMany.mockResolvedValue([
          {
            assetHash: 'scanned-hash',
            detectorOutcomes: [
              {
                detector_type: 'CUSTOM',
                custom_detector_key: 'entities_v1',
                status: 'OK',
              },
            ],
          },
        ]);

        const result = await runFinalize([findingFrom()]);

        expect(result.resolvedForAbsence).toBe(0);
        expect(findingUpdate).not.toHaveBeenCalled();
      });

      // The exact reported failure: adding a second custom detector resolved
      // the first one's findings. Both report detector_type CUSTOM, so only the
      // custom_detector_key can tell them apart.
      it('does NOT resolve one custom detector because another one ran', async () => {
        mockPrismaService.runnerAsset.findMany.mockResolvedValue([
          {
            assetHash: 'scanned-hash',
            detectorOutcomes: [
              {
                detector_type: 'CUSTOM',
                custom_detector_key: 'entities_v1',
                status: 'OK',
              },
            ],
          },
        ]);

        const result = await runFinalize([
          findingFrom({
            id: 'identifier-finding',
            detectorType: DetectorType.CUSTOM,
            customDetectorKey: 'identifiers_v1',
          }),
        ]);

        expect(result.resolvedForAbsence).toBe(0);
        expect(findingUpdate).not.toHaveBeenCalled();
      });

      it('resolves the custom detector that did run, in the same batch', async () => {
        mockPrismaService.runnerAsset.findMany.mockResolvedValue([
          {
            assetHash: 'scanned-hash',
            detectorOutcomes: [
              {
                detector_type: 'CUSTOM',
                custom_detector_key: 'entities_v1',
                status: 'OK',
              },
            ],
          },
        ]);

        const result = await runFinalize([
          findingFrom({
            id: 'entities-finding',
            detectorType: DetectorType.CUSTOM,
            customDetectorKey: 'entities_v1',
          }),
          findingFrom({
            id: 'identifier-finding',
            detectorType: DetectorType.CUSTOM,
            customDetectorKey: 'identifiers_v1',
          }),
        ]);

        expect(result.resolvedForAbsence).toBe(1);
        expect(findingUpdate).toHaveBeenCalledTimes(1);
        expect(findingUpdate).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: 'entities-finding' } }),
        );
      });

      it('does NOT resolve when an outcome belongs to a different asset', async () => {
        mockPrismaService.runnerAsset.findMany.mockResolvedValue([
          {
            assetHash: 'some-other-asset',
            detectorOutcomes: [
              { detector_type: 'PII', custom_detector_key: null, status: 'OK' },
            ],
          },
        ]);

        const result = await runFinalize([findingFrom()]);

        expect(result.resolvedForAbsence).toBe(0);
        expect(findingUpdate).not.toHaveBeenCalled();
      });

      it('does NOT resolve for assets scanned by a CLI that reports no outcomes', async () => {
        // Legacy rows carry null. Conservative until the asset is rescanned.
        mockPrismaService.runnerAsset.findMany.mockResolvedValue([
          { assetHash: 'scanned-hash', detectorOutcomes: null },
        ]);

        const result = await runFinalize([findingFrom()]);

        expect(result.resolvedForAbsence).toBe(0);
        expect(findingUpdate).not.toHaveBeenCalled();
      });

      // The property that makes the scan cache non-destructive. A skipped asset
      // IS stamped with this run's runnerId by the discovery ingest, so it lands
      // in the stale-finding candidate query — the absence of outcomes is the
      // only thing keeping its findings alive. Carrying the previous run's
      // outcomes forward onto a cache-hit row would look like a reasonable
      // tidy-up and would silently resolve every finding in the corpus.
      it('does NOT resolve findings on an asset the scan cache skipped', async () => {
        mockPrismaService.runnerAsset.findMany.mockResolvedValue([
          { assetHash: 'scanned-hash', detectorOutcomes: null, cacheHit: true },
        ]);

        const result = await runFinalize([findingFrom()]);

        expect(result.resolvedForAbsence).toBe(0);
        expect(findingUpdate).not.toHaveBeenCalled();
      });

      it('resolves only for the detectors a partially cached asset re-ran', async () => {
        // PII re-ran because its config changed; SECRETS was cached and never
        // reported. Only PII may retire its own findings.
        mockPrismaService.runnerAsset.findMany.mockResolvedValue([
          {
            assetHash: 'scanned-hash',
            detectorOutcomes: [
              { detector_type: 'PII', custom_detector_key: null, status: 'OK' },
            ],
            cacheHit: false,
          },
        ]);

        const result = await runFinalize([
          findingFrom({ id: 'pii-finding', detectorType: DetectorType.PII }),
          findingFrom({
            id: 'secrets-finding',
            detectorType: DetectorType.SECRETS,
          }),
        ]);

        expect(result.resolvedForAbsence).toBe(1);
        expect(findingUpdate).toHaveBeenCalledTimes(1);
        expect(findingUpdate).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: 'pii-finding' } }),
        );
      });
    });

    describe('recordScanCacheSavings', () => {
      it('records what the cache saved on the run', async () => {
        await service.recordScanCacheSavings(runnerId, {
          assetsSkippedCached: 42,
          detectorRunsSkipped: 84,
        });

        expect(mockPrismaService.runner.update).toHaveBeenCalledWith({
          where: { id: runnerId },
          data: { assetsSkippedCached: 42, detectorRunsSkipped: 84 },
        });
      });

      it('leaves the counters alone when the CLI reports nothing', async () => {
        // An older CLI omits these entirely; that must not fail the finalize.
        await service.recordScanCacheSavings(runnerId, {});

        expect(mockPrismaService.runner.update).not.toHaveBeenCalled();
      });

      it('ignores a negative or non-numeric count', async () => {
        await service.recordScanCacheSavings(runnerId, {
          assetsSkippedCached: -1,
          detectorRunsSkipped: Number.NaN,
        });

        expect(mockPrismaService.runner.update).not.toHaveBeenCalled();
      });
    });

    // Findings from detectors removed (or disabled) in the source config are
    // resolved on the next run, unless the source opts out via
    // cleanup_removed_detector_findings: false. Distinct from the G-021
    // manifest path above: this is driven by the configured detector set, not
    // by what ran.
    describe('finalizeIngestRun removed-detector cleanup', () => {
      const openFinding = (
        overrides: Partial<Record<string, any>> = {},
      ): Record<string, any> => ({
        id: 'finding-llm',
        sourceId,
        assetId: 'asset-1',
        runnerId: 'old-runner',
        status: FindingStatus.OPEN,
        history: [],
        detectorType: DetectorType.CUSTOM,
        customDetectorKey: 'email-conduct-screen',
        ...overrides,
      });

      const runCleanup = (
        config: Record<string, any> | undefined,
        findings: Record<string, any>[],
      ) => {
        mockPrismaService.source.findUnique.mockResolvedValue({
          id: sourceId,
          type: AssetType.CONFLUENCE,
          config,
        });
        mockPrismaService.runner.findUnique.mockResolvedValue({
          id: runnerId,
          sourceId,
        });
        // The mock cannot evaluate the orphan predicate, so it reports every
        // fixture's detector; the service must re-check what SQL returned.
        mockPrismaService.finding.groupBy.mockResolvedValue(
          findings.map((finding) => ({
            detectorType: finding.detectorType,
            customDetectorKey: finding.customDetectorKey,
            _count: { _all: 1 },
          })),
        );
        mockPrismaService.finding.findMany.mockResolvedValue(findings);
        mockPrismaService.$executeRaw.mockImplementation(
          (_strings: unknown, ...values: unknown[]) =>
            Promise.resolve(
              (values.find(Array.isArray) as unknown[] | undefined)?.length ??
                0,
            ),
        );
        // isFullScan=false: only the cleanup path runs, nothing else.
        return service.finalizeIngestRun(sourceId, runnerId, [], false);
      };

      /** Statements the cleanup wrote: SQL text plus bound values. */
      const writes = () =>
        mockPrismaService.$executeRaw.mock.calls.map((call: unknown[]) => ({
          sql: (call[0] as string[]).join('?'),
          values: call.slice(1),
        }));
      const resolveWrites = () =>
        writes().filter((write) => write.sql.includes(`'RESOLVED'`));

      it('resolves findings from a detector that was removed from the config', async () => {
        const result = await runCleanup(
          { detectors: [{ type: 'PII', enabled: true }] },
          [openFinding()],
        );

        expect(result.resolvedForRemovedDetectors).toBe(1);
        // One set-based statement for the page, not one UPDATE per finding.
        expect(resolveWrites()).toHaveLength(1);
        expect(resolveWrites()[0].values).toEqual(
          expect.arrayContaining([
            ['finding-llm'],
            'Detector removed from source configuration',
          ]),
        );
        expect(resolveWrites()[0].sql).toContain(
          `AND status = 'OPEN'::"FindingStatus"`,
        );
      });

      it('never reads findings when no configured detector went missing', async () => {
        // The common case at the end of every run: nothing orphaned, so the
        // cleanup must not page through the source's findings at all.
        mockPrismaService.finding.groupBy.mockResolvedValue([]);
        mockPrismaService.source.findUnique.mockResolvedValue({
          id: sourceId,
          type: AssetType.CONFLUENCE,
          config: { detectors: [{ type: 'PII', enabled: true }] },
        });
        mockPrismaService.runner.findUnique.mockResolvedValue({
          id: runnerId,
          sourceId,
        });

        const result = await service.finalizeIngestRun(
          sourceId,
          runnerId,
          [],
          false,
        );

        expect(result.resolvedForRemovedDetectors).toBe(0);
        expect(mockPrismaService.finding.findMany).not.toHaveBeenCalled();
      });

      it('treats a disabled detector as removed', async () => {
        const result = await runCleanup(
          {
            detectors: [
              { type: 'PII', enabled: true },
              {
                type: 'CUSTOM',
                enabled: false,
                custom_detector_key: 'email-conduct-screen',
              },
            ],
          },
          [openFinding()],
        );

        expect(result.resolvedForRemovedDetectors).toBe(1);
      });

      it('keeps findings whose detector is still configured', async () => {
        const result = await runCleanup(
          {
            detectors: [
              {
                type: 'CUSTOM',
                enabled: true,
                custom_detector_key: 'email-conduct-screen',
              },
            ],
          },
          [openFinding()],
        );

        expect(result.resolvedForRemovedDetectors).toBe(0);
        expect(mockPrismaService.$executeRaw).not.toHaveBeenCalled();
      });

      it('keeps TAG findings the source config cannot name', async () => {
        // TAG detectors are deliberately unselectable, so the stored recipe
        // never lists them. Without the global lookup this cleanup resolves
        // the finding in the same run that created it.
        mockCustomDetectorsService.buildRuntimeTagDetectors.mockResolvedValue([
          { key: 'email-conduct-screen' },
        ]);
        const result = await runCleanup({ detectors: [] }, [openFinding()]);

        expect(result.resolvedForRemovedDetectors).toBe(0);
        expect(mockPrismaService.$executeRaw).not.toHaveBeenCalled();
      });

      it('does nothing when the source opts out via the flag', async () => {
        const result = await runCleanup(
          {
            cleanup_removed_detector_findings: false,
            detectors: [{ type: 'PII', enabled: true }],
          },
          [openFinding()],
        );

        expect(result.resolvedForRemovedDetectors).toBe(0);
        expect(mockPrismaService.$executeRaw).not.toHaveBeenCalled();
      });

      it('skips cleanup entirely when the config has no detector list', async () => {
        const result = await runCleanup({}, [openFinding()]);

        expect(result.resolvedForRemovedDetectors).toBe(0);
        expect(mockPrismaService.$executeRaw).not.toHaveBeenCalled();
      });

      /**
       * CUSTOM (notebook) sources name their detectors by row id under
       * custom_detectors, with no detectors array. That shape used to read as
       * "unknown", so a removed custom detector's findings were never cleaned
       * up there.
       */
      describe('CUSTOM sources carrying only custom_detectors ids', () => {
        const customOnlyConfig = { custom_detectors: ['cd-old'] };

        it('resolves findings of a custom detector no longer listed', async () => {
          mockPrismaService.customDetector.findMany.mockResolvedValue([
            { key: 'other-screen' },
          ]);

          const result = await runCleanup(customOnlyConfig, [openFinding()]);

          expect(
            mockPrismaService.customDetector.findMany,
          ).toHaveBeenCalledWith({
            where: { id: { in: ['cd-old'] } },
            select: { key: true },
          });
          expect(result.resolvedForRemovedDetectors).toBe(1);
          expect(resolveWrites()).toHaveLength(1);
        });

        it('keeps findings whose custom detector id is still listed', async () => {
          mockPrismaService.customDetector.findMany.mockResolvedValue([
            { key: 'email-conduct-screen' },
          ]);

          const result = await runCleanup(customOnlyConfig, [openFinding()]);

          expect(result.resolvedForRemovedDetectors).toBe(0);
          expect(mockPrismaService.$executeRaw).not.toHaveBeenCalled();
        });

        it('leaves built-in findings alone: they were never configurable there', async () => {
          // Built-in types cannot be configured on a CUSTOM source, so a PII
          // finding on one is not evidence of a removal. Without this guard
          // the empty built-in set reads every non-CUSTOM finding as orphaned.
          mockPrismaService.customDetector.findMany.mockResolvedValue([
            { key: 'other-screen' },
          ]);

          const result = await runCleanup(customOnlyConfig, [
            openFinding({
              id: 'finding-pii',
              detectorType: DetectorType.PII,
              customDetectorKey: null,
            }),
          ]);

          expect(result.resolvedForRemovedDetectors).toBe(0);
          expect(mockPrismaService.$executeRaw).not.toHaveBeenCalled();
        });

        it('keeps TAG findings via the global lookup', async () => {
          mockPrismaService.customDetector.findMany.mockResolvedValue([
            { key: 'other-screen' },
          ]);
          mockCustomDetectorsService.buildRuntimeTagDetectors.mockResolvedValue(
            [{ key: 'email-conduct-screen' }],
          );

          const result = await runCleanup(customOnlyConfig, [openFinding()]);

          expect(result.resolvedForRemovedDetectors).toBe(0);
          expect(mockPrismaService.$executeRaw).not.toHaveBeenCalled();
        });

        it('announces what is about to resolve before touching findings', async () => {
          mockPrismaService.customDetector.findMany.mockResolvedValue([
            { key: 'other-screen' },
          ]);
          // The TAG test above overrides the global lookup; pin the default
          // back explicitly so this test cannot depend on ordering.
          mockCustomDetectorsService.buildRuntimeTagDetectors.mockResolvedValue(
            [],
          );
          const warn = jest
            .spyOn(console, 'warn')
            .mockImplementation(() => undefined);
          try {
            await runCleanup(customOnlyConfig, [openFinding()]);

            const preview = warn.mock.calls
              .map((call) => String(call[0]))
              .find((line) =>
                line.includes('no longer configured on the source'),
              );
            expect(preview).toContain(
              '1 open finding(s) from custom detector "email-conduct-screen"',
            );
          } finally {
            warn.mockRestore();
          }
        });
      });

      it('preserves findings with a manual status override', async () => {
        const result = await runCleanup(
          { detectors: [{ type: 'PII', enabled: true }] },
          [
            openFinding({
              history: [
                {
                  eventType: HistoryEventType.STATUS_CHANGED,
                  status: FindingStatus.FALSE_POSITIVE,
                },
              ],
            }),
          ],
        );

        expect(result.resolvedForRemovedDetectors).toBe(0);
        expect(mockPrismaService.$executeRaw).not.toHaveBeenCalled();
      });

      it('keeps CUSTOM findings without a detector key (unknown identity)', async () => {
        const result = await runCleanup(
          { detectors: [{ type: 'PII', enabled: true }] },
          [openFinding({ customDetectorKey: null })],
        );

        expect(result.resolvedForRemovedDetectors).toBe(0);
        expect(mockPrismaService.$executeRaw).not.toHaveBeenCalled();
      });

      /**
       * Detection is a setting; cited evidence is a record. A setting change
       * must not silently rewrite a record — on the live instance that produced
       * this rule, the config agent's tuning resolved 6 of the 17 findings
       * attached to cases as a side effect nobody connected to it.
       */
      describe('evidence an investigation relies on', () => {
        const detectorGone = { detectors: [{ type: 'PII', enabled: true }] };

        it('does not resolve a finding a case cites', async () => {
          mockPrismaService.$queryRaw.mockResolvedValue([
            { findingId: 'finding-llm' },
          ]);

          const result = await runCleanup(detectorGone, [openFinding()]);

          expect(result.resolvedForRemovedDetectors).toBe(0);
          expect(result.retainedForCitation).toBe(1);
          expect(resolveWrites()).toHaveLength(0);
        });

        it('does not resolve a finding an active inquiry watches', async () => {
          mockInquiryMatching.watchersForFindings.mockResolvedValue(
            new Map([['finding-llm', ['inquiry-1']]]),
          );

          const result = await runCleanup(detectorGone, [openFinding()]);

          expect(result.resolvedForRemovedDetectors).toBe(0);
          expect(result.retainedForCitation).toBe(1);
        });

        it('records on a retained finding why it outlives its detector', async () => {
          mockPrismaService.$queryRaw.mockResolvedValue([
            { findingId: 'finding-llm' },
          ]);

          await runCleanup(detectorGone, [openFinding()]);

          const [note] = writes();
          expect(note.sql).not.toContain(`'RESOLVED'`);
          expect(note.values).toContainEqual(['finding-llm']);
          const entries = JSON.parse(
            note.values.find(
              (value: unknown) =>
                typeof value === 'string' && value.startsWith('['),
            ) as string,
          );
          // Stored compact: `s` is the status, `x` the reason CODE. The
          // sentence comes back through renderHistory on read.
          expect(entries).toEqual([
            expect.objectContaining({ s: FindingStatus.OPEN, x: '#retained' }),
          ]);
        });

        // The check runs at the end of every scan, so a finding cited by a
        // long-running case would otherwise accrue one entry per scan forever.
        it('does not re-append the note it already wrote', async () => {
          mockPrismaService.$queryRaw.mockResolvedValue([
            { findingId: 'finding-llm' },
          ]);

          await runCleanup(detectorGone, [
            openFinding({
              history: [
                {
                  eventType: HistoryEventType.RE_DETECTED,
                  status: FindingStatus.OPEN,
                  changeReason:
                    'Detector removed from source configuration, but this ' +
                    'finding is kept because a case cites it or an active ' +
                    'inquiry watches it',
                },
              ],
            }),
          ]);

          expect(mockPrismaService.$executeRaw).not.toHaveBeenCalled();
        });

        it('still resolves an orphaned finding nobody is relying on', async () => {
          mockPrismaService.$queryRaw.mockResolvedValue([
            { findingId: 'some-other-finding' },
          ]);

          const result = await runCleanup(detectorGone, [openFinding()]);

          expect(result.resolvedForRemovedDetectors).toBe(1);
          expect(result.retainedForCitation).toBe(0);
        });

        // Correlation values are derived from findings and only rebuilt for
        // assets a run touched, so a mass-resolve leaves ghost fingerprints
        // behind until something recomputes the whole index.
        it('schedules a correlation recompute after resolving', async () => {
          await runCleanup(detectorGone, [openFinding()]);

          expect(mockCorrelationJobs.scheduleFull).toHaveBeenCalledWith(
            expect.stringContaining('resolved 1 finding'),
          );
        });

        it('schedules a stats rebuild alongside the correlation recompute', async () => {
          await runCleanup(detectorGone, [openFinding()]);

          expect(mockStatsJobs.scheduleFull).toHaveBeenCalledWith(
            expect.stringContaining('resolved 1 finding'),
          );
        });

        it('does not fail the run when the recompute cannot be scheduled', async () => {
          // The production scheduler absorbs pg-boss failures after logging.
          mockCorrelationJobs.scheduleFull.mockResolvedValue(undefined);

          const result = await runCleanup(detectorGone, [openFinding()]);

          expect(result.resolvedForRemovedDetectors).toBe(1);
        });
      });
    });

    it('should accumulate findings without deleting old ones', async () => {
      const incomingAssets = [
        {
          hash: 'asset-1',
          checksum: 'checksum-1',
          name: 'Asset 1',
          external_url: 'https://example.com/1',
          links: [],
          asset_type: 'TXT',
          findings: [
            {
              detector_type: 'PII',
              finding_type: 'EMAIL',
              category: 'pii',
              severity: 'high',
              confidence: 0.95,
              matched_content: 'test@example.com',
              detected_at: new Date().toISOString(),
            },
          ],
        },
      ];

      let findingsCreated = 0;

      mockPrismaService.asset.findMany.mockResolvedValue([]);

      const mockTransaction = (callback: any) => {
        const tx = {
          asset: {
            createMany: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
            updateMany: jest.fn().mockResolvedValue({}),
            findMany: jest.fn().mockResolvedValue([
              {
                id: 'db-asset-1',
                hash: 'asset-1',
              },
            ]),
          },
          finding: {
            findMany: jest.fn().mockResolvedValue([]),
            createMany: jest.fn().mockImplementation((data) => {
              findingsCreated = data.data.length;
              return Promise.resolve({});
            }),
            update: jest.fn().mockResolvedValue({}),
          },
          runner: {
            update: jest.fn().mockResolvedValue({}),
          },
          runnerAsset: {
            createMany: jest.fn().mockResolvedValue({ count: 0 }),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          },
        };
        return callback(tx);
      };

      mockPrismaService.$transaction.mockImplementation(mockTransaction);

      const result = await service.bulkIngest(
        sourceId,
        runnerId,
        incomingAssets,
      );

      expect(result.findings).toBe(1);
      expect(findingsCreated).toBe(1);
    });

    // G-012. Counters were derived from assets.status — the asset's *current*
    // state — so assetsCreated meant "assets whose status happens to be NEW
    // right now and were last touched by this runner". The CLI also ingests
    // each asset twice (a stub pass creates it, then the pass carrying findings
    // sees the same checksum and calls it unchanged), so on a first run every
    // asset ended up UNCHANGED: "assetsCreated: 0, assetsUnchanged: 10".
    describe('per-run change type (G-012)', () => {
      const asset = (over: Record<string, unknown> = {}) => ({
        hash: 'asset-1',
        checksum: 'checksum-1',
        name: 'Asset 1',
        external_url: 'https://example.com/1',
        links: [],
        asset_type: 'TXT',
        findings: [],
        ...over,
      });

      let runnerAssetUpdateMany: jest.Mock;

      const arrangeTx = () => {
        runnerAssetUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
        mockPrismaService.$transaction.mockImplementation((callback: any) =>
          callback({
            asset: {
              createMany: jest.fn().mockResolvedValue({}),
              update: jest.fn().mockResolvedValue({}),
              updateMany: jest.fn().mockResolvedValue({}),
              findMany: jest
                .fn()
                .mockResolvedValue([{ id: 'db-asset-1', hash: 'asset-1' }]),
            },
            finding: {
              findMany: jest.fn().mockResolvedValue([]),
              createMany: jest.fn().mockResolvedValue({}),
              update: jest.fn().mockResolvedValue({}),
            },
            runner: { update: jest.fn().mockResolvedValue({}) },
            runnerAsset: {
              updateMany: runnerAssetUpdateMany,
              createMany: jest.fn().mockResolvedValue({ count: 0 }),
            },
          }),
        );
      };

      /** The changeType write for a hash, if any. */
      const changeTypeCall = (hash = 'asset-1') =>
        runnerAssetUpdateMany.mock.calls.find(
          ([args]: any) =>
            (args?.where?.assetHash === hash ||
              (Array.isArray(args?.where?.assetHash?.in) &&
                args.where.assetHash.in.includes(hash))) &&
            args?.data?.changeType,
        )?.[0];

      beforeEach(() => arrangeTx());

      it('records CREATED for a newly ingested asset', async () => {
        mockPrismaService.asset.findMany.mockResolvedValue([]);

        await service.bulkIngest(sourceId, runnerId, [asset()]);

        expect(changeTypeCall()?.data.changeType).toBe('CREATED');
      });

      it('records UPDATED when the checksum changed', async () => {
        mockPrismaService.asset.findMany.mockResolvedValue([
          {
            id: 'db-asset-1',
            hash: 'asset-1',
            checksum: 'old-checksum',
            links: [],
          },
        ]);

        await service.bulkIngest(sourceId, runnerId, [asset()]);

        expect(changeTypeCall()?.data.changeType).toBe('UPDATED');
      });

      it('records UNCHANGED when the checksum matches', async () => {
        mockPrismaService.asset.findMany.mockResolvedValue([
          {
            id: 'db-asset-1',
            hash: 'asset-1',
            checksum: 'checksum-1',
            links: [],
          },
        ]);

        await service.bulkIngest(sourceId, runnerId, [asset()]);

        expect(changeTypeCall()?.data.changeType).toBe('UNCHANGED');
      });

      it('cannot downgrade an earlier CREATED to UNCHANGED', async () => {
        // The second pass of the CLI's two-pass ingest. Its UNCHANGED write is
        // guarded so it only lands where nothing is recorded yet.
        mockPrismaService.asset.findMany.mockResolvedValue([
          {
            id: 'db-asset-1',
            hash: 'asset-1',
            checksum: 'checksum-1',
            links: [],
          },
        ]);

        await service.bulkIngest(sourceId, runnerId, [asset()]);

        const where = changeTypeCall()?.where;
        expect(where.OR).toEqual([{ changeType: null }]);
      });

      it('lets UPDATED overwrite UNCHANGED but not CREATED', async () => {
        mockPrismaService.asset.findMany.mockResolvedValue([
          {
            id: 'db-asset-1',
            hash: 'asset-1',
            checksum: 'old-checksum',
            links: [],
          },
        ]);

        await service.bulkIngest(sourceId, runnerId, [asset()]);

        const where = changeTypeCall()?.where;
        expect(where.OR).toEqual([
          { changeType: null },
          { changeType: { in: ['UNCHANGED'] } },
        ]);
      });

      it('lets CREATED overwrite anything weaker', async () => {
        mockPrismaService.asset.findMany.mockResolvedValue([]);

        await service.bulkIngest(sourceId, runnerId, [asset()]);

        const where = changeTypeCall()?.where;
        expect(where.OR).toEqual([
          { changeType: null },
          { changeType: { in: ['UNCHANGED', 'UPDATED'] } },
        ]);
      });

      it('survives the CLI two-pass ingest that caused the bug', async () => {
        // Pass 1: the stub batch. The asset does not exist yet.
        mockPrismaService.asset.findMany.mockResolvedValue([]);
        await service.bulkIngest(sourceId, runnerId, [asset({ findings: [] })]);
        const passOne = changeTypeCall();

        // Pass 2: the same asset with findings. It now exists with an identical
        // checksum, so it classifies as UNCHANGED — this is the pass that used
        // to leave every first-run asset looking unchanged.
        arrangeTx();
        mockPrismaService.asset.findMany.mockResolvedValue([
          {
            id: 'db-asset-1',
            hash: 'asset-1',
            checksum: 'checksum-1',
            links: [],
          },
        ]);
        await service.bulkIngest(sourceId, runnerId, [asset()]);
        const passTwo = changeTypeCall();

        expect(passOne?.data.changeType).toBe('CREATED');
        expect(passTwo?.data.changeType).toBe('UNCHANGED');
        // Pass 2's guard means the DB keeps CREATED: it only writes where
        // nothing is recorded yet, and pass 1 already recorded CREATED.
        expect(passTwo?.where.OR).toEqual([{ changeType: null }]);
      });

      it('matches a null change type explicitly, never via IN', async () => {
        // SQL's `IN (NULL, 'X')` never matches a NULL row, so folding null into
        // the IN list would make every first write silently no-op.
        mockPrismaService.asset.findMany.mockResolvedValue([]);

        await service.bulkIngest(sourceId, runnerId, [asset()]);

        const where = changeTypeCall()?.where;
        expect(where.OR).toContainEqual({ changeType: null });
        for (const branch of where.OR) {
          expect(branch.changeType?.in ?? []).not.toContain(null);
        }
      });
    });

    describe('scan-cache write-back', () => {
      const cacheState = {
        complete: true,
        content_hash: 'c'.repeat(64),
        detectors: { PII: 'fingerprint-1' },
        findings_total: 2,
      };
      const persistedCacheState = {
        ...cacheState,
        completed_checksum: 'checksum-1',
        scope_fingerprint: computeScopeFingerprint(AssetType.CONFLUENCE, {}),
      };

      const asset = (over: Record<string, unknown> = {}) => ({
        hash: 'asset-1',
        checksum: 'checksum-1',
        name: 'Asset 1',
        external_url: 'https://example.com/1',
        links: [],
        asset_type: 'TXT',
        findings: [],
        ...over,
      });

      let assetCreateMany: jest.Mock;
      let assetUpdate: jest.Mock;

      beforeEach(() => {
        assetCreateMany = jest.fn().mockResolvedValue({});
        assetUpdate = jest.fn().mockResolvedValue({});
        mockPrismaService.$transaction.mockImplementation((callback: any) =>
          callback({
            asset: {
              createMany: assetCreateMany,
              update: assetUpdate,
              updateMany: jest.fn().mockResolvedValue({}),
              findMany: jest
                .fn()
                .mockResolvedValue([{ id: 'db-asset-1', hash: 'asset-1' }]),
            },
            finding: {
              findMany: jest.fn().mockResolvedValue([]),
              createMany: jest.fn().mockResolvedValue({}),
              update: jest.fn().mockResolvedValue({}),
            },
            runner: { update: jest.fn().mockResolvedValue({}) },
            runnerAsset: {
              createMany: jest.fn().mockResolvedValue({ count: 0 }),
              updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            },
          }),
        );
      });

      it('persists state and content hash on a newly created asset', async () => {
        mockPrismaService.asset.findMany.mockResolvedValue([]);

        await service.bulkIngest(sourceId, runnerId, [
          asset({ scan_cache: cacheState }),
        ]);

        expect(assetCreateMany).toHaveBeenCalledWith({
          data: [
            expect.objectContaining({
              scanCache: persistedCacheState,
              contentHash: 'c'.repeat(64),
            }),
          ],
        });
      });

      it('persists state on an UNCHANGED asset', async () => {
        // An asset can be UNCHANGED and still owe a fresh fingerprint map: a
        // detector whose config changed re-ran, so it has a new fingerprint to
        // record even though the content did not move. Without this the asset
        // would re-run that detector on every subsequent scan, forever.
        mockPrismaService.asset.findMany.mockResolvedValue([
          {
            id: 'db-asset-1',
            hash: 'asset-1',
            checksum: 'checksum-1',
            links: [],
          },
        ]);

        await service.bulkIngest(sourceId, runnerId, [
          asset({ scan_cache: cacheState }),
        ]);

        expect(assetUpdate).toHaveBeenCalledWith({
          where: { id: 'db-asset-1' },
          data: {
            scanCache: persistedCacheState,
            contentHash: 'c'.repeat(64),
          },
        });
      });

      it('leaves stored state untouched when the payload carries none', async () => {
        // The Phase 1 discovery stub is sent before anything has been scanned.
        // Treating its silence as "clear the cache" would defeat the feature.
        mockPrismaService.asset.findMany.mockResolvedValue([
          {
            id: 'db-asset-1',
            hash: 'asset-1',
            checksum: 'checksum-1',
            links: [],
          },
        ]);

        await service.bulkIngest(sourceId, runnerId, [asset()]);

        expect(assetUpdate).not.toHaveBeenCalled();
      });
    });

    describe('payload-cursor write-back', () => {
      // Where a sampling strategy stopped inside one asset's tabular payload.
      // Kept apart from scan-cache state: that column is proof a scan completed
      // and only exists for sources that opted into caching, whereas a position
      // has to be kept either way or the next run restarts the file at row 0.
      const payloadCursor = {
        v: 1,
        kind: 'rows',
        offset: 400,
        exhausted: false,
        checksum: 'checksum-1',
        strategy: 'AUTOMATIC',
      };

      const asset = (over: Record<string, unknown> = {}) => ({
        hash: 'asset-1',
        checksum: 'checksum-1',
        name: 'events.parquet',
        external_url: 'https://example.com/events.parquet',
        links: [],
        asset_type: 'TABLE',
        findings: [],
        ...over,
      });

      let assetCreateMany: jest.Mock;
      let assetUpdate: jest.Mock;

      beforeEach(() => {
        assetCreateMany = jest.fn().mockResolvedValue({});
        assetUpdate = jest.fn().mockResolvedValue({});
        mockPrismaService.$transaction.mockImplementation((callback: any) =>
          callback({
            asset: {
              createMany: assetCreateMany,
              update: assetUpdate,
              updateMany: jest.fn().mockResolvedValue({}),
              findMany: jest
                .fn()
                .mockResolvedValue([{ id: 'db-asset-1', hash: 'asset-1' }]),
            },
            finding: {
              findMany: jest.fn().mockResolvedValue([]),
              createMany: jest.fn().mockResolvedValue({}),
              update: jest.fn().mockResolvedValue({}),
            },
            runner: { update: jest.fn().mockResolvedValue({}) },
            runnerAsset: {
              createMany: jest.fn().mockResolvedValue({ count: 0 }),
              updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            },
          }),
        );
      });

      it('persists the position on a newly created asset', async () => {
        mockPrismaService.asset.findMany.mockResolvedValue([]);

        await service.bulkIngest(sourceId, runnerId, [
          asset({ payload_cursor: payloadCursor }),
        ]);

        expect(assetCreateMany).toHaveBeenCalledWith({
          data: [expect.objectContaining({ payloadCursor })],
        });
      });

      it('persists the position on an UNCHANGED asset', async () => {
        // The common case, not the exception: an asset whose file has not
        // changed is precisely the one whose sweep is advancing a window at a
        // time, so it lands here as UNCHANGED with a new position to record.
        mockPrismaService.asset.findMany.mockResolvedValue([
          {
            id: 'db-asset-1',
            hash: 'asset-1',
            checksum: 'checksum-1',
            links: [],
          },
        ]);

        await service.bulkIngest(sourceId, runnerId, [
          asset({ payload_cursor: payloadCursor }),
        ]);

        expect(assetUpdate).toHaveBeenCalledWith({
          where: { id: 'db-asset-1' },
          data: { payloadCursor },
        });
      });

      it('leaves the stored position untouched when the payload carries none', async () => {
        // The Phase 1 discovery stub, and every non-AUTOMATIC strategy, send no
        // cursor. Reading that silence as "reset to row 0" would restart every
        // sweep on every run.
        mockPrismaService.asset.findMany.mockResolvedValue([
          {
            id: 'db-asset-1',
            hash: 'asset-1',
            checksum: 'checksum-1',
            links: [],
          },
        ]);

        await service.bulkIngest(sourceId, runnerId, [asset()]);

        expect(assetUpdate).not.toHaveBeenCalled();
      });

      it('ignores a malformed cursor rather than writing it', async () => {
        mockPrismaService.asset.findMany.mockResolvedValue([]);

        await service.bulkIngest(sourceId, runnerId, [
          asset({ payload_cursor: 'not-a-cursor' }),
        ]);

        expect(assetCreateMany).toHaveBeenCalledWith({
          data: [
            expect.not.objectContaining({ payloadCursor: expect.anything() }),
          ],
        });
      });
    });

    describe('code review regressions: >32.7k finalize, discovery timestamps, metadata preservation, and bulk writes', () => {
      it('handles 40,000 seenHashes in finalizeIngestRun via single SQL array param instead of Prisma notIn', async () => {
        const fortyThousand = Array.from(
          { length: 40_000 },
          (_, i) => `h-${i}`,
        );
        const currentScope = computeScopeFingerprint(
          AssetType.CONFLUENCE,
          undefined,
        );
        mockPrismaService.source.findUnique.mockResolvedValue({
          id: sourceId,
          type: AssetType.CONFLUENCE,
        });
        mockPrismaService.runner.findUnique.mockResolvedValue({
          id: runnerId,
          sourceId,
          scopeFingerprint: currentScope,
        });
        mockPrismaService.runnerAsset.findMany.mockResolvedValue([]);
        mockPrismaService.asset.findMany.mockClear();
        mockPrismaService.$queryRaw.mockResolvedValue([]);
        mockPrismaService.$transaction.mockImplementation((callback: any) =>
          callback({
            asset: { updateMany: jest.fn().mockResolvedValue({}) },
            finding: { findMany: jest.fn().mockResolvedValue([]) },
            runner: { update: jest.fn().mockResolvedValue({}) },
            runnerAsset: {
              createMany: jest.fn().mockResolvedValue({ count: 0 }),
              updateMany: jest.fn().mockResolvedValue({ count: 0 }),
            },
          }),
        );

        const result = await service.finalizeIngestRun(
          sourceId,
          runnerId,
          fortyThousand,
          true,
        );

        expect(result.deleted).toBe(0);
        // Must NOT call Prisma asset.findMany with notIn (which explodes with P2029 past 32,767 params).
        expect(mockPrismaService.asset.findMany).not.toHaveBeenCalled();
        expect(mockPrismaService.$queryRaw).toHaveBeenCalledTimes(1);
      });

      it('does not set lastScannedAt on discovery stubs, preserves columns/permissions on UPDATED stubs, and skips no-op writes on UNCHANGED stubs', async () => {
        const priorScanDate = new Date('2026-01-10T00:00:00Z');
        const assetCreateMany = jest.fn().mockResolvedValue({ count: 1 });
        const assetUpdate = jest.fn().mockResolvedValue({});
        const assetUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
        const runnerAssetUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
        const runnerAssetCreateMany = jest.fn().mockResolvedValue({ count: 0 });

        mockPrismaService.source.findUnique.mockResolvedValue({
          id: sourceId,
          type: AssetType.S3_COMPATIBLE_STORAGE,
        });
        mockPrismaService.asset.findMany.mockResolvedValue([
          {
            id: 'existing-unchanged',
            hash: 'h-unchanged',
            checksum: 'ck-same',
            links: [],
            lastScannedAt: priorScanDate,
            metadata: {
              object_key: 'a.csv',
              size_bytes: 10,
              columns: [{ name: 'email', type: 'VARCHAR' }],
              permissions: [{ email: 'ops@example.com', role: 'reader' }],
            },
          },
          {
            id: 'existing-updated',
            hash: 'h-updated',
            checksum: 'ck-old',
            links: [],
            lastScannedAt: priorScanDate,
            metadata: {
              object_key: 'b.csv',
              size_bytes: 20,
              columns: [{ name: 'ssn', type: 'VARCHAR' }],
              permissions: [{ email: 'ops@example.com', role: 'reader' }],
            },
          },
        ]);
        mockPrismaService.$transaction.mockImplementation((callback: any) =>
          callback({
            asset: {
              createMany: assetCreateMany,
              update: assetUpdate,
              updateMany: assetUpdateMany,
              findMany: jest
                .fn()
                .mockResolvedValue([{ id: 'new-1', hash: 'h-new' }]),
            },
            finding: {
              findMany: jest.fn().mockResolvedValue([]),
              createMany: jest.fn().mockResolvedValue({}),
              update: jest.fn().mockResolvedValue({}),
            },
            runner: { update: jest.fn().mockResolvedValue({}) },
            runnerAsset: {
              updateMany: runnerAssetUpdateMany,
              createMany: runnerAssetCreateMany,
            },
          }),
        );

        await service.bulkIngest(
          sourceId,
          runnerId,
          [
            {
              hash: 'h-new',
              checksum: 'ck-new',
              name: 'new.csv',
              external_url: 's3://b/new.csv',
              links: [],
              asset_type: 'TABLE',
              metadata: { object_key: 'new.csv', size_bytes: 5 },
              findings: [],
            },
            {
              hash: 'h-unchanged',
              checksum: 'ck-same',
              name: 'a.csv',
              external_url: 's3://b/a.csv',
              links: [],
              asset_type: 'TABLE',
              metadata: { object_key: 'a.csv', size_bytes: 10 },
              findings: [],
            },
            {
              hash: 'h-updated',
              checksum: 'ck-new-2',
              name: 'b.csv',
              external_url: 's3://b/b.csv',
              links: [],
              asset_type: 'TABLE',
              metadata: { object_key: 'b.csv', size_bytes: 25 },
              findings: [],
            },
          ] as any,
          { skipFindings: true },
        );

        // 1. NEW discovery stub has lastDiscoveredAt, NO lastScannedAt.
        expect(assetCreateMany).toHaveBeenCalledWith({
          data: [
            expect.objectContaining({
              hash: 'h-new',
              lastDiscoveredAt: expect.any(Date),
            }),
          ],
        });
        expect(assetCreateMany.mock.calls[0][0].data[0]).not.toHaveProperty(
          'lastScannedAt',
        );

        // 2. UPDATED discovery stub preserves prior columns and permissions, NO lastScannedAt.
        expect(assetUpdate).toHaveBeenCalledTimes(1);
        expect(assetUpdate).toHaveBeenCalledWith({
          where: { id: 'existing-updated' },
          data: expect.objectContaining({
            lastDiscoveredAt: expect.any(Date),
            metadata: expect.objectContaining({
              object_key: 'b.csv',
              size_bytes: 25,
              columns: [{ name: 'ssn', type: 'VARCHAR' }],
              permissions: [{ email: 'ops@example.com', role: 'reader' }],
            }),
          }),
        });
        expect(assetUpdate.mock.calls[0][0].data).not.toHaveProperty(
          'lastScannedAt',
        );

        // 3. UNCHANGED discovery stub with identical preserved metadata emits ZERO per-row asset.update!
        // And bulk updateMany sets lastDiscoveredAt without touching lastScannedAt.
        expect(assetUpdateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: { in: ['existing-unchanged'] } },
            data: expect.objectContaining({
              lastDiscoveredAt: expect.any(Date),
            }),
          }),
        );
        expect(assetUpdateMany.mock.calls[0][0].data).not.toHaveProperty(
          'lastScannedAt',
        );

        // 4. Discovery stubs do NOT copy metadata onto runner_assets rows.
        for (const [callArgs] of runnerAssetUpdateMany.mock.calls) {
          expect(callArgs.data).not.toHaveProperty('metadata');
        }
      });

      it('clears stale permissions when collection is disabled and clears removed Phase 2 fields on full scans', async () => {
        const assetUpdate = jest.fn().mockResolvedValue({});
        const assetUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
        const runnerAssetUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
        const runnerAssetCreateMany = jest.fn().mockResolvedValue({ count: 0 });

        mockPrismaService.source.findUnique.mockResolvedValue({
          id: sourceId,
          type: AssetType.GOOGLE_WORKSPACE,
          config: { optional: { scope: { include_permissions: false } } },
        });
        mockPrismaService.runner.findUnique.mockResolvedValue({
          id: runnerId,
          sourceId,
          scopeFingerprint: null,
        });
        mockPrismaService.asset.findMany.mockResolvedValue([
          {
            id: 'drive-file-1',
            hash: 'h-drive-1',
            checksum: 'ck-1',
            sourceId,
            status: AssetStatus.UNCHANGED,
            links: [],
            metadata: {
              item_path: '/q4.pdf',
              drive_name: 'Finance',
              page_count: 12,
              permissions: [{ grantee: 'bob@corp', role: 'reader' }],
            },
            lastScannedAt: new Date('2026-01-01T00:00:00Z'),
          },
        ]);
        mockPrismaService.$transaction.mockImplementation((cb: any) =>
          cb({
            asset: {
              createMany: jest.fn().mockResolvedValue({ count: 0 }),
              update: assetUpdate,
              updateMany: assetUpdateMany,
              findMany: jest.fn().mockResolvedValue([]),
            },
            finding: {
              findMany: jest.fn().mockResolvedValue([]),
              createMany: jest.fn().mockResolvedValue({ count: 0 }),
              update: jest.fn().mockResolvedValue({}),
            },
            runner: { update: jest.fn().mockResolvedValue({}) },
            runnerAsset: {
              updateMany: runnerAssetUpdateMany,
              createMany: runnerAssetCreateMany,
            },
          }),
        );

        // 1. Discovery stub with include_permissions=false keeps page_count but clears stale permissions.
        await service.bulkIngest(
          sourceId,
          runnerId,
          [
            {
              hash: 'h-drive-1',
              checksum: 'ck-1',
              name: 'q4.pdf',
              external_url: 'https://drive.google.com/file/d/1',
              links: [],
              asset_type: 'PDF',
              metadata: { item_path: '/q4.pdf', drive_name: 'Finance' },
              findings: [],
            },
          ],
          { finalizeRun: false, skipFindings: true },
        );

        expect(assetUpdate).toHaveBeenCalledWith({
          where: { id: 'drive-file-1' },
          data: {
            metadata: {
              item_path: '/q4.pdf',
              drive_name: 'Finance',
              page_count: 12,
            },
          },
        });

        assetUpdate.mockClear();

        // 2. Full scan (skipFindings=false) with no permissions or page_count overwrites metadata directly.
        await service.bulkIngest(
          sourceId,
          runnerId,
          [
            {
              hash: 'h-drive-1',
              checksum: 'ck-1',
              name: 'q4.pdf',
              external_url: 'https://drive.google.com/file/d/1',
              links: [],
              asset_type: 'PDF',
              metadata: { item_path: '/q4.pdf', drive_name: 'Finance' },
              findings: [],
            },
          ],
          { finalizeRun: false, skipFindings: false },
        );

        expect(assetUpdate).toHaveBeenCalledWith({
          where: { id: 'drive-file-1' },
          data: {
            metadata: {
              item_path: '/q4.pdf',
              drive_name: 'Finance',
            },
          },
        });
      });

      it('sorts never-scanned assets last (nulls: last) in default and explicit lastScannedAt orderBy', () => {
        const defaultOrder = (service as any).buildSearchAssetsOrderBy({});
        expect(defaultOrder).toEqual([
          { lastScannedAt: { sort: 'desc', nulls: 'last' } },
          { updatedAt: 'desc' },
        ]);

        const explicitDesc = (service as any).buildSearchAssetsOrderBy({
          sortBy: 'last_scanned_at',
          sortOrder: 'desc',
        });
        expect(explicitDesc[0]).toEqual({
          lastScannedAt: { sort: 'desc', nulls: 'last' },
        });

        const explicitAsc = (service as any).buildSearchAssetsOrderBy({
          sortBy: 'last_scanned_at',
          sortOrder: 'asc',
        });
        expect(explicitAsc[0]).toEqual({
          lastScannedAt: { sort: 'asc', nulls: 'last' },
        });
      });
    });
  });
});

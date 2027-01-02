import { FindingContentService } from './finding-content/finding-content.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { renderReasons } from './embedding/reason-labels';
import { CreateFindingDto } from './dto/create-finding.dto';
import { UpdateFindingDto } from './dto/update-finding.dto';
import {
  BULK_UPDATE_MAX_IDS,
  BulkUpdateFindingsDto,
  BulkUpdateFindingsResponseDto,
} from './dto/bulk-update-findings.dto';
import {
  assertKnownFindingFilterKeys,
  findingFiltersNarrow,
} from './utils/finding-filter-keys';
import {
  QueryFindingsAssetsDto,
  AssetFindingsSort,
} from './dto/query-findings-assets.dto';
import {
  DetectorType,
  FindingBulkOperationKind,
  FindingStatus,
  Prisma,
  Severity,
  type FindingBulkOperation,
} from '@prisma/client';
import {
  TermMatcher,
  assertKnownTermKeys,
  ensureTermSnapshot,
  resolveTermKeys,
} from './semantic/term-snapshot';
import {
  findingPredicateSql,
  findingSelectorWhere,
} from './semantic/bindings/binding-compiler';
import {
  HistoryEventType,
  type FindingHistoryEntry,
} from './types/finding-history.types';
import {
  historyEntryForStorage,
  historyForStorage,
  renderHistory,
} from './types/finding-history';
import { generateDetectionIdentity } from './utils/detection-identity';
import { QueryFindingsDiscoveryDto } from './dto/query-findings-discovery.dto';
import {
  FindingsRankingSort,
  SearchFindingsRequestDto,
  SemanticSearchMode,
} from './dto/search-findings-request.dto';
import { SearchFindingsChartsRequestDto } from './dto/search-findings-charts-request.dto';
import { SearchFindingsChartsResponseDto } from './dto/search-findings-charts-response.dto';
import {
  embeddingContentHash,
  normalizeEmbeddingText,
} from './embedding/embedding-text';
import { EmbeddingService } from './embedding/embedding.service';
import { QueryEmbeddingService } from './embedding/query-embedding.service';
import { EmbeddingQueueService } from './embedding/embedding-queue.service';
import { CorrelationJobScheduler } from './correlation/correlation-job-scheduler.service';
import {
  FindingStatsService,
  type RollupFilter,
} from './stats/finding-stats.service';
import { FindingStatsScheduler } from './stats/finding-stats-scheduler.service';
import { FINDING_TOTAL_CAP } from './stats/finding-stats.constants';
import {
  BULK_OPERATION_PAGE_PAUSE_MS,
  BULK_OPERATION_PAGE_SIZE,
  BULK_OPERATION_TX_TIMEOUT_MS,
  BULK_OPERATION_WRITE_BATCH_SIZE,
  BULK_UPDATE_SYNC_LIMIT,
} from './findings-bulk/finding-bulk-operation.constants';
import { FindingBulkOperationService } from './findings-bulk/finding-bulk-operation.service';
// A value import: an @Optional() injection resolves from emitted metadata.
import { CaseCleanupService } from './cases/case-cleanup.service';
import { TagFindingsService } from './tags/tag-findings.service';
import { withSourcesShown } from './workflows/stored-results';

/**
 * Findings a filter-mode bulk update processes per page.
 *
 * This bounds what is held: the history append happens in SQL from a list of
 * ids, but the custom-detector feedback on the same walk needs `matchedContent`
 * for each row, and reading that unbounded over a select-all is the shape
 * behind two previous heap OOMs here.
 */
const BULK_STATUS_PAGE_SIZE = 5000;

/** Assets one `assetSeverityCounts` call will answer for — a graph page, not an export. */
const ASSET_SEVERITY_COUNT_CAP = 500;

/** Methods by which a finding is evidence of a term (SL3 R7.5). */
const FINDING_MEANING_METHODS = ['BINDING', 'MANUAL', 'MENTION'] as const;
type FindingMeaningMethod = (typeof FINDING_MEANING_METHODS)[number];
/** Findings a term filter may resolve through value-level bindings. */
const TERM_VALUE_MATCH_CAP = 20_000;

interface FindingTermFilter {
  keys: string[];
  includeNarrower: boolean;
  methods: FindingMeaningMethod[];
  sourceIds: string[];
  assetIds: string[];
}

@Injectable()
export class FindingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddings: EmbeddingService,
    private readonly queryEmbeddings: QueryEmbeddingService,
    @Optional() private readonly embeddingQueue?: EmbeddingQueueService,
    @Optional() private readonly correlationJobs?: CorrelationJobScheduler,
    @Optional() private readonly stats?: FindingStatsService,
    @Optional() private readonly statsJobs?: FindingStatsScheduler,
    @Optional() private readonly bulkOperations?: FindingBulkOperationService,
    @Optional() private readonly caseCleanup?: CaseCleanupService,
    @Optional() private readonly findingContent?: FindingContentService,
    @Optional() private readonly tagFindings?: TagFindingsService,
  ) {}

  /**
   * What follows a status change a person made, right away rather than on the
   * next scan: a tag whose finding was ruled out is removed, and cases whose
   * clean-up rules take out resolved findings react. Never fails the update
   * that caused it. `null`: too many findings to name — check all.
   */
  private async followStatusChange(findingIds: string[] | null): Promise<void> {
    try {
      await this.tagFindings?.afterStatusChange(findingIds);
    } catch (error) {
      new Logger(FindingsService.name).warn(
        `Keeping tags and findings together failed: ${String(error)}`,
      );
    }
    if (!this.caseCleanup) return;
    try {
      await this.caseCleanup.afterStatusChange(findingIds);
    } catch (error) {
      new Logger(FindingsService.name).warn(
        `Case clean-up after a status change failed: ${String(error)}`,
      );
    }
  }

  private readonly searchFindingSelect = {
    id: true,
    assetId: true,
    sourceId: true,
    runnerId: true,
    detectorType: true,
    customDetectorId: true,
    customDetectorKey: true,
    customDetectorName: true,
    findingType: true,
    category: true,
    severity: true,
    confidence: true,
    matchedContent: true,
    redactedContent: true,
    contextBefore: true,
    contextAfter: true,
    detectionIdentity: true,
    location: true,
    metadata: true,
    status: true,
    resolvedAt: true,
    resolutionReason: true,
    comment: true,
    detectedAt: true,
    firstDetectedAt: true,
    lastDetectedAt: true,
    createdAt: true,
    updatedAt: true,
    asset: {
      select: {
        id: true,
        name: true,
        hash: true,
        externalUrl: true,
        links: true,
        assetType: true,
        sourceType: true,
      },
    },
    source: {
      select: {
        id: true,
        name: true,
        type: true,
      },
    },
    evidenceAnalysis: {
      select: {
        importanceScore: true,
        qualityScore: true,
        semanticOutlier: true,
        similarCount: true,
        duplicateGroupHash: true,
        reasons: true,
        signals: true,
        analyzedAt: true,
      },
    },
  } satisfies Prisma.FindingSelect;

  private normalizeFilterValues(value: unknown): string[] {
    if (Array.isArray(value)) {
      return value.filter(
        (entry): entry is string =>
          typeof entry === 'string' && entry.length > 0,
      );
    }
    if (typeof value === 'string' && value.length > 0) {
      return [value];
    }
    return [];
  }

  /**
   * Builds the non-search portion of the findings `where` clause. This is
   * cheap (no DB round-trips) and can be safely computed once and reused by
   * both the plain and search-augmented variants of the query.
   */
  private buildBaseFindingsWhere(
    filters?: SearchFindingsRequestDto['filters'],
  ): {
    where: Prisma.FindingWhereInput;
    search: string;
    terms: FindingTermFilter | null;
  } {
    // Every findings query funnels through here, so this one check covers
    // search, charts, detector options and bulk update alike. A key this
    // builder does not read would otherwise drop out and widen the match.
    assertKnownFindingFilterKeys(filters);
    const where: Prisma.FindingWhereInput = {};
    const includeResolved = filters?.includeResolved ?? false;

    // normalizeFilterValues handles both string[] and plain string inputs
    // (the MCP server passes raw JSON without class-transformer coercions)
    const detectorTypes = this.normalizeFilterValues(filters?.detectorType).map(
      (v) => v.toUpperCase(),
    ) as DetectorType[];
    if (detectorTypes.length) {
      where.detectorType = { in: detectorTypes };
    }
    const customDetectorKeys = this.normalizeFilterValues(
      filters?.customDetectorKey,
    );
    if (customDetectorKeys.length) {
      where.customDetectorKey = { in: customDetectorKeys };
    }
    const sourceIds = this.normalizeFilterValues(filters?.sourceId);
    if (sourceIds.length) {
      where.sourceId = { in: sourceIds };
    }
    const assetIds = this.normalizeFilterValues(filters?.assetId);
    if (assetIds.length) {
      where.assetId = { in: assetIds };
    }
    const runnerIds = this.normalizeFilterValues(filters?.runnerId);
    if (runnerIds.length) {
      where.runnerId = { in: runnerIds };
    }
    const findingTypes = this.normalizeFilterValues(filters?.findingType);
    if (findingTypes.length) {
      where.findingType = { in: findingTypes };
    }
    const categories = this.normalizeFilterValues(filters?.category);
    if (categories.length) {
      where.category = { in: categories };
    }
    const severities = this.normalizeFilterValues(filters?.severity).map((v) =>
      v.toUpperCase(),
    ) as Severity[];
    if (severities.length) {
      where.severity = { in: severities };
    }
    const statuses = this.normalizeFilterValues(filters?.status).map((v) =>
      v.toUpperCase(),
    ) as FindingStatus[];
    if (statuses.length) {
      where.status = { in: statuses };
    }
    const detectionIdentities = this.normalizeFilterValues(
      filters?.detectionIdentity,
    );
    if (detectionIdentities.length) {
      where.detectionIdentity = { in: detectionIdentities };
    }
    if (filters?.firstDetectedAfter) {
      where.firstDetectedAt = { gte: filters.firstDetectedAfter };
    }
    if (filters?.lastDetectedBefore) {
      where.lastDetectedAt = { lte: filters.lastDetectedBefore };
    }
    const excludeIds = this.normalizeFilterValues(filters?.excludeIds);
    if (excludeIds.length) {
      where.id = { notIn: excludeIds };
    }

    if (!includeResolved && !where.status) {
      where.status = { not: FindingStatus.RESOLVED };
    }

    const search = filters?.search?.trim() ?? '';
    return { where, search, terms: this.termFilterOf(filters) };
  }

  /**
   * The meaning filter (SL3 R7.5), resolved later by {@link applyTermClause}
   * because it needs the term snapshot. `includeNarrower` and `meaningMethod`
   * only modify `term`.
   */
  private termFilterOf(
    filters?: SearchFindingsRequestDto['filters'],
  ): FindingTermFilter | null {
    const keys = this.normalizeFilterValues(filters?.term);
    const methods = this.normalizeFilterValues(filters?.meaningMethod).map(
      (value) => value.toUpperCase(),
    );
    const invalid = methods.filter(
      (method) => !FINDING_MEANING_METHODS.includes(method as never),
    );
    if (invalid.length) {
      throw new BadRequestException(
        `meaningMethod for findings is one of ${FINDING_MEANING_METHODS.join(', ')}; got ${invalid.join(', ')}`,
      );
    }
    const includeNarrower = Boolean(filters?.includeNarrower);
    if (!keys.length && !methods.length && !includeNarrower) return null;
    return {
      keys,
      includeNarrower,
      methods: methods as FindingMeaningMethod[],
      sourceIds: this.normalizeFilterValues(filters?.sourceId),
      assetIds: this.normalizeFilterValues(filters?.assetId),
    };
  }

  /**
   * "Evidence of the term": an APPROVED binding of the finding's output (the
   * compiler's halves) or a MANUAL reference to it. OUTPUT bindings and manual
   * links translate to Prisma exactly; value and lookup bindings are resolved
   * to ids in SQL, bounded, and fail closed past the bound rather than
   * truncating the match.
   */
  private async applyTermClause(
    where: Prisma.FindingWhereInput,
    terms: FindingTermFilter | null,
  ): Promise<Prisma.FindingWhereInput> {
    if (!terms || terms.keys.length === 0) return where;
    const snapshot = await ensureTermSnapshot(this.prisma);
    const { termIds, unknown } = resolveTermKeys(
      snapshot,
      terms.keys,
      terms.includeNarrower,
    );
    assertKnownTermKeys(unknown);
    const matcher = new TermMatcher(snapshot, termIds);
    const methods = terms.methods.length
      ? new Set(terms.methods)
      : new Set<FindingMeaningMethod>(FINDING_MEANING_METHODS);
    const or: Prisma.FindingWhereInput[] = [];
    if (methods.has('BINDING')) {
      for (const binding of matcher.outputBindings) {
        const selector = findingSelectorWhere(binding);
        if (selector) or.push(selector);
      }
      const valueBindings = matcher.valueBindings;
      if (valueBindings.length) {
        const predicates = valueBindings
          .map((binding) =>
            findingPredicateSql(binding, termIds, { anyStatus: true }),
          )
          .filter((sql): sql is Prisma.Sql => sql !== null);
        if (predicates.length) {
          const scope: Prisma.Sql[] = [];
          if (terms.sourceIds.length) {
            scope.push(
              Prisma.sql`f.source_id = ANY(${terms.sourceIds}::text[])`,
            );
          }
          if (terms.assetIds.length) {
            scope.push(Prisma.sql`f.asset_id = ANY(${terms.assetIds}::text[])`);
          }
          const rows = await this.prisma.$queryRaw<{ id: string }[]>`
            SELECT f.id FROM findings f
             WHERE (${Prisma.join(predicates, ' OR ')})
               ${scope.length ? Prisma.sql`AND ${Prisma.join(scope, ' AND ')}` : Prisma.empty}
             LIMIT ${TERM_VALUE_MATCH_CAP + 1}`;
          if (rows.length > TERM_VALUE_MATCH_CAP) {
            throw new BadRequestException(
              `The term filter matches more than ${TERM_VALUE_MATCH_CAP} findings through ` +
                'value-level bindings. Narrow it with sourceId or assetId.',
            );
          }
          if (rows.length) or.push({ id: { in: rows.map((row) => row.id) } });
        }
      }
    }
    if (methods.has('MANUAL') && matcher.manualFindingIds.length) {
      or.push({ id: { in: matcher.manualFindingIds } });
    }
    // An entity's mentions (G5): the value index's representative findings.
    const mention = methods.has('MENTION') ? matcher.mentionWhere() : null;
    if (mention) or.push(mention);
    const clause: Prisma.FindingWhereInput =
      or.length > 0 ? { OR: or } : { id: { in: [] } };
    const existing = where.AND
      ? Array.isArray(where.AND)
        ? where.AND
        : [where.AND]
      : [];
    return { ...where, AND: [...existing, clause] };
  }

  /**
   * Extends a base `where` clause (from buildBaseFindingsWhere) with the
   * text/FTS search OR-clause. Runs the raw full-text-search sub-query
   * (at most once per call) only when `search` is non-empty.
   */
  private async applySearchClause(
    where: Prisma.FindingWhereInput,
    search: string,
  ): Promise<Prisma.FindingWhereInput> {
    if (!search) {
      return where;
    }

    const upperSearch = search.toUpperCase();
    const textOr: Prisma.FindingWhereInput[] = [
      { id: { contains: search, mode: 'insensitive' } },
      { assetId: { contains: search, mode: 'insensitive' } },
      { sourceId: { contains: search, mode: 'insensitive' } },
      { runnerId: { contains: search, mode: 'insensitive' } },
      { findingType: { contains: search, mode: 'insensitive' } },
      { customDetectorKey: { contains: search, mode: 'insensitive' } },
      { customDetectorName: { contains: search, mode: 'insensitive' } },
      { category: { contains: search, mode: 'insensitive' } },
      { detectionIdentity: { contains: search, mode: 'insensitive' } },
      {
        asset: {
          is: {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { externalUrl: { contains: search, mode: 'insensitive' } },
              { hash: { contains: search, mode: 'insensitive' } },
            ],
          },
        },
      },
      {
        source: {
          is: {
            name: { contains: search, mode: 'insensitive' },
          },
        },
      },
    ];

    if (
      Object.values(DetectorType).includes(upperSearch as DetectorType) &&
      !where.detectorType
    ) {
      textOr.push({ detectorType: upperSearch as DetectorType });
    }
    if (
      Object.values(Severity).includes(upperSearch as Severity) &&
      !where.severity
    ) {
      textOr.push({ severity: upperSearch as Severity });
    }
    if (
      Object.values(FindingStatus).includes(upperSearch as FindingStatus) &&
      !where.status
    ) {
      textOr.push({ status: upperSearch as FindingStatus });
    }

    // Full-text search on matched_content using standard PostgreSQL GIN index.
    // Matches whole words only (no substring/partial matches). Only for
    // someone who reads every value: for anyone else which findings match is
    // an oracle on hidden values (DQ §5.8a).
    const searchContent =
      (await this.findingContent?.maySearchContent()) ?? true;
    if (searchContent)
      try {
        const ftsRows = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM findings
        WHERE to_tsvector('simple', matched_content) @@ plainto_tsquery('simple', ${search})
        ORDER BY id
        LIMIT 1000
      `;
        if (ftsRows.length > 0) {
          textOr.push({ id: { in: ftsRows.map((r) => r.id) } });
        }
      } catch {
        // plainto_tsquery may reject certain inputs; skip FTS and rely on other OR conditions.
      }

    const existing = where.AND
      ? Array.isArray(where.AND)
        ? where.AND
        : [where.AND]
      : [];
    return {
      ...where,
      AND: [...existing, { OR: textOr }],
    };
  }

  private async buildSearchFindingsWhere(
    filters?: SearchFindingsRequestDto['filters'],
  ): Promise<Prisma.FindingWhereInput> {
    const { where, search, terms } = this.buildBaseFindingsWhere(filters);
    return this.applyTermClause(
      await this.applySearchClause(where, search),
      terms,
    );
  }

  private shouldRecordFeedbackStatus(status: FindingStatus): boolean {
    return (
      status === FindingStatus.FALSE_POSITIVE ||
      status === FindingStatus.IGNORED ||
      status === FindingStatus.RESOLVED
    );
  }

  private extractFeedbackLabel(findingType?: string | null): string | null {
    if (!findingType || typeof findingType !== 'string') {
      return null;
    }

    const normalized = findingType.trim();
    if (!normalized.toLowerCase().startsWith('class:')) {
      return null;
    }

    const label = normalized.slice('class:'.length).trim();
    return label.length > 0 ? label : null;
  }

  private async recordCustomDetectorFeedback(
    findings: Array<{
      id: string;
      sourceId: string;
      detectorType: DetectorType;
      customDetectorId: string | null;
      customDetectorKey: string | null;
      customDetectorName: string | null;
      findingType: string;
      matchedContent: string;
    }>,
    status: FindingStatus,
    client: Pick<Prisma.TransactionClient, 'customDetectorFeedback'> = this
      .prisma,
  ): Promise<void> {
    if (!this.shouldRecordFeedbackStatus(status)) {
      return;
    }

    const rows = findings
      .filter(
        (finding) =>
          finding.detectorType === DetectorType.CUSTOM &&
          typeof finding.customDetectorKey === 'string' &&
          finding.customDetectorKey.length > 0 &&
          finding.matchedContent.trim().length > 0,
      )
      .map((finding) => ({
        customDetectorId: finding.customDetectorId ?? null,
        sourceId: finding.sourceId,
        customDetectorKey: finding.customDetectorKey as string,
        customDetectorName: finding.customDetectorName ?? null,
        findingId: finding.id,
        findingType: finding.findingType,
        label: this.extractFeedbackLabel(finding.findingType),
        matchedContent: finding.matchedContent,
        status,
      }));

    if (rows.length === 0) {
      return;
    }

    await client.customDetectorFeedback.createMany({ data: rows });
  }

  private startOfDay(date: Date) {
    const copy = new Date(date);
    copy.setHours(0, 0, 0, 0);
    return copy;
  }

  private formatDateKey(date: Date) {
    const year = date.getFullYear();
    const month = `${date.getMonth() + 1}`.padStart(2, '0');
    const day = `${date.getDate()}`.padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private startOfWeek(date: Date) {
    const copy = this.startOfDay(date);
    const day = copy.getDay();
    const diff = (day + 6) % 7; // Monday as start of week
    copy.setDate(copy.getDate() - diff);
    return copy;
  }

  private startOfMonth(date: Date) {
    const copy = this.startOfDay(date);
    copy.setDate(1);
    return copy;
  }

  async create(createDto: CreateFindingDto) {
    const { location, metadata: rawMeta, ...rest } = createDto;
    const metadata =
      rawMeta && typeof rawMeta === 'object'
        ? Object.fromEntries(
            Object.entries(rawMeta).filter(([k]) => k !== 'embedding'),
          )
        : (rawMeta ?? undefined);
    let customDetectorId = createDto.customDetectorId;
    let customDetectorName = createDto.customDetectorName;
    if (
      createDto.detectorType === DetectorType.CUSTOM &&
      !customDetectorId &&
      createDto.customDetectorKey
    ) {
      const customDetector = await this.prisma.customDetector.findUnique({
        where: { key: createDto.customDetectorKey },
        select: { id: true, name: true },
      });
      if (customDetector) {
        customDetectorId = customDetector.id;
        if (!customDetectorName) {
          customDetectorName = customDetector.name;
        }
      }
    }

    // Generate detection identity
    const detectionIdentity = generateDetectionIdentity({
      assetId: createDto.assetId,
      detectorType: createDto.detectorType,
      findingType: createDto.findingType,
      matchedContent: createDto.matchedContent,
      customDetectorKey: createDto.customDetectorKey,
    });

    const now = new Date();

    const text = normalizeEmbeddingText(
      createDto.contextBefore,
      createDto.matchedContent,
      createDto.contextAfter,
    );
    const contentHash = embeddingContentHash(text);
    const finding = await this.prisma.finding.create({
      data: {
        ...rest,
        customDetectorId,
        customDetectorName,
        detectionIdentity,
        embedContentHash: contentHash,
        location: location ? (location as any) : undefined,
        metadata: metadata ? (metadata as any) : undefined,
        firstDetectedAt: now,
        lastDetectedAt: now,
        history: historyForStorage([
          {
            timestamp: now,
            runnerId: createDto.runnerId || 'manual',
            eventType: HistoryEventType.DETECTED,
            status: FindingStatus.OPEN,
            severity: createDto.severity,
            confidence: createDto.confidence,
          },
        ]) as any,
      },
    });
    this.embeddingQueue?.enqueue([{ hash: contentHash, text }]);
    await this.correlationJobs?.scheduleAssets(
      [finding.assetId],
      'finding created',
    );
    return finding;
  }

  async searchFindings(params: SearchFindingsRequestDto) {
    const filters =
      (await withSourcesShown(this.prisma, params?.filters)) ?? {};
    const page = params?.page ?? {};

    const rawSkip =
      typeof page.skip === 'number' ? page.skip : Number(page.skip ?? 0);
    const rawLimit =
      typeof page.limit === 'number' ? page.limit : Number(page.limit ?? 50);
    const skip = Number.isFinite(rawSkip) ? Math.max(0, rawSkip) : 0;
    const limit = Number.isFinite(rawLimit) ? Math.max(1, rawLimit) : 50;
    const semantic = params?.semantic;
    const semanticEnabled =
      Boolean(semantic?.query?.trim()) &&
      semantic?.mode !== SemanticSearchMode.OFF;
    const {
      where: plainWhere,
      search: baseSearch,
      terms,
    } = this.buildBaseFindingsWhere(
      semanticEnabled ? { ...filters, search: undefined } : filters,
    );
    // The term clause is resolved once and carried by both arms below.
    const baseWhere = await this.applyTermClause(plainWhere, terms);
    const where = await this.applySearchClause(baseWhere, baseSearch);

    if (semanticEnabled) {
      const query = semantic?.query.trim() as string;
      const vector =
        semantic?.mode === SemanticSearchMode.VECTOR
          ? await this.queryEmbeddings.embed(query)
          : await this.queryEmbeddings.embedIfAvailable(query);
      const sourceIds = this.normalizeFilterValues(filters.sourceId);
      const statuses = this.normalizeFilterValues(filters.status).map((value) =>
        value.toUpperCase(),
      ) as FindingStatus[];
      const semanticRows = vector
        ? await this.embeddings.semanticFindingIds(
            vector,
            200,
            sourceIds,
            statuses,
            filters.includeResolved ?? false,
          )
        : [];
      // Reuse the base where (built once above) and only add the lexical
      // search clause; avoids rebuilding all filters for the second arm.
      const lexicalWhere = await this.applySearchClause(baseWhere, query);
      const lexical =
        semantic?.mode === SemanticSearchMode.VECTOR
          ? []
          : await this.prisma.finding.findMany({
              where: lexicalWhere,
              select: { id: true },
              take: 200,
              orderBy: [{ lastDetectedAt: 'desc' }, { createdAt: 'desc' }],
            });
      const rrf = new Map<string, { score: number; semantic?: number }>();
      semanticRows.forEach((row, index) => {
        rrf.set(row.id, {
          score: 1 / (60 + index + 1),
          semantic: Number(row.score),
        });
      });
      lexical.forEach((row, index) => {
        const current = rrf.get(row.id) ?? { score: 0 };
        current.score += 1 / (60 + index + 1);
        rrf.set(row.id, current);
      });
      const ranked = [...rrf.entries()].sort(
        (left, right) => right[1].score - left[1].score,
      );
      const candidateIds = ranked.map(([id]) => id);
      const permitted = await this.prisma.finding.findMany({
        where: { AND: [where, { id: { in: candidateIds } }] },
        select: { id: true },
      });
      const permittedSet = new Set(permitted.map((item) => item.id));
      const filteredRanked = ranked.filter(([id]) => permittedSet.has(id));
      const pageRanked = filteredRanked.slice(skip, skip + limit);
      const findings = await this.prisma.finding.findMany({
        where: { id: { in: pageRanked.map(([id]) => id) } },
        select: this.searchFindingSelect,
      });
      const findingById = new Map(
        findings.map((finding) => [finding.id, finding]),
      );
      return {
        findings: pageRanked.flatMap(([id, rank]) => {
          const finding = findingById.get(id);
          return finding
            ? [
                this.normalizeSearchFinding(finding, {
                  reciprocalRank: rank.score,
                  semanticSimilarity: rank.semantic,
                }),
              ]
            : [];
        }),
        total: filteredRanked.length,
        skip,
        limit,
        ranking: {
          mode: vector
            ? (semantic?.mode ?? SemanticSearchMode.HYBRID)
            : 'lexical-fallback',
          query,
          explained: true,
        },
      };
    }

    // Plain Promise.all — a list page and its total need no shared snapshot,
    // and wrapping them in a transaction only added a pool acquire that timed
    // out (P2028) under concurrent overview traffic.
    const [findings, total] = await Promise.all([
      this.prisma.finding.findMany({
        where,
        select: this.searchFindingSelect,
        skip,
        take: limit,
        orderBy:
          params?.ranking?.sort === FindingsRankingSort.NEWEST
            ? [
                { lastDetectedAt: 'desc' },
                { detectedAt: 'desc' },
                { createdAt: 'desc' },
              ]
            : params?.ranking?.sort === FindingsRankingSort.SEVERITY
              ? [{ severity: 'asc' }, { lastDetectedAt: 'desc' }]
              : [
                  // Denormalized column (synced by DB trigger) so this uses the
                  // findings_importance_score_last_detected_at_idx single-table
                  // index scan instead of a full join+sort across the whole
                  // findings/finding_evidence_analyses tables.
                  { importanceScore: 'desc' },
                  { lastDetectedAt: 'desc' },
                ],
      }),
      this.countSearchTotal(where, params?.filters as Record<string, unknown>),
    ]);

    return {
      findings: findings.map((finding) => this.normalizeSearchFinding(finding)),
      total: total.value,
      // True when `total` is a floor rather than the exact number of matches,
      // so the client can render "10,000+" instead of implying a last page.
      totalIsLowerBound: total.isLowerBound,
      skip,
      limit,
      ranking: {
        mode: params?.ranking?.sort ?? FindingsRankingSort.IMPORTANCE,
        explained: true,
      },
    };
  }

  /**
   * Pagination total for a findings search.
   *
   * The exact `count(*)` was the whole cost of an unfiltered findings page —
   * 2.0 s of the 2.7 s response on a 5.17M-row workspace, while the 25 rows
   * themselves came back from an index in milliseconds. Three tiers:
   *
   *  1. The rollup answers it exactly and instantly when the filter only
   *     touches columns in its grain (including the common unfiltered case).
   *  2. Otherwise count, but stop at {@link FINDING_TOTAL_CAP}: nobody
   *     paginates to row 900,000, and a bounded count short-circuits as soon as
   *     it has enough rows instead of scanning millions.
   *  3. Under the cap the bounded count *is* the exact answer, so precision is
   *     only ever lost where it stopped being useful.
   */
  private async countSearchTotal(
    where: Prisma.FindingWhereInput,
    filters: Record<string, unknown> | undefined,
  ): Promise<{ value: number; isLowerBound: boolean }> {
    if (this.stats?.canServe(filters)) {
      // Mirror buildBaseFindingsWhere: an explicit status list wins, otherwise
      // everything except RESOLVED unless resolved findings were requested.
      const statuses = this.normalizeFilterValues(filters?.status).map(
        (value) => value.toUpperCase(),
      );
      const total = await this.stats.totalFor({
        sourceId: this.normalizeFilterValues(filters?.sourceId),
        detectorType: this.normalizeFilterValues(filters?.detectorType).map(
          (value) => value.toUpperCase(),
        ),
        severity: this.normalizeFilterValues(filters?.severity).map((value) =>
          value.toUpperCase(),
        ),
        status: statuses,
        excludeStatuses:
          statuses.length === 0 && !filters?.includeResolved
            ? [FindingStatus.RESOLVED]
            : [],
      });
      if (total !== null) return { value: total, isLowerBound: false };
    }
    const capped = await this.prisma.finding.findMany({
      where,
      select: { id: true },
      take: FINDING_TOTAL_CAP + 1,
    });
    return {
      value: Math.min(capped.length, FINDING_TOTAL_CAP),
      isLowerBound: capped.length > FINDING_TOTAL_CAP,
    };
  }

  private normalizeSearchFinding(
    finding: any,
    queryRanking?: { reciprocalRank: number; semanticSimilarity?: number },
  ) {
    return {
      ...finding,
      confidence: Number(finding.confidence),
      asset: finding.asset
        ? { ...finding.asset, type: finding.asset.assetType }
        : finding.asset,
      // Rendered here too, not only under `ranking`. The spread above carries
      // the analysis row through verbatim, and reasons are stored as codes —
      // so without this a client reading `evidenceAnalysis.reasons` would get
      // `[{ c: 'unique_evidence' }]` instead of a sentence.
      evidenceAnalysis: finding.evidenceAnalysis
        ? {
            ...finding.evidenceAnalysis,
            reasons: renderReasons(finding.evidenceAnalysis.reasons),
          }
        : finding.evidenceAnalysis,
      ranking: {
        importance: finding.evidenceAnalysis?.importanceScore ?? null,
        quality: finding.evidenceAnalysis?.qualityScore ?? null,
        similarCount: finding.evidenceAnalysis?.similarCount ?? 0,
        duplicateGroupHash:
          finding.evidenceAnalysis?.duplicateGroupHash ?? null,
        reasons: renderReasons(finding.evidenceAnalysis?.reasons),
        coverage: finding.evidenceAnalysis ? 'analyzed' : 'pending',
        ...queryRanking,
      },
    };
  }

  async searchCustomDetectorOptions(params: SearchFindingsRequestDto) {
    const filters =
      (await withSourcesShown(this.prisma, params?.filters)) ?? {};
    const where = await this.buildSearchFindingsWhere({
      ...filters,
      customDetectorKey: undefined,
      detectorType: [DetectorType.CUSTOM],
    });

    const grouped = await this.prisma.finding.groupBy({
      by: ['customDetectorKey', 'customDetectorName'],
      where: {
        ...where,
        detectorType: DetectorType.CUSTOM,
        customDetectorKey: { not: null },
      },
      _count: { _all: true },
    });

    return grouped
      .filter(
        (entry): entry is typeof entry & { customDetectorKey: string } =>
          typeof entry.customDetectorKey === 'string' &&
          entry.customDetectorKey.length > 0,
      )
      .map((entry) => ({
        key: entry.customDetectorKey,
        name: entry.customDetectorName ?? entry.customDetectorKey,
        count: entry._count._all,
      }))
      .sort((left, right) => right.count - left.count);
  }

  async listAssetSummaries(query: QueryFindingsAssetsDto) {
    const where: any = {};

    if (query.detectorType) where.detectorType = query.detectorType;
    if (query.sourceId) where.sourceId = query.sourceId;
    if (query.assetId) where.assetId = query.assetId;
    if (query.runnerId) where.runnerId = query.runnerId;
    if (query.findingType) where.findingType = query.findingType;
    if (query.severity) where.severity = query.severity;
    if (query.status) where.status = query.status;

    if (!query.includeResolved && !query.status) {
      where.status = { not: FindingStatus.RESOLVED };
    }

    if (query.detectionIdentity) {
      where.detectionIdentity = query.detectionIdentity;
    }

    if (query.firstDetectedAfter) {
      where.firstDetectedAt = { gte: query.firstDetectedAfter };
    }

    if (query.lastDetectedBefore) {
      where.lastDetectedAt = { lte: query.lastDetectedBefore };
    }

    const findings = await this.prisma.finding.findMany({
      where,
      // Named columns rather than `include`, which takes every scalar. This
      // aggregates severity, status and detector counts per asset and reads
      // nothing else — but it was pulling `history` (368 bytes a row, uncapped),
      // `matchedContent` and both context windows for every finding on the
      // page, none of which it looks at.
      select: {
        assetId: true,
        detectedAt: true,
        lastDetectedAt: true,
        severity: true,
        status: true,
        detectorType: true,
        findingType: true,
        asset: {
          select: {
            id: true,
            name: true,
            hash: true,
            externalUrl: true,
            links: true,
            assetType: true,
            sourceType: true,
          },
        },
        source: {
          select: {
            id: true,
            name: true,
            type: true,
          },
        },
      },
      orderBy: { lastDetectedAt: 'desc' },
    });

    const severityRank: Record<string, number> = {
      CRITICAL: 5,
      HIGH: 4,
      MEDIUM: 3,
      LOW: 2,
      INFO: 1,
    };

    const summaryMap = new Map<
      string,
      {
        assetId: string;
        asset?: any;
        source?: any;
        totalFindings: number;
        lastDetectedAt: Date;
        highestSeverity: string;
        detectorCounts: Map<string, number>;
        severityCounts: Map<string, number>;
        statusCounts: Map<string, number>;
        findingTypeCounts: Map<string, number>;
      }
    >();

    findings.forEach((finding) => {
      const assetId = finding.assetId;
      const detectedAt =
        finding.lastDetectedAt || finding.detectedAt || new Date();
      const severity = finding.severity || 'INFO';
      const detectorType = finding.detectorType || 'UNKNOWN';
      const status = finding.status || 'OPEN';
      const findingType = finding.findingType || 'Unknown';

      if (!summaryMap.has(assetId)) {
        summaryMap.set(assetId, {
          assetId,
          asset: finding.asset,
          source: finding.source,
          totalFindings: 0,
          lastDetectedAt: detectedAt,
          highestSeverity: severity,
          detectorCounts: new Map(),
          severityCounts: new Map(),
          statusCounts: new Map(),
          findingTypeCounts: new Map(),
        });
      }

      const summary = summaryMap.get(assetId);
      if (!summary) return;

      summary.totalFindings += 1;
      summary.detectorCounts.set(
        detectorType,
        (summary.detectorCounts.get(detectorType) || 0) + 1,
      );
      summary.severityCounts.set(
        severity,
        (summary.severityCounts.get(severity) || 0) + 1,
      );
      summary.statusCounts.set(
        status,
        (summary.statusCounts.get(status) || 0) + 1,
      );
      summary.findingTypeCounts.set(
        findingType,
        (summary.findingTypeCounts.get(findingType) || 0) + 1,
      );

      if (detectedAt > summary.lastDetectedAt) {
        summary.lastDetectedAt = detectedAt;
      }

      if (
        (severityRank[severity] || 0) >
        (severityRank[summary.highestSeverity] || 0)
      ) {
        summary.highestSeverity = severity;
      }
    });

    const summaries = Array.from(summaryMap.values());

    switch (query.sort) {
      case AssetFindingsSort.Latest:
        summaries.sort(
          (a, b) => b.lastDetectedAt.getTime() - a.lastDetectedAt.getTime(),
        );
        break;
      case AssetFindingsSort.HighestSeverity:
        summaries.sort((a, b) => {
          const severityDelta =
            (severityRank[b.highestSeverity] || 0) -
            (severityRank[a.highestSeverity] || 0);
          if (severityDelta !== 0) return severityDelta;

          const criticalDelta =
            (b.severityCounts.get('CRITICAL') || 0) -
            (a.severityCounts.get('CRITICAL') || 0);
          if (criticalDelta !== 0) return criticalDelta;

          const findingsDelta = b.totalFindings - a.totalFindings;
          if (findingsDelta !== 0) return findingsDelta;

          return b.lastDetectedAt.getTime() - a.lastDetectedAt.getTime();
        });
        break;
      default:
        summaries.sort((a, b) => {
          const criticalDelta =
            (b.severityCounts.get('CRITICAL') || 0) -
            (a.severityCounts.get('CRITICAL') || 0);
          if (criticalDelta !== 0) return criticalDelta;

          const findingsDelta = b.totalFindings - a.totalFindings;
          if (findingsDelta !== 0) return findingsDelta;

          const severityDelta =
            (severityRank[b.highestSeverity] || 0) -
            (severityRank[a.highestSeverity] || 0);
          if (severityDelta !== 0) return severityDelta;

          return b.lastDetectedAt.getTime() - a.lastDetectedAt.getTime();
        });
    }

    const totalAssets = summaries.length;
    const totalFindings = summaries.reduce(
      (sum, item) => sum + item.totalFindings,
      0,
    );

    const skip = query.skip ? Number(query.skip) : 0;
    const limit = query.limit ? Number(query.limit) : 50;

    const items = summaries.slice(skip, skip + limit).map((summary) => ({
      assetId: summary.assetId,
      asset: summary.asset,
      source: summary.source,
      totalFindings: summary.totalFindings,
      lastDetectedAt: summary.lastDetectedAt,
      highestSeverity: summary.highestSeverity,
      detectorCounts: Array.from(summary.detectorCounts.entries())
        .map(([detectorType, count]) => ({ detectorType, count }))
        .sort((a, b) => b.count - a.count),
      severityCounts: Array.from(summary.severityCounts.entries())
        .map(([severity, count]) => ({ severity, count }))
        .sort((a, b) => b.count - a.count),
      statusCounts: Array.from(summary.statusCounts.entries())
        .map(([status, count]) => ({ status, count }))
        .sort((a, b) => b.count - a.count),
      findingTypeCounts: Array.from(summary.findingTypeCounts.entries())
        .map(([findingType, count]) => ({ findingType, count }))
        .sort((a, b) => b.count - a.count),
    }));

    return {
      items,
      totalAssets,
      totalFindings,
      skip,
      limit,
    };
  }

  async findOne(id: string) {
    const finding = await this.prisma.finding.findUnique({
      where: { id },
      include: {
        source: {
          select: {
            id: true,
            name: true,
            type: true,
          },
        },
        asset: {
          select: {
            id: true,
            name: true,
            hash: true,
            externalUrl: true,
            links: true,
            assetType: true,
            sourceType: true,
          },
        },
        evidenceAnalysis: true,
      },
    });
    if (!finding) return finding;
    // History and reasons are both stored compact; the shape a client reads is
    // built here. Two stored shapes coexist and both render — see
    // types/finding-history.ts and embedding/reason-labels.ts.
    return {
      ...finding,
      history: renderHistory(finding.history),
      ...(finding.evidenceAnalysis
        ? {
            evidenceAnalysis: {
              ...finding.evidenceAnalysis,
              reasons: renderReasons(finding.evidenceAnalysis.reasons),
            },
          }
        : {}),
    };
  }

  countDuplicateGroup(duplicateGroupHash: string) {
    return this.prisma.findingEvidenceAnalysis.count({
      where: { duplicateGroupHash },
    });
  }

  async update(id: string, updateDto: UpdateFindingDto, userId?: string) {
    const finding = await this.prisma.finding.findUnique({ where: { id } });
    if (!finding) throw new NotFoundException();

    const data: any = {};
    const currentHistory = Array.isArray(finding.history)
      ? finding.history
      : [];
    const historyEntries: any[] = [];
    const now = new Date();
    const nextStatus = updateDto.status ?? finding.status;
    const nextSeverity = updateDto.severity ?? finding.severity;

    if (updateDto.status) {
      data.status = updateDto.status;
    }

    if (updateDto.severity) {
      data.severity = updateDto.severity;
    }

    // Track manual status changes
    if (updateDto.status && updateDto.status !== finding.status) {
      historyEntries.push({
        timestamp: now,
        runnerId: finding.runnerId || 'manual',
        eventType: HistoryEventType.STATUS_CHANGED,
        status: updateDto.status,
        severity: nextSeverity,
        changedBy: userId || 'system',
        changeReason: updateDto.changeReason || 'Manual status change',
      });

      if (
        updateDto.status === FindingStatus.RESOLVED ||
        updateDto.status === FindingStatus.FALSE_POSITIVE
      ) {
        data.resolvedAt = now;
      } else if (updateDto.status === FindingStatus.OPEN) {
        data.resolvedAt = null;
      }

      if (updateDto.changeReason) {
        data.resolutionReason = updateDto.changeReason;
      }
    }

    if (updateDto.severity && updateDto.severity !== finding.severity) {
      historyEntries.push({
        timestamp: now,
        runnerId: finding.runnerId || 'manual',
        eventType: HistoryEventType.SEVERITY_CHANGED,
        status: nextStatus,
        severity: updateDto.severity,
        changedBy: userId || 'system',
        changeReason: updateDto.changeReason || 'Manual severity change',
      });
    }

    if (historyEntries.length > 0) {
      // Existing entries pass through in whatever shape they were written in;
      // only the new ones are compacted. See types/finding-history.ts.
      data.history = [...currentHistory, ...historyForStorage(historyEntries)];
    }

    const updatedFinding = await this.prisma.finding.update({
      where: { id },
      data,
    });

    if (
      updateDto.status &&
      updateDto.status !== finding.status &&
      this.shouldRecordFeedbackStatus(updateDto.status)
    ) {
      await this.recordCustomDetectorFeedback(
        [
          {
            id: updatedFinding.id,
            sourceId: updatedFinding.sourceId,
            detectorType: updatedFinding.detectorType,
            customDetectorId: updatedFinding.customDetectorId,
            customDetectorKey: updatedFinding.customDetectorKey,
            customDetectorName: updatedFinding.customDetectorName,
            findingType: updatedFinding.findingType,
            matchedContent: updatedFinding.matchedContent,
          },
        ],
        updateDto.status,
      );
    }

    if (updateDto.status && updateDto.status !== finding.status) {
      await this.correlationJobs?.scheduleAssets(
        [finding.assetId],
        'finding status changed',
      );
      // The rollup buckets by detection day, so only this finding's own day
      // moved — no need to rebuild the rest.
      await this.statsJobs?.scheduleForDays(
        [updatedFinding.detectedAt],
        'finding status changed',
      );
      await this.followStatusChange([id]);
    }

    return updatedFinding;
  }

  async bulkUpdate(
    dto: BulkUpdateFindingsDto,
    userId?: string,
  ): Promise<BulkUpdateFindingsResponseDto> {
    const result = await this.applyBulkUpdate(dto, userId);
    // A background operation reports in afterBulkOperation instead.
    if (
      dto.status &&
      !result.dryRun &&
      !result.async &&
      result.updatedCount > 0
    ) {
      await this.followStatusChange(result.ids.length > 0 ? result.ids : null);
    }
    return result;
  }

  private async applyBulkUpdate(
    dto: BulkUpdateFindingsDto,
    userId?: string,
  ): Promise<BulkUpdateFindingsResponseDto> {
    const { filters: requested, status, severity, comment } = dto;
    // No global ValidationPipe runs here, and the MCP tool passes raw JSON, so
    // none of these can be trusted to have their declared types.
    const ids = Array.isArray(dto.ids)
      ? dto.ids.filter((id): id is string => typeof id === 'string')
      : [];
    const confirm = dto.confirm === true || (dto.confirm as unknown) === 'true';
    // Fail to preview, never to execute: any truthy spelling counts as a dry
    // run, so `dryRun: 1` from a loosely-typed caller cannot become a write.
    const dryRunRaw = dto.dryRun as unknown;
    const dryRun =
      dryRunRaw === true ||
      dryRunRaw === 'true' ||
      dryRunRaw === 1 ||
      dryRunRaw === '1';
    const expectedCount = this.parseExpectedCount(dto.expectedCount);
    // ids and filters together select nothing coherent: the id list is an
    // explicit set while the filters are a query. Refuse rather than guess
    // which one the caller meant. No REST, MCP or UI caller sends both.
    if (ids.length > 0 && requested !== undefined) {
      throw new BadRequestException('Use either ids or filters, not both.');
    }
    // The MCP path bypasses class-validator, so an unknown status or severity
    // would otherwise sail past admission and only fail deep inside Prisma —
    // after history was written, or silently queued into a background
    // operation. Reject it here, before anything is counted or written.
    if (
      status !== undefined &&
      !Object.values(FindingStatus).includes(status)
    ) {
      throw new BadRequestException(
        `Invalid status ${JSON.stringify(status)} — expected one of ` +
          `${Object.values(FindingStatus).join(', ')}.`,
      );
    }
    if (severity !== undefined && !Object.values(Severity).includes(severity)) {
      throw new BadRequestException(
        `Invalid severity ${JSON.stringify(severity)} — expected one of ` +
          `${Object.values(Severity).join(', ')}.`,
      );
    }
    if (comment !== undefined && typeof comment !== 'string') {
      throw new BadRequestException(
        `Invalid comment ${JSON.stringify(comment)} — expected a string.`,
      );
    }
    const hasChanges = Boolean(status || severity || comment !== undefined);

    if (ids.length > BULK_UPDATE_MAX_IDS) {
      throw new BadRequestException(
        `At most ${BULK_UPDATE_MAX_IDS} ids per request (got ${ids.length}). ` +
          'For a larger set, select it with filters and pass the dryRun count ' +
          'as expectedCount.',
      );
    }

    // ── Filter-based mode (select-all): use updateMany for efficiency ──────────
    if (requested && !ids.length) {
      // The same rows as the list these filters were chosen on.
      const filters = (await withSourcesShown(this.prisma, requested))!;
      // Rejects unknown filter keys before anything is counted or written.
      const where = await this.buildSearchFindingsWhere(filters);
      const narrowed = findingFiltersNarrow(filters);

      if (dryRun) {
        const wouldUpdate = await this.prisma.finding.count({ where });
        return {
          updatedCount: 0,
          ids: [],
          wouldUpdate,
          narrowed,
          dryRun: true,
        };
      }
      if (!hasChanges) return { updatedCount: 0, ids: [] };

      // An empty `where` on a destructive operation means "everything". That is
      // the most dangerous available default, so it has to be asked for.
      if (!narrowed && !confirm) {
        throw new BadRequestException({
          message:
            'These filters narrow nothing beyond status, includeResolved and ' +
            'excludeIds, so the update would apply to every finding in the ' +
            'namespace. Pass confirm: true if that is intended — ideally with ' +
            'expectedCount taken from a dryRun.',
          narrowed: false,
        });
      }
      const matched = await this.prisma.finding.count({ where });
      if (expectedCount !== undefined && matched > expectedCount) {
        throw new ConflictException({
          message:
            `The filters match ${matched} findings, more than the ` +
            `${expectedCount} expected. Nothing was written.`,
          expectedCount,
          actualCount: matched,
        });
      }

      // Too large for one request: the walk and the one-shot `updateMany`
      // below outlasted every client and MCP timeout on a corpus this size,
      // and a timeout left history written for a change that never landed.
      if (matched > BULK_UPDATE_SYNC_LIMIT && this.bulkOperations) {
        const operation = await this.bulkOperations.create({
          kind: FindingBulkOperationKind.STATUS_CHANGE,
          filters: filters as Record<string, unknown>,
          target: {
            ...(status ? { status } : {}),
            ...(severity ? { severity } : {}),
            ...(comment !== undefined ? { comment } : {}),
          },
          totalEstimate: matched,
          // The worker re-checks this per chunk and fails the operation when
          // more match than the operator reviewed.
          expectedCount: expectedCount ?? null,
          createdBy: userId ?? null,
        });
        return {
          updatedCount: 0,
          ids: [],
          operationId: operation.id,
          async: true,
          total: matched,
        };
      }

      const data: Prisma.FindingUpdateManyMutationInput = {};
      if (status) data.status = status;
      if (severity) data.severity = severity;
      if (comment !== undefined) data.comment = comment;
      const now = new Date();
      if (
        status === FindingStatus.RESOLVED ||
        status === FindingStatus.FALSE_POSITIVE
      ) {
        data.resolvedAt = now;
        if (comment) data.resolutionReason = comment;
      } else if (status === FindingStatus.OPEN) {
        data.resolvedAt = null;
      }
      // Before the update, because it selects the rows that are ABOUT to
      // change and the update is what stops them matching.
      //
      // `updateMany` cannot append to a JSONB array, so the select-all path
      // used to write no history at all — and history is where a manual status
      // decision is recorded. `findingHasManualStatusOverride` looks for the
      // last STATUS_CHANGED entry; finding none it reports no override, and
      // ingest computes `shouldReopen = wasResolved && !statusOverride`. So the
      // next scan that re-detected these findings silently re-opened every one
      // of them, discarding the operator's judgement without saying so. It is
      // reachable from the findings table's select-all and from the
      // `bulk_update_findings` MCP tool, which takes the same `filters`.
      if (status) {
        await this.recordBulkStatusChange(where, status, severity, comment);
      }
      // Rows already at the target status are not changes: the history walk
      // above skips them, so the update must too — otherwise updatedCount
      // over-reports what actually changed.
      const updateWhere: Prisma.FindingWhereInput = status
        ? { AND: [where, { status: { not: status } }] }
        : where;
      const result = await this.prisma.finding.updateMany({
        where: updateWhere,
        data,
      });
      if ((status || severity) && result.count > 0) {
        await this.correlationJobs?.scheduleFull('bulk finding status changed');
        // Filter-based bulk update: the matched findings can span any detection
        // day, and working out which ones would cost the same scan the rollup
        // exists to avoid. Rebuild instead.
        await this.statsJobs?.scheduleFull('bulk finding status changed');
      }
      return { updatedCount: result.count, ids: [] };
    }

    // ── ID-based mode: update with per-finding history tracking ───────────────
    if (!ids.length) return { updatedCount: 0, ids: [] };
    if (dryRun) {
      const wouldUpdate = await this.prisma.finding.count({
        where: { id: { in: ids } },
      });
      return {
        updatedCount: 0,
        ids: [],
        wouldUpdate,
        narrowed: true,
        dryRun: true,
      };
    }
    if (!hasChanges) return { updatedCount: 0, ids: [] };
    return this.bulkUpdateByIds(ids, status, severity, comment, userId);
  }

  /** `expectedCount` as a non-negative integer, or undefined when absent. */
  private parseExpectedCount(value: unknown): number | undefined {
    if (value === undefined || value === null || value === '') return undefined;
    const parsed = typeof value === 'number' ? value : Number(value);
    if (!Number.isInteger(parsed) || parsed < 0) {
      throw new BadRequestException(
        `expectedCount must be a non-negative integer (got ${JSON.stringify(value)}).`,
      );
    }
    return parsed;
  }

  /**
   * Walk the findings a filter-mode bulk update is about to change, a page at a
   * time, recording the status change on each.
   *
   * Two things happen per page — the history entry, and the custom-detector
   * feedback row — because both used to walk this same set and neither was
   * bounded. The feedback read in particular selected every matching finding
   * including its `matchedContent` in one array; on a select-all over a corpus
   * the size of firmenbuch-test-2 (~607,000 findings) that is the exact
   * unbounded-`findMany` shape behind two previous heap OOMs here. The history
   * side never read the rows at all: `history` averages 368 bytes with no cap,
   * so it is appended in SQL and only ids are held.
   *
   * One walk rather than two, since the cursor and the predicate are identical
   * and the second pass was pure duplication — 122 pages instead of 244 on that
   * corpus. The wide projection is taken only when feedback is actually wanted.
   *
   * Ordering: this must run BEFORE the `updateMany`, because the update is what
   * stops these rows matching `{ status: { not: status } }`. That also means
   * both writes land before it, so a failure mid-walk leaves some findings
   * carrying a history entry and feedback rows for a status change that did not
   * complete. That window is not new — none of these statements shared a
   * transaction before either — and wrapping a 607k-row walk in one would hold
   * a transaction open long enough to block vacuum, which is worse.
   *
   * The walk is stable: neither write touches `status`, so a page that has been
   * processed still satisfies the predicate and the keyset cursor does not slip.
   */
  private async recordBulkStatusChange(
    where: Prisma.FindingWhereInput,
    status: FindingStatus,
    severity: Severity | undefined,
    comment: string | undefined,
  ): Promise<void> {
    const entry = historyEntryForStorage({
      timestamp: new Date(),
      // Not attributable to a scan, and deliberately not to a runner either —
      // the single-finding path borrows the finding's `runnerId`, which says
      // something untrue about who made the decision.
      runnerId: 'manual',
      eventType: HistoryEventType.STATUS_CHANGED,
      status,
      ...(severity ? { severity } : {}),
      changeReason: comment || 'Bulk status change',
    });
    // One fixed projection, including the feedback columns even for the two
    // statuses that do not record feedback. Making it conditional would leave
    // the page's type a union that no longer matches
    // `recordCustomDetectorFeedback`, and the cast that papers over that is the
    // kind that hides a dropped column: the recorder's filter would quietly
    // exclude every row instead of failing. Bounded is what mattered here —
    // `matchedContent` for 5,000 rows is nothing; it was 607,000 at once that
    // was the problem.
    const wantsFeedback = this.shouldRecordFeedbackStatus(status);
    let cursor: string | undefined;
    for (;;) {
      const page = await this.prisma.finding.findMany({
        where: { AND: [where, { status: { not: status } }] },
        select: {
          id: true,
          sourceId: true,
          detectorType: true,
          customDetectorId: true,
          customDetectorKey: true,
          customDetectorName: true,
          findingType: true,
          matchedContent: true,
        },
        orderBy: { id: 'asc' },
        take: BULK_STATUS_PAGE_SIZE,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      if (!page.length) return;
      await this.prisma.$executeRaw`
        UPDATE findings
        SET history = history || ${JSON.stringify([entry])}::jsonb
        WHERE id = ANY(${page.map((row) => row.id)}::text[])
      `;
      if (wantsFeedback) {
        // Safe per page: this filters rows and inserts them, holding no state
        // across calls, so N pages produce exactly the rows one call with the
        // concatenation would have.
        await this.recordCustomDetectorFeedback(page, status);
      }
      if (page.length < BULK_STATUS_PAGE_SIZE) return;
      cursor = page.at(-1)?.id;
    }
  }

  /**
   * Run one bounded chunk of a background bulk operation.
   *
   * Pages by keyset on `id`; each page is ONE short transaction that changes
   * the findings, appends their history, records feedback and advances the
   * operation's cursor together. That is the difference from the synchronous
   * path, where history and feedback land first and a failure before the final
   * `updateMany` leaves findings claiming a status change that never happened.
   * Here a crash or a cancel leaves a consistent prefix, and the next chunk
   * resumes from `cursor`.
   *
   * Each finding is rewritten once per page, not twice (history pass, then
   * status pass) — half the dead tuples and WAL on a table with 18 indexes.
   */
  async runBulkOperationChunk(
    operation: FindingBulkOperation,
    budgetMs: number,
  ): Promise<{ done: boolean }> {
    if (operation.kind !== FindingBulkOperationKind.STATUS_CHANGE) {
      throw new Error(`Unsupported bulk operation kind ${operation.kind}`);
    }
    const target = this.bulkTarget(operation.target);
    const where = await this.buildSearchFindingsWhere(
      operation.filters as SearchFindingsRequestDto['filters'],
    );
    const statusGuard: Prisma.FindingWhereInput[] = target.status
      ? [{ status: { not: target.status } }]
      : [];
    // The operator reviewed `expectedCount` findings. The corpus can move
    // under a running operation, so re-count what this chunk still has ahead
    // of it — processed so far plus remaining matches — and fail closed when
    // that exceeds what was reviewed, before writing anything more. The
    // cursor bounds the recount to what this chunk has not examined yet, so
    // a severity-only change (whose rows keep matching) is not double
    // counted. A throw here becomes a FAILED operation with this message.
    if (
      operation.expectedCount !== null &&
      operation.expectedCount !== undefined
    ) {
      const cursorGuard: Prisma.FindingWhereInput[] =
        operation.cursor != null ? [{ id: { gt: operation.cursor } }] : [];
      const remaining = await this.prisma.finding.count({
        where: { AND: [where, ...statusGuard, ...cursorGuard] },
      });
      if (operation.processed + remaining > operation.expectedCount) {
        throw new Error(
          `Bulk operation matches ${operation.processed + remaining} ` +
            `findings, more than the ${operation.expectedCount} expected. ` +
            `Nothing further was written.`,
        );
      }
    }
    const historyEntry = target.status
      ? historyEntryForStorage({
          timestamp: new Date(),
          runnerId: 'manual',
          eventType: HistoryEventType.STATUS_CHANGED,
          status: target.status,
          ...(target.severity ? { severity: target.severity } : {}),
          changedBy: operation.createdBy ?? 'system',
          changeReason: target.comment || 'Bulk status change',
        })
      : null;
    const wantsFeedback =
      target.status !== undefined &&
      this.shouldRecordFeedbackStatus(target.status);

    const started = Date.now();
    let cursor = operation.cursor ?? undefined;
    for (;;) {
      const page = await this.prisma.finding.findMany({
        where: {
          AND: [
            where,
            ...statusGuard,
            ...(cursor ? [{ id: { gt: cursor } }] : []),
          ],
        },
        select: {
          id: true,
          sourceId: true,
          detectorType: true,
          customDetectorId: true,
          customDetectorKey: true,
          customDetectorName: true,
          findingType: true,
          matchedContent: true,
        },
        orderBy: { id: 'asc' },
        take: BULK_OPERATION_PAGE_SIZE,
      });
      if (page.length === 0) return { done: true };

      const ids = page.map((row) => row.id);
      const lastId = ids[ids.length - 1];
      // One page is many small transactions, never one page-wide one: the
      // page UPDATE is what must fit the transaction budget (a 2,000-row
      // UPDATE measured 11–43 s on a large corpus against 30 s), while the
      // read page stays large. The cursor advances only with the last batch.
      for (
        let start = 0;
        start < ids.length;
        start += BULK_OPERATION_WRITE_BATCH_SIZE
      ) {
        const batchIds = ids.slice(
          start,
          start + BULK_OPERATION_WRITE_BATCH_SIZE,
        );
        const last = start + BULK_OPERATION_WRITE_BATCH_SIZE >= ids.length;
        try {
          await this.prisma.$transaction(
            async (tx) => {
              const changed = await this.applyBulkTargetToPage(
                tx,
                batchIds,
                target,
                historyEntry,
              );
              if (last && wantsFeedback && target.status) {
                await this.recordCustomDetectorFeedback(
                  page,
                  target.status,
                  tx,
                );
              }
              await tx.findingBulkOperation.update({
                where: { id: operation.id },
                data: last
                  ? {
                      cursor: lastId,
                      processed: { increment: page.length },
                      changed: { increment: changed },
                    }
                  : { changed: { increment: changed } },
              });
              return changed;
            },
            { timeout: BULK_OPERATION_TX_TIMEOUT_MS },
          );
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          if (
            /expired transaction|transaction.*timed? ?out|timed out/i.test(
              message,
            )
          ) {
            throw new Error(
              `Bulk write batch of ${batchIds.length} findings exceeded the ` +
                `${BULK_OPERATION_TX_TIMEOUT_MS} ms transaction budget ` +
                `(${message}). Do not raise the timeout to fit it: reduce ` +
                'BULK_OPERATION_WRITE_BATCH_SIZE.',
              { cause: error },
            );
          }
          throw error;
        }
      }
      cursor = lastId;

      if (page.length < BULK_OPERATION_PAGE_SIZE) return { done: true };
      if (Date.now() - started >= budgetMs) return { done: false };
      const latest = await this.prisma.findingBulkOperation.findUnique({
        where: { id: operation.id },
        select: { cancelRequested: true },
      });
      if (latest?.cancelRequested) return { done: true };
      await new Promise((resolve) =>
        setTimeout(resolve, BULK_OPERATION_PAGE_PAUSE_MS),
      );
    }
  }

  /** Rebuild what a finished operation invalidated, once rather than per page. */
  async afterBulkOperation(operation: FindingBulkOperation): Promise<void> {
    // A FAILED or cancelled operation can carry a target that never
    // validated; there is nothing it could have invalidated either.
    let target: { status?: FindingStatus; severity?: Severity };
    try {
      target = this.bulkTarget(operation.target);
    } catch {
      return;
    }
    if ((!target.status && !target.severity) || operation.changed === 0) return;
    await this.correlationJobs?.scheduleFull('bulk finding status changed');
    await this.statsJobs?.scheduleFull('bulk finding status changed');
    if (target.status) await this.followStatusChange(null);
  }

  /**
   * The stored change of a background bulk operation, validated fail-closed.
   *
   * Admission already rejects bad targets at queue time, but the row outlives
   * the request — and the previous version silently dropped what it did not
   * recognise, so an invalid target degraded to `SET updated_at = now()` over
   * every matching page, each counted as changed. Throw instead: the worker
   * records the operation FAILED with this message and writes nothing.
   */
  private bulkTarget(raw: unknown): {
    status?: FindingStatus;
    severity?: Severity;
    comment?: string;
  } {
    const value =
      raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const invalid = (message: string): never => {
      throw new Error(`Invalid bulk operation target: ${message}`);
    };
    let status: FindingStatus | undefined;
    if (value.status !== undefined) {
      const normalized =
        typeof value.status === 'string' ? value.status.toUpperCase() : '';
      if (!Object.values(FindingStatus).includes(normalized as FindingStatus)) {
        invalid(
          `status ${JSON.stringify(value.status)} is not a FindingStatus`,
        );
      }
      status = normalized as FindingStatus;
    }
    let severity: Severity | undefined;
    if (value.severity !== undefined) {
      const normalized =
        typeof value.severity === 'string' ? value.severity.toUpperCase() : '';
      if (!Object.values(Severity).includes(normalized as Severity)) {
        invalid(`severity ${JSON.stringify(value.severity)} is not a Severity`);
      }
      severity = normalized as Severity;
    }
    let comment: string | undefined;
    const rawComment: unknown = value.comment;
    if (typeof rawComment === 'string') {
      comment = rawComment;
    } else if (rawComment !== undefined) {
      invalid(`comment ${JSON.stringify(rawComment)} is not a string`);
    }
    if (!status && !severity && comment === undefined) {
      invalid('no status, severity or comment to apply');
    }
    return {
      ...(status ? { status } : {}),
      ...(severity ? { severity } : {}),
      ...(comment !== undefined ? { comment } : {}),
    };
  }

  /** One UPDATE for one page: the fields, the history entry and updated_at. */
  private async applyBulkTargetToPage(
    tx: Prisma.TransactionClient,
    ids: string[],
    target: { status?: FindingStatus; severity?: Severity; comment?: string },
    historyEntry: unknown,
  ): Promise<number> {
    const sets: Prisma.Sql[] = [Prisma.sql`updated_at = now()`];
    if (target.status) {
      sets.push(Prisma.sql`status = ${target.status}::"FindingStatus"`);
      if (
        target.status === FindingStatus.RESOLVED ||
        target.status === FindingStatus.FALSE_POSITIVE
      ) {
        sets.push(Prisma.sql`resolved_at = now()`);
        if (target.comment) {
          sets.push(Prisma.sql`resolution_reason = ${target.comment}`);
        }
      } else if (target.status === FindingStatus.OPEN) {
        sets.push(Prisma.sql`resolved_at = NULL`);
      }
      sets.push(
        Prisma.sql`history = COALESCE(history, '[]'::jsonb) || ${JSON.stringify([historyEntry])}::jsonb`,
      );
    }
    if (target.severity) {
      sets.push(Prisma.sql`severity = ${target.severity}::"Severity"`);
    }
    if (target.comment !== undefined) {
      sets.push(Prisma.sql`comment = ${target.comment}`);
    }
    const statusGuard = target.status
      ? Prisma.sql` AND status <> ${target.status}::"FindingStatus"`
      : Prisma.empty;
    return tx.$executeRaw`
      UPDATE findings SET ${Prisma.join(sets, ', ')}
      WHERE id = ANY(${ids}::text[])${statusGuard}
    `;
  }

  private async bulkUpdateByIds(
    ids: string[],
    status: FindingStatus | undefined,
    severity: Severity | undefined,
    comment: string | undefined,
    userId: string | undefined,
  ): Promise<{ updatedCount: number; ids: string[] }> {
    const findings = await this.prisma.finding.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        sourceId: true,
        detectorType: true,
        customDetectorId: true,
        customDetectorKey: true,
        customDetectorName: true,
        findingType: true,
        matchedContent: true,
        status: true,
        severity: true,
        runnerId: true,
        history: true,
      },
    });

    const now = new Date();

    const updates = findings.map((finding) => {
      const data: Prisma.FindingUpdateInput = {};
      const currentHistory = Array.isArray(finding.history)
        ? (finding.history as object[])
        : [];
      const historyEntries: FindingHistoryEntry[] = [];
      const nextStatus = status ?? finding.status;
      const nextSeverity = severity ?? finding.severity;

      if (status) data.status = status;
      if (severity) data.severity = severity;
      if (comment !== undefined) data.comment = comment;

      if (status && status !== finding.status) {
        historyEntries.push({
          timestamp: now,
          runnerId: finding.runnerId ?? 'manual',
          eventType: HistoryEventType.STATUS_CHANGED,
          status,
          severity: nextSeverity,
          changedBy: userId ?? 'system',
          changeReason: comment ?? 'Bulk status change',
        });
        if (
          status === FindingStatus.RESOLVED ||
          status === FindingStatus.FALSE_POSITIVE
        ) {
          data.resolvedAt = now;
          if (comment) data.resolutionReason = comment;
        } else if (status === FindingStatus.OPEN) {
          data.resolvedAt = null;
        }
      }

      if (severity && severity !== finding.severity) {
        historyEntries.push({
          timestamp: now,
          runnerId: finding.runnerId ?? 'manual',
          eventType: HistoryEventType.SEVERITY_CHANGED,
          status: nextStatus,
          severity,
          changedBy: userId ?? 'system',
          changeReason: comment ?? 'Bulk severity change',
        });
      }

      if (historyEntries.length > 0)
        data.history = [
          ...currentHistory,
          ...historyForStorage(historyEntries),
        ];
      return this.prisma.finding.update({ where: { id: finding.id }, data });
    });

    const updated = await this.prisma.$transaction(updates);
    if (status && this.shouldRecordFeedbackStatus(status)) {
      const feedbackFindings = findings
        .filter((finding) => finding.status !== status)
        .map((finding) => ({
          id: finding.id,
          sourceId: finding.sourceId,
          detectorType: finding.detectorType,
          customDetectorId: finding.customDetectorId,
          customDetectorKey: finding.customDetectorKey,
          customDetectorName: finding.customDetectorName,
          findingType: finding.findingType,
          matchedContent: finding.matchedContent,
        }));
      await this.recordCustomDetectorFeedback(feedbackFindings, status);
    }
    if (status && findings.some((finding) => finding.status !== status)) {
      await this.correlationJobs?.scheduleFull('bulk finding status changed');
    }
    return { updatedCount: updated.length, ids: updated.map((f) => f.id) };
  }

  /**
   * Overview counters for the dashboard header.
   *
   * Served from the rollup when it is built. The live path below is six
   * `count(*)` statements over `findings`, and on a 6.7M-finding workspace they
   * measured 11.4 s wall-clock — per dashboard load, with a Postgres backend
   * pinned at ~95% CPU for the duration. The same numbers come out of
   * `finding_stats_daily` in 42 ms, because that table holds one row per
   * (day, severity, status, detector, source) instead of one per finding.
   *
   * Returning null from the rollup path falls through to the live counts, the
   * same contract {@link discoveryOverviewFromRollup} uses: a slow dashboard is
   * a better failure mode than one that claims a workspace has no findings.
   */
  /**
   * Finding counts per asset, for a set of assets already in hand.
   *
   * Exists for graph views, which have a page of asset nodes and need to say
   * how many findings each carries. The lineage view had no way to ask: its
   * hotspot panel summed finding *nodes*, and a lineage graph contains none,
   * so every hotspot read "0 findings" while every asset in it carried one
   * (field report P13).
   *
   * Unresolved only, matching what the graph draws. Bounded by the caller's
   * page, not by a filter, so a node list is a node list.
   */
  async assetSeverityCounts(assetIds: string[]): Promise<
    Array<{
      assetId: string;
      total: number;
      severityCounts: Record<string, number>;
    }>
  > {
    const ids = Array.from(
      new Set(
        (assetIds ?? []).filter(
          (id): id is string => typeof id === 'string' && id.length > 0,
        ),
      ),
    ).slice(0, ASSET_SEVERITY_COUNT_CAP);
    if (ids.length === 0) return [];

    const rows = await this.prisma.finding.groupBy({
      by: ['assetId', 'severity'],
      where: { assetId: { in: ids }, status: { not: FindingStatus.RESOLVED } },
      _count: { _all: true },
    });

    const byAsset = new Map<
      string,
      { assetId: string; total: number; severityCounts: Record<string, number> }
    >();
    for (const row of rows) {
      const entry = byAsset.get(row.assetId) ?? {
        assetId: row.assetId,
        total: 0,
        severityCounts: {},
      };
      const count = row._count._all;
      entry.total += count;
      entry.severityCounts[row.severity] =
        (entry.severityCounts[row.severity] ?? 0) + count;
      byAsset.set(row.assetId, entry);
    }
    return [...byAsset.values()];
  }

  async getStats(sourceId?: string) {
    const fromRollup = await this.statsFromRollup(sourceId);
    if (fromRollup) return fromRollup;

    const where = sourceId ? { sourceId } : {};

    const [total, critical, high, medium, low, info, open] = await Promise.all([
      this.prisma.finding.count({ where }),
      this.prisma.finding.count({
        where: { ...where, severity: 'CRITICAL' },
      }),
      this.prisma.finding.count({
        where: { ...where, severity: 'HIGH' },
      }),
      this.prisma.finding.count({
        where: { ...where, severity: 'MEDIUM' },
      }),
      this.prisma.finding.count({
        where: { ...where, severity: 'LOW' },
      }),
      this.prisma.finding.count({
        where: { ...where, severity: 'INFO' },
      }),
      this.prisma.finding.count({
        where: { ...where, status: FindingStatus.OPEN },
      }),
    ]);

    return {
      total,
      bySeverity: {
        critical,
        high,
        medium,
        low,
        info,
      },
      byStatus: {
        open,
      },
    };
  }

  /**
   * {@link getStats} against the rollup, or null when it cannot answer.
   *
   * The severity keys mirror the five the live path counts. INFO used to be
   * omitted here and from the live path, so the four tiles summed to less than
   * `total` with no way to tell where the difference went — 21% of one GENESIS
   * namespace was invisible (field report P7).
   */
  private async statsFromRollup(sourceId?: string) {
    if (!this.stats || !(await this.stats.isUsable())) return null;

    const rows = await this.stats.severityStatusTotals(
      undefined,
      sourceId ? { sourceId: [sourceId] } : undefined,
    );

    const bySeverity = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    const severityKeys: Record<string, keyof typeof bySeverity> = {
      CRITICAL: 'critical',
      HIGH: 'high',
      MEDIUM: 'medium',
      LOW: 'low',
      INFO: 'info',
    };
    let total = 0;
    let open = 0;

    for (const row of rows) {
      total += row.count;
      const key = severityKeys[row.severity];
      if (key) bySeverity[key] += row.count;
      if (row.status === FindingStatus.OPEN) open += row.count;
    }

    return { total, bySeverity, byStatus: { open } };
  }

  /**
   * Queue a full rebuild of the rollup on behalf of a user pressing "refresh".
   *
   * Returns immediately: the rebuild is a full pass over `findings` (19.5 s on
   * a 5.17M-finding workspace) and belongs on the background lane, not on the
   * request. The response carries the current freshness so the UI can show
   * "refreshing…" until `refreshedAt` moves.
   */
  /**
   * Freshness of the shared rollup, for any section that reads it.
   *
   * One rollup backs the overview, the findings charts and the assets charts,
   * so they share one freshness stamp and one refresh — a per-chart cache would
   * be three things to invalidate and three ways to disagree.
   */
  async getStatsFreshness() {
    if (!this.stats) {
      return {
        refreshedAt: null,
        durationMs: null,
        isBuilt: false,
        source: 'live' as const,
      };
    }
    const freshness = await this.stats.getFreshness();
    return {
      refreshedAt: freshness.refreshedAt,
      durationMs: freshness.durationMs,
      isBuilt: freshness.isBuilt,
      source: freshness.isBuilt ? 'rollup' : 'live',
    };
  }

  async refreshDiscoveryStats() {
    if (!this.stats || !this.statsJobs) {
      return { queued: false, refreshedAt: null, isBuilt: false };
    }
    await this.statsJobs.scheduleFull('manual refresh');
    const freshness = await this.stats.getFreshness();
    return {
      queued: true,
      refreshedAt: freshness.refreshedAt,
      isBuilt: freshness.isBuilt,
    };
  }

  /** Accumulate one (severity, status) bucket into the overview totals. */
  private applyOverviewBucket(
    totals: {
      total: number;
      bySeverity: Record<string, number>;
      byStatus: Record<string, number>;
    },
    severity: string,
    status: string,
    count: number,
  ): void {
    totals.total += count;
    const severityKey =
      { CRITICAL: 'critical', HIGH: 'high', MEDIUM: 'medium', LOW: 'low' }[
        severity
      ] ?? 'info';
    totals.bySeverity[severityKey] =
      (totals.bySeverity[severityKey] ?? 0) + count;
    const statusKey =
      {
        [FindingStatus.FALSE_POSITIVE]: 'falsePositive',
        [FindingStatus.RESOLVED]: 'resolved',
        [FindingStatus.IGNORED]: 'ignored',
      }[status] ?? 'open';
    totals.byStatus[statusKey] = (totals.byStatus[statusKey] ?? 0) + count;
  }

  /**
   * Rollup severity counts are keyed by the stored enum; the DTO is keyed by the
   * lowercase buckets the UI draws. One place does the translation so the two
   * paths cannot drift.
   */
  private toSeverityBreakdown(counts: Record<string, number>) {
    return {
      critical: counts.CRITICAL ?? 0,
      high: counts.HIGH ?? 0,
      medium: counts.MEDIUM ?? 0,
      low: counts.LOW ?? 0,
      info: counts.INFO ?? 0,
    };
  }

  /**
   * Review-state mix over the window, counted across every status.
   *
   * Deliberately a second read rather than a widening of the main one: `totals`
   * must keep counting only what is still open, or the headline number changes
   * meaning the moment someone resolves something.
   */
  private emptyStatusMix() {
    return { total: 0, open: 0, falsePositive: 0, resolved: 0, ignored: 0 };
  }

  private accumulateStatusMix(
    mix: ReturnType<FindingsService['emptyStatusMix']>,
    status: string,
    count: number,
  ): void {
    const key = (
      {
        [FindingStatus.FALSE_POSITIVE]: 'falsePositive',
        [FindingStatus.RESOLVED]: 'resolved',
        [FindingStatus.IGNORED]: 'ignored',
      } as Record<string, 'falsePositive' | 'resolved' | 'ignored'>
    )[status];
    mix.total += count;
    if (key) mix[key] += count;
    else mix.open += count;
  }

  /**
   * Serve the discovery overview from the pre-aggregated rollup.
   *
   * Returns null when the rollup has not been built yet, so the caller runs the
   * live aggregates instead — a slow dashboard is a better failure mode than an
   * empty one that claims a workspace has no findings.
   */
  private async discoveryOverviewFromRollup(input: {
    windowStart: Date;
    todayStart: Date;
    weekStart: Date;
    monthStart: Date;
    includeResolved: boolean;
    windowDays: number;
    totals: {
      total: number;
      bySeverity: Record<string, number>;
      byStatus: Record<string, number>;
    };
  }) {
    if (!this.stats || !(await this.stats.isUsable())) return null;

    // The overview counts OPEN findings only unless the caller asked for
    // everything — matching the live path's `{ status: OPEN }`, not the
    // findings search's looser "anything but RESOLVED".
    const filters: RollupFilter = input.includeResolved
      ? {}
      : { status: ['OPEN'] };
    const [
      severityTotals,
      statusMixRows,
      activity,
      topAssetRows,
      recentRunsRaw,
      freshness,
    ] = await Promise.all([
      this.stats.severityStatusTotals(input.windowStart, filters),
      // Same rollup read, no status filter — this is the only way to get a
      // truthful review-state mix while `totals` stays open-only.
      this.stats.severityStatusTotals(input.windowStart, {}),
      this.stats.activity(
        input.todayStart,
        input.weekStart,
        input.monthStart,
        filters,
      ),
      this.stats.topAssets(input.windowStart, 50),
      this.prisma.runner.findMany({
        orderBy: { triggeredAt: 'desc' },
        take: 10,
        select: {
          id: true,
          status: true,
          triggerType: true,
          triggeredAt: true,
          startedAt: true,
          completedAt: true,
          durationMs: true,
          totalFindings: true,
          findingsCreated: true,
          findingsResolved: true,
          assetsCreated: true,
          assetsUpdated: true,
          errorMessage: true,
          source: { select: { id: true, name: true, type: true } },
        },
      }),
      this.stats.getFreshness(),
    ]);

    for (const row of severityTotals) {
      this.applyOverviewBucket(
        input.totals,
        row.severity,
        row.status,
        row.count,
      );
    }

    const statusMix = this.emptyStatusMix();
    for (const row of statusMixRows) {
      this.accumulateStatusMix(statusMix, row.status, row.count);
    }

    const assets = topAssetRows.length
      ? await this.prisma.asset.findMany({
          where: { id: { in: topAssetRows.map((row) => row.assetId) } },
          select: {
            id: true,
            name: true,
            hash: true,
            externalUrl: true,
            links: true,
            assetType: true,
            sourceType: true,
            source: { select: { id: true, name: true, type: true } },
          },
        })
      : [];
    const assetMap = new Map(assets.map((asset) => [asset.id, asset]));

    const severityOrder = [
      'CRITICAL',
      'HIGH',
      'MEDIUM',
      'LOW',
      'INFO',
    ] as const;
    const severityRank: Record<string, number> = {
      CRITICAL: 5,
      HIGH: 4,
      MEDIUM: 3,
      LOW: 2,
      INFO: 1,
    };

    const topAssets = topAssetRows.map((row) => {
      const asset = assetMap.get(row.assetId);
      const highest =
        severityOrder.find(
          (severity) => (row.severityCounts[severity] ?? 0) > 0,
        ) ?? 'INFO';
      return {
        assetId: row.assetId,
        assetName: asset?.name || asset?.externalUrl || 'Unknown asset',
        assetType: asset?.assetType || 'OTHER',
        sourceId: asset?.source?.id ?? null,
        sourceName: asset?.source?.name ?? null,
        sourceType: asset?.source?.type ?? null,
        totalFindings: row.totalFindings,
        highestSeverity: highest as any,
        lastDetectedAt: row.lastDetectedAt,
        severityCounts: row.severityCounts,
      };
    });

    // Same severity-aware ranking the live path applies: most CRITICALs first,
    // then HIGHs, and so on, before falling back to raw count.
    topAssets.sort((a, b) => {
      for (const severity of severityOrder) {
        const delta =
          (b.severityCounts[severity] ?? 0) - (a.severityCounts[severity] ?? 0);
        if (delta !== 0) return delta;
      }
      const countDelta = b.totalFindings - a.totalFindings;
      if (countDelta !== 0) return countDelta;
      const rankDelta =
        (severityRank[b.highestSeverity] ?? 0) -
        (severityRank[a.highestSeverity] ?? 0);
      if (rankDelta !== 0) return rankDelta;
      return (
        (b.lastDetectedAt?.getTime() ?? 0) - (a.lastDetectedAt?.getTime() ?? 0)
      );
    });

    return {
      windowDays: input.windowDays,
      includeResolved: input.includeResolved,
      totals: input.totals,
      statusMix,
      activity,
      topAssets: topAssets.slice(0, 12).map((asset) => ({
        ...asset,
        severityCounts: this.toSeverityBreakdown(asset.severityCounts),
      })),
      recentRuns: recentRunsRaw.map((run) => ({
        id: run.id,
        status: run.status,
        triggerType: run.triggerType,
        triggeredAt: run.triggeredAt,
        startedAt: run.startedAt ?? null,
        completedAt: run.completedAt ?? null,
        durationMs: run.durationMs ?? null,
        totalFindings: run.totalFindings,
        findingsCreated: run.findingsCreated,
        findingsResolved: run.findingsResolved,
        assetsCreated: run.assetsCreated,
        assetsUpdated: run.assetsUpdated,
        errorMessage: run.errorMessage ?? null,
        source: run.source
          ? {
              id: run.source.id,
              name: run.source.name ?? null,
              type: run.source.type ?? null,
            }
          : null,
      })),
      stats: {
        refreshedAt: freshness.refreshedAt,
        durationMs: freshness.durationMs,
        isBuilt: freshness.isBuilt,
        source: 'rollup' as const,
      },
    };
  }

  async getDiscoveryOverview(query: QueryFindingsDiscoveryDto) {
    const windowDays = query.windowDays ?? 30;
    const includeResolved = query.includeResolved ?? false;

    const statusFilter = includeResolved ? {} : { status: FindingStatus.OPEN };

    const now = new Date();
    const todayStart = this.startOfDay(now);
    const windowStart = new Date(todayStart);
    windowStart.setDate(windowStart.getDate() - (windowDays - 1));

    const weekStart = this.startOfWeek(todayStart);
    const monthStart = this.startOfMonth(todayStart);

    const windowWhere = {
      ...statusFilter,
      detectedAt: { gte: windowStart },
    };

    // topAssets always reflects OPEN findings regardless of includeResolved
    const topAssetsWhere = {
      status: FindingStatus.OPEN,
      detectedAt: { gte: windowStart },
    };

    const totals = {
      total: 0,
      bySeverity: { critical: 0, high: 0, medium: 0, low: 0, info: 0 },
      byStatus: { open: 0, falsePositive: 0, resolved: 0, ignored: 0 },
    };

    // Preferred path: read the pre-aggregated rollup. Falls through to the
    // live aggregates below only while the rollup has never been built (a
    // fresh install, or the first boot after the migration).
    const rollup = await this.discoveryOverviewFromRollup({
      windowStart,
      todayStart,
      weekStart,
      monthStart,
      includeResolved,
      windowDays,
      totals,
    });
    if (rollup) return rollup;

    const [
      findingGroups,
      statusMixGroups,
      todayCount,
      weekCount,
      monthCount,
      assetCounts,
      recentRunsRaw,
    ] = await Promise.all([
      this.prisma.finding.groupBy({
        by: ['severity', 'status'],
        where: windowWhere,
        _count: { _all: true },
      }),
      // Window without the status filter, so the review-state strip is honest
      // while `totals` stays open-only. Mirrors the rollup path's second read.
      this.prisma.finding.groupBy({
        by: ['status'],
        where: { detectedAt: { gte: windowStart } },
        _count: { _all: true },
      }),
      this.prisma.finding.count({
        where: { ...statusFilter, detectedAt: { gte: todayStart } },
      }),
      this.prisma.finding.count({
        where: { ...statusFilter, detectedAt: { gte: weekStart } },
      }),
      this.prisma.finding.count({
        where: { ...statusFilter, detectedAt: { gte: monthStart } },
      }),
      // Bounded to the 50 assets with the most open findings; the response
      // only surfaces the top 12 after severity-aware re-ranking below.
      this.prisma.finding.groupBy({
        by: ['assetId'],
        where: topAssetsWhere,
        _count: { _all: true },
        _max: { detectedAt: true },
        orderBy: { _count: { assetId: 'desc' } },
        take: 50,
      }),
      this.prisma.runner.findMany({
        orderBy: { triggeredAt: 'desc' },
        take: 10,
        select: {
          id: true,
          status: true,
          triggerType: true,
          triggeredAt: true,
          startedAt: true,
          completedAt: true,
          durationMs: true,
          totalFindings: true,
          findingsCreated: true,
          findingsResolved: true,
          assetsCreated: true,
          assetsUpdated: true,
          errorMessage: true,
          source: {
            select: { id: true, name: true, type: true },
          },
        },
      }),
    ]);

    for (const group of findingGroups) {
      const count = group._count._all;
      totals.total += count;
      switch (group.severity) {
        case 'CRITICAL':
          totals.bySeverity.critical += count;
          break;
        case 'HIGH':
          totals.bySeverity.high += count;
          break;
        case 'MEDIUM':
          totals.bySeverity.medium += count;
          break;
        case 'LOW':
          totals.bySeverity.low += count;
          break;
        default:
          totals.bySeverity.info += count;
          break;
      }
      switch (group.status) {
        case FindingStatus.FALSE_POSITIVE:
          totals.byStatus.falsePositive += count;
          break;
        case FindingStatus.RESOLVED:
          totals.byStatus.resolved += count;
          break;
        case FindingStatus.IGNORED:
          totals.byStatus.ignored += count;
          break;
        default:
          totals.byStatus.open += count;
          break;
      }
    }

    const statusMix = this.emptyStatusMix();
    for (const group of statusMixGroups) {
      this.accumulateStatusMix(statusMix, group.status, group._count._all);
    }

    const assetIds = assetCounts.map((item) => item.assetId);

    const [assets, assetSeverityCounts] = assetIds.length
      ? await Promise.all([
          this.prisma.asset.findMany({
            where: { id: { in: assetIds } },
            select: {
              id: true,
              name: true,
              hash: true,
              externalUrl: true,
              links: true,
              assetType: true,
              sourceType: true,
              source: {
                select: {
                  id: true,
                  name: true,
                  type: true,
                },
              },
            },
          }),
          this.prisma.finding.groupBy({
            by: ['assetId', 'severity'],
            where: {
              ...topAssetsWhere,
              assetId: { in: assetIds },
            },
            _count: { _all: true },
          }),
        ])
      : [[], []];

    const severityRank: Record<string, number> = {
      CRITICAL: 5,
      HIGH: 4,
      MEDIUM: 3,
      LOW: 2,
      INFO: 1,
    };
    const severityOrder = [
      'CRITICAL',
      'HIGH',
      'MEDIUM',
      'LOW',
      'INFO',
    ] as const;

    const highestSeverityByAsset = new Map<string, string>();
    const severityCountsByAsset = new Map<
      string,
      Record<(typeof severityOrder)[number], number>
    >();
    assetSeverityCounts.forEach((entry) => {
      const severity = entry.severity ?? 'INFO';
      const bucket = severityCountsByAsset.get(entry.assetId) ?? {
        CRITICAL: 0,
        HIGH: 0,
        MEDIUM: 0,
        LOW: 0,
        INFO: 0,
      };
      bucket[severity] += entry._count?._all ?? 0;
      severityCountsByAsset.set(entry.assetId, bucket);

      const current = highestSeverityByAsset.get(entry.assetId);
      const currentRank = current ? severityRank[current] : 0;
      const nextRank = severityRank[entry.severity] ?? 0;
      if (nextRank > currentRank) {
        highestSeverityByAsset.set(entry.assetId, entry.severity);
      }
    });

    const assetMap = new Map(assets.map((asset) => [asset.id, asset]));

    const topAssets = assetCounts.map((item) => {
      const asset = assetMap.get(item.assetId);
      return {
        assetId: item.assetId,
        assetName: asset?.name || asset?.externalUrl || 'Unknown asset',
        assetType: asset?.assetType || 'OTHER',
        sourceId: asset?.source?.id ?? null,
        sourceName: asset?.source?.name ?? null,
        sourceType: asset?.source?.type ?? null,
        totalFindings: item._count?._all ?? 0,
        highestSeverity: (highestSeverityByAsset.get(item.assetId) ||
          'INFO') as any,
        severityCounts: this.toSeverityBreakdown(
          severityCountsByAsset.get(item.assetId) ?? {},
        ),
        lastDetectedAt: item._max?.detectedAt ?? null,
      };
    });

    topAssets.sort((a, b) => {
      for (const severity of severityOrder) {
        const severityDelta =
          (severityCountsByAsset.get(b.assetId)?.[severity] ?? 0) -
          (severityCountsByAsset.get(a.assetId)?.[severity] ?? 0);
        if (severityDelta !== 0) return severityDelta;
      }

      const findingsDelta = b.totalFindings - a.totalFindings;
      if (findingsDelta !== 0) return findingsDelta;

      const highestSeverityDelta =
        (severityRank[b.highestSeverity] ?? 0) -
        (severityRank[a.highestSeverity] ?? 0);
      if (highestSeverityDelta !== 0) return highestSeverityDelta;

      return (
        (b.lastDetectedAt?.getTime() ?? 0) - (a.lastDetectedAt?.getTime() ?? 0)
      );
    });

    const rankedTopAssets = topAssets.slice(0, 12);

    const recentRuns = recentRunsRaw.map((run) => ({
      id: run.id,
      status: run.status,
      triggerType: run.triggerType,
      triggeredAt: run.triggeredAt,
      startedAt: run.startedAt ?? null,
      completedAt: run.completedAt ?? null,
      durationMs: run.durationMs ?? null,
      totalFindings: run.totalFindings,
      findingsCreated: run.findingsCreated,
      findingsResolved: run.findingsResolved,
      assetsCreated: run.assetsCreated,
      assetsUpdated: run.assetsUpdated,
      errorMessage: run.errorMessage ?? null,
      source: run.source
        ? {
            id: run.source.id,
            name: run.source.name ?? null,
            type: run.source.type ?? null,
          }
        : null,
    }));

    return {
      windowDays,
      includeResolved,
      totals,
      statusMix,
      activity: {
        today: todayCount,
        week: weekCount,
        month: monthCount,
      },
      topAssets: rankedTopAssets,
      recentRuns,
      // Computed live against `findings`, so it is exact as of this instant —
      // and cost a full aggregate to produce. The UI labels it accordingly.
      stats: {
        refreshedAt: new Date(),
        durationMs: null,
        isBuilt: false,
        source: 'live' as const,
      },
    };
  }

  /**
   * Serve the findings charts from the first-detected rollup.
   *
   * Returns null — and the caller falls back to the live aggregate — when the
   * rollup has not been built yet, or when the request filters on something the
   * rollup grain does not carry (free text, a specific asset, a custom detector
   * key). Those filters are usually selective, so the live path is fast for
   * exactly the cases that land on it; the slow case is the unfiltered default
   * the page opens with, and that is the one served here.
   */
  private async searchFindingsChartsFromRollup(
    request: SearchFindingsChartsRequestDto,
    windowStart: Date,
    windowDays: number,
    topAssetsLimit: number,
  ): Promise<SearchFindingsChartsResponseDto | null> {
    const filters = request.filters as Record<string, unknown> | undefined;
    if (!this.stats?.canServe(filters)) return null;
    if (!(await this.stats.isUsable())) return null;

    const statuses = this.normalizeFilterValues(filters?.status).map((value) =>
      value.toUpperCase(),
    );
    const rollupFilter: RollupFilter = {
      sourceId: this.normalizeFilterValues(filters?.sourceId),
      detectorType: this.normalizeFilterValues(filters?.detectorType).map(
        (value) => value.toUpperCase(),
      ),
      severity: this.normalizeFilterValues(filters?.severity).map((value) =>
        value.toUpperCase(),
      ),
      status: statuses,
      excludeStatuses:
        statuses.length === 0 && !filters?.includeResolved
          ? [FindingStatus.RESOLVED]
          : [],
    };

    const [points, topAssetRows] = await Promise.all([
      this.stats.firstDetectedTimeline(windowStart, rollupFilter),
      this.stats.firstDetectedTopAssets(
        windowStart,
        topAssetsLimit,
        rollupFilter,
      ),
    ]);

    const totals = {
      total: 0,
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
      info: 0,
      open: 0,
      resolved: 0,
    };
    const severityKey: Record<string, keyof typeof totals> = {
      CRITICAL: 'critical',
      HIGH: 'high',
      MEDIUM: 'medium',
      LOW: 'low',
    };

    // Pre-fill every day in the window so the chart has no gaps.
    const dayMap = new Map<
      string,
      {
        total: number;
        critical: number;
        high: number;
        medium: number;
        low: number;
        info: number;
      }
    >();
    for (let i = 0; i < windowDays; i++) {
      const day = new Date(windowStart);
      day.setDate(day.getDate() + i);
      dayMap.set(this.formatDateKey(day), {
        total: 0,
        critical: 0,
        high: 0,
        medium: 0,
        low: 0,
        info: 0,
      });
    }

    for (const point of points) {
      const key = severityKey[point.severity] ?? 'info';
      totals.total += point.count;
      totals[key] += point.count;
      if (point.status === 'OPEN') totals.open += point.count;
      else if (point.status === FindingStatus.RESOLVED) {
        totals.resolved += point.count;
      }

      // `day` is a DATE, so it arrives at UTC midnight; formatDateKey works off
      // local components, which would shift it a day west of UTC.
      const bucket = dayMap.get(this.formatDateKey(this.dateOnly(point.day)));
      if (bucket) {
        bucket.total += point.count;
        bucket[key] += point.count;
      }
    }

    const timeline = [...dayMap.entries()].map(([date, bucket]) => ({
      date,
      ...bucket,
    }));

    const severityOrder = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'];
    const assets = topAssetRows.length
      ? await this.prisma.asset.findMany({
          where: { id: { in: topAssetRows.map((row) => row.assetId) } },
          select: {
            id: true,
            name: true,
            externalUrl: true,
            source: { select: { id: true, name: true } },
          },
        })
      : [];
    const assetMap = new Map(assets.map((asset) => [asset.id, asset]));

    return {
      totals,
      timeline,
      topAssets: topAssetRows.map((row) => {
        const asset = assetMap.get(row.assetId);
        return {
          assetId: row.assetId,
          assetName: asset?.name ?? asset?.externalUrl ?? 'Unknown',
          sourceId: asset?.source?.id ?? '',
          sourceName: asset?.source?.name ?? null,
          totalFindings: row.totalFindings,
          highestSeverity:
            severityOrder.find(
              (severity) => (row.severityCounts[severity] ?? 0) > 0,
            ) ?? 'INFO',
        };
      }),
    };
  }

  /** Reinterpret a DATE (UTC midnight) as the same calendar day locally. */
  private dateOnly(day: Date): Date {
    return new Date(
      day.getUTCFullYear(),
      day.getUTCMonth(),
      day.getUTCDate(),
      12,
    );
  }

  async searchFindingsCharts(
    request: SearchFindingsChartsRequestDto,
  ): Promise<SearchFindingsChartsResponseDto> {
    request = {
      ...request,
      filters: await withSourcesShown(this.prisma, request.filters),
    };
    const windowDays = request.windowDays ?? 7;
    const topAssetsLimit = Math.min(
      50,
      Math.max(1, request.options?.topAssetsLimit ?? 10),
    );

    const now = new Date();
    const windowStart = new Date(now);
    windowStart.setDate(windowStart.getDate() - (windowDays - 1));
    windowStart.setHours(0, 0, 0, 0);

    const fromRollup = await this.searchFindingsChartsFromRollup(
      request,
      windowStart,
      windowDays,
      topAssetsLimit,
    );
    if (fromRollup) return fromRollup;

    // Build where clause from filters, then apply window on top
    const baseWhere = await this.buildSearchFindingsWhere(request.filters);
    const where: Prisma.FindingWhereInput = {
      ...baseWhere,
      firstDetectedAt: { gte: windowStart },
    };

    // Parallel: (1) pre-aggregated counts for totals+timeline, (2) groupBy for
    // top assets.
    //
    // (1) used to be a findMany with no `take`, which streamed every finding in
    // the window into Node purely to increment counters — 3.18M rows and ~67s
    // on a real corpus, and a heap risk on top of that. The counting now
    // happens in Postgres.
    //
    // Grouping by the raw `firstDetectedAt` rather than a truncated day is
    // deliberate: the day buckets below are computed with `startOfDay`, which
    // uses the API process's LOCAL timezone. `date_trunc('day', …)` in
    // Postgres would bucket by the server's TimeZone instead and silently move
    // findings between days across a DST boundary. Grouping on the exact
    // timestamp keeps bucketing byte-identical to the previous implementation
    // while still collapsing ~3.18M rows to ~67k (distinct timestamps are
    // assigned per ingest batch, not per finding).
    const [findingGroups, topAssetGroups] = await Promise.all([
      this.prisma.finding.groupBy({
        by: ['firstDetectedAt', 'severity', 'status'],
        where,
        _count: { _all: true },
      }),
      this.prisma.finding.groupBy({
        by: ['assetId'],
        where,
        _count: { id: true },
        orderBy: { _count: { id: 'desc' } },
        take: topAssetsLimit,
      }),
    ]);

    // Compute totals and dense timeline in one pass
    const severityRank: Record<string, number> = {
      CRITICAL: 5,
      HIGH: 4,
      MEDIUM: 3,
      LOW: 2,
      INFO: 1,
    };

    const totals = {
      total: 0,
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
      info: 0,
      open: 0,
      resolved: 0,
    };

    // Pre-fill all days in window so timeline has no gaps
    const dayMap = new Map<
      string,
      {
        total: number;
        critical: number;
        high: number;
        medium: number;
        low: number;
        info: number;
      }
    >();
    for (let i = 0; i < windowDays; i++) {
      const d = new Date(windowStart);
      d.setDate(d.getDate() + i);
      dayMap.set(this.formatDateKey(d), {
        total: 0,
        critical: 0,
        high: 0,
        medium: 0,
        low: 0,
        info: 0,
      });
    }

    // Each group carries the count of findings sharing one
    // (firstDetectedAt, severity, status) triple, so every `++` below becomes
    // `+= n`. Ordering of the increments is unchanged, and a group whose
    // firstDetectedAt is null is skipped exactly as the per-row loop did.
    for (const g of findingGroups) {
      if (!g.firstDetectedAt) continue;
      const n = g._count._all;
      const sev = (g.severity ?? 'INFO') as string;
      const st = (g.status ?? 'OPEN') as string;

      totals.total += n;
      if (sev === 'CRITICAL') totals.critical += n;
      else if (sev === 'HIGH') totals.high += n;
      else if (sev === 'MEDIUM') totals.medium += n;
      else if (sev === 'LOW') totals.low += n;
      else totals.info += n;

      if (st === 'OPEN') totals.open += n;
      else if (st === 'RESOLVED') totals.resolved += n;

      const key = this.formatDateKey(this.startOfDay(g.firstDetectedAt));
      const bucket = dayMap.get(key);
      if (bucket) {
        bucket.total += n;
        if (sev === 'CRITICAL') bucket.critical += n;
        else if (sev === 'HIGH') bucket.high += n;
        else if (sev === 'MEDIUM') bucket.medium += n;
        else if (sev === 'LOW') bucket.low += n;
        else bucket.info += n;
      }
    }

    const timeline = Array.from(dayMap.entries()).map(([date, bucket]) => ({
      date,
      ...bucket,
    }));

    // Resolve top asset details
    const topAssetIds = topAssetGroups.map((g) => g.assetId);
    let topAssets: SearchFindingsChartsResponseDto['topAssets'] = [];

    if (topAssetIds.length > 0) {
      const [assetRecords, severityGroups] = await Promise.all([
        this.prisma.asset.findMany({
          where: { id: { in: topAssetIds } },
          select: {
            id: true,
            name: true,
            externalUrl: true,
            source: { select: { id: true, name: true } },
          },
        }),
        this.prisma.finding.groupBy({
          by: ['assetId', 'severity'],
          where: { ...where, assetId: { in: topAssetIds } },
          _count: { id: true },
        }),
      ]);

      const assetMap = new Map(assetRecords.map((a) => [a.id, a]));
      const highestSev = new Map<string, string>();
      for (const sg of severityGroups) {
        const current = highestSev.get(sg.assetId);
        if (
          !current ||
          (severityRank[sg.severity] ?? 0) > (severityRank[current] ?? 0)
        ) {
          highestSev.set(sg.assetId, sg.severity);
        }
      }

      topAssets = topAssetGroups.map((g) => {
        const asset = assetMap.get(g.assetId);
        return {
          assetId: g.assetId,
          assetName: asset?.name ?? asset?.externalUrl ?? 'Unknown',
          sourceId: asset?.source?.id ?? '',
          sourceName: asset?.source?.name ?? null,
          totalFindings: g._count.id,
          highestSeverity: highestSev.get(g.assetId) ?? 'INFO',
        };
      });
    }

    return { totals, timeline, topAssets };
  }
}

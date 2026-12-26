import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { AssetType, Source, Prisma, RunnerStatus } from '@prisma/client';
import * as crypto from 'crypto';
import { MaskedConfigCryptoService } from './masked-config-crypto.service';
import { mergeEncryptedConfigs } from './utils/masked-config.utils';
import { normalizeSourceConfig } from './utils/source-config-normalizer';
import { RunnerLogStorageService } from './cli-runner/runner-log-storage.service';
import { CorrelationJobScheduler } from './correlation/correlation-job-scheduler.service';
import { SourceFileStorageService } from './source-file-storage.service';
import {
  keptThere,
  storageChangeProblem,
  storageUse,
  storageUseRefusal,
} from './storage/storage-use';
import {
  governedAssetWhere,
  protectedAssetWhere,
} from './governance/governance-filter';
import type {
  PurgeSourceAssetsQueryDto,
  PurgeSourceAssetsResponseDto,
} from './dto/purge-source-assets.dto';
import {
  SearchSourcesRequestDto,
  SearchSourcesSortBy,
  SearchSourcesSortOrder,
} from './dto/search-sources-request.dto';
import {
  LatestRunnerSummaryDto,
  SearchSourceItemDto,
  SearchSourcesResponseDto,
} from './dto/search-sources-response.dto';
import {
  CONNECTED_SOURCES,
  LISTED_SOURCES,
  SOURCES_IN_FLIGHT,
} from './source-filters';
import { isEngineSourceType } from '@workspace/schemas/engine-sources';
import type { SparkConfig } from './utils/spark-connection';

/**
 * Round-trip the config through JSON serialization to:
 *  1. Produce a plain, structurally clean object (no undefined values, etc.)
 *  2. Validate the object is fully serializable before it reaches the Prisma
 *     query engine — guarding against the rare Bun/Prisma-engine issue where
 *     large JSONB parameter values arrive truncated at PostgreSQL (P2028-adjacent).
 *
 * Throws InternalServerErrorException if the config cannot be cleanly
 * serialized, rather than letting a cryptic "invalid input syntax for type json"
 * propagate from PostgreSQL.
 */
function assertSerializableConfig(
  config: Record<string, unknown>,
): Prisma.InputJsonObject {
  let serialized: string;
  try {
    serialized = JSON.stringify(config);
  } catch (err) {
    throw new InternalServerErrorException(
      `Source config could not be serialized to JSON: ${String(err)}`,
    );
  }
  try {
    return JSON.parse(serialized) as Prisma.InputJsonObject;
  } catch (err) {
    throw new InternalServerErrorException(
      `Source config produced invalid JSON during serialization — this is a bug: ${String(err)}`,
    );
  }
}

/**
 * Ids per `deleteMany` when clearing edges for purged assets. Postgres has a
 * hard parameter ceiling and a whole-source purge can name tens of thousands
 * of assets, so the delete is chunked rather than sent as one enormous IN.
 */
const PURGE_EDGE_CHUNK = 500;

function chunkIds(ids: string[], size: number): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

@Injectable()
export class SourceService {
  private readonly logger = new Logger(SourceService.name);

  constructor(
    private prisma: PrismaService,
    private maskedConfigCryptoService: MaskedConfigCryptoService,
    private runnerLogStorage: RunnerLogStorageService,
    private correlationJobs: CorrelationJobScheduler,
    @Optional() private sourceFileStorage?: SourceFileStorageService,
  ) {}

  generateId(data: any): string {
    const { config, type } = data;
    // Generate stable hash from canonical source config payload
    const connectionInfo = {
      config,
      type,
    };

    const sortedStr = JSON.stringify(
      connectionInfo,
      Object.keys(connectionInfo).sort(),
    );
    const hash = crypto.createHash('sha256').update(sortedStr).digest();
    return hash
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
  }

  source(
    sourceWhereUniqueInput: Prisma.SourceWhereUniqueInput,
  ): Promise<Source | null> {
    return this.prisma.source.findUnique({
      where: sourceWhereUniqueInput,
    });
  }

  sources(params: {
    skip?: number;
    take?: number;
    cursor?: Prisma.SourceWhereUniqueInput;
    where?: Prisma.SourceWhereInput;
    orderBy?: Prisma.SourceOrderByWithRelationInput;
  }): Promise<Source[]> {
    const { skip, take, cursor, where, orderBy } = params;
    return this.prisma.source.findMany({
      skip,
      take,
      cursor,
      where,
      orderBy,
    });
  }

  createSource(data: Prisma.SourceCreateInput): Promise<Source> {
    return this.prisma.source.create({
      data,
    });
  }

  async createFromConfig(createSourceDto: {
    config: Record<string, unknown>;
    type: string;
    name?: string;
    description?: string;
    storagePlaceId?: string | null;
  }): Promise<Source> {
    const { config, type, name: providedName, description } = createSourceDto;
    const assetType = this.asAssetType(type);
    if (assetType === AssetType.DATA_PRODUCT) {
      // Built in, one per workspace (docs/prd/DP-data-products.md).
      throw new ConflictException(
        'Data products is a built-in source of every workspace: it cannot be created.',
      );
    }
    if (assetType === AssetType.WORKFLOW) {
      throw new ConflictException(
        'A workflow makes its own source: create the workflow instead.',
      );
    }
    const fallbackSuffix = crypto.randomUUID().split('-')[0];
    const name = providedName || `${type}_${fallbackSuffix}`;
    const normalizedConfigForStorage = normalizeSourceConfig(type, config);

    const normalizedIncomingConfig =
      this.maskedConfigCryptoService.decryptMaskedConfig(
        normalizedConfigForStorage,
      );
    const encryptedConfig = this.maskedConfigCryptoService.encryptMaskedConfig(
      normalizedIncomingConfig,
    );

    return this.prisma.source.create({
      data: {
        name,
        description: description ?? null,
        type: assetType,
        config: assertSerializableConfig(encryptedConfig),
        storagePlaceId: createSourceDto.storagePlaceId ?? null,
      },
    });
  }

  async updateFromConfig(
    sourceId: string,
    updateSourceDto: {
      name?: string;
      description?: string;
      type?: string;
      config?: Record<string, any>;
      storagePlaceId?: string | null;
    },
  ): Promise<Source> {
    const updateData: Prisma.SourceUncheckedUpdateInput = {};
    const redefined =
      updateSourceDto.config !== undefined ||
      updateSourceDto.type !== undefined;
    const existing = redefined
      ? await this.prisma.source.findUnique({
          where: { id: sourceId },
          select: { type: true, config: true },
        })
      : null;

    if (updateSourceDto.storagePlaceId !== undefined) {
      updateData.storagePlaceId = updateSourceDto.storagePlaceId;
    }

    if (updateSourceDto.name !== undefined) {
      updateData.name = updateSourceDto.name;
    }

    if (updateSourceDto.description !== undefined) {
      updateData.description = updateSourceDto.description;
    }

    if (updateSourceDto.type !== undefined) {
      updateData.type = this.asAssetType(updateSourceDto.type);
    }

    if (updateSourceDto.config !== undefined) {
      // A full-config update (this endpoint, and the web UI's generic "Edit
      // Source" save) never receives existing secret/credential VALUES back
      // -- they are write-only -- so it can only resupply a leaf it actually
      // has a fresh value for. Merge onto the stored `masked` section rather
      // than replacing it outright, or saving anything about a source wipes
      // every credential on it. See mergeMaskedConfig's docstring.
      const mergedConfig: Record<string, unknown> = mergeEncryptedConfigs(
        existing?.config as Record<string, unknown> | undefined,
        updateSourceDto.config as Record<string, unknown>,
      );
      const encryptedConfig =
        this.maskedConfigCryptoService.encryptMaskedConfig(mergedConfig);
      updateData.config = assertSerializableConfig(encryptedConfig);
    }

    if (existing) {
      await this.assertKeepsStorage(sourceId, existing, {
        type: (updateData.type as AssetType | undefined) ?? existing.type,
        config: updateData.config ?? existing.config,
      });
    }

    const source = await this.prisma.source.update({
      where: { id: sourceId },
      data: updateData,
    });
    return source;
  }

  /**
   * Results and uploads are found through the connection of the source they
   * are kept in. Pointed elsewhere, they and the Data Products built on them
   * would stop opening, and nobody would be told.
   */
  private async assertKeepsStorage(
    sourceId: string,
    before: Pick<Source, 'type' | 'config'>,
    after: { type: AssetType; config: unknown },
  ): Promise<void> {
    const problem = storageChangeProblem(before, after);
    if (!problem) return;
    const kept = keptThere(await storageUse(this.prisma, sourceId));
    if (kept) {
      throw new ConflictException(
        `This source keeps ${kept}, which would no longer open. ${problem}`,
      );
    }
  }

  async updateSource(params: {
    where: Prisma.SourceWhereUniqueInput;
    data: Prisma.SourceUpdateInput;
  }): Promise<Source> {
    const { where, data } = params;
    await this.assertNotBuiltIn(where);
    const source = await this.prisma.source.update({
      data,
      where,
    });
    return source;
  }

  decryptSourceConfig(config: unknown): Record<string, unknown> {
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      return {};
    }
    return this.maskedConfigCryptoService.decryptMaskedConfig(
      config as Record<string, unknown>,
    );
  }

  /**
   * Persist the opaque notebook sampling cursor for a CUSTOM source. The value
   * is notebook-defined and never interpreted here; it is injected into the
   * next run so extraction resumes where it left off.
   */
  updateSamplingCursor(
    sourceId: string,
    samplingCursor: Record<string, unknown> | null | undefined,
  ): Promise<Source> {
    return this.prisma.source.update({
      where: { id: sourceId },
      data: {
        samplingCursor:
          samplingCursor === undefined
            ? Prisma.DbNull
            : (samplingCursor as Prisma.InputJsonValue),
      },
    });
  }

  /**
   * Record the settings a source's cursor now stands for (see
   * `computeSamplingFingerprint`). Reported by a run when it finishes.
   */
  async acknowledgeSamplingFingerprint(
    sourceId: string,
    fingerprint: string,
  ): Promise<void> {
    await this.prisma.source.updateMany({
      where: { id: sourceId },
      data: { samplingCursorFingerprint: fingerprint },
    });
  }

  /**
   * Remember which detectors ended a run degraded (scan-cache identity keys),
   * or clear the memory with null. The finalize handler, not the sweep,
   * owns this: a degraded run keeps advancing, and the first later run that
   * completes with none of the remembered detectors degraded drops the
   * cursor once so the skipped assets are retried.
   */
  updateDegradedDetectors(
    sourceId: string,
    keys: string[] | null,
  ): Promise<Source> {
    return this.prisma.source.update({
      where: { id: sourceId },
      data: {
        degradedDetectors:
          keys === null ? Prisma.DbNull : (keys as Prisma.InputJsonValue),
      },
    });
  }

  /**
   * The built-in source of Data Products (docs/prd/DP-data-products.md)
   * exists in every workspace, always: nobody deletes, renames or edits it.
   */
  async assertNotBuiltIn(where: Prisma.SourceWhereUniqueInput): Promise<void> {
    const source = await this.prisma.source.findUnique({
      where,
      select: { type: true },
    });
    if (source?.type === AssetType.DATA_PRODUCT) {
      throw new ConflictException(
        'Data products is a built-in source of every workspace: it cannot be changed or deleted.',
      );
    }
    if (source?.type === AssetType.WORKFLOW) {
      throw new ConflictException(
        'This source holds the results of a workflow: change or delete the workflow instead.',
      );
    }
  }

  /**
   * Refuse to delete a governed source (GOV §4): one with an open owner, or
   * with an asset that has one. Deleting it would hard-delete governed
   * assets; their owners are removed first, deliberately, on the Governance
   * tab. Callers check before anything else (a schedule removed, logs gone).
   */
  async assertSourceDeletable(sourceId: string): Promise<void> {
    await this.assertNotBuiltIn({ id: sourceId });
    const running = await this.prisma.workflow.findMany({
      where: { engineSourceId: sourceId },
      select: { name: true },
      orderBy: { name: 'asc' },
      take: 5,
    });
    if (running.length) {
      throw new ConflictException(
        `Workflows run on this source: ${running.map(({ name }) => name).join(', ')}. Choose another place under "Runs on" in their settings first.`,
      );
    }
    const kept = storageUseRefusal(await storageUse(this.prisma, sourceId));
    if (kept) throw new ConflictException(kept);
    const governed = await governedAssetWhere(this.prisma);
    if (!governed) return;
    const [sourceOwners, assets] = await Promise.all([
      this.prisma.governanceRole.count({
        where: {
          scopeType: 'SOURCE',
          scopeId: sourceId,
          role: 'OWNER',
          dateOut: null,
        },
      }),
      this.prisma.asset.count({ where: { AND: [{ sourceId }, governed] } }),
    ]);
    if (sourceOwners > 0) {
      throw new ConflictException(
        'This source has an owner, so it and its assets are governed and are ' +
          'never deleted. Remove the owner on its Governance tab first.',
      );
    }
    if (assets > 0) {
      throw new ConflictException(
        `${assets} asset(s) of this source have an owner, so they are governed ` +
          'and are never deleted. Remove their owners on their Governance tabs first.',
      );
    }
  }

  async deleteSource(where: Prisma.SourceWhereUniqueInput): Promise<Source> {
    const existing = await this.prisma.source.findUnique({
      where,
      select: { id: true },
    });
    if (existing) await this.assertSourceDeletable(existing.id);
    return this.removeSource(where);
  }

  /** Deletes a source and all it left behind; the caller decided it may go. */
  async removeSource(where: Prisma.SourceWhereUniqueInput): Promise<Source> {
    const existing = await this.prisma.source.findUnique({
      where,
      select: { id: true },
    });
    const sourceId = existing?.id;
    if (!sourceId) {
      return this.prisma.source.delete({ where });
    }
    const sourceRunners = await this.prisma.runner.findMany({
      where: { sourceId },
      select: { id: true },
    });

    const uploadedFileKeys =
      (await this.prisma.uploadedSourceFile
        ?.findMany({
          where: { sourceId, storageKey: { not: null } },
          select: { storageKey: true },
        })
        .then((rows) =>
          rows
            .map((row) => row.storageKey)
            .filter((key): key is string => Boolean(key)),
        )) ?? [];

    for (const { id } of sourceRunners) {
      try {
        await this.runnerLogStorage.deleteRunnerLogs(sourceId, id);
      } catch (error) {
        this.logger.error(
          `Failed to delete runner logs for runner ${id} before deleting source ${sourceId}: ${String(error)}`,
        );
        throw error;
      }
    }

    // The assets cascade with the source, but `edges` carries no foreign key
    // (an endpoint can be an external URN), so the links that named them —
    // lineage, duplicates, and links people drew — go in the same transaction.
    // Two statements, one per side: an OR across both would not use either
    // endpoint index.
    const deleted = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        DELETE FROM edges e USING assets a
         WHERE a.source_id = ${sourceId}
           AND e.from_type = 'asset' AND e.from_id = a.id`;
      await tx.$executeRaw`
        DELETE FROM edges e USING assets a
         WHERE a.source_id = ${sourceId}
           AND e.to_type = 'asset' AND e.to_id = a.id`;
      // What this source's notebooks linked on other sources' assets goes with
      // it; its tags are findings and cascade through their own foreign key.
      await tx.$executeRaw`
        DELETE FROM edges WHERE asserted_by_source_id = ${sourceId}`;
      // Buckets of it that were tested once and hold nothing.
      await tx.storagePlace.deleteMany({ where: { sourceId } });
      return tx.source.delete({ where });
    });

    if (this.sourceFileStorage) {
      for (const key of uploadedFileKeys) {
        await this.sourceFileStorage.delete(key).catch((error) => {
          this.logger.warn(
            `Failed to delete uploaded source file ${key} for deleted source ${sourceId}: ${String(error)}`,
          );
        });
      }
    }

    await this.correlationJobs.scheduleFull('source deleted');
    return deleted;
  }

  /**
   * Permanently delete every finding of a source (all statuses). Evidence
   * analyses and extractions cascade via FK; case-evidence snapshots survive
   * by design. Correlation fingerprints are derived from findings, so a full
   * background recompute is scheduled afterwards — content embeddings are
   * content-addressed and need no rebalancing.
   */
  async purgeFindings(sourceId: string): Promise<{ purgedFindings: number }> {
    const source = await this.prisma.source.findUnique({
      where: { id: sourceId },
      select: { id: true },
    });
    if (!source) {
      throw new NotFoundException(`Source with ID ${sourceId} not found`);
    }

    const result = await this.prisma.finding.deleteMany({
      where: { sourceId },
    });

    this.logger.warn(
      `Purged ${result.count} finding(s) from source ${sourceId}; scheduling correlation recompute.`,
    );

    await this.correlationJobs.scheduleFull('source findings purged');

    return { purgedFindings: result.count };
  }

  /**
   * What a source's notebooks put onto assets of other sources: tags (kind
   * "tags") or links (kind "edges"), one page by cursor.
   */
  async listAugmentations(
    sourceId: string,
    kind: 'tags' | 'edges',
    limit = 100,
    cursor?: string,
  ): Promise<{
    items: Array<Record<string, unknown>>;
    nextCursor: string | null;
  }> {
    const take = Math.min(Math.max(Math.trunc(limit) || 100, 1), 1000);
    const after = cursor ?? '';
    const rows =
      kind === 'tags'
        ? await this.prisma.$queryRaw<
            Array<Record<string, unknown> & { id: string }>
          >`
            SELECT f.id, f.asset_id AS "assetId", a.name AS "assetName",
                   f.source_id AS "targetSourceId", s.name AS "targetSourceName",
                   f.custom_detector_key AS "tagKey",
                   f.metadata ->> 'tag_value' AS value,
                   f.severity::text AS severity, f.status::text AS status,
                   f.asserted_by_runner_id AS "runnerId"
            FROM findings f
            JOIN assets a ON a.id = f.asset_id
            JOIN sources s ON s.id = f.source_id
            WHERE f.asserted_by_source_id = ${sourceId} AND f.id > ${after}
            ORDER BY f.id LIMIT ${take + 1}`
        : await this.prisma.$queryRaw<
            Array<Record<string, unknown> & { id: string }>
          >`
            SELECT e.id, e.from_type AS "fromType", e.from_id AS "fromId",
                   e.to_type AS "toType", e.to_id AS "toId",
                   e.relation_type AS "relationType",
                   e.asserted_by_runner_id AS "runnerId",
                   e.last_seen_at AS "lastSeenAt"
            FROM edges e
            WHERE e.asserted_by_source_id = ${sourceId} AND e.id > ${after}
            ORDER BY e.id LIMIT ${take + 1}`;
    const page = rows.slice(0, take);
    return {
      items: page,
      nextCursor:
        rows.length > take ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  /**
   * Take back everything a source's notebooks put onto other sources' assets:
   * its tags resolve, its links go. Anything a connector or a person wrote is
   * untouched. The source's next augmenting run asserts again what it still
   * means.
   */
  async retractAugmentations(
    sourceId: string,
  ): Promise<{ retiredTags: number; retiredEdges: number }> {
    const source = await this.prisma.source.findUnique({
      where: { id: sourceId },
      select: { id: true },
    });
    if (!source) {
      throw new NotFoundException(`Source with ID ${sourceId} not found`);
    }
    const retiredTags = await this.prisma.$executeRaw`
      UPDATE findings SET status = 'RESOLVED'::"FindingStatus", resolved_at = now(),
             resolution_reason = 'Retracted: the source that tagged it was asked to take its tags back',
             updated_at = now()
       WHERE asserted_by_source_id = ${sourceId} AND status = 'OPEN'::"FindingStatus"`;
    const retiredEdges = await this.prisma.$executeRaw`
      DELETE FROM edges WHERE asserted_by_source_id = ${sourceId}
        AND origin <> 'MANUAL'::"EdgeOrigin"`;
    return { retiredTags, retiredEdges };
  }

  /**
   * Retire a source's assets — all of them, or the subset a predicate names.
   *
   * The predicate exists because "the connector no longer produces this" has no
   * other expression. Assets are retired when a scan sees the source's *whole*
   * scope and finds them gone, so a connector whose scope is a rotating sample
   * (a different window every run) can never trigger deletion on its own: the
   * platform cannot tell "no longer produced" from "not in this run's cohort",
   * and guessing wrong in the deleting direction is far worse than leaving
   * strays. When a connector genuinely narrows — one source split into two —
   * the assets it used to make stay behind forever, get re-paired by the
   * correlation engine (correctly: they really are duplicates now), and the
   * only remedy used to be all-or-nothing. Retiring 372 stale financial-year
   * records meant also destroying 1,352 good document assets and waiting out a
   * full re-ingest.
   *
   * `dryRun` answers "what would this take with it" before anything is
   * destroyed, which is the difference between a usable predicate and a loaded
   * gun. With no predicate the behaviour is the original: everything.
   *
   * Deleted for good: findings, extractions, correlation values, signatures,
   * cluster memberships and chunks cascade via FK, and the correlation
   * fingerprints are recomputed in the background. Governed assets (GOV §4,
   * an owner on them or their source) are never purged: they are kept and
   * counted in `keptGoverned`.
   */
  async purgeAssets(
    sourceId: string,
    predicate?: PurgeSourceAssetsQueryDto,
  ): Promise<PurgeSourceAssetsResponseDto> {
    const source = await this.prisma.source.findUnique({
      where: { id: sourceId },
      select: { id: true, type: true },
    });
    if (!source) {
      throw new NotFoundException(`Source with ID ${sourceId} not found`);
    }

    const { where: matching, applied } = this.buildPurgeWhere(
      sourceId,
      predicate,
    );
    const dryRun = predicate?.dryRun === true;

    // Governed assets (an owner on them or their source) are never purged,
    // nor any with a row filter, a column setting or a steward: their
    // protections would cascade away and a re-scan would bring the asset
    // back without them. They stay, and the response says how many.
    const kept = await protectedAssetWhere(this.prisma);
    const keptGoverned = await this.prisma.asset.count({
      where: { AND: [matching, kept] },
    });
    const where: Prisma.AssetWhereInput = { AND: [matching, { NOT: kept }] };

    if (dryRun) {
      const purgeable = await this.prisma.asset.count({ where });
      return {
        purgedAssets: 0,
        matchedAssets: purgeable + keptGoverned,
        keptGoverned,
        dryRun: true,
        predicate: applied,
      };
    }

    // Collect the ids BEFORE deleting: `edges` is polymorphic (an endpoint can
    // be an unresolved external URN) so it carries no foreign key to assets,
    // and nothing else removes an edge when the asset it names goes away. A
    // stale edge is not inert — the review index derives lineage profiles from
    // edge endpoints and writes them to a table that DOES have the foreign
    // key, so one orphan permanently fails the rebuild for the whole namespace.
    const doomed = await this.prisma.asset.findMany({
      where,
      select: { id: true },
    });
    const doomedIds = doomed.map((a) => a.id);

    const result = await this.prisma.asset.deleteMany({ where });

    let edgesRemoved = 0;
    for (const slice of chunkIds(doomedIds, PURGE_EDGE_CHUNK)) {
      const removed = await this.prisma.edge.deleteMany({
        where: {
          OR: [
            { fromType: 'asset', fromId: { in: slice } },
            { toType: 'asset', toId: { in: slice } },
          ],
        },
      });
      edgesRemoved += removed.count;
    }
    if (edgesRemoved > 0) {
      this.logger.warn(
        `Removed ${edgesRemoved} edge(s) that named the purged assets.`,
      );
    }

    this.logger.warn(
      `Purged ${result.count} asset(s) (with findings) from source ${sourceId}` +
        (Object.keys(applied).length > 0
          ? ` matching ${JSON.stringify(applied)}`
          : ' (entire source)') +
        '; scheduling correlation recompute.',
    );

    await this.correlationJobs.scheduleFull('source assets purged');

    if (keptGoverned > 0) {
      this.logger.warn(
        `Kept ${keptGoverned} governed asset(s) of source ${sourceId}.`,
      );
    }

    return {
      purgedAssets: result.count,
      matchedAssets: result.count + keptGoverned,
      keptGoverned,
      dryRun: false,
      predicate: applied,
    };
  }

  /**
   * Translate a purge predicate into a `where`, echoing back what it understood.
   *
   * The echo is not decoration. Query strings arrive untyped and there is no
   * global ValidationPipe, so a misspelled parameter would otherwise be
   * silently ignored — and an ignored predicate on a delete means deleting the
   * whole source. Anything unrecognised is rejected rather than dropped.
   */
  private buildPurgeWhere(
    sourceId: string,
    predicate?: PurgeSourceAssetsQueryDto,
  ): { where: Prisma.AssetWhereInput; applied: Record<string, unknown> } {
    const where: Prisma.AssetWhereInput = { sourceId };
    const applied: Record<string, unknown> = {};
    if (!predicate) return { where, applied };

    const text = (value: unknown): string | undefined => {
      if (typeof value !== 'string') return undefined;
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    };

    const externalIdPrefix = text(predicate.externalIdPrefix);
    if (externalIdPrefix) {
      // `metadata.external_id` is the id the connector itself used —
      // a notebook's `Asset(id="fin-<fn>-<year>")` — which is the only handle
      // an author can reason about. `hash` is derived from it and unreadable.
      where.metadata = {
        path: ['external_id'],
        string_starts_with: externalIdPrefix,
      };
      applied.externalIdPrefix = externalIdPrefix;
    }

    const assetKind = text(predicate.assetKind);
    if (assetKind) {
      where.assetType = assetKind;
      applied.assetKind = assetKind;
    }

    const namePrefix = text(predicate.namePrefix);
    if (namePrefix) {
      where.name = { startsWith: namePrefix };
      applied.namePrefix = namePrefix;
    }

    const urnPrefix = text(predicate.urnPrefix);
    if (urnPrefix) {
      where.urn = { startsWith: urnPrefix };
      applied.urnPrefix = urnPrefix;
    }

    const notScannedSinceRaw = text(predicate.notScannedSince);
    if (notScannedSinceRaw) {
      const cutoff = new Date(notScannedSinceRaw);
      if (Number.isNaN(cutoff.getTime())) {
        throw new BadRequestException(
          `notScannedSince must be an ISO-8601 timestamp, got '${notScannedSinceRaw}'.`,
        );
      }
      // Use lastDiscoveredAt (when the asset was last seen in the source),
      // falling back to lastScannedAt only when lastDiscoveredAt is unset
      // (legacy rows ingested before lastDiscoveredAt existed). This keeps
      // active SKIPPED assets (discovered today, never content-scanned) and
      // still-listed assets with an older content scan out of stale purges.
      where.OR = [
        { lastDiscoveredAt: { lt: cutoff } },
        { lastDiscoveredAt: null, lastScannedAt: { lt: cutoff } },
        { lastDiscoveredAt: null, lastScannedAt: null },
      ];
      applied.notScannedSince = cutoff.toISOString();
    }

    return { where, applied };
  }

  async searchSources(
    request: SearchSourcesRequestDto,
  ): Promise<SearchSourcesResponseDto> {
    const { filters, page } = request;
    const skip = page?.skip ?? 0;
    const limit = page?.limit ?? 25;
    const sortBy = page?.sortBy ?? SearchSourcesSortBy.CREATED_AT;
    const sortOrder = (
      page?.sortOrder ?? SearchSourcesSortOrder.DESC
    ).toLowerCase() as Prisma.SortOrder;

    // Built-in sources are listed on the Data Products (RFC-DP-001) and
    // Workflows pages, not among the sources people connect and scan. A type
    // filter below replaces this.
    const where: Prisma.SourceWhereInput = { ...LISTED_SOURCES };

    if (filters?.search) {
      where.name = { contains: filters.search, mode: 'insensitive' };
    }

    if (filters?.type?.length) {
      where.type = { in: filters.type };
    }

    if (filters?.status?.length) {
      where.runnerStatus = { in: filters.status };
    }

    if (filters?.scanned) where.AND = [CONNECTED_SOURCES];

    const orderBy: Prisma.SourceOrderByWithRelationInput = {};
    switch (sortBy) {
      case SearchSourcesSortBy.NAME:
        orderBy.name = sortOrder;
        break;
      case SearchSourcesSortBy.TYPE:
        orderBy.type = sortOrder;
        break;
      case SearchSourcesSortBy.STATUS:
        orderBy.runnerStatus = sortOrder;
        break;
      case SearchSourcesSortBy.CREATED_AT:
        orderBy.createdAt = sortOrder;
        break;
      case SearchSourcesSortBy.UPDATED_AT:
        orderBy.updatedAt = sortOrder;
        break;
      case SearchSourcesSortBy.LAST_RUN_AT:
        orderBy.lastRunAt = sortOrder;
        break;
      default:
        orderBy.createdAt = 'desc';
    }

    const [sources, filteredTotal, scannedTotal, allStatusGroups] =
      await Promise.all([
        this.prisma.source.findMany({
          where,
          skip,
          take: limit,
          orderBy,
          include: {
            runners: {
              orderBy: { triggeredAt: 'desc' },
              take: 1,
            },
          },
        }),
        this.prisma.source.count({ where }),
        this.prisma.source.count({
          where: { AND: [where, CONNECTED_SOURCES] },
        }),
        this.prisma.source.groupBy({
          by: ['runnerStatus'],
          where: CONNECTED_SOURCES,
          _count: { id: true },
        }),
      ]);

    let healthy = 0;
    let errors = 0;
    let running = 0;
    let grandTotal = 0;

    for (const group of allStatusGroups) {
      grandTotal += group._count.id;
      if (group.runnerStatus === RunnerStatus.COMPLETED) {
        healthy += group._count.id;
      } else if (group.runnerStatus === RunnerStatus.ERROR) {
        errors += group._count.id;
      } else if (group.runnerStatus === SOURCES_IN_FLIGHT.runnerStatus) {
        running += group._count.id;
      }
    }

    const items: SearchSourceItemDto[] = sources.map((source) => {
      const runner = source.runners[0] ?? null;
      const latestRunner: LatestRunnerSummaryDto | null = runner
        ? {
            id: runner.id,
            status: runner.status,
            startedAt: runner.startedAt,
            completedAt: runner.completedAt,
            durationMs: runner.durationMs,
            assetsCreated: runner.assetsCreated,
            assetsUpdated: runner.assetsUpdated,
            assetsUnchanged: runner.assetsUnchanged,
            assetsDeleted: runner.assetsDeleted,
            totalFindings: runner.totalFindings,
            errorMessage: runner.errorMessage,
            triggeredAt: runner.triggeredAt,
          }
        : null;

      // Requesting a run claims the source as RUNNING so nothing else can
      // start it, but the run itself waits in the queue as PENDING until a
      // concurrency slot frees up. Report what the run is actually doing so a
      // queued scan is not shown as running.
      const runnerStatus =
        source.runnerStatus === RunnerStatus.RUNNING &&
        runner?.status === RunnerStatus.PENDING
          ? RunnerStatus.PENDING
          : source.runnerStatus;

      return {
        id: source.id,
        name: source.name,
        description: source.description,
        type: source.type,
        runnerStatus,
        latestRunner,
        engineConnection: engineConnection(source),
        createdAt: source.createdAt,
        updatedAt: source.updatedAt,
        scheduleEnabled: source.scheduleEnabled,
        scheduleCron: source.scheduleCron,
        scheduleTimezone: source.scheduleTimezone,
      };
    });

    return {
      items,
      total: filteredTotal,
      scannedTotal,
      skip,
      limit,
      totals: {
        total: grandTotal,
        healthy,
        errors,
        running,
      },
    };
  }

  private asAssetType(type: string): AssetType {
    if ((Object.values(AssetType) as string[]).includes(type)) {
      return type as AssetType;
    }
    throw new BadRequestException(`Unsupported source type: ${type}`);
  }
}

/** Address and version of a source that runs code; neither is encrypted. */
function engineConnection(source: { type: AssetType; config: unknown }) {
  if (!isEngineSourceType(source.type)) return null;
  const required = (source.config as SparkConfig | null)?.required;
  return {
    address: required?.address ?? '',
    version: required?.spark_version ?? null,
  };
}

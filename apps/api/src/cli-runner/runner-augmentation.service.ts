import { BadRequestException, Injectable } from '@nestjs/common';

import { columnsOf } from '../governance/governance-columns.service';
import { GraphService } from '../graph.service';
import { tryNormalizeUrn } from '../graph/urn';
import { PrismaService } from '../prisma.service';
import {
  ScanTagsService,
  type ScanTag,
  type ScanTagDefinition,
} from '../tags/scan-tags.service';
import { TagProblems, type TagProblem } from '../tags/tag-problems';
import { generateDetectionIdentity } from '../utils/detection-identity';
import {
  QUERY_MAX_LIMIT,
  raw,
  requireRunningRunner,
} from './runner-query-common';

/** Writes per call. A notebook batches; the cap keeps one request bounded. */
export const AUGMENTATION_MAX_BATCH = QUERY_MAX_LIMIT;

/** Most severe last, so a higher index is a higher severity. */
const SEVERITY_ASC = ['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export interface AugmentationTagInput extends ScanTag {
  assetId: string;
  severity?: string | null;
}

export interface AugmentationEdgeInput {
  fromId?: string;
  toId?: string;
  fromUrn?: string;
  toUrn?: string;
  relationType: string;
  relationClass?: string;
  method?: string;
  confidence?: number;
  evidence?: Record<string, unknown>;
}

export interface AugmentationResult {
  written: number;
  /** Rows a connector, a person or another source already owns; left alone. */
  skipped?: number;
  /** Rows that could not be placed, e.g. an asset linked to itself. */
  dropped?: number;
  /** Why tags were skipped, once per tag and reason. */
  problems?: TagProblem[];
}

export interface AugmentationFinishResult {
  retiredTags: number;
  retiredEdges: number;
}

/**
 * What a running notebook may WRITE onto assets of other sources: tags (and the
 * findings of tags that report them) and links (edges, glossary links too).
 *
 * Every row carries its author — the notebook's source and run — so the
 * author's next complete run retires exactly what it stopped asserting
 * (`finish`) and nothing a connector, a person or another source wrote. The
 * author comes from the run the request is made for, never from the body.
 */
@Injectable()
export class RunnerAugmentationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly graph: GraphService,
    private readonly scanTags: ScanTagsService,
  ) {}

  /**
   * `ctx.tag()`. What is right is saved, what is not is skipped and named in
   * `problems`: one wrong key must not cost a scan its other tags. Only a
   * request that cannot be read is refused.
   */
  async tags(runnerId: string, body: unknown): Promise<AugmentationResult> {
    const runner = await requireRunningRunner(this.prisma, runnerId, 'written');
    const said = batch(raw(body).tags, 'tags').map(parseTag);
    if (said.length === 0) return { written: 0, skipped: 0, problems: [] };
    const run = { sourceId: runner.sourceId, runnerId: runner.id };
    const problems = new TagProblems();

    const ids = [...new Set(said.map((tag) => tag.assetId))];
    const withColumns = said.some((tag) => tag.column);
    const assets = await this.prisma.asset.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, sourceId: true, metadata: withColumns },
    });
    const byId = new Map(assets.map((asset) => [asset.id, asset]));
    const missing = ids.filter((id) => !byId.has(id)).length;
    if (missing) problems.add({ reason: 'missing_asset', count: missing });
    const tagsOf = new Map<string, AugmentationTagInput[]>();
    for (const tag of said)
      tagsOf.set(tag.assetId, [...(tagsOf.get(tag.assetId) ?? []), tag]);
    const others = assets.filter((asset) => {
      if (asset.sourceId !== runner.sourceId) return true;
      problems.add({ reason: 'own_asset', names: [asset.name] });
      return false;
    });

    const written = await this.prisma.$transaction(
      async (tx) => {
        const changes = await this.scanTags.check(
          tx,
          run,
          others.map((asset) => ({
            id: asset.id,
            name: asset.name,
            columns: columnsOf(asset.metadata).map((column) => column.name),
            said: tagsOf.get(asset.id)!,
            // A notebook may say more about the asset in its next call.
            complete: false,
          })),
          problems,
          { otherSources: true },
        );
        const now = new Date();
        for (const { tag, said, assetId, value, reports } of changes.accepted) {
          if (!reports) continue;
          const { severity } = said as AugmentationTagInput;
          const row = findingOf(tag, assetId, value, severity, run.sourceId);
          const common = {
            severity: row.severity as never,
            matchedContent: row.text,
            metadata: row.metadata,
            runnerId: null,
            assertedByRunnerId: runner.id,
            lastDetectedAt: now,
            customDetectorId: tag.id,
            customDetectorName: tag.name,
          };
          await tx.finding.upsert({
            where: { detectionIdentity: row.identity },
            create: {
              ...common,
              detectionIdentity: row.identity,
              assetId,
              sourceId: byId.get(assetId)!.sourceId,
              assertedBySourceId: runner.sourceId,
              detectorType: 'CUSTOM',
              findingType: row.findingType,
              category: 'CLASSIFICATION',
              confidence: 1,
              customDetectorKey: tag.key,
              detectedAt: now,
              firstDetectedAt: now,
            },
            // A person's ruling on a tag (resolved, false positive) stands; a
            // re-assertion refreshes the value and the run, not the status.
            update: common,
          });
        }
        await this.scanTags.write(tx, run, changes);
        return changes.accepted.length;
      },
      { timeout: 55_000, maxWait: 5_000 },
    );
    return {
      written,
      skipped: said.length - written,
      problems: problems.list(),
    };
  }

  async edges(runnerId: string, body: unknown): Promise<AugmentationResult> {
    const runner = await requireRunningRunner(this.prisma, runnerId, 'written');
    const list = batch(raw(body).edges, 'edges');
    if (list.length === 0) return { written: 0 };
    const edges = list.map(parseEdge);
    // A URN that cannot be read would be dropped by the graph and look, in the
    // counts, like a row someone else owns. Say so up front instead.
    const badUrns = edges
      .flatMap((e) => [e.fromUrn, e.toUrn])
      .filter((urn): urn is string => Boolean(urn) && !tryNormalizeUrn(urn));
    if (badUrns.length > 0) {
      throw new BadRequestException(
        `Not a valid URN: ${[...new Set(badUrns)].slice(0, 5).join(', ')}. Use an asset's urn, or term://glossary/<key>.`,
      );
    }

    const ids = [
      ...new Set(
        edges
          .flatMap((e) => [e.fromId, e.toId])
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    if (ids.length > 0) {
      const found = await this.prisma.asset.findMany({
        where: { id: { in: ids } },
        select: { id: true },
      });
      const have = new Set(found.map((asset) => asset.id));
      const missing = ids.filter((id) => !have.has(id));
      if (missing.length > 0) {
        throw new BadRequestException(
          `No such asset in this namespace: ${missing.slice(0, 5).join(', ')}.`,
        );
      }
    }

    const result = await this.graph.upsertEdges(
      {
        sourceId: runner.sourceId,
        edges: edges.map((e) => ({
          fromType: 'asset',
          toType: 'asset',
          ...e,
        })),
      },
      { sourceId: runner.sourceId, runnerId: runner.id },
    );
    return {
      written: result.upserted,
      // Rows another owner holds: sent, valid, and left as they were.
      skipped: Math.max(
        0,
        edges.length - result.upserted - (result.dropped ?? 0),
      ),
      // Rows the graph could not place (an asset linked to itself).
      dropped: result.dropped ?? 0,
    };
  }

  /**
   * End of an augmentation: retire what this source asserted in an earlier run
   * and did not assert in this one. Called by the CLI only after the notebook
   * finished without error, abort or partial coverage — an interrupted run
   * says nothing about what should still hold.
   */
  async finish(runnerId: string): Promise<AugmentationFinishResult> {
    const runner = await requireRunningRunner(this.prisma, runnerId, 'written');
    const tags = await this.scanTags.withdraw({
      sourceId: runner.sourceId,
      runnerId: runner.id,
    });
    await this.prisma.$executeRaw`
      UPDATE findings
         SET status = 'RESOLVED'::"FindingStatus",
             resolved_at = now(),
             resolution_reason = 'No longer asserted by the source that tagged it',
             updated_at = now()
       WHERE asserted_by_source_id = ${runner.sourceId}
         AND asserted_by_runner_id <> ${runner.id}
         AND status = 'OPEN'::"FindingStatus"`;
    const edges = await this.prisma.$executeRaw`
      DELETE FROM edges
       WHERE asserted_by_source_id = ${runner.sourceId}
         AND asserted_by_runner_id <> ${runner.id}
         AND origin <> 'MANUAL'::"EdgeOrigin"`;
    return { retiredTags: tags, retiredEdges: edges };
  }
}

function batch(value: unknown, name: string): Record<string, unknown>[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > AUGMENTATION_MAX_BATCH) {
    throw new BadRequestException(
      `${name} must be a list of at most ${AUGMENTATION_MAX_BATCH} items; send more in further calls.`,
    );
  }
  return value.map((item) => raw(item));
}

function str(value: unknown, name: string, max = 500): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new BadRequestException(
      `${name} must be non-empty text of at most ${max} characters.`,
    );
  }
  return value.trim();
}

function parseTag(item: Record<string, unknown>): AugmentationTagInput {
  const column = typeof item.column === 'string' ? item.column : null;
  return {
    // Not checked for its form: an id that is none is an asset we do not have.
    assetId: str(item.assetId, 'tags[].assetId', 64),
    key: str(item.key, 'tags[].key', 200),
    value: item.value,
    column,
    several: item.several === true,
    ...(typeof item.text === 'string' ? { text: item.text } : {}),
    severity: typeof item.severity === 'string' ? item.severity : null,
  };
}

/**
 * The finding of a tag that reports one. One per asset, tag and author: a
 * changed value updates it, and two sources never share a row.
 */
function findingOf(
  tag: ScanTagDefinition,
  assetId: string,
  value: unknown,
  severity: string | null | undefined,
  sourceId: string,
) {
  const label = (tag.definition.label || tag.name || tag.key).trim();
  const text = tagText(value);
  const ceiling = severityName(tag.definition.severity) ?? 'MEDIUM';
  const asked = severity ? severityName(severity) : null;
  const applied =
    asked && SEVERITY_ASC.indexOf(asked) <= SEVERITY_ASC.indexOf(ceiling)
      ? asked
      : ceiling;
  const findingType = `tag:${label}`;
  return {
    findingType,
    text,
    severity: applied,
    identity: generateDetectionIdentity({
      assetId,
      detectorType: 'CUSTOM',
      findingType,
      matchedContent: text,
      customDetectorKey: tag.key,
      identityKey: `asserted:${sourceId}`,
    }),
    metadata: {
      runner: 'TAG',
      label,
      tag_key: tag.key,
      tag_value: text,
      asserted_by_source_id: sourceId,
      ...(applied !== ceiling ? { tag_severity: applied.toLowerCase() } : {}),
      ...(severity && applied !== asked
        ? { tag_severity_requested: severity.toUpperCase() }
        : {}),
    },
  };
}

/** A value as a finding shows it, the same as `tag_text` in the CLI. */
function tagText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) return value.map(tagText).join(', ');
  return JSON.stringify(value);
}

function parseEdge(item: Record<string, unknown>): AugmentationEdgeInput {
  const edge: AugmentationEdgeInput = {
    relationType: str(
      item.relationType,
      'edges[].relationType',
      50,
    ).toUpperCase(),
  };
  for (const name of ['fromId', 'toId', 'fromUrn', 'toUrn'] as const) {
    if (item[name] !== undefined && item[name] !== null)
      edge[name] = str(item[name], `edges[].${name}`);
  }
  if (!edge.fromId && !edge.fromUrn)
    throw new BadRequestException('Every edge needs a fromId or fromUrn.');
  if (!edge.toId && !edge.toUrn)
    throw new BadRequestException('Every edge needs a toId or toUrn.');
  if (typeof item.relationClass === 'string')
    edge.relationClass = item.relationClass;
  if (typeof item.method === 'string') edge.method = item.method;
  if (typeof item.confidence === 'number') edge.confidence = item.confidence;
  if (item.evidence && typeof item.evidence === 'object')
    edge.evidence = item.evidence as Record<string, unknown>;
  return edge;
}

function severityName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim().toUpperCase();
  return SEVERITY_ASC.includes(name) ? name : null;
}

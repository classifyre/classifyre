import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { FindingContentService } from '../finding-content/finding-content.service';
import type {
  AssetPairFieldDto,
  AssetPairMemberDto,
  AssetPairResponseDto,
} from '../dto/correlation-pair.dto';
import {
  CORRELATION_RELATION_TYPES,
  CorrelationService,
} from './correlation.service';
import { buildWaterfall } from './waterfall';

const ASSET_REL = 'asset';
/** Values read per asset for the comparison; a wide document has thousands. */
const VALUES_PER_SIDE_CAP = 500;
/** Values listed per label and side. */
const VALUES_SHOWN = 20;

/** A pair has no direction; the index stores exactly one order of it. */
export function canonicalPair(a: string, b: string): [string, string] {
  return a <= b ? [a, b] : [b, a];
}

/** Why two assets match, in the engine's own numbers. Read-only. */
@Injectable()
export class PairExplanationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly correlation: CorrelationService,
    @Optional() private readonly findingContent?: FindingContentService,
  ) {}

  async explain(one: string, other: string): Promise<AssetPairResponseDto> {
    const [aId, bId] = canonicalPair(one, other);
    if (aId === bId) throw new NotFoundException('A pair needs two assets');

    const signature = await this.prisma.correlationPairSignature.findUnique({
      where: { aId_bId: { aId, bId } },
    });
    if (!signature) throw new NotFoundException('These assets do not match');

    // The values are finding content: only for someone who reads all of it.
    const showValues = (await this.findingContent?.maySearchContent()) ?? true;
    const both = { in: [aId, bId] };
    const [assets, edge, profiles, values, lineageProfiles, config] =
      await Promise.all([
        this.prisma.asset.findMany({
          where: { id: both },
          select: {
            id: true,
            name: true,
            assetType: true,
            sourceId: true,
            externalUrl: true,
            source: { select: { name: true } },
          },
        }),
        // Filtered by relation type: a pair lineage explains has a FLOW edge
        // between the same ids too, and that one carries no scoring. Either
        // direction: the scorer writes an edge as its self-join produced it.
        this.prisma.edge.findFirst({
          where: {
            fromType: ASSET_REL,
            toType: ASSET_REL,
            relationType: { in: CORRELATION_RELATION_TYPES },
            origin: { not: 'MANUAL' },
            OR: [
              { fromId: aId, toId: bId },
              { fromId: bId, toId: aId },
            ],
          },
          orderBy: { confidence: 'desc' },
          select: { metadata: true },
        }),
        this.prisma.assetLabelProfile.findMany({ where: { assetId: both } }),
        showValues
          ? this.prisma.assetCorrelationValue.findMany({
              where: { assetId: both },
              select: {
                assetId: true,
                label: true,
                normalizedValue: true,
                valueHash: true,
              },
              take: VALUES_PER_SIDE_CAP * 2,
            })
          : Promise.resolve([]),
        this.prisma.assetLineageProfile.findMany({ where: { assetId: both } }),
        this.correlation.getConfig(),
      ]);

    const a = assets.find((x) => x.id === aId);
    const b = assets.find((x) => x.id === bId);
    if (!a || !b) throw new NotFoundException('One of those assets is gone');
    const lineageA = lineageProfiles.find((p) => p.assetId === aId);
    const lineageB = lineageProfiles.find((p) => p.assetId === bId);

    const waterfall = buildWaterfall({
      metadata: (edge?.metadata ?? {}) as Record<string, unknown>,
      storedScore: Number(signature.weighted),
      profiles,
      aId,
      bId,
      weightOf: (label) =>
        config.labels.find((l) => l.label === label)?.weight ??
        config.defaultWeight,
    });

    return {
      a: member(a, lineageA?.degree ?? 0),
      b: member(b, lineageB?.degree ?? 0),
      family: signature.family,
      // The exact score, from the numbers the bars are built from, so the
      // headline and the breakdown cannot disagree. The index keeps a
      // three-decimal copy for ordering.
      weighted: waterfall.total,
      labels: signature.labels,
      fields: compareFields(values, aId),
      valuesHidden: !showValues,
      waterfall,
      lineage: {
        state: signature.lineageState,
        relation: signature.lineageRelation,
        sharedRoots: (lineageA?.upstreamRoots ?? []).filter((r) =>
          (lineageB?.upstreamRoots ?? []).includes(r),
        ),
        aDegree: lineageA?.degree ?? 0,
        bDegree: lineageB?.degree ?? 0,
      },
    };
  }
}

function member(
  asset: {
    id: string;
    name: string;
    assetType: string;
    sourceId: string;
    externalUrl: string | null;
    source: { name: string } | null;
  },
  lineageDegree: number,
): AssetPairMemberDto {
  return {
    id: asset.id,
    name: asset.name,
    assetType: asset.assetType,
    sourceId: asset.sourceId,
    sourceName: asset.source?.name ?? asset.sourceId,
    externalUrl: asset.externalUrl,
    lineageDegree,
  };
}

/** Both sides' values per label, the strongest agreement first. */
function compareFields(
  values: Array<{
    assetId: string;
    label: string;
    normalizedValue: string;
    valueHash: string;
  }>,
  aId: string,
): AssetPairFieldDto[] {
  const byLabel = new Map<
    string,
    { a: Set<string>; b: Set<string>; hashes: Map<string, string> }
  >();
  for (const v of values) {
    const entry = byLabel.get(v.label) ?? {
      a: new Set<string>(),
      b: new Set<string>(),
      hashes: new Map<string, string>(),
    };
    (v.assetId === aId ? entry.a : entry.b).add(v.normalizedValue);
    entry.hashes.set(v.normalizedValue, v.valueHash);
    byLabel.set(v.label, entry);
  }
  return [...byLabel.entries()]
    .map(([label, { a, b, hashes }]) => {
      const shared = [...a].filter((x) => b.has(x));
      return {
        label,
        aValues: [...a].slice(0, VALUES_SHOWN),
        bValues: [...b].slice(0, VALUES_SHOWN),
        sharedValues: shared.slice(0, VALUES_SHOWN).map((value) => ({
          value,
          valueHash: hashes.get(value) ?? '',
        })),
        differs: shared.length === 0 || a.size !== b.size,
      };
    })
    .sort((x, y) => y.sharedValues.length - x.sharedValues.length);
}

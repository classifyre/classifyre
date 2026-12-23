import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DUPLICATE_FAMILIES } from '../correlation/correlation.constants';

export class AssetPairMemberDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() assetType!: string;
  @ApiProperty() sourceId!: string;
  @ApiProperty() sourceName!: string;
  @ApiPropertyOptional({ nullable: true, type: String })
  externalUrl!: string | null;
  @ApiProperty({
    description:
      'Count of derivation edges touching this asset. Zero means we have no lineage here — which is not the same as knowing there is no path.',
  })
  lineageDegree!: number;
}

export class AssetPairSharedValueDto {
  @ApiProperty() value!: string;
  @ApiProperty({
    description:
      'Reverse-index key, so the token disclosure can ask where else this value appears without re-deriving the hash in the browser.',
  })
  valueHash!: string;
}

export class AssetPairFieldDto {
  @ApiProperty() label!: string;
  @ApiProperty({ type: [String] }) aValues!: string[];
  @ApiProperty({ type: [String] }) bValues!: string[];
  @ApiProperty({ type: [AssetPairSharedValueDto] })
  sharedValues!: AssetPairSharedValueDto[];
  @ApiProperty() differs!: boolean;
}

export class MatchWaterfallRowDto {
  @ApiProperty() label!: string;
  @ApiProperty({
    description:
      'Weight this label could have contributed if it matched perfectly. Positive bar.',
  })
  potential!: number;
  @ApiProperty({
    description:
      'Weight it actually contributed, from the scorer. potential + penalty.',
  })
  actual!: number;
  @ApiProperty({
    description:
      'actual - potential. Never positive: this is the evidence against, and it is inside the sum rather than hidden in a blend.',
  })
  penalty!: number;
  @ApiProperty() sharedCount!: number;
  @ApiProperty() aCount!: number;
  @ApiProperty() bCount!: number;
  @ApiProperty({ description: 'Raw label weight, for the tooltip' })
  weight!: number;
}

export class MatchWaterfallDto {
  @ApiProperty({ type: [MatchWaterfallRowDto] })
  rows!: MatchWaterfallRowDto[];
  @ApiProperty({ description: 'Sum of the bars — equals the displayed score' })
  total!: number;
  @ApiProperty({
    description:
      'Sum of every potential bar. Always 1 for an exact-pass pair: the score is the fraction of available weight that matched.',
  })
  perfect!: number;
  @ApiProperty({
    description:
      'The score as stored. Should equal total; a mismatch means the scorer and this decomposition disagree.',
  })
  storedScore!: number;
  @ApiProperty({
    description:
      'True when the pair came from the phonetic pass, whose contributions are fuzzy match sums rather than whole-value counts.',
  })
  phonetic!: boolean;
}

export class AssetPairLineageDto {
  @ApiProperty({ description: 'PATH | NO_PATH | UNKNOWN' })
  state!: string;
  @ApiProperty({
    description:
      'ANCESTOR_DESCENDANT | SIBLING | CONNECTED_OTHER | DISCONNECTED | UNKNOWN',
  })
  relation!: string;
  @ApiProperty({ type: [String] }) sharedRoots!: string[];
  @ApiProperty({ description: 'Derivation edges touching asset A' })
  aDegree!: number;
  @ApiProperty() bDegree!: number;
}

/** Why two assets match: the score, what it is made of, and their lineage. */
export class AssetPairResponseDto {
  @ApiProperty({ type: AssetPairMemberDto }) a!: AssetPairMemberDto;
  @ApiProperty({ type: AssetPairMemberDto }) b!: AssetPairMemberDto;
  @ApiProperty({
    enum: DUPLICATE_FAMILIES,
    description:
      'How they match: shared values, similar spelling, identical content, repeated text',
  })
  family!: (typeof DUPLICATE_FAMILIES)[number];
  @ApiProperty() weighted!: number;
  @ApiProperty({ type: [String] }) labels!: string[];
  @ApiProperty({ type: [AssetPairFieldDto] }) fields!: AssetPairFieldDto[];
  @ApiProperty({
    description:
      'True when the values in `fields` are left out because the caller lacks finding.content',
  })
  valuesHidden!: boolean;
  @ApiProperty({ type: MatchWaterfallDto }) waterfall!: MatchWaterfallDto;
  @ApiProperty({ type: AssetPairLineageDto }) lineage!: AssetPairLineageDto;
}

import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { AssetListItemDto } from './asset-list-item.dto';
import { FindingResponseDto } from './finding-response.dto';

export class SearchAssetFindingDto extends OmitType(FindingResponseDto, [
  'asset',
  'source',
  'history',
] as const) {}

export class SearchAssetMatchDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Similarity of the best-matching passage to the query (0-1). Null when the passage was found by its words alone.',
  })
  score: number | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'Page of the asset the passage is on (1-based), when the asset has pages.',
  })
  page?: number | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'The start of the passage that matched.',
  })
  text?: string | null;

  @ApiProperty({
    enum: ['meaning', 'words'],
    description:
      'What found the passage: its meaning (embedding similarity) or the words it shares with the query. Hybrid search prefers the words when one passage holds the exact figures of the query.',
  })
  via: 'meaning' | 'words';
}

export class SearchAssetQualityDto {
  @ApiProperty({ description: 'Enabled quality rules.' })
  rules: number;

  @ApiProperty({ description: 'Rules whose latest result fails.' })
  failing: number;

  @ApiProperty({
    description:
      'Enabled rules whose latest run could not measure them: neither passing nor failing.',
  })
  unmeasured: number;

  @ApiPropertyOptional({
    nullable: true,
    description: '0–100 weighted by severity; null until measured.',
  })
  score: number | null;
}

export class SearchAssetGovernanceDetailDto {
  @ApiProperty({
    type: [String],
    description:
      'Stewards, the asset’s own and its source’s (`user:` or `group:`).',
  })
  stewardRefs: string[];

  @ApiProperty({
    type: [String],
    description:
      'Checklist items not done yet: owner, steward, description, meaning, quality, certified.',
  })
  missing: string[];

  @ApiProperty({
    description: 'Access requests on this asset waiting for a decision.',
  })
  pendingRequests: number;

  @ApiProperty({
    description: 'Table reads and exports in the period asked for.',
  })
  reads: number;
}

export class SearchAssetGovernanceDto {
  @ApiPropertyOptional({
    enum: ['DRAFT', 'ACTIVE', 'DEPRECATED', 'RETIRED'],
    nullable: true,
    description: 'Lifecycle; null while nobody owns the asset.',
  })
  status: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'The owner, its own or its source’s (`user:<id>`).',
  })
  ownerRef: string | null;

  @ApiPropertyOptional({
    type: SearchAssetQualityDto,
    nullable: true,
    description: 'Quality rules and their latest results; null without rules.',
  })
  quality?: SearchAssetQualityDto | null;

  @ApiPropertyOptional({
    type: SearchAssetGovernanceDetailDto,
    description: 'Present when the search sets `options.governanceDays`.',
  })
  detail?: SearchAssetGovernanceDetailDto;
}

export class SearchAssetItemDto {
  @ApiProperty({ type: AssetListItemDto })
  asset: AssetListItemDto;

  @ApiProperty({ type: [SearchAssetFindingDto] })
  findings: SearchAssetFindingDto[];

  @ApiPropertyOptional({
    type: SearchAssetMatchDto,
    description:
      'Semantic and hybrid search: where in the asset the query matched best. Absent when only the asset name matched.',
  })
  match?: SearchAssetMatchDto;

  @ApiPropertyOptional({ type: SearchAssetGovernanceDto })
  governance?: SearchAssetGovernanceDto;
}

export class SearchAssetsResponseDto {
  @ApiProperty({ type: [SearchAssetItemDto] })
  items: SearchAssetItemDto[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  skip: number;

  @ApiProperty()
  limit: number;

  @ApiPropertyOptional({
    description:
      'Present when results were ordered by semantic or hybrid relevance',
  })
  ranking?: {
    mode: string;
    query: string;
    explained: boolean;
  };
}

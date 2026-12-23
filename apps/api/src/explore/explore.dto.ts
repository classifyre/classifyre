import {
  ApiHideProperty,
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { SearchAssetsRequestDto } from '../dto/search-assets-request.dto';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  EXPLORE_KINDS,
  EXPLORE_SCOPES,
  type ExploreKind,
  type ExploreScope,
} from './explore-kinds';

export const DUPLICATE_FAMILIES = [
  'SHARED_LABELS',
  'PHONETIC',
  'IDENTICAL_CONTENT',
  'NEAR_DUPLICATE_TEXT',
] as const;
export const DUPLICATE_REVIEW_STATES = ['any', 'open', 'confirmed'] as const;

/** Which of duplicate review's pairs to draw. */
export class ExploreDuplicatesFilterDto {
  @ApiPropertyOptional({ description: 'Only the pairs of this pattern' })
  @IsOptional()
  @IsString()
  patternKey?: string;

  @ApiPropertyOptional({
    enum: DUPLICATE_FAMILIES,
    description:
      'Only this kind of match: shared values, similar spelling, identical content, repeated text',
  })
  @IsOptional()
  @IsIn(DUPLICATE_FAMILIES)
  family?: (typeof DUPLICATE_FAMILIES)[number];

  @ApiPropertyOptional({
    description: 'Only pairs scored at least this (0–1)',
    minimum: 0,
    maximum: 1,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  minScore?: number;

  @ApiPropertyOptional({
    enum: DUPLICATE_REVIEW_STATES,
    description:
      'any (default): every pair not ruled apart; open: not reviewed yet (or unsure); confirmed: ruled the same',
  })
  @IsOptional()
  @IsIn(DUPLICATE_REVIEW_STATES)
  review?: (typeof DUPLICATE_REVIEW_STATES)[number];

  @ApiPropertyOptional({
    description: 'Only pairs with an asset in this source',
  })
  @IsOptional()
  @IsString()
  sourceId?: string;
}

export class ExploreNeighbourhoodRequestDto {
  @ApiPropertyOptional({
    type: [String],
    description: 'Assets to start from (at most 10)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  assetIds?: string[];

  @ApiPropertyOptional({
    enum: EXPLORE_KINDS,
    enumName: 'ExploreKind',
    isArray: true,
    description: 'Kinds of connection to follow (default: all)',
  })
  @IsOptional()
  @IsArray()
  @IsIn(EXPLORE_KINDS, { each: true })
  kinds?: ExploreKind[];

  @ApiPropertyOptional({
    description:
      'Hops to trace lineage and links (1–6; 6 stands for "all"). Duplicates and shared values go at most 2; meaning and alike are always one hop.',
    minimum: 1,
    maximum: 6,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(6)
  depth?: number;

  @ApiPropertyOptional({
    enum: ['up', 'down', 'both'],
    description:
      'Which way to trace lineage and links: where the data came from, where it went, or both (default)',
  })
  @IsOptional()
  @IsIn(['up', 'down', 'both'])
  direction?: 'up' | 'down' | 'both';

  @ApiPropertyOptional({
    description:
      "A source to explore. Without assetIds, Explore starts from the source's most connected assets; with them, it is the source that 'same source' and 'other sources' are measured against.",
  })
  @IsOptional()
  @IsString()
  sourceId?: string;

  @ApiPropertyOptional({
    enum: EXPLORE_SCOPES,
    description:
      "Which connections to keep: all (default), only those to assets of the same source ('internal'), or only those leaving it ('external'). The same source is `sourceId`, or the starting points' own sources.",
  })
  @IsOptional()
  @IsIn(EXPLORE_SCOPES)
  scope?: ExploreScope;

  @ApiPropertyOptional({
    description:
      'A glossary term to explore: without assetIds, Explore starts from the assets that carry it most, and the term stands between them',
  })
  @IsOptional()
  @IsString()
  termId?: string;

  @ApiPropertyOptional({
    type: ExploreDuplicatesFilterDto,
    description:
      "Without assetIds: draw duplicate review's pairs that match, around the assets with the most of them. scope then keeps pairs inside one source (internal) or across two (external).",
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ExploreDuplicatesFilterDto)
  duplicates?: ExploreDuplicatesFilterDto;
}

export class ExploreNodeDto {
  @ApiProperty() id!: string;
  @ApiProperty({ description: "'asset' or 'external' (a URN nothing scanned)" })
  type!: string;
  @ApiProperty() label!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) assetType!:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) sourceType!:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) sourceName!:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) sourceId!:
    string | null;
  @ApiProperty({
    description:
      "From a source other than the one explored, or than the starting points' own",
  })
  foreign!: boolean;
  @ApiProperty({ description: 'Hops from the nearest seed; 0 for a seed' })
  depth!: number;
  @ApiProperty({
    enum: ['seed', 'up', 'down', 'side'],
    description:
      'Where it stands from the seeds: upstream, downstream, or sideways',
  })
  side!: string;
  @ApiProperty({
    enum: EXPLORE_KINDS,
    enumName: 'ExploreKind',
    isArray: true,
    description: 'Every kind of connection that reached it',
  })
  kinds!: ExploreKind[];
  @ApiProperty({
    type: [String],
    description: 'Cases this asset is evidence in (ids into `cases`)',
  })
  caseIds!: string[];
  @ApiProperty({
    type: [String],
    description:
      'Watches (inquiries) its open findings answer (ids into `inquiries`)',
  })
  inquiryIds!: string[];
}

export class ExploreMarkDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() status!: string;
}

export class ExploreTermDto {
  @ApiProperty() id!: string;
  @ApiProperty() key!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ description: 'CONCEPT or ENTITY' }) kind!: string;
}

export class ExploreEdgeDto {
  @ApiProperty() id!: string;
  @ApiProperty({ description: "'asset', 'external' or 'term'" })
  fromType!: string;
  @ApiProperty() fromId!: string;
  @ApiProperty({ description: "'asset', 'external' or 'term'" })
  toType!: string;
  @ApiProperty() toId!: string;
  @ApiProperty({ enum: EXPLORE_KINDS, enumName: 'ExploreKind' })
  kind!: ExploreKind;
  @ApiProperty() relationType!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) relationClass!:
    string | null;
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'Score of a scored link: shared values, or likeness by meaning',
  })
  confidence!: number | null;
  @ApiProperty({
    description:
      'INFERRED, SOURCE_DERIVED or MANUAL. Only MANUAL links can be changed or removed.',
  })
  origin!: string;
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'number' },
    nullable: true,
    description: 'Shared values per label, for duplicates and shared values',
  })
  sharedByLabel!: Record<string, number> | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'What the person who drew a link wrote about it',
  })
  note!: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'For alike: the passage of the other asset that read closest',
  })
  passage!: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    enum: ['CONFIRMED', 'UNSURE'],
    description:
      'For duplicates and shared values: what duplicate review decided about the pair. Pairs ruled apart are never returned.',
  })
  review?: 'CONFIRMED' | 'UNSURE' | null;
}

export class ExploreNeighbourhoodResponseDto {
  @ApiProperty({ type: [String], description: 'The assets it started from' })
  seeds!: string[];
  @ApiProperty({
    type: [String],
    description:
      "The sources 'same source' is measured against: the explored source, or the starting points' own",
  })
  home!: string[];
  @ApiProperty({ type: [ExploreNodeDto] }) nodes!: ExploreNodeDto[];
  @ApiProperty({ type: [ExploreTermDto] }) terms!: ExploreTermDto[];
  @ApiProperty({ type: [ExploreEdgeDto] }) edges!: ExploreEdgeDto[];
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number' },
    description: 'Assets (not seeds) reached by each kind of connection',
  })
  counts!: Record<ExploreKind, number>;
  @ApiProperty({
    enum: ['ok', 'off'],
    description:
      "'off' when embeddings are switched off, so nothing can be alike by meaning",
  })
  alike!: 'ok' | 'off';
  @ApiProperty({
    description: 'True when some kind hit its bound or ran out of time',
  })
  truncated!: boolean;
  @ApiProperty({
    type: [ExploreMarkDto],
    description: 'Cases holding assets of this view as evidence',
  })
  cases!: ExploreMarkDto[];
  @ApiProperty({
    type: [ExploreMarkDto],
    description: 'Watches (inquiries) answered by assets of this view',
  })
  inquiries!: ExploreMarkDto[];
}

export class ExploreAssetRefDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) sourceName!:
    string | null;
}

export class ExplorePatternStarterDto {
  @ApiProperty() patternKey!: string;
  @ApiProperty({ type: [String] }) labels!: string[];
  @ApiProperty() family!: string;
  @ApiProperty() pairCount!: number;
  @ApiProperty() assetCount!: number;
  @ApiProperty({
    type: [ExploreAssetRefDto],
    description: 'The strongest pair of this pattern, to start from',
  })
  pair!: ExploreAssetRefDto[];
}

export class ExploreLineageStarterDto {
  @ApiProperty({ type: ExploreAssetRefDto }) asset!: ExploreAssetRefDto;
  @ApiProperty({ description: 'How many lineage links it has' })
  degree!: number;
}

export class ExploreLinkStarterDto {
  @ApiProperty() id!: string;
  @ApiProperty() relationType!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) note!: string | null;
  @ApiProperty({ type: ExploreAssetRefDto }) from!: ExploreAssetRefDto;
  @ApiProperty({ type: ExploreAssetRefDto }) to!: ExploreAssetRefDto;
  @ApiProperty() createdAt!: Date;
}

export class ExploreStartersResponseDto {
  @ApiProperty({ type: [ExploreLineageStarterDto] })
  lineage!: ExploreLineageStarterDto[];
  @ApiProperty({ type: [ExplorePatternStarterDto] })
  patterns!: ExplorePatternStarterDto[];
  @ApiProperty({ type: [ExploreLinkStarterDto] })
  links!: ExploreLinkStarterDto[];
}

const VIEW_NAMES = ['lineage', 'duplicates', 'connected', 'meaning'] as const;

export class ExplorePositionDto {
  @ApiProperty() x!: number;
  @ApiProperty() y!: number;
}

/** Create or change a saved view; on change, what is left out stays. */
export class SaveExploreViewDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional({
    type: [String],
    description: 'The assets it starts from (at most 10)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  seedIds?: string[];

  @ApiPropertyOptional({ enum: VIEW_NAMES, nullable: true })
  @IsOptional()
  @IsIn([...VIEW_NAMES, null])
  view?: (typeof VIEW_NAMES)[number] | null;

  @ApiPropertyOptional({
    enum: EXPLORE_KINDS,
    enumName: 'ExploreKind',
    isArray: true,
    description: 'Kinds chosen by hand; empty follows the view',
  })
  @IsOptional()
  @IsArray()
  @IsIn(EXPLORE_KINDS, { each: true })
  kinds?: ExploreKind[];

  @ApiPropertyOptional({ minimum: 1, maximum: 6 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(6)
  depth?: number;

  @ApiPropertyOptional({ enum: ['up', 'down', 'both'] })
  @IsOptional()
  @IsIn(['up', 'down', 'both'])
  direction?: 'up' | 'down' | 'both';

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { $ref: '#/components/schemas/ExplorePositionDto' },
    description: 'Node id → where it was dragged to',
  })
  @IsOptional()
  @IsObject()
  positions?: Record<string, ExplorePositionDto>;

  // Set by the server from the signed-in person; never sent by clients.
  @ApiHideProperty()
  @IsOptional()
  @IsString()
  createdBy?: string;
}

export class ExploreViewDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) description!:
    string | null;
  @ApiProperty({ type: [String] }) seedIds!: string[];
  @ApiProperty({
    type: [ExploreAssetRefDto],
    description: 'The starting points that still exist, by name',
  })
  seeds!: ExploreAssetRefDto[];
  @ApiPropertyOptional({ enum: VIEW_NAMES, nullable: true })
  view!: string | null;
  @ApiProperty({ enum: EXPLORE_KINDS, enumName: 'ExploreKind', isArray: true })
  kinds!: ExploreKind[];
  @ApiProperty() depth!: number;
  @ApiProperty({ enum: ['up', 'down', 'both'] }) direction!: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: { $ref: '#/components/schemas/ExplorePositionDto' },
  })
  positions!: Record<string, ExplorePositionDto>;
  @ApiPropertyOptional({ type: String, nullable: true }) createdBy!:
    string | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}

export class ExploreFindRequestDto {
  @ApiProperty({
    type: [String],
    description: 'The assets on the canvas (at most 400)',
  })
  @IsArray()
  @ArrayMaxSize(400)
  @IsString({ each: true })
  assetIds!: string[];

  @ApiProperty({ description: 'What to find among them: words or a question' })
  @IsString()
  @MaxLength(200)
  q!: string;
}

export class ExploreFindHitDto {
  @ApiProperty() id!: string;
  @ApiProperty({
    enum: ['name', 'words', 'meaning'],
    description: 'Found in its name, in a passage, or closest by meaning',
  })
  how!: 'name' | 'words' | 'meaning';
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Likeness by meaning of its best passage (0–1)',
  })
  score!: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) page!: number | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'The passage that matched',
  })
  text!: string | null;
  @ApiProperty({
    description:
      'Lit on the canvas: a match by name or words, or one of the few that stand out by meaning',
  })
  lit!: boolean;
}

export class ExploreFindResponseDto {
  @ApiProperty({ type: [ExploreFindHitDto] }) hits!: ExploreFindHitDto[];
  @ApiProperty({
    enum: ['ok', 'off'],
    description:
      "'off' when embeddings are off: only names and words were read",
  })
  meaning!: 'ok' | 'off';
}

/** The assets on a canvas whose columns and column lineage to read. */
export class ExploreColumnsRequestDto {
  @ApiProperty({
    type: [String],
    maxItems: 80,
    description:
      'Asset ids (what an Explore or Visual Schema canvas shows). Unknown, deleted ' +
      'and non-tabular assets are answered without columns.',
  })
  @IsArray()
  @ArrayMaxSize(80)
  @IsString({ each: true })
  assetIds!: string[];
}

export class ExploreColumnDto {
  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({ description: 'The type the scan recorded, if any' })
  type?: string;

  @ApiPropertyOptional()
  isPrimaryKey?: boolean;

  @ApiPropertyOptional()
  nullable?: boolean;
}

export class ExploreAssetColumnsDto {
  @ApiProperty()
  assetId!: string;

  @ApiProperty({ type: [ExploreColumnDto] })
  columns!: ExploreColumnDto[];
}

/** A column mapping on a field-level lineage edge. */
export class ExploreFieldMappingDto {
  @ApiPropertyOptional({
    nullable: true,
    description:
      'The output column. Null when the upstreams only shaped which rows came out ' +
      '(ORDER BY, WHERE, join keys).',
  })
  downstream?: string | null;

  @ApiProperty({
    type: [String],
    description: 'Input columns it is computed from',
  })
  upstreams!: string[];

  @ApiPropertyOptional({ nullable: true })
  transform?: string | null;

  @ApiProperty({
    type: [String],
    description: 'Transformations on the way, outermost first',
  })
  steps!: string[];

  @ApiProperty({
    description: 'IDENTITY | TRANSFORMED | AGGREGATED | MAPPED | INDIRECT',
  })
  type!: string;
}

/** A data-flow edge between two datasets that says which column feeds which. */
export class ExploreColumnEdgeDto {
  @ApiProperty({
    description:
      'The edge id (the same id Explore draws the table-level line with)',
  })
  id!: string;

  @ApiProperty({
    description: 'Upstream: an asset id, or a URN not scanned yet',
  })
  fromId!: string;

  @ApiProperty({ enum: ['asset', 'external'] })
  fromType!: string;

  @ApiProperty({
    description: 'Upstream name (its asset name, or what its URN names)',
  })
  fromLabel!: string;

  @ApiProperty({ description: 'Downstream asset id' })
  toId!: string;

  @ApiProperty({ description: 'Downstream asset name' })
  toLabel!: string;

  @ApiProperty({
    description:
      'How the edge was learned: RUNTIME_OBSERVED | SYSTEM_CATALOG | SQL_PARSED | HEURISTIC | MANUAL',
  })
  method!: string;

  @ApiProperty({ description: '0–1' })
  confidence!: number;

  @ApiProperty({ type: [ExploreFieldMappingDto] })
  mappings!: ExploreFieldMappingDto[];

  @ApiPropertyOptional({
    nullable: true,
    description: 'The SQL it was read from',
  })
  sql?: string | null;
}

export class ExploreColumnsResponseDto {
  @ApiProperty({ type: [ExploreAssetColumnsDto] })
  assets!: ExploreAssetColumnsDto[];

  @ApiProperty({
    type: [ExploreColumnEdgeDto],
    description:
      'Every field-level data-flow edge into or out of the assets asked about, ' +
      'both directions, so a column can be followed to what it feeds as well.',
  })
  edges!: ExploreColumnEdgeDto[];

  @ApiProperty({ description: 'More edges existed than were read' })
  truncated!: boolean;
}

// ── Overview (Discover Assets) ─────────────────────────────────────────────

/**
 * Every asset a filter matches, as a map: the same filter sections as
 * `POST /search/assets` (no paging), plus which nodes the person opened.
 */
export class ExploreOverviewRequestDto extends OmitType(
  SearchAssetsRequestDto,
  ['page'] as const,
) {
  @ApiPropertyOptional({
    description:
      'The place to show: `s:<sourceId>` or `g:<sourceId>/<schema>`. Omitted: everything. ' +
      'A level with a single choice is skipped; the answer says where it is in `at`.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  at?: string;

  @ApiPropertyOptional({
    type: [String],
    description:
      'Asset ids that must have a card, with what is next to them, when the level has more assets than cards.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  pick?: string[];
}

export class ExploreOverlayRequestDto extends OmitType(
  ExploreOverviewRequestDto,
  ['pick'] as const,
) {
  @ApiProperty({
    enum: ['glossary', 'products', 'duplicates'],
    description: 'What to lay over the level.',
  })
  @IsIn(['glossary', 'products', 'duplicates'])
  by!: 'glossary' | 'products' | 'duplicates';

  @ApiProperty({
    type: [String],
    description:
      'Keys of the cards drawn (`nodes[].key` of the overview), outside places included.',
  })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  cards!: string[];
}

export class ExploreOverlayTermDto {
  @ApiProperty({ description: 'What `marks[].term` names.' })
  node!: string;

  @ApiProperty({
    description:
      'The value to filter by: a term key for `assets.term`, a scheme for `assets.scheme`, or a slug for `assets.product`.',
  })
  key!: string;

  @ApiProperty({
    description:
      "The term or the scheme's name; empty for the entities of a type and for concepts in no scheme.",
  })
  label!: string;

  @ApiProperty({ enum: ['CONCEPT', 'ENTITY', 'PRODUCT'] })
  kind!: 'CONCEPT' | 'ENTITY' | 'PRODUCT';

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'PERSON, ORGANIZATION, …; null for a concept.',
  })
  entityType!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: "The term's scheme; null for a scheme itself.",
  })
  scheme!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: "The scheme's colour.",
  })
  color!: string | null;

  @ApiProperty({ type: Number, description: 'Assets of the level with it.' })
  assets!: number;
}

export class ExploreOverlayMarkDto {
  @ApiProperty()
  card!: string;

  @ApiProperty({ description: '`legend[].node`' })
  term!: string;

  @ApiProperty({ type: Number, description: 'Assets of the card with it.' })
  count!: number;
}

export class ExploreOverlayDuplicateDto {
  @ApiProperty()
  card!: string;

  @ApiProperty({
    type: Number,
    description: 'Assets of the card that are the same as another.',
  })
  count!: number;
}

export class ExploreOverlayResponseDto {
  @ApiProperty({ enum: ['glossary', 'products', 'duplicates'] })
  by!: 'glossary' | 'products' | 'duplicates';

  @ApiProperty({
    enum: ['scheme', 'term', 'product'],
    nullable: true,
    description:
      'What the legend lists: schemes, or terms once a scheme or term is filtered by or while there are few. Data Products for `products`. Null for duplicates.',
  })
  legendOf!: 'scheme' | 'term' | 'product' | null;

  @ApiProperty({
    type: Number,
    description: 'Assets of the level with any term, or with a duplicate.',
  })
  assets!: number;

  @ApiProperty({ type: [ExploreOverlayTermDto] })
  legend!: ExploreOverlayTermDto[];

  @ApiProperty({
    type: Number,
    description: 'Domains or terms used here beyond the legend.',
  })
  more!: number;

  @ApiProperty({ type: [ExploreOverlayMarkDto] })
  marks!: ExploreOverlayMarkDto[];

  @ApiProperty({ type: [ExploreOverlayDuplicateDto] })
  duplicates!: ExploreOverlayDuplicateDto[];

  @ApiProperty({
    type: () => [ExploreOverviewEdgeDto],
    description:
      'Duplicate pairs between the cards (and within one, as a pair with itself). Without direction.',
  })
  pairs!: ExploreOverviewEdgeDto[];
}

export class ExploreOverviewNodeDto {
  @ApiProperty({
    description: '`s:`, `g:` or `a:` key; see the request. `o:` for `places`.',
  })
  key!: string;

  @ApiProperty({
    enum: ['source', 'schema', 'asset', 'places'],
    description:
      '`places` is the outside places without a card of their own, as one.',
  })
  kind!: 'source' | 'schema' | 'asset' | 'places';

  @ApiProperty({
    description:
      "The source's name, the schema (empty: none), or the asset's name.",
  })
  label!: string;

  @ApiProperty()
  sourceId!: string;

  @ApiProperty()
  sourceName!: string;

  @ApiProperty({ type: String, nullable: true })
  schema!: string | null;

  @ApiProperty({ type: String, nullable: true })
  assetId!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: "The asset's kind, or the source's type.",
  })
  assetType!: string | null;

  @ApiProperty({
    description:
      'Matching assets inside (1 for an asset); for `places`, how many places.',
  })
  total!: number;

  @ApiProperty({ description: 'Of those, how many have lineage.' })
  connected!: number;

  @ApiProperty({
    description:
      'Of those, how many have open findings; for an asset, its open findings.',
  })
  findings!: number;

  @ApiProperty({
    description: 'For an asset: how many assets feed it, shown or not.',
  })
  upstream!: number;

  @ApiProperty({
    description: 'For an asset: how many assets it feeds, shown or not.',
  })
  downstream!: number;

  @ApiProperty({
    description: 'Not on this level, but linked to something that is.',
  })
  outside!: boolean;
}

export class ExploreOverviewEdgeDto {
  @ApiProperty()
  from!: string;

  @ApiProperty()
  to!: string;

  @ApiProperty({ description: 'Lineage links summed between the two nodes.' })
  count!: number;
}

export class ExploreOverviewStepDto {
  @ApiProperty()
  key!: string;

  @ApiProperty({ enum: ['source', 'schema'] })
  kind!: 'source' | 'schema';

  @ApiProperty()
  label!: string;
}

export class ExploreOverviewCountsDto {
  @ApiProperty()
  total!: number;

  @ApiProperty({ description: 'Of those, how many have lineage.' })
  connected!: number;

  @ApiProperty({ description: 'Of those, how many have open findings.' })
  findings!: number;
}

export class ExploreOverviewResponseDto {
  @ApiProperty({
    description: 'How many assets the filter matches, everywhere.',
  })
  total!: number;

  @ApiProperty({
    description:
      'True when a search ranks rather than filters: the map holds its best matches.',
  })
  ranked!: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The place shown; null for everything.',
  })
  at!: string | null;

  @ApiProperty({ enum: ['source', 'schema', 'asset'] })
  shows!: 'source' | 'schema' | 'asset';

  @ApiProperty({
    type: [ExploreOverviewStepDto],
    description: 'The way down to the place shown.',
  })
  trail!: ExploreOverviewStepDto[];

  @ApiProperty({ description: 'The matches in the place shown.' })
  level!: ExploreOverviewCountsDto;

  @ApiProperty({ type: [ExploreOverviewNodeDto] })
  nodes!: ExploreOverviewNodeDto[];

  @ApiProperty({
    type: [ExploreOverviewNodeDto],
    description: 'Sources or schemas of the level without a card.',
  })
  rest!: ExploreOverviewNodeDto[];

  @ApiProperty({
    description:
      'How many sources, schemas or assets of the level have no card.',
  })
  more!: number;

  @ApiProperty({ type: [ExploreOverviewEdgeDto] })
  edges!: ExploreOverviewEdgeDto[];
}

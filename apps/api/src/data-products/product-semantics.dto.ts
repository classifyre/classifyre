import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  BETTER_WHEN,
  CARDINALITIES,
  CONDITION_OPS,
  GRAINS,
  METRIC_FORMATS,
  PROBLEM_CODES,
  READINESS,
  type BetterWhen,
  type Cardinality,
  type ConditionOp,
  type ConditionValue,
  type Grain,
  type MetricFormat,
  type ProblemCode,
  type ReadinessState,
} from './product-semantics';

import {
  IMPORT_ACTIONS,
  IMPORT_NOTES,
  type ImportAction,
  type ImportNote,
} from './product-ossie-import';

const VALUES = {
  type: 'array' as const,
  items: {
    oneOf: [
      { type: 'string' as const },
      { type: 'number' as const },
      { type: 'boolean' as const },
    ],
  },
};

// ── Published metrics ────────────────────────────────────────────────────

export class MetricReadinessDto {
  @ApiProperty({
    enum: READINESS,
    enumName: 'MetricReadinessState',
    description:
      '`ready`; `ready_filtered`: for the rows you may read; `refused`: a mask or hidden column would make the number wrong; `no_access`; `unavailable` right now.',
  })
  state: ReadinessState;

  @ApiPropertyOptional({
    description:
      'Why it is refused: `metric_masked`, `metric_key_masked`, `metric_hidden_column`, `metric_no_access`.',
  })
  code?: string;

  @ApiPropertyOptional({ description: 'The table it is about.' })
  portId?: string;

  @ApiPropertyOptional({
    description: 'The masked column it is about. A hidden one is never named.',
  })
  column?: string;
}

export class ProductMetricDto {
  @ApiProperty()
  id: string;

  @ApiProperty({
    description:
      'What a question calls it: `order_lines.net_revenue`, or `return_rate` for one over several tables.',
  })
  reference: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  label: string;

  @ApiProperty()
  description: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Its table; null when it combines several.',
  })
  table: string | null;

  @ApiProperty({ type: String, nullable: true })
  unit: string | null;

  @ApiProperty({ enum: METRIC_FORMATS, enumName: 'MetricFormat' })
  format: MetricFormat;

  @ApiProperty()
  decimals: number;

  @ApiProperty({ enum: BETTER_WHEN, enumName: 'MetricBetterWhen' })
  betterWhen: BetterWhen;

  @ApiProperty({ type: String, nullable: true })
  termId: string | null;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description:
      'How it is worked out; null unless you may see every column in it.',
  })
  calculation: object | null;

  @ApiProperty({ type: String, nullable: true })
  sql: string | null;

  @ApiProperty({ type: MetricReadinessDto })
  readiness: MetricReadinessDto;

  @ApiProperty({
    type: [String],
    description: 'Tables it can be split and filtered by.',
  })
  splitBy: string[];
}

export class MetricTableColumnDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  type: string;

  @ApiProperty({ type: String, nullable: true })
  label: string | null;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ description: 'It can be grouped by day, week, month …' })
  isDate: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The mask you see it with; null in clear.',
  })
  mask: string | null;

  @ApiProperty()
  canGroup: boolean;
}

export class HeldPropertyDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  label: string;

  @ApiProperty()
  column: string;
}

export class HoldsDto {
  @ApiProperty()
  termKey: string;

  @ApiProperty({ example: 'Customer' })
  term: string;

  @ApiProperty({
    type: [HeldPropertyDto],
    description: 'Its properties and the columns they are in, as you see them.',
  })
  properties: HeldPropertyDto[];
}

export class MetricTableDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ description: 'What a question calls it.' })
  name: string;

  @ApiProperty()
  label: string;

  @ApiProperty()
  sqlName: string;

  @ApiProperty()
  assetId: string;

  @ApiProperty({ enum: ['readable', 'no_access', 'unavailable'] })
  access: string;

  @ApiProperty({ description: 'You read only some of its rows.' })
  rowFiltered: boolean;

  @ApiProperty({ type: [String] })
  key: string[];

  @ApiProperty({ type: String, nullable: true })
  timeColumn: string | null;

  @ApiProperty({
    type: [MetricTableColumnDto],
    description: 'The columns you may see.',
  })
  columns: MetricTableColumnDto[];

  @ApiProperty({
    type: HoldsDto,
    nullable: true,
    description: 'The business object its rows are.',
  })
  holds: HoldsDto | null;
}

export class MetricLinkDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  from: string;

  @ApiProperty()
  to: string;

  @ApiProperty({ type: [String] })
  fromColumns: string[];

  @ApiProperty({ type: [String] })
  toColumns: string[];

  @ApiProperty({ enum: CARDINALITIES, enumName: 'MetricLinkCardinality' })
  cardinality: Cardinality;
}

export class ProductMetricsDto {
  @ApiProperty({ description: 'Empty before the first version.' })
  version: string;

  @ApiProperty()
  isMain: boolean;

  @ApiProperty({ description: 'You may draft and publish metrics here.' })
  mayEdit: boolean;

  @ApiProperty({ type: [MetricTableDto] })
  tables: MetricTableDto[];

  @ApiProperty({ type: [MetricLinkDto] })
  links: MetricLinkDto[];

  @ApiProperty({ type: [ProductMetricDto] })
  metrics: ProductMetricDto[];
}

export class HeldInProductDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  name: string;
}

export class HeldInTableDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  label: string;

  @ApiProperty()
  sqlName: string;
}

export class HeldObjectDto extends HoldsDto {
  @ApiProperty({ type: HeldInProductDto })
  product: HeldInProductDto;

  @ApiProperty({ type: HeldInTableDto })
  table: HeldInTableDto;
}

export class HeldObjectsQueryDto {
  @ApiPropertyOptional({
    description: 'Key of a business object; all of them without.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  term?: string;
}

export class ProductMetricsQueryDto {
  @ApiPropertyOptional({
    description: 'A version that is still served; the main one if left out.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  version?: string;
}

// ── Ossie files ──────────────────────────────────────────────────────────

export const OSSIE_FORMATS = ['0.3', '0.1'] as const;
export const OSSIE_FILE_KINDS = [
  'semantic_model',
  'ontology',
  'mapping',
] as const;

export class OssieExportQueryDto extends ProductMetricsQueryDto {
  @ApiPropertyOptional({
    enum: OSSIE_FORMATS,
    enumName: 'OssieFormat',
    description:
      '0.1 is for tools that read nothing newer, and has the semantic model only.',
    default: '0.3',
  })
  @IsOptional()
  @IsIn(OSSIE_FORMATS)
  format?: (typeof OSSIE_FORMATS)[number];
}

export class OssieFileDto {
  @ApiProperty({ enum: OSSIE_FILE_KINDS, enumName: 'OssieFileKind' })
  kind: (typeof OSSIE_FILE_KINDS)[number];

  @ApiProperty({ description: 'Where it lies in the ZIP of the product.' })
  path: string;

  @ApiProperty()
  yaml: string;
}

/** Counted, never named: what the caller may not see, or is not approved. */
export class OssieLeftOutDto {
  @ApiProperty()
  tables: number;

  @ApiProperty()
  columns: number;

  @ApiProperty()
  links: number;

  @ApiProperty()
  metrics: number;

  @ApiProperty()
  objects: number;

  @ApiProperty()
  properties: number;

  @ApiProperty({
    description:
      'Metrics that only DuckDB can calculate, or that build on one. Only Ossie 0.1.1 has no room for them.',
  })
  dialects: number;
}

export class OssieExportDto {
  @ApiProperty({ description: 'The version of the product in the files.' })
  version: string;

  @ApiProperty({
    type: [OssieFileDto],
    description: 'Empty when the product has no metrics you may see.',
  })
  files: OssieFileDto[];

  @ApiProperty({ type: OssieLeftOutDto })
  leftOut: OssieLeftOutDto;
}

// ── A question ───────────────────────────────────────────────────────────

export class MetricGroupDto {
  @ApiProperty({ example: 'customers.region' })
  @IsString()
  @MaxLength(400)
  column: string;

  @ApiPropertyOptional({ enum: GRAINS, enumName: 'MetricGrain' })
  @IsOptional()
  @IsIn([...GRAINS])
  grain?: Grain;
}

export class MetricFilterDto {
  @ApiProperty({ example: 'customers.region' })
  @IsString()
  @MaxLength(400)
  column: string;

  @ApiProperty({ enum: CONDITION_OPS, enumName: 'MetricFilterOp' })
  @IsIn([...CONDITION_OPS])
  op: ConditionOp;

  @ApiPropertyOptional(VALUES)
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  values?: ConditionValue[];
}

export class MetricOrderDto {
  @ApiProperty({ description: 'A metric or column of the question.' })
  @IsString()
  @MaxLength(400)
  name: string;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  direction?: 'asc' | 'desc';
}

export class MetricQueryDto extends ProductMetricsQueryDto {
  @ApiProperty({
    type: [String],
    example: ['order_lines.net_revenue', 'return_rate'],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  metrics: string[];

  @ApiPropertyOptional({ type: [MetricGroupDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => MetricGroupDto)
  groupBy?: MetricGroupDto[];

  @ApiPropertyOptional({ type: [MetricFilterDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => MetricFilterDto)
  filters?: MetricFilterDto[];

  @ApiPropertyOptional({ type: [MetricOrderDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => MetricOrderDto)
  orderBy?: MetricOrderDto[];

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  limit?: number;

  @ApiPropertyOptional({
    description: 'Export as a file (`csv`, `xlsx`, `parquet`) instead of rows.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  format?: string;
}

// ── The draft ────────────────────────────────────────────────────────────

export class SemanticProblemDto {
  @ApiProperty({ enum: PROBLEM_CODES, enumName: 'SemanticProblemCode' })
  code: ProblemCode;

  @ApiProperty()
  message: string;

  @ApiPropertyOptional()
  metricId?: string;

  @ApiPropertyOptional()
  linkId?: string;

  @ApiPropertyOptional()
  portId?: string;

  @ApiPropertyOptional()
  column?: string;

  @ApiPropertyOptional({
    description: 'Counts, or what the compiler said about a formula.',
  })
  detail?: string;
}

export class SemanticColumnDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  type: string;
}

export class SemanticPortDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  label: string;

  @ApiProperty()
  sqlName: string;

  @ApiProperty({ type: [SemanticColumnDto] })
  columns: SemanticColumnDto[];
}

export class SemanticChangeDto {
  @ApiProperty({ enum: ['metric', 'link', 'key', 'table', 'model'] })
  what: string;

  @ApiProperty({
    enum: ['added', 'removed', 'renamed', 'calculation', 'unit', 'text'],
  })
  change: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional()
  from?: string;
}

export class SemanticsNextDto {
  @ApiProperty()
  version: string;

  @ApiProperty({ enum: ['major', 'minor', 'patch'] })
  bump: string;

  @ApiProperty({ type: [SemanticChangeDto] })
  changes: SemanticChangeDto[];
}

export class CheckedTableDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  rows: number;

  @ApiProperty({
    description:
      'The key stays unique when hashed. If not, readers with a hashed key get no number.',
  })
  hashSafe: boolean;
}

export class CheckedLinkDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ description: 'Rows that name one of the other table.' })
  rows: number;

  @ApiProperty({ description: 'Rows that find it.' })
  matched: number;

  @ApiProperty()
  hashSafe: boolean;
}

export class CheckedMetricDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  sql: string;

  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'number' }],
    nullable: true,
    description: 'Over all rows, for whoever ran the check.',
  })
  value: string | number | null;

  @ApiProperty({ description: 'Someone else checked: the value is theirs.' })
  valueHidden: boolean;
}

export class CheckedGroupDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({
    type: [String],
    description: 'Ids of the metrics it gets no number for.',
  })
  without: string[];
}

export class SemanticsCheckDto {
  @ApiProperty({ enum: ['running', 'passed', 'failed'] })
  status: string;

  @ApiProperty({ description: 'It looked at this draft and these tables.' })
  current: boolean;

  @ApiProperty()
  startedAt: string;

  @ApiProperty({ type: String, nullable: true })
  finishedAt: string | null;

  @ApiProperty({ type: [SemanticProblemDto] })
  problems: SemanticProblemDto[];

  @ApiProperty({ type: [CheckedTableDto] })
  tables: CheckedTableDto[];

  @ApiProperty({ type: [CheckedLinkDto] })
  links: CheckedLinkDto[];

  @ApiProperty({ type: [CheckedMetricDto] })
  metrics: CheckedMetricDto[];

  @ApiProperty({
    type: [CheckedGroupDto],
    description:
      'The groups that read the product, and what a mask or hidden column keeps from them.',
  })
  groups: CheckedGroupDto[];
}

const SEMANTICS = {
  type: 'object' as const,
  additionalProperties: true,
  description:
    '`tables` by port id (`key`, `timeColumn`, `columns`, `holds`: `{termKey, properties}` with a column by property id), `links` (`from`, `to`, `fromColumns`, `toColumns`, `cardinality`) and `metrics` (`name`, `label`, `description`, `table`, `calculation`, `unit`, `format`, `decimals`, `betterWhen`, `termId`). See docs/prd/semantic_layer/01 §4.',
};

export class SemanticsDraftDto {
  @ApiProperty({ description: 'Send it back when saving.' })
  draftVersion: number;

  @ApiProperty({ description: 'False: this is what readers have.' })
  hasDraft: boolean;

  @ApiProperty(SEMANTICS)
  semantics: Record<string, unknown>;

  @ApiProperty({ type: [SemanticPortDto] })
  tables: SemanticPortDto[];

  @ApiProperty({
    type: [SemanticProblemDto],
    description: 'What keeps it from being published, without a query.',
  })
  problems: SemanticProblemDto[];

  @ApiProperty({
    type: SemanticsNextDto,
    nullable: true,
    description: 'What publishing would give; null when nothing changed.',
  })
  next: SemanticsNextDto | null;

  @ApiProperty({ type: SemanticsCheckDto, nullable: true })
  check: SemanticsCheckDto | null;
}

export class SemanticsDraftVersionDto {
  @ApiProperty({ description: 'The draft you saw; another one gives 409.' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  draftVersion: number;
}

export class SaveSemanticsDraftDto extends SemanticsDraftVersionDto {
  @ApiProperty(SEMANTICS)
  @IsObject()
  semantics: Record<string, unknown>;
}

export class ApplyMetricsProposalDto extends SemanticsDraftVersionDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Metrics, keys and links by the names of tables and columns, as the chat and the MCP tool `propose_metrics` write them.',
  })
  @IsObject()
  proposal: Record<string, unknown>;
}

export class ImportedFileDto {
  @ApiProperty()
  @IsString()
  @MaxLength(255)
  name: string;

  @ApiProperty({ description: 'YAML or JSON.' })
  @IsString()
  content: string;
}

export class OssieImportDto extends SemanticsDraftVersionDto {
  @ApiProperty({
    type: [ImportedFileDto],
    description:
      'The semantic model, and if there are any its mapping and ontology; at most 5 MB together. Nothing they name is fetched.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => ImportedFileDto)
  files: ImportedFileDto[];

  @ApiPropertyOptional({
    default: false,
    description: 'False: only the report. True: write it into the draft.',
  })
  @IsOptional()
  @IsBoolean()
  apply?: boolean;

  @ApiPropertyOptional({
    enum: ['keep', 'replace'],
    default: 'keep',
    description: 'What happens to what is there already.',
  })
  @IsOptional()
  @IsIn(['keep', 'replace'])
  existing?: 'keep' | 'replace';

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'string', nullable: true },
    description:
      'Output port id by the name of a table in the file; null leaves the table out. The others are matched by address, then by name.',
  })
  @IsOptional()
  @IsObject()
  tables?: Record<string, string | null>;
}

export class ImportedTableDto {
  @ApiProperty({ description: 'What the file calls it.' })
  name: string;

  @ApiProperty({ description: 'Where the file says it is.' })
  source: string;

  @ApiProperty({ type: String, nullable: true })
  portId: string | null;

  @ApiProperty({
    enum: ['address', 'name', 'choice'],
    nullable: true,
    type: String,
    description: 'Null: no table matches, and none was chosen.',
  })
  matchedBy: 'address' | 'name' | 'choice' | null;
}

export class ImportNoteDto {
  @ApiProperty({ enum: IMPORT_NOTES })
  code: ImportNote;

  @ApiProperty()
  detail: string;
}

export class ImportItemDto {
  @ApiProperty({ enum: ['table', 'link', 'metric', 'object'] })
  what: 'table' | 'link' | 'metric' | 'object';

  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, nullable: true })
  table: string | null;

  @ApiProperty({
    enum: IMPORT_ACTIONS,
    description:
      '`kept`: what is there stays. `rewrite`: taken over without its calculation, which is written for another system.',
  })
  action: ImportAction;

  @ApiProperty({ type: [ImportNoteDto] })
  notes: ImportNoteDto[];
}

export class OssieImportReportDto {
  @ApiProperty({ description: 'False: nothing was written.' })
  applied: boolean;

  @ApiProperty({ type: [ImportedTableDto] })
  tables: ImportedTableDto[];

  @ApiProperty({ type: [ImportItemDto] })
  items: ImportItemDto[];

  @ApiProperty({
    type: SemanticsDraftDto,
    nullable: true,
    description: 'The new draft, when it was written.',
  })
  draft: SemanticsDraftDto | null;
}

export class PublishSemanticsDto extends SemanticsDraftVersionDto {
  @ApiPropertyOptional({
    enum: ['major', 'minor', 'patch'],
    description:
      'To raise the number further than the changes ask for; never lowers it.',
  })
  @IsOptional()
  @IsIn(['major', 'minor', 'patch'])
  bump?: 'major' | 'minor' | 'patch';

  @ApiPropertyOptional({
    description:
      'A major version is served next to the main one unless this is true.',
  })
  @IsOptional()
  @IsBoolean()
  makeMain?: boolean;

  @ApiPropertyOptional({ enum: ['retire', 'keep'], default: 'retire' })
  @IsOptional()
  @IsIn(['retire', 'keep'])
  previous?: 'retire' | 'keep';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  changeSummary?: string;
}

// ── Suggestions ──────────────────────────────────────────────────────────

export class SuggestedKeyDto {
  @ApiProperty()
  table: string;

  @ApiProperty({ type: [String] })
  columns: string[];
}

export class SuggestedLinkDto {
  @ApiProperty()
  from: string;

  @ApiProperty()
  to: string;

  @ApiProperty({ type: [String] })
  fromColumns: string[];

  @ApiProperty({ type: [String] })
  toColumns: string[];
}

export class SuggestedMetricDto {
  @ApiProperty()
  table: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  label: string;

  @ApiProperty({ enum: ['count_rows', 'sum'] })
  aggregation: 'count_rows' | 'sum';

  @ApiProperty({ type: String, nullable: true })
  column: string | null;
}

export class SuggestedHoldsDto {
  @ApiProperty()
  table: string;

  @ApiProperty()
  termKey: string;

  @ApiProperty()
  term: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    description: 'Column by property id.',
  })
  properties: Record<string, string>;
}

export class SemanticsSuggestionsDto {
  @ApiProperty({ type: [SuggestedKeyDto] })
  keys: SuggestedKeyDto[];

  @ApiProperty({
    type: [SuggestedHoldsDto],
    description: 'Business objects the tables seem to hold.',
  })
  holds: SuggestedHoldsDto[];

  @ApiProperty({ type: [SuggestedLinkDto] })
  links: SuggestedLinkDto[];

  @ApiProperty({ type: [SuggestedMetricDto] })
  metrics: SuggestedMetricDto[];
}

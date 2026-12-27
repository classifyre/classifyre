import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';
import {
  COLUMN_MASK_ACTIONS,
  MASK_KINDS,
  type ColumnMaskAction,
  type MaskKind,
} from './column-masks';
import { ROW_OPS, type RowOp } from './row-filters';

/** One column test of a row filter (DQ §5.10). */
export class RowConditionDto {
  @ApiProperty({ example: 'region' })
  column: string;

  @ApiProperty({
    enum: ROW_OPS,
    description: 'in: is one of; not_in: is none of.',
  })
  op: RowOp;

  @ApiProperty({
    type: 'array',
    items: {
      oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }],
    },
    example: ['Tirol', 'Salzburg'],
  })
  values: (string | number | boolean)[];
}

/** The rows a person reads of a filtered table: rows meeting every condition of one entry. */
export class RowFilterDto {
  @ApiProperty({
    type: 'array',
    items: {
      type: 'array',
      items: { $ref: '#/components/schemas/RowConditionDto' },
    },
    description:
      'A row shows when it meets every condition of at least one entry; an empty list shows no row.',
  })
  anyOf: RowConditionDto[][];
}

export class QueryRunRowFilterDto extends RowFilterDto {
  @ApiProperty({ example: 'shop_lake.shop.customers' })
  table: string;
}

export class QueryTermDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  key: string;

  @ApiProperty()
  term: string;
}

export class QueryColumnDto {
  @ApiProperty()
  name: string;

  @ApiProperty({ description: 'Type as the source or Arrow names it.' })
  type: string;

  @ApiPropertyOptional({
    description: 'Part of the table primary key, when scanned.',
  })
  isPrimaryKey?: boolean;

  @ApiPropertyOptional({
    description: 'Whether the column allows NULL values, when known.',
  })
  nullable?: boolean;

  @ApiPropertyOptional({
    enum: COLUMN_MASK_ACTIONS,
    description:
      'Governance masks or hides this column (DQ §5.8). Hidden columns are left out unless you read them in clear.',
  })
  access?: ColumnMaskAction;

  @ApiPropertyOptional({ enum: MASK_KINDS })
  mask?: MaskKind;

  @ApiPropertyOptional({
    description:
      'Masked or hidden for others; you read it in clear (data.unmask, or you own or steward the table).',
  })
  inClear?: boolean;

  @ApiPropertyOptional({
    type: QueryTermDto,
    description: 'The glossary term this column carries.',
  })
  term?: QueryTermDto;
}

export class QueryRunMaskDto {
  @ApiProperty({ example: 'shop_lake.shop.customers' })
  table: string;

  @ApiProperty({ enum: COLUMN_MASK_ACTIONS })
  action: ColumnMaskAction;

  @ApiPropertyOptional({
    description: 'The masked column. A hidden column is counted, never named.',
  })
  column?: string;

  @ApiPropertyOptional({ enum: MASK_KINDS })
  mask?: MaskKind;
}

export class QueryCatalogTableDto {
  @ApiProperty()
  assetId: string;

  @ApiProperty()
  sourceId: string;

  @ApiProperty({
    description: "The asset's name as the rest of the app shows it.",
  })
  name: string;

  @ApiProperty()
  schema: string;

  @ApiProperty()
  table: string;

  @ApiProperty({
    example: 'shop_lake.shop.orders',
    description: 'What to type in SQL: `<source>.<schema>.<table>`.',
  })
  sqlName: string;

  @ApiProperty({ type: [QueryColumnDto] })
  columns: QueryColumnDto[];

  @ApiPropertyOptional({
    type: [QueryTermDto],
    description: 'The glossary terms the table is about.',
  })
  terms?: QueryTermDto[];

  @ApiProperty({ description: 'The table can be read with SQL at all.' })
  queryable: boolean;

  @ApiProperty({
    description:
      'You may query it now: it is queryable, and a role or grant gives you access.',
  })
  canQuery: boolean;

  @ApiPropertyOptional({
    description: 'Why it cannot be queried, when it cannot.',
  })
  reason?: string;

  @ApiPropertyOptional({
    description:
      'Estimated row count from the last scan, when known and unfiltered.',
  })
  rowCount?: number;

  @ApiPropertyOptional({
    description: 'How many columns governance hides from you (DQ §5.8).',
  })
  hiddenColumns?: number;

  @ApiPropertyOptional({
    type: RowFilterDto,
    description:
      'The rows you read of this table (DQ §5.10); absent when you read every row.',
  })
  rowFilter?: RowFilterDto;
}

export class QueryCatalogRelationDto {
  @ApiProperty()
  fromAssetId: string;

  @ApiPropertyOptional({
    description: 'FK column on the source table, when scanned.',
  })
  fromColumn?: string;

  @ApiProperty()
  toAssetId: string;

  @ApiPropertyOptional({
    description: 'Referenced column on the target table, when scanned.',
  })
  toColumn?: string;

  @ApiPropertyOptional({
    description: 'Database constraint name, when scanned.',
  })
  constraintName?: string;

  @ApiPropertyOptional({ enum: ['1-1', '1-N', 'N-1', 'N-N'] })
  cardinality?: '1-1' | '1-N' | 'N-1' | 'N-N';
}

export class QueryCatalogSourceDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  type: string;

  @ApiProperty({ example: 'shop_lake' })
  sqlName: string;

  @ApiProperty()
  queryable: boolean;

  @ApiProperty({ type: [QueryCatalogTableDto] })
  tables: QueryCatalogTableDto[];
}

export class QueryLimitsDto {
  @ApiProperty()
  maxRows: number;

  @ApiProperty()
  timeoutSeconds: number;

  @ApiProperty({ description: 'Rows an export may hold.' })
  exportMaxRows: number;
}

export class QueryCatalogDto {
  @ApiProperty({
    description:
      'You may query every table here; false when only some sources or tables are granted.',
  })
  canQueryAll: boolean;

  @ApiProperty({ type: QueryLimitsDto })
  limits: QueryLimitsDto;

  @ApiProperty({ type: [QueryCatalogSourceDto] })
  sources: QueryCatalogSourceDto[];

  @ApiPropertyOptional({ type: [QueryCatalogRelationDto] })
  relations?: QueryCatalogRelationDto[];
}

export class DataQuerySettingsDto {
  @ApiProperty()
  maxRows: number;

  @ApiProperty()
  timeoutSeconds: number;

  @ApiProperty()
  exportMaxRows: number;

  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Rows one read of a workflow may deliver; null: as many as an export.',
  })
  workflowMaxRows: number | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  updatedBy: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  updatedAt: Date | null;
}

export class UpdateDataQuerySettingsDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 100000 })
  maxRows?: number;

  @ApiPropertyOptional({ minimum: 5, maximum: 900 })
  timeoutSeconds?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 10000000 })
  exportMaxRows?: number;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    minimum: 1,
    maximum: 2000000000,
    description: 'Null: as many as an export.',
  })
  workflowMaxRows?: number | null;
}

export class CreateQueryRunDto {
  @ApiProperty({
    example: 'SELECT * FROM shop_lake.shop.orders LIMIT 100',
    description: 'One SELECT over tables named `<source>.<schema>.<table>`.',
  })
  sql: string;

  @ApiPropertyOptional({
    enum: ['xlsx', 'csv', 'parquet'],
    description:
      'Export the whole result (up to the export row limit) as a file instead of showing rows. Needs data.export.',
  })
  format?: 'xlsx' | 'csv' | 'parquet';
}

export class QueryRunScanDto {
  @ApiProperty({ description: 'The table, as SQL names it.' })
  table: string;

  @ApiProperty({ description: 'Calls to the source.' })
  requests: number;

  @ApiProperty({ description: 'Rows the source sent.' })
  rows: number;

  @ApiProperty({
    type: [String],
    description: "Conditions sent to the source, as SQL (genre = 'Drama').",
  })
  pushed: string[];

  @ApiProperty({ description: 'Milliseconds spent reading it.' })
  ms: number;

  @ApiProperty({ description: 'How often the query read it.' })
  scans: number;

  @ApiPropertyOptional({
    description:
      'Bytes the source says it read; absent when it does not say (never 0 for unknown).',
  })
  bytesProcessed?: number;

  @ApiPropertyOptional({
    description:
      'Bytes the source says it bills; absent when it does not say (never 0 for unknown).',
  })
  bytesBilled?: number;
}

export class QueryRunErrorDto {
  @ApiProperty({
    example: 'table_not_available',
    description:
      'invalid_sql, select_only, function_not_allowed, table_name_required, table_not_available, ' +
      'source_unavailable, execution_error, timeout, result_too_large, job_failed, no_result, busy, out_of_memory, lost',
  })
  code: string;

  @ApiProperty()
  message: string;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description:
      'For a refused question about metrics: the `metric`, `column` or `table` it is about, as far as you may see it.',
  })
  details?: Record<string, unknown>;
}

/** @see MetricRunView */
export class MetricRunDto {
  @ApiProperty()
  dataProductId: string;

  @ApiProperty({ description: 'The version of the Data Product it asked.' })
  version: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'What was asked: metrics, groupBy, filters, orderBy, limit.',
  })
  question: Record<string, unknown>;

  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
    description:
      'What each column of the answer is: `name`, `kind` (group or metric), `of` and, for a date, `grain`.',
  })
  columns: Record<string, unknown>[];

  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
    description:
      'What a reader has to know, by `code`: `row_filtered` (only the rows you may read were counted), `hashed_groups`.',
  })
  notes: Record<string, unknown>[];
}

export class SavedQueryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ maxLength: 120 })
  name!: string;

  @ApiProperty({
    description: 'One SELECT over tables named `<source>.<schema>.<table>`.',
  })
  sql!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class SaveSavedQueryDto {
  @ApiProperty({ maxLength: 120, description: 'The name shown in Scripts.' })
  @IsString()
  @MaxLength(120)
  name!: string;

  @ApiProperty({
    description: 'One SELECT over tables named `<source>.<schema>.<table>`.',
  })
  @IsString()
  @MaxLength(100_000)
  sql!: string;
}

export class QueryRunDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  sql: string;

  @ApiProperty({
    enum: ['PENDING', 'RUNNING', 'SUCCESS', 'ERROR', 'TIMEOUT', 'CANCELLED'],
  })
  status: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  actorRef: string | null;

  @ApiProperty({
    type: [String],
    description: 'The tables it read, as assets.',
  })
  assetIds: string[];

  @ApiPropertyOptional({ nullable: true, type: Number })
  rowCount: number | null;

  @ApiProperty()
  truncated: boolean;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: '`rows` (the row limit) or `bytes` (the result size limit).',
  })
  truncatedReason: string | null;

  @ApiPropertyOptional({ nullable: true, type: [QueryColumnDto] })
  columns: QueryColumnDto[] | null;

  @ApiProperty({
    type: [QueryRunMaskDto],
    description:
      'Columns of the tables it names that were masked or hidden for you when it ran.',
  })
  masks: QueryRunMaskDto[];

  @ApiProperty({
    type: [QueryRunRowFilterDto],
    description:
      'Row filters of the tables it names, as they applied to you when it ran.',
  })
  rowFilters: QueryRunRowFilterDto[];

  @ApiPropertyOptional({
    nullable: true,
    type: 'object',
    additionalProperties: { type: 'number' },
    description: 'setupMs, executeMs, totalMs (inside the job).',
  })
  timings: Record<string, number> | null;

  @ApiProperty({
    type: [QueryRunScanDto],
    description:
      'Tables read live through their source (Meilisearch, Neo4j): requests, rows and the filters sent to the source.',
  })
  scans: QueryRunScanDto[];

  @ApiPropertyOptional({ nullable: true, type: QueryRunErrorDto })
  error: QueryRunErrorDto | null;

  @ApiPropertyOptional({
    nullable: true,
    type: MetricRunDto,
    description:
      'Set for a question about metrics. `sql` is a comment until the worker has written the SQL that ran.',
  })
  metricQuery: MetricRunDto | null;

  @ApiPropertyOptional({ nullable: true, type: Number })
  resultBytes: number | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description:
      'Null for rows shown in the app; xlsx, csv or parquet for an export.',
  })
  resultFormat: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  startedAt: Date | null;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  finishedAt: Date | null;
}

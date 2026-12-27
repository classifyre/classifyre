import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { inflateSync } from 'node:zlib';
import { Prisma, QueryRunStatus } from '@prisma/client';
import { tableFromIPC } from 'apache-arrow';
import { jsonValue } from '../sql-gateway/pg-types';
import { workflowPrincipal } from './data-principal';
import type { ReadRules } from './workflow-results';
import {
  UploadRefused,
  WorkflowResultStore,
  type UploadTarget,
} from '../workflows/workflow-result.store';
import { PrismaService } from '../prisma.service';
import { CliRunnerService } from '../cli-runner/cli-runner.service';
import { QUERY_RESULT_MARKER } from '../cli-runner/query-worker.client';
import { MaskedConfigCryptoService } from '../masked-config-crypto.service';
import { ActorContextService } from '../identity/actor-context.service';
import {
  AuditTrailService,
  type AuditChannel,
  asAuditChannel,
  channelOfRef,
  viaOfChannel,
} from '../identity/audit-trail.service';
import type { Actor } from '../identity/actor';
import { parseActorRef, personOf } from '../identity/actor-ref';
import {
  dataProductResource,
  outputPortResource,
  tableReadResources,
} from '../identity/audit-resources';
import { scanStatsOf, type ScanStat } from './scan-stats';
import {
  LOCKED_REASON,
  QueryCatalogService,
  type CatalogSource,
  type CatalogTable,
} from './query-catalog.service';
import type { DataPrincipal } from './data-principal';
import { DATA_PRODUCT_SOURCE_TYPE, mentionedSourceNames } from './sql-names';
import {
  DataProductResolver,
  collectLeafSources,
  resolvedHasMasks,
  arrivingMasks,
  withoutRepeatedMasks,
  type OutputPortInput,
  type ResolvedOutputPort,
} from './data-product-resolver';
import type { DescribedLineage } from './dataset-floor';
import {
  maskSalt,
  parseRunMasks,
  runMasksOf,
  type RunMask,
} from './column-masks';
import {
  parseRunRowFilters,
  runRowFiltersOf,
  type RunRowFilter,
} from './row-filters';
import { resolveApplicationSecretKey } from '../secret-key.util';
import {
  extractThreePartNames,
  precheckSql,
  stripLiteralsAndComments,
} from './sql-precheck';
import { ACCESS_POLICY, type AccessPolicy } from '../identity/access-policy';
import { Inject, Optional } from '@nestjs/common';
// Value import: the @Optional() injection resolves from emitted metadata.
import { DomainEventsService } from '../events/domain-events.service';
import { isCallbackToken, newCallbackToken } from '../utils/callback-token';
import { trimEndOf } from '../utils/trim-ends';

/** Sources one query may attach: each is a connection the job opens. */
export const MAX_SOURCES_PER_QUERY = 8;
/** Bytes of Arrow a result may hold (the job cuts rows to fit). */
export const MAX_RESULT_BYTES = 32 * 1024 * 1024;
/** Bytes an exported file may be; larger exports are refused, not cut. */
export const MAX_EXPORT_BYTES = 256 * 1024 * 1024;

/**
 * Bytes one table of a workflow may have, as a Parquet file: what one upload
 * and one copy of S3 can hold. `WORKFLOW_MAX_TABLE_BYTES` can only lower it.
 */
export const MAX_WORKFLOW_TABLE_BYTES = 5_000_000_000;

export function workflowTableBytes(
  env: NodeJS.ProcessEnv = process.env,
): number {
  return Math.min(
    positiveInt(env.WORKFLOW_MAX_TABLE_BYTES, MAX_WORKFLOW_TABLE_BYTES),
    MAX_WORKFLOW_TABLE_BYTES,
  );
}

/**
 * How long one read of a workflow may take. Never near {@link LOST_AFTER_MS}:
 * a run that old is taken for lost. `WORKFLOW_READ_TIMEOUT_SECONDS`.
 */
export function workflowReadSeconds(
  env: NodeJS.ProcessEnv = process.env,
): number {
  // Its job then has five minutes to upload and one to start.
  return Math.min(positiveInt(env.WORKFLOW_READ_TIMEOUT_SECONDS, 1200), 1380);
}

/** A link to upload one file lasts this long; the upload may take longer. */
export const UPLOAD_LINK_SECONDS = 10 * 60;

export const EXPORT_FORMATS = ['xlsx', 'csv', 'parquet'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const EXPORT_MEDIA_TYPES: Record<ExportFormat, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
  parquet: 'application/vnd.apache.parquet',
};
/**
 * Queries one person may have waiting or running at once, whichever way they
 * came (app, MCP, SQL connections). A guard against one runaway client, not a
 * capacity limit: the query worker's slots and the Jobs it overflows to are
 * that. `QUERY_MAX_ACTIVE_PER_PERSON` (Helm `queryWorker.maxActivePerPerson`,
 * set only with the worker); without a worker every query is a Job, and the
 * default stays the one Jobs were sized for (DQ §5.4).
 */
export const DEFAULT_MAX_ACTIVE_PER_PERSON = 100;
export const DEFAULT_MAX_ACTIVE_PER_PERSON_JOBS = 20;
/**
 * Queries one workspace may have waiting or running at once, so one
 * workspace cannot take every slot of a worker pool other workspaces share.
 * `QUERY_MAX_ACTIVE_PER_WORKSPACE` (Helm `queryWorker.maxActivePerWorkspace`).
 */
export const DEFAULT_MAX_ACTIVE_PER_WORKSPACE = 200;
/**
 * Overflow Jobs one workspace may have running at once: a query the worker
 * pool has no room for is refused as busy past this, rather than each one
 * starting a pod. `QUERY_MAX_OVERFLOW_JOBS_PER_WORKSPACE`.
 */
export const DEFAULT_MAX_OVERFLOW_JOBS_PER_WORKSPACE = 10;

function positiveInt(raw: string | undefined, fallback: number): number {
  const value = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function maxActivePerPerson(
  env: NodeJS.ProcessEnv = process.env,
): number {
  const fallback = env.QUERY_WORKER_URL?.trim()
    ? DEFAULT_MAX_ACTIVE_PER_PERSON
    : DEFAULT_MAX_ACTIVE_PER_PERSON_JOBS;
  return positiveInt(env.QUERY_MAX_ACTIVE_PER_PERSON, fallback);
}

export function maxActivePerWorkspace(
  env: NodeJS.ProcessEnv = process.env,
): number {
  return positiveInt(
    env.QUERY_MAX_ACTIVE_PER_WORKSPACE,
    DEFAULT_MAX_ACTIVE_PER_WORKSPACE,
  );
}

export function maxOverflowJobsPerWorkspace(
  env: NodeJS.ProcessEnv = process.env,
): number {
  return positiveInt(
    env.QUERY_MAX_OVERFLOW_JOBS_PER_WORKSPACE,
    DEFAULT_MAX_OVERFLOW_JOBS_PER_WORKSPACE,
  );
}

const MAX_ACTIVE_PER_ACTOR = maxActivePerPerson();
const MAX_ACTIVE_PER_WORKSPACE = maxActivePerWorkspace();
const MAX_OVERFLOW_JOBS_PER_WORKSPACE = maxOverflowJobsPerWorkspace();
/** System queries (quality rules) running at once per workspace. */
const MAX_ACTIVE_SYSTEM = 2;
/** `jobName` of a run about to start a Job: counted by the overflow cap. */
const JOB_CLAIM = 'claimed';
const RESULT_TTL_MS = 24 * 60 * 60 * 1000;
/**
 * A run still waiting or running this long after it was created is taken for
 * lost: the longest timeout a workspace may set is 900 s, and a Job adds its
 * pod's start. It happens when the API restarts mid-run (nothing is left to
 * settle it); such a run would otherwise count against its person's cap for
 * good. A lost run keeps its callback token: if its result does arrive after
 * all, it is recorded (and the read audited) like any other.
 */
const LOST_AFTER_MS = 30 * 60 * 1000;
/** The sweep runs at most this often per workspace and API process. */
const LOST_SWEEP_EVERY_MS = 60 * 1000;
const LOST_CODE = 'lost';

const TERMINAL: QueryRunStatus[] = [
  QueryRunStatus.SUCCESS,
  QueryRunStatus.ERROR,
  QueryRunStatus.TIMEOUT,
  QueryRunStatus.CANCELLED,
];

export interface RunError {
  code: string;
  message: string;
  /** What a metric refusal is about: names the caller used or may see. */
  details?: Record<string, unknown>;
}

/** What a question about metrics was, and what its answer's columns are. */
export interface MetricRunView {
  dataProductId: string;
  version: string;
  question: Record<string, unknown>;
  columns: Record<string, unknown>[];
  /** What a reader has to know, such as `row_filtered`. */
  notes: Record<string, unknown>[];
}

/** One metric as the worker explained it to the owner's check. */
export interface ExplainedMetric {
  metric: string;
  sql: string;
  uses: { table: string; column: string; as: string }[];
}

/** A question about a Data Product's metrics, ready for the worker. */
export interface MetricRunInput {
  dataProductId: string;
  version: string;
  /** As it was asked; kept with the run. */
  question: Record<string, unknown>;
  /** `metricQuery` of the job request (apps/cli/src/query/semantic). */
  metricQuery: Record<string, unknown>;
  /** `products.<slug>.<port>` of every table it reads. */
  tables: string[];
  format?: string;
}

export interface QueryRunView {
  id: string;
  sql: string;
  status: QueryRunStatus;
  actorRef: string | null;
  assetIds: string[];
  rowCount: number | null;
  truncated: boolean;
  truncatedReason: string | null;
  columns: { name: string; type: string }[] | null;
  /** Masked and hidden columns of the tables it names (DQ §5.8). */
  masks: RunMask[];
  /** Row filters of the tables it names (DQ §5.10). */
  rowFilters: RunRowFilter[];
  timings: Record<string, number> | null;
  /** What each connector table cost (QC §5.9); empty for other tables. */
  scans: ScanStat[];
  error: RunError | null;
  /** For a question about metrics (docs/prd/semantic_layer/02 §5). */
  metricQuery: MetricRunView | null;
  resultBytes: number | null;
  /** Null for rows shown in the app; the file format for an export. */
  resultFormat: string | null;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
}

export interface QueryCallbackMeta {
  format?: string;
  status?: string;
  rowCount?: number;
  truncated?: boolean;
  truncatedReason?: string | null;
  columns?: { name: string; type: string }[];
  timings?: Record<string, number>;
  tables?: string[];
  /** Connector tables (QC §5.3): requests, rows and filters sent per table. */
  scans?: unknown;
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, unknown>;
  };
  metric?: {
    sql?: string;
    columns?: Record<string, unknown>[];
    notes?: Record<string, unknown>[];
    explained?: ExplainedMetric[];
  };
  /** A describe run's answer (§5.12): output columns and their lineage. */
  describe?: {
    columns: { name: string; type: string }[];
    lineage: DescribedLineage[];
  };
}

/** What a query would return and where each column comes from (§5.12). */
export interface QueryDescription {
  columns: { name: string; type: string }[];
  lineage: DescribedLineage[];
  /** `source.schema.table` of every table it reads. */
  tables: string[];
}

/**
 * A job's `X-Query-Run-Meta`. A long one is compressed (`z:`): the SQL of
 * twenty metrics alone is more than a server takes as headers. Never more
 * than 4 MB, however well it was packed.
 */
export function readMetaHeader(header: string): QueryCallbackMeta {
  const json = header.startsWith('z:')
    ? inflateSync(Buffer.from(header.slice(2), 'base64'), {
        maxOutputLength: 4 * 1024 * 1024,
      })
    : Buffer.from(header, 'base64');
  return JSON.parse(json.toString('utf8')) as QueryCallbackMeta;
}

/** The size a job says its file has, within what a table may have. */
export function announcedBytes(value: unknown): number {
  const bytes = typeof value === 'number' ? Math.trunc(value) : NaN;
  if (!(bytes > 0)) {
    throw new BadRequestException('Say how many bytes the file has.');
  }
  const most = workflowTableBytes();
  if (bytes > most) {
    throw new PayloadTooLargeException(
      `The table is ${Math.ceil(bytes / 1e6)} MB as a file. A workflow can read or write at most ${Math.floor(most / 1e6)} MB at once.`,
    );
  }
  return bytes;
}

/** Who a run is for and how it came: the cap counts people, the audit names the channel. */
interface RunOrigin {
  actorRef: string | null;
  personRef: string | null;
  channel: AuditChannel;
  connectionId: string | null;
}

export function runOrigin(actor: Actor): RunOrigin {
  const via = actor.ref ? parseActorRef(actor.ref).via : undefined;
  return {
    actorRef: actor.ref ?? null,
    personRef: personOf(actor.ref),
    channel: channelOfRef(actor.ref),
    connectionId: via?.kind === 'sql' ? via.id : null,
  };
}

/** Up to `maxRows` rows of an Arrow IPC stream, as JSON-safe objects. */
export function readArrowRows(
  bytes: Buffer,
  maxRows: number,
): {
  columns: { name: string; type: string }[];
  rows: Record<string, unknown>[];
} {
  const table = tableFromIPC(bytes);
  const fields = table.schema.fields;
  const columns = fields.map((field) => ({
    name: field.name,
    type: String(field.type),
  }));
  const vectors = fields.map((_, i) => table.getChildAt(i));
  const rows: Record<string, unknown>[] = [];
  const count = Math.min(table.numRows, maxRows);
  for (let r = 0; r < count; r++) {
    const row: Record<string, unknown> = {};
    fields.forEach((field, i) => {
      row[field.name] = jsonValue(vectors[i]?.get(r), field.type);
    });
    rows.push(row);
  }
  return { columns, rows };
}

/**
 * One table of a job request: where it lives, and the masks and rows of
 * whoever reads it (DQ §5.8, §5.10). `known` overrides the recorded columns
 * (a shared dataset's output, which is always projected to them).
 */
function tableEntry(
  sourceSqlName: string,
  table: CatalogTable,
  known?: string[],
): Record<string, unknown> {
  const masks = table.masks ?? [];
  const knownColumns = known
    ? [...known, ...masks.map((mask) => mask.column)]
    : masks.length && table.columns.length
      ? [
          ...table.columns.map((column) => column.name),
          ...masks.map((mask) => mask.column),
        ]
      : undefined;
  return {
    source: sourceSqlName,
    schema: table.schema,
    table: table.table,
    assetId: table.assetId,
    location: table.location,
    // DQ §5.8: the job's view of this table hides and masks these, and
    // hides any column the scan did not record (renamed since), which no
    // mask can be known not to be for.
    ...(masks.length ? { columns: masks } : {}),
    ...(knownColumns ? { knownColumns } : {}),
    // DQ §5.10: the view shows only the rows these select.
    ...(table.rowFilter ? { rows: table.rowFilter } : {}),
  };
}

/**
 * Runs SQL as short-lived CLI jobs and keeps their results for a day
 * (docs/prd/DQ-data-query.md §5).
 *
 * The API decides what a query may read: only the tables the catalog says
 * this person may query are put in the request, and only the recipes of
 * their sources leave the API. The job's SQL gate then refuses every other
 * name. The caller polls the run; the job posts its result with a token that
 * is good for that one run.
 */
/** How long the link to a workflow's result file works: a query starts at once. */
const RESULT_LINK_SECONDS = 60 * 60;

/** One entry of a job request's `sources`. */
interface JobSource {
  alias: string;
  sourceId: string;
  recipe: Record<string, unknown> | undefined;
}

@Injectable()
export class QueryRunService {
  private readonly logger = new Logger(QueryRunService.name);
  /** When each workspace's lost runs were last swept, by this process. */
  private readonly lostSweptAt = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: QueryCatalogService,
    private readonly cliRunner: CliRunnerService,
    private readonly crypto: MaskedConfigCryptoService,
    private readonly actors: ActorContextService,
    private readonly audit: AuditTrailService,
    @Inject(ACCESS_POLICY) private readonly policy: AccessPolicy,
    private readonly datasets: DataProductResolver,
    // Last and optional: specs construct this class positionally.
    @Optional() private readonly events?: DomainEventsService,
    @Optional() private readonly results?: WorkflowResultStore,
  ) {}

  /**
   * A question about metrics (docs/prd/semantic_layer/02 §5): a run like any
   * other — the person's tables, masks, row filters, caps and audit — whose
   * SQL the worker writes. Until then `sql` is the question as a comment.
   * `refused` is a refusal the caller found before: it is logged as a run too.
   */
  async runMetrics(
    input: MetricRunInput,
    refused?: RunError,
  ): Promise<{ view: QueryRunView; done: Promise<void> }> {
    const exportFormat = await this.exportFormatOf(input.format);
    const settings = await this.catalog.settings();
    const actor = this.actors.current();
    const origin = runOrigin(actor);
    await this.assertBelowCap(origin);
    const metricQuery: MetricRunView = {
      dataProductId: input.dataProductId,
      version: input.version,
      question: input.question,
      columns: [],
      notes: [],
    };
    const run = {
      actor,
      origin,
      sql: metricComment(input.question),
      exportFormat,
      metricQuery,
    };
    if (refused) {
      const { run: row, done } = await this.refusedRun(run, refused);
      return { view: this.view(row), done };
    }
    const catalog = await this.catalog.catalog();
    const wanted = new Set(input.tables);
    const found = catalog.sources.flatMap((source) =>
      source.tables
        .filter((table) => wanted.has(table.sqlName))
        .map((table) => ({ source, table })),
    );
    for (const sqlName of wanted) {
      const table = found.find((entry) => entry.table.sqlName === sqlName);
      if (table?.table.canQuery && table.table.location) continue;
      const why = table?.table.reason;
      const closed = why && why !== LOCKED_REASON ? why : null;
      const { run: row, done } = await this.refusedRun(run, {
        code: closed ? 'metric_unavailable' : 'metric_no_access',
        message:
          closed ??
          `This needs ${sqlName}, which you cannot read. Ask for access.`,
        details: { table: sqlName.split('.').at(-1) },
      });
      return { view: this.view(row), done };
    }
    const { run: row, done } = await this.launch({
      ...run,
      used: [...new Map(found.map((e) => [e.source.id, e.source])).values()],
      tables: found.map(({ source, table }) => ({
        entrySourceSqlName: source.sqlName,
        table,
      })),
      namedAssetIds: found.map(({ table }) => table.assetId),
      maxRows: exportFormat ? settings.exportMaxRows : settings.maxRows,
      maxResultBytes: exportFormat ? MAX_EXPORT_BYTES : MAX_RESULT_BYTES,
      timeoutSeconds: settings.timeoutSeconds,
      extra: { metricQuery: input.metricQuery },
    });
    return { view: this.view(row), done };
  }

  /**
   * {@link runMetrics} for the owner's check: awaited, with its one row and
   * what the worker says each metric is made of. That goes nowhere else.
   */
  async checkMetrics(input: MetricRunInput): Promise<{
    run: QueryRunView;
    row: Record<string, unknown>;
    explained: ExplainedMetric[];
  }> {
    const { view, done } = await this.runMetrics(input);
    await done;
    const run = await this.get(view.id);
    if (run.status !== QueryRunStatus.SUCCESS) {
      return { run, row: {}, explained: [] };
    }
    const [{ bytes }, stored] = await Promise.all([
      this.result(view.id),
      this.prisma.queryRun.findUnique({
        where: { id: view.id },
        select: { metricQuery: true },
      }),
    ]);
    return {
      run,
      row: readArrowRows(bytes, 1).rows[0] ?? {},
      explained:
        (stored?.metricQuery as { explained?: ExplainedMetric[] } | null)
          ?.explained ?? [],
    };
  }

  /** A file leaves the app: that needs `data.export` (docs/prd/IAM §6.1). */
  private async exportFormatOf(
    format: string | undefined,
  ): Promise<ExportFormat | undefined> {
    if (!format) return undefined;
    const found = EXPORT_FORMATS.find((f) => f === format.toLowerCase());
    if (!found) {
      throw new BadRequestException(
        `Export as ${EXPORT_FORMATS.join(', ')}, not ${format}.`,
      );
    }
    const decision = await this.policy.check(
      this.actors.current(),
      'data.export',
    );
    if (!decision.allow) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        code: 'EXPORT_NOT_ALLOWED',
        capability: 'data.export',
        message:
          'Exporting needs the right to take data out of the workspace (data.export).',
      });
    }
    return found;
  }

  async create(sql: string, format?: string): Promise<QueryRunView> {
    return (await this.begin(sql, format)).view;
  }

  /**
   * A query for an AI agent working for a person (MCP `query_data`, DQ
   * §5.11): the same run as the SQL page's — the person's catalog, masks,
   * row filters, caps and audit, channel `mcp` — awaited, with at most
   * `maxRows` rows decoded from its Arrow result.
   */
  async runAndRead(
    sql: string,
    maxRows: number,
  ): Promise<{
    run: QueryRunView;
    columns: { name: string; type: string }[];
    rows: Record<string, unknown>[];
  }> {
    return this.readWhenDone(await this.begin(sql), maxRows);
  }

  /** Waits for a started run and reads its first rows. */
  async readWhenDone(
    { view, done }: { view: QueryRunView; done: Promise<void> },
    maxRows: number,
  ): Promise<{
    run: QueryRunView;
    columns: { name: string; type: string }[];
    rows: Record<string, unknown>[];
  }> {
    await done;
    const run = await this.get(view.id);
    if (run.status !== QueryRunStatus.SUCCESS) {
      return { run, columns: [], rows: [] };
    }
    const { bytes } = await this.result(view.id);
    return { run, ...readArrowRows(bytes, maxRows) };
  }

  /**
   * What a query returns, without reading a row (§5.12: a query about to be
   * shared as a dataset): its output columns and their column lineage, run
   * as the person over the tables they may query (masked as they read them).
   */
  async describe(
    sql: string,
    opts?: { principal?: DataPrincipal },
  ): Promise<
    | { description: QueryDescription }
    | { error: { code: string; message: string } }
  > {
    const { view, done } = await this.begin(
      sql,
      undefined,
      true,
      opts?.principal,
    );
    await done;
    const run = await this.prisma.queryRun.findUnique({
      where: { id: view.id },
      select: { status: true, error: true, result: true },
    });
    if (!run || run.status !== QueryRunStatus.SUCCESS || !run.result) {
      const error = (run?.error ?? null) as {
        code?: string;
        message?: string;
      } | null;
      return {
        error: {
          code: error?.code ?? 'execution_error',
          message: error?.message ?? 'The query could not be described.',
        },
      };
    }
    await this.prisma.queryRun
      .update({ where: { id: view.id }, data: { result: null } })
      .catch(() => undefined);
    return {
      description: JSON.parse(
        Buffer.from(run.result).toString('utf8'),
      ) as QueryDescription,
    };
  }

  private async begin(
    sql: string,
    format?: string,
    describe = false,
    principal?: DataPrincipal,
  ): Promise<{ view: QueryRunView; done: Promise<void> }> {
    const text = (sql ?? '').trim();
    if (!text) throw new BadRequestException('Write a SELECT statement.');
    if (text.length > 100_000) {
      throw new BadRequestException(
        'The SQL is longer than 100,000 characters.',
      );
    }
    const exportFormat = await this.exportFormatOf(format);
    const settings = await this.catalog.settings();
    const actor = this.actors.current();
    const origin = runOrigin(actor);
    await this.assertBelowCap(origin);

    const catalog = await this.catalog.catalog(principal);
    const allowed = catalog.sources
      .map((source) => ({
        source,
        tables: source.tables.filter((t) => t.canQuery && t.location),
      }))
      .filter((entry) => entry.tables.length);
    if (!allowed.length) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        code: 'NO_QUERYABLE_TABLES',
        message: 'There is no table here you can query.',
      });
    }
    const refusal = precheckSql(
      text,
      new Set(allowed.flatMap((entry) => entry.tables.map((t) => t.sqlName))),
      new Set(catalog.sources.map((source) => source.sqlName)),
      new Map(
        catalog.sources.flatMap((source) =>
          source.tables.flatMap((t) =>
            t.reason ? [[t.sqlName, t.reason] as const] : [],
          ),
        ),
      ),
    );
    if (refusal) {
      // Refused here, as the job would: no job, but a run all the same, so
      // the editor, history and status read the same either way.
      const refused = await this.prisma.queryRun.create({
        data: {
          sql: text,
          status: QueryRunStatus.ERROR,
          actorRef: actor.ref ?? null,
          personRef: origin.personRef,
          channel: origin.channel,
          assetIds: [],
          sourceIds: [],
          error: { code: refusal.code, message: refusal.message },
          resultFormat: exportFormat ?? null,
          finishedAt: new Date(),
          expiresAt: new Date(Date.now() + RESULT_TTL_MS),
        },
      });
      return { view: this.view(refused), done: Promise.resolve() };
    }
    const mentioned = mentionedSourceNames(
      text,
      allowed.map((entry) => entry.source.sqlName),
    );
    const used = allowed.filter((entry) => mentioned.has(entry.source.sqlName));
    if (used.length > MAX_SOURCES_PER_QUERY) {
      throw new BadRequestException(
        `One query can read from at most ${MAX_SOURCES_PER_QUERY} sources.`,
      );
    }

    // Tables of the used sources, each carrying its source's SQL name so the
    // job request never re-derives it from `sqlName.split('.')`.
    const tablesWithSource: {
      entrySourceSqlName: string;
      table: CatalogTable;
    }[] = used.flatMap((entry) =>
      entry.tables.map((table) => ({
        entrySourceSqlName: entry.source.sqlName,
        table,
      })),
    );
    // Only names in executable code count: literals and comments are blanked
    // first, so `'shop.public.orders'` in a string neither attaches a source
    // (above) nor marks a table as read (here).
    const namesInCode = new Set(
      extractThreePartNames(stripLiteralsAndComments(text).toLowerCase()),
    );
    const tablesNamedInCode = tablesWithSource.filter(({ table }) =>
      namesInCode.has(table.sqlName),
    );
    const { run, done } = await this.launch({
      actor,
      origin,
      sql: text,
      used: used.map((entry) => entry.source),
      tables: tablesWithSource,
      namedAssetIds: tablesNamedInCode.map(({ table }) => table.assetId),
      maxRows: exportFormat ? settings.exportMaxRows : settings.maxRows,
      maxResultBytes: exportFormat ? MAX_EXPORT_BYTES : MAX_RESULT_BYTES,
      exportFormat,
      timeoutSeconds: settings.timeoutSeconds,
      ...(describe ? { describe: true, extra: { describe: true } } : {}),
    });
    return { view: this.view(run), done };
  }

  /**
   * A query from a SQL connection (docs/prd/DQ-data-query.md §5.7): SQL as a
   * PostgreSQL client wrote it, over the tables the gateway found it reads.
   * Runs in the context the gateway set up for the connection's person, so
   * the catalog already says what they may read through this connection;
   * a table outside it is refused here, and the job's gate refuses it again.
   * `done` settles once the job has ended (its result arrived, or it failed).
   */
  async createForConnection(input: {
    sql: string;
    tables: string[];
    database: string;
    searchPath: string[];
    maxRows: number;
  }): Promise<
    | { runId: string; done: Promise<void> }
    | { refused: { code: string; message: string; sqlState: string } }
  > {
    const actor = this.actors.current();
    const origin = runOrigin(actor);
    const atCap = await this.capRefusal(origin);
    if (atCap) {
      return {
        refused: {
          code: 'too_many_queries',
          sqlState: '53000',
          message: atCap,
        },
      };
    }
    const settings = await this.catalog.settings();
    const catalog = await this.catalog.catalog();
    const wanted = new Set(input.tables.map((name) => name.toLowerCase()));
    const used = catalog.sources
      .map((source) => ({
        source,
        tables: source.tables.filter(
          (t) => wanted.has(t.sqlName) && t.canQuery && t.location,
        ),
      }))
      .filter((entry) => entry.tables.length);
    const found = new Set(
      used.flatMap((entry) => entry.tables.map((t) => t.sqlName)),
    );
    const missing = [...wanted].filter((name) => !found.has(name));
    if (missing.length || !used.length) {
      return {
        refused: {
          code: 'table_not_available',
          sqlState: '42501',
          message: missing.length
            ? `You cannot query ${missing.join(', ')} through this connection.`
            : 'This statement reads no table.',
        },
      };
    }
    if (used.length > MAX_SOURCES_PER_QUERY) {
      return {
        refused: {
          code: 'too_many_sources',
          sqlState: '54000',
          message: `One query can read from at most ${MAX_SOURCES_PER_QUERY} sources.`,
        },
      };
    }
    const tables = used.flatMap((entry) =>
      entry.tables.map((table) => ({
        entrySourceSqlName: entry.source.sqlName,
        table,
      })),
    );
    let launched: Awaited<ReturnType<QueryRunService['launch']>>;
    try {
      launched = await this.launch({
        actor,
        origin,
        sql: input.sql,
        used: used.map((entry) => entry.source),
        tables,
        namedAssetIds: tables.map(({ table }) => table.assetId),
        maxRows: input.maxRows,
        maxResultBytes: MAX_EXPORT_BYTES,
        timeoutSeconds: settings.timeoutSeconds,
        extra: {
          dialect: 'postgres',
          database: input.database,
          searchPath: input.searchPath,
        },
      });
    } catch (error) {
      if (error instanceof ConflictException) {
        return {
          refused: {
            code: 'too_many_queries',
            sqlState: '53000',
            message: (error.getResponse() as { message: string }).message,
          },
        };
      }
      throw error;
    }
    return { runId: launched.run.id, done: launched.done };
  }

  /**
   * A connection's finished run, taken once: the Arrow bytes leave the
   * database as they are read, since a BI tool never asks for them again.
   */
  async takeConnectionResult(runId: string): Promise<{
    status: QueryRunStatus;
    error: { code: string; message: string } | null;
    arrow: Buffer | null;
    truncated: boolean;
  }> {
    const run = await this.prisma.queryRun.findUnique({
      where: { id: runId },
      select: { status: true, error: true, result: true, truncated: true },
    });
    if (!run) {
      return {
        status: QueryRunStatus.ERROR,
        error: { code: 'no_result', message: 'The query run is gone.' },
        arrow: null,
        truncated: false,
      };
    }
    if (run.result) {
      await this.prisma.queryRun
        .update({
          where: { id: runId },
          data: { result: null },
        })
        .catch(() => undefined);
    }
    return {
      status: run.status,
      error: (run.error as { code: string; message: string } | null) ?? null,
      arrow: run.result ? Buffer.from(run.result) : null,
      truncated: run.truncated,
    };
  }

  /**
   * One read of a workflow (docs/prd/WF-workflows.md §5): a declared input, or
   * SQL naming them, in the context of the workflow's owner. Always masked,
   * whatever the owner reads in clear; tables that are no input are refused by
   * the job's gate, which is told only of these. `rules` is what the run
   * records, so a stricter rule closes its results later.
   */
  async createForWorkflow(input: {
    read: { input: string } | { sql: string };
    inputs: readonly { name: string; assetId: string }[];
    /** A test run reads no more rows than this. */
    limit?: number;
    /**
     * Folder in the result store the rows go to, as a Parquet file. Without
     * it they come back as Arrow, kept with the run and small.
     */
    deliverTo?: string;
  }): Promise<
    | { runId: string; done: Promise<void>; rules: ReadRules[] }
    | { refused: { code: string; message: string } }
  > {
    const text =
      'sql' in input.read
        ? trimEndOf(input.read.sql.trim(), /[;\s]/)
        : `SELECT * FROM "${input.read.input}"`;
    if (!text) {
      return { refused: { code: 'no_sql', message: 'ctx.sql() is empty.' } };
    }
    if (text.length > 100_000) {
      return {
        refused: {
          code: 'too_long',
          message: 'The SQL is longer than 100,000 characters.',
        },
      };
    }
    const code = stripLiteralsAndComments(text).toLowerCase();
    // Quoted names are blanked with the literals, so they are looked for apart.
    const named = input.inputs.filter(
      ({ name }) =>
        new RegExp(`(^|[^a-z0-9_])${name}([^a-z0-9_]|$)`).test(code) ||
        text.toLowerCase().includes(`"${name}"`),
    );
    if (!named.length) {
      return {
        refused: {
          code: 'no_input',
          message: `The SQL names no input. Declared inputs: ${input.inputs.map((i) => i.name).join(', ') || '(none)'}.`,
        },
      };
    }
    const actor = this.actors.current();
    const origin = runOrigin(actor);
    const atCap = await this.capRefusal(origin);
    if (atCap) return { refused: { code: 'busy', message: atCap } };

    const settings = await this.catalog.settings();
    const catalog = await this.catalog.catalog(
      workflowPrincipal(await this.catalog.requestPrincipal()),
    );
    const used = new Map<string, CatalogSource>();
    const tables: { entrySourceSqlName: string; table: CatalogTable }[] = [];
    const views: string[] = [];
    for (const { name, assetId } of named) {
      const source = catalog.sources.find((s) =>
        s.tables.some((t) => t.assetId === assetId),
      );
      const table = source?.tables.find((t) => t.assetId === assetId);
      if (!source || !table?.canQuery || !table.location) {
        return {
          refused: {
            code: 'input_not_available',
            message: `The input "${name}" cannot be read. ${table?.reason ?? 'The table is gone, or the workflow’s owner has no access to it.'}`,
          },
        };
      }
      used.set(source.id, source);
      if (!tables.some((entry) => entry.table.assetId === assetId)) {
        tables.push({ entrySourceSqlName: source.sqlName, table });
      }
      views.push(`"${name}" AS (SELECT * FROM ${table.sqlName})`);
    }
    const rules = await this.catalog.rulesOn(named.map((i) => i.assetId));
    try {
      const launched = await this.launch({
        actor,
        origin,
        // On lines of its own, so a trailing comment ends with the author's SQL.
        sql: `WITH ${views.join(',\n')}\nSELECT * FROM (\n${text}\n) AS q${input.limit ? `\nLIMIT ${input.limit}` : ''}`,
        used: [...used.values()],
        tables,
        namedAssetIds: tables.map(({ table }) => table.assetId),
        maxRows:
          input.limit ?? settings.workflowMaxRows ?? settings.exportMaxRows,
        ...(input.deliverTo
          ? {
              deliverTo: input.deliverTo,
              maxResultBytes: workflowTableBytes(),
              timeoutSeconds: Math.max(
                settings.timeoutSeconds,
                workflowReadSeconds(),
              ),
            }
          : {
              maxResultBytes: MAX_EXPORT_BYTES,
              timeoutSeconds: settings.timeoutSeconds,
            }),
      });
      return { runId: launched.run.id, done: launched.done, rules };
    } catch (error) {
      if (error instanceof ConflictException) {
        return {
          refused: {
            code: 'busy',
            message: (error.getResponse() as { message: string }).message,
          },
        };
      }
      throw error;
    }
  }

  /** Forget the rows a finished workflow run was sent. */
  async dropWorkflowResults(runIds: readonly string[]): Promise<void> {
    if (!runIds.length) return;
    await this.prisma.queryRun.updateMany({
      where: { id: { in: [...runIds] } },
      data: { result: null },
    });
  }

  /**
   * A workflow's results in a job request, wherever they are (a Data
   * Product's inputs too): the key becomes a link to that one file, or the
   * table and an entry in `sources` that opens the database it is in. Made
   * here so that no catalog, cache or browser ever holds one.
   */
  private async withResults<T>(
    value: T,
    sources: JobSource[],
    /** Storage source → its entry's alias. */
    opened = new Map<string, string>(),
  ): Promise<T> {
    if (Array.isArray(value)) {
      const out: unknown[] = [];
      for (const entry of value as unknown[]) {
        out.push(await this.withResults(entry, sources, opened));
      }
      return out as T;
    }
    if (!value || typeof value !== 'object') return value;
    const entry = value as Record<string, unknown>;
    if (entry.kind === 'result' && typeof entry.key === 'string') {
      if (!this.results) throw new Error('No workflow result store.');
      const result = await this.results.locate(entry.key, RESULT_LINK_SECONDS);
      if (result.kind === 'file') {
        return {
          kind: 'file',
          format: 'parquet',
          objectKey: result.uri,
        } as T;
      }
      const { sourceId, recipe, place } = result;
      let alias = opened.get(sourceId);
      if (!alias) {
        // No source has such a name: SQL cannot say it (sqlNameOf).
        alias = `:results:${opened.size}`;
        opened.set(sourceId, alias);
        sources.push({ alias, sourceId, recipe });
      }
      return { kind: 'catalog', ...place, storedIn: alias } as T;
    }
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(entry)) {
      out[key] = await this.withResults(inner, sources, opened);
    }
    return out as T;
  }

  /** Stops a connection's run (a client's CancelRequest, a closed session). */
  async cancelConnectionRun(runId: string): Promise<void> {
    // Cancelled first, then the job stopped: the job's exit must not be
    // recorded as a failure before the cancel is.
    await this.prisma.queryRun
      .updateMany({
        where: { id: runId, status: { notIn: TERMINAL } },
        data: {
          status: QueryRunStatus.CANCELLED,
          finishedAt: new Date(),
          callbackTokenHash: null,
        },
      })
      .catch(() => undefined);
    await this.cliRunner.cancelQueryExecution(runId).catch(() => undefined);
  }

  /**
   * The workspace's key for `hash` masks. A person's run always has a
   * workspace; without one there is no key to give, rather than a key
   * every workspace would share.
   */
  private maskSalt(): string {
    const workspaceId = this.actors.workspaceId();
    if (!workspaceId) {
      throw new Error('A masked query needs its workspace for the hash key.');
    }
    return maskSalt(resolveApplicationSecretKey(), workspaceId);
  }

  /** Settle runs nothing will settle any more (see {@link LOST_AFTER_MS}). */
  private async expireLostRuns(): Promise<void> {
    // The workspace's own schema; once a minute is plenty for runs this old.
    const key = this.actors.workspaceId() ?? '';
    const now = Date.now();
    if (now - (this.lostSweptAt.get(key) ?? 0) < LOST_SWEEP_EVERY_MS) return;
    this.lostSweptAt.set(key, now);
    await this.prisma.queryRun
      .updateMany({
        where: {
          status: { in: [QueryRunStatus.PENDING, QueryRunStatus.RUNNING] },
          createdAt: { lt: new Date(Date.now() - LOST_AFTER_MS) },
        },
        data: {
          status: QueryRunStatus.ERROR,
          error: {
            code: LOST_CODE,
            message:
              'The query never finished: the service running it restarted. Run it again.',
          },
          finishedAt: new Date(),
        },
      })
      .catch((error: unknown) =>
        this.logger.warn(
          `Could not settle lost query runs: ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
  }

  private async activeRuns(origin: RunOrigin): Promise<number> {
    await this.expireLostRuns();
    return this.prisma.queryRun.count({
      where: {
        ...(origin.personRef
          ? { personRef: origin.personRef }
          : { actorRef: origin.actorRef }),
        status: { in: [QueryRunStatus.PENDING, QueryRunStatus.RUNNING] },
      },
    });
  }

  /**
   * One person's queries at once, whichever way they came (app, MCP, SQL
   * connection): the refusal text when the person is at the cap, else null.
   */
  private async capRefusal(
    origin: RunOrigin,
    /** Runs of this request already counted (1 once it is inserted). */
    own = 0,
  ): Promise<string | null> {
    const active = await this.activeRuns(origin);
    if (active - own >= MAX_ACTIVE_PER_ACTOR) {
      return `You have ${active} queries running. Wait for one to finish or cancel it.`;
    }
    // Runs live in the workspace's own schema: this counts the workspace.
    const workspace = await this.prisma.queryRun.count({
      where: {
        status: { in: [QueryRunStatus.PENDING, QueryRunStatus.RUNNING] },
      },
    });
    return workspace - own >= MAX_ACTIVE_PER_WORKSPACE
      ? `This workspace has ${workspace - own} queries running, as many as it may. Run yours again in a moment.`
      : null;
  }

  /**
   * Whether a query the worker pool did not take may start a Job: null, or
   * why not. Counts the workspace's runs that have a Job.
   */
  private async overflowRefusal(runId: string): Promise<string | null> {
    // Claimed before counting, so a burst of runs sees each other: the Job's
    // real name replaces the claim in onJobCreated (review of 383fd5c4, P6).
    await this.prisma.queryRun.updateMany({
      where: { id: runId, jobName: null },
      data: { jobName: JOB_CLAIM },
    });
    const jobs = await this.prisma.queryRun.count({
      where: {
        status: { in: [QueryRunStatus.PENDING, QueryRunStatus.RUNNING] },
        jobName: { not: null },
      },
    });
    if (jobs <= MAX_OVERFLOW_JOBS_PER_WORKSPACE) return null;
    await this.prisma.queryRun.updateMany({
      where: { id: runId, jobName: JOB_CLAIM },
      data: { jobName: null },
    });
    return 'Every query slot is taken. Run the query again in a moment.';
  }

  /** True once the run was cancelled (by any API replica). */
  private async isCancelled(runId: string): Promise<boolean> {
    const run = await this.prisma.queryRun.findUnique({
      where: { id: runId },
      select: { status: true },
    });
    return run?.status === QueryRunStatus.CANCELLED;
  }

  private async assertBelowCap(origin: RunOrigin): Promise<void> {
    const refusal = await this.capRefusal(origin);
    if (refusal) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: 'TOO_MANY_QUERIES',
        message: refusal,
      });
    }
  }

  /** Creates the run and starts its job: the part every person's query shares. */
  private async launch(input: {
    actor: Actor;
    origin: RunOrigin;
    sql: string;
    used: { id: string; sqlName: string; type?: string }[];
    tables: { entrySourceSqlName: string; table: CatalogTable }[];
    namedAssetIds: string[];
    maxRows: number;
    maxResultBytes: number;
    exportFormat?: ExportFormat;
    timeoutSeconds: number;
    /** Describe the SQL (columns and lineage) instead of running it. */
    describe?: boolean;
    extra?: Record<string, unknown>;
    metricQuery?: MetricRunView;
    /** Folder in the result store for the rows, instead of a posted result. */
    deliverTo?: string;
  }) {
    void this.purgeExpired().catch(() => undefined);
    const named = input.tables
      .map(({ table }) => table)
      .filter((table) => input.namedAssetIds.includes(table.assetId));

    // RFC-DP-001: a Data Product Output Port named in SQL is expanded into its
    // SQL over its Input Ports, read with its owning group's rights (checked
    // live on every read). Its built-in `products` source has nothing to attach.
    const datasetIds = named
      .filter((table) => table.location?.kind === 'dataset')
      .map((table) => table.assetId);
    let resolved: ResolvedOutputPort[] = [];
    if (datasetIds.length) {
      const expanded = await this.datasets.resolve(datasetIds);
      if ('refused' in expanded) {
        return this.refusedRun(input, expanded.refused);
      }
      resolved = expanded.ports;
    }
    const attach = new Map<string, { id: string; sqlName: string }>();
    for (const source of input.used) {
      if (source.type !== DATA_PRODUCT_SOURCE_TYPE) {
        attach.set(source.id, { id: source.id, sqlName: source.sqlName });
      }
    }
    collectLeafSources(resolved, attach);
    if (attach.size > MAX_SOURCES_PER_QUERY) {
      return this.refusedRun(input, {
        code: 'too_many_sources',
        message: `One query can read from at most ${MAX_SOURCES_PER_QUERY} sources, Data Products' Input Ports included.`,
      });
    }
    const attached = [...attach.values()];
    const { token, hash } = newCallbackToken();
    const id = randomUUID();
    // `assetIds` starts as the tables named in code and is replaced with the
    // job's authoritative table list on success (received in `receiveResult`);
    // per-table audit is recorded there, never here, so refusals and failures
    // audit nothing and successes audit exactly what was read.
    const run = await this.prisma.queryRun.create({
      data: {
        id,
        ...(input.deliverTo
          ? { resultKey: `${input.deliverTo}/${id}.parquet` }
          : {}),
        sql: input.sql,
        status: QueryRunStatus.PENDING,
        actorRef: input.actor.ref ?? null,
        personRef: input.origin.personRef,
        channel: input.origin.channel,
        connectionId: input.origin.connectionId,
        assetIds: input.namedAssetIds,
        sourceIds: attached.map((source) => source.id),
        masks: runMasksOf(named),
        rowFilters: runRowFiltersOf(named),
        callbackTokenHash: hash,
        resultFormat: input.describe
          ? 'describe'
          : (input.exportFormat ?? null),
        ...(input.describe ? { purpose: 'describe' } : {}),
        ...metricFields(input.metricQuery),
        expiresAt: new Date(Date.now() + RESULT_TTL_MS),
      },
    });
    // Checked again now that this run counts: requests checked before any
    // of them was inserted would all pass (review of 383fd5c4, P6). Runs
    // racing here may each refuse; none goes past the cap.
    const over = await this.capRefusal(input.origin, 1);
    if (over) {
      await this.prisma.queryRun.update({
        where: { id: run.id },
        data: {
          status: QueryRunStatus.ERROR,
          error: { code: 'too_many_queries', message: over },
          finishedAt: new Date(),
          callbackTokenHash: null,
        },
      });
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: 'TOO_MANY_QUERIES',
        message: over,
      });
    }

    const sources = await this.prisma.source.findMany({
      where: { id: { in: attached.map((source) => source.id) } },
      select: { id: true, type: true, config: true },
    });
    const recipes = new Map(
      sources.map((source) => {
        const config = this.crypto.decryptMaskedConfig(
          (source.config ?? {}) as Record<string, unknown>,
        );
        return [source.id, { ...config, type: config.type ?? source.type }];
      }),
    );
    const jobSources: JobSource[] = attached.map((source) => ({
      alias: source.sqlName,
      sourceId: source.id,
      recipe: recipes.get(source.id),
    }));
    const request = {
      runId: run.id,
      sql: input.sql,
      maxRows: input.maxRows,
      maxResultBytes: input.maxResultBytes,
      ...(input.exportFormat ? { exportFormat: input.exportFormat } : {}),
      ...(input.extra ?? {}),
      timeoutSeconds: input.timeoutSeconds,
      // The query worker gives each workspace its share of its slots, and
      // scopes optional sticky worker reuse strictly to (workspaceId, connectionId, sourceCredsDigest).
      workspaceId: this.actors.workspaceId(),
      ...(input.origin.connectionId
        ? { connectionId: input.origin.connectionId }
        : {}),
      callbackUrl: `${this.cliRunner.queryCallbackBaseUrl(this.actors.workspaceId())}/query-runs/${run.id}/result`,
      callbackToken: token,
      sources: jobSources,
      tables: await this.withResults(
        input.tables
          .map(({ entrySourceSqlName, table }) => {
            const port = resolved.find((d) => d.assetId === table.assetId);
            if (port) {
              const entry = buildOutputPortTableEntry(
                entrySourceSqlName,
                table,
                port,
              );
              // The mask check has to know what arrives masked already.
              return input.metricQuery
                ? { ...entry, arrivesMasked: arrivingMasks(port) }
                : entry;
            }
            if (table.location?.kind === 'dataset') {
              // Not named in the SQL: nothing to expand, nothing to read.
              return null;
            }
            return tableEntry(entrySourceSqlName, table);
          })
          .filter((entry) => entry !== null),
        jobSources,
      ),
      ...(input.tables.some(({ table }) => table.masks?.length) ||
      resolvedHasMasks(resolved)
        ? {
            maskSalt: this.maskSalt(),
          }
        : {}),
    };

    if (input.deliverTo) {
      Object.assign(request, {
        delivery: 'file',
        uploadUrl: request.callbackUrl.replace(/result$/, 'upload'),
      });
    }

    // Settles once the job has ended: its result arrived, or it failed.
    const done = this.execute(
      run.id,
      request,
      input.timeoutSeconds,
      Boolean(input.deliverTo),
    );
    return { run, done };
  }

  /** A run refused before any job (a dataset that cannot be read now). */
  private async refusedRun(
    input: {
      actor: Actor;
      origin: RunOrigin;
      sql: string;
      exportFormat?: ExportFormat;
      describe?: boolean;
      metricQuery?: MetricRunView;
    },
    refusal: RunError,
  ) {
    const run = await this.prisma.queryRun.create({
      data: {
        sql: input.sql,
        status: QueryRunStatus.ERROR,
        actorRef: input.actor.ref ?? null,
        personRef: input.origin.personRef,
        channel: input.origin.channel,
        connectionId: input.origin.connectionId,
        assetIds: [],
        sourceIds: [],
        error: refusal as unknown as Prisma.InputJsonValue,
        resultFormat: input.describe
          ? 'describe'
          : (input.exportFormat ?? null),
        ...(input.describe ? { purpose: 'describe' } : {}),
        ...metricFields(input.metricQuery),
        finishedAt: new Date(),
        expiresAt: new Date(Date.now() + RESULT_TTL_MS),
      },
    });
    return { run, done: Promise.resolve() };
  }

  /**
   * A query the platform runs itself, over one table, for a purpose such as
   * measuring quality rules (docs/prd/GOV-governed-data-assets.md §5.4). No
   * person's grants apply: the caller decided this table may be measured.
   * The result is CSV; `onDone` gets the run once the job has ended (its
   * result arrived, or it failed). At most `MAX_ACTIVE_SYSTEM` run at once
   * per workspace; beyond that it is refused, and the caller retries later.
   */
  async createSystem(input: {
    assetId: string;
    sql: string;
    purpose: 'quality';
    actorRef: string;
    onDone: (runId: string) => Promise<void>;
  }): Promise<{ runId: string } | { refused: string; busy?: boolean }> {
    const cached = await this.catalog.tables();
    const table = cached.tables.find((t) => t.assetId === input.assetId);
    if (!table) return { refused: 'This asset is not a table SQL can read.' };
    if (!table.queryable || !table.location) {
      return {
        refused: table.reason ?? 'This table cannot be read with SQL.',
      };
    }
    const source = cached.sources.find((s) => s.id === table.sourceId);
    if (!source) return { refused: 'The table has no source.' };
    await this.expireLostRuns();
    const active = await this.prisma.queryRun.count({
      where: {
        purpose: input.purpose,
        status: { in: [QueryRunStatus.PENDING, QueryRunStatus.RUNNING] },
      },
    });
    if (active >= MAX_ACTIVE_SYSTEM) {
      return {
        refused: `${active} quality queries are already running here; this one runs next time.`,
        busy: true,
      };
    }
    // A Data Product Output Port (RFC-DP-001) is measured as its owning group reads it.
    let port: ResolvedOutputPort | null = null;
    if (table.location.kind === 'dataset') {
      const expanded = await this.datasets.resolve([table.assetId]);
      if ('refused' in expanded) return { refused: expanded.refused.message };
      port = expanded.ports[0] ?? null;
      if (!port)
        return { refused: 'This Data Product Output Port has no definition.' };
    }
    const settings = await this.catalog.settings();
    const { token, hash } = newCallbackToken();
    const run = await this.prisma.queryRun.create({
      data: {
        sql: input.sql,
        status: QueryRunStatus.PENDING,
        actorRef: input.actorRef,
        purpose: input.purpose,
        assetIds: [table.assetId],
        sourceIds: [source.id],
        callbackTokenHash: hash,
        resultFormat: 'csv',
        expiresAt: new Date(Date.now() + RESULT_TTL_MS),
      },
    });
    const attach = port
      ? [...collectLeafSources([port]).values()]
      : [{ id: source.id, sqlName: source.sqlName }];
    const rows = await this.prisma.source.findMany({
      where: { id: { in: attach.map((a) => a.id) } },
      select: { id: true, type: true, config: true },
    });
    const recipeOf = (id: string) => {
      const row = rows.find((r) => r.id === id);
      const config = this.crypto.decryptMaskedConfig(
        (row?.config ?? {}) as Record<string, unknown>,
      );
      return { ...config, type: config.type ?? row?.type };
    };
    const jobSources: JobSource[] = attach.map((a) => ({
      alias: a.sqlName,
      sourceId: a.id,
      recipe: recipeOf(a.id),
    }));
    const request = {
      runId: run.id,
      sql: input.sql,
      maxRows: 10,
      maxResultBytes: MAX_RESULT_BYTES,
      exportFormat: 'csv',
      timeoutSeconds: settings.timeoutSeconds,
      // The query worker gives each workspace its share of its slots.
      workspaceId: this.actors.workspaceId(),
      callbackUrl: `${this.cliRunner.queryCallbackBaseUrl(this.actors.workspaceId())}/query-runs/${run.id}/result`,
      callbackToken: token,
      sources: jobSources,
      tables: await this.withResults(
        [
          port
            ? {
                source: source.sqlName,
                schema: table.schema,
                table: table.table,
                assetId: table.assetId,
                location: table.location,
                knownColumns: port.columns,
                dataset: buildDatasetPayload(port),
              }
            : {
                source: source.sqlName,
                schema: table.schema,
                table: table.table,
                assetId: table.assetId,
                location: table.location,
              },
        ],
        jobSources,
      ),
      ...(port && resolvedHasMasks([port])
        ? { maskSalt: this.maskSalt() }
        : {}),
    };
    void this.execute(run.id, request, settings.timeoutSeconds).then(() =>
      input
        .onDone(run.id)
        .catch((error: unknown) =>
          this.logger.warn(
            `After system query ${run.id}: ${error instanceof Error ? error.message : String(error)}`,
          ),
        ),
    );
    return { runId: run.id };
  }

  /** The SQL name of a table (`source.schema.table`), or null when SQL cannot read it. */
  async tableName(assetId: string): Promise<string | null> {
    const cached = await this.catalog.tables();
    const table = cached.tables.find((t) => t.assetId === assetId);
    return table?.queryable && table.location ? table.sqlName : null;
  }

  /** A finished system run: its status, error and CSV text. */
  async systemResult(runId: string): Promise<{
    status: QueryRunStatus;
    error: string | null;
    csv: string | null;
  }> {
    const run = await this.prisma.queryRun.findUnique({
      where: { id: runId },
      select: { status: true, error: true, result: true },
    });
    if (!run)
      return {
        status: QueryRunStatus.ERROR,
        error: 'Run not found.',
        csv: null,
      };
    const error = run.error as { message?: string } | null;
    return {
      status: run.status,
      error: error?.message ?? null,
      csv: run.result ? Buffer.from(run.result).toString('utf8') : null,
    };
  }

  private async execute(
    runId: string,
    request: Record<string, unknown>,
    timeoutSeconds: number,
    ownJob = false,
  ): Promise<void> {
    try {
      // Only a run still waiting starts: one cancelled meanwhile stays so.
      const { count } = await this.prisma.queryRun.updateMany({
        where: { id: runId, status: QueryRunStatus.PENDING },
        data: { status: QueryRunStatus.RUNNING, startedAt: new Date() },
      });
      if (count === 0) return;
      const { output, exitCode } = await this.cliRunner.runQueryExecution({
        runId,
        request,
        timeoutSeconds,
        ownJob,
        mayStartJob: () => this.overflowRefusal(runId),
        isCancelled: () => this.isCancelled(runId),
        onJobCreated: async ({ jobName, namespace }) => {
          await this.prisma.queryRun.update({
            where: { id: runId },
            data: { jobName, jobNamespace: namespace },
          });
        },
      });
      await this.settleFromOutput(runId, output, exitCode);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Query run ${runId} failed to start: ${message}`);
      await this.fail(runId, 'job_failed', message);
    }
  }

  /**
   * The job has ended. When its callback already settled the run there is
   * nothing to do; otherwise the printed status line says what happened.
   */
  private async settleFromOutput(
    runId: string,
    output: string,
    exitCode: number,
  ): Promise<void> {
    const run = await this.prisma.queryRun.findUnique({
      where: { id: runId },
      select: { status: true },
    });
    if (!run || TERMINAL.includes(run.status)) return;
    const line = output
      .split('\n')
      .reverse()
      .find((l) => l.startsWith(QUERY_RESULT_MARKER));
    let meta: QueryCallbackMeta | null = null;
    if (line) {
      try {
        meta = JSON.parse(line.slice(QUERY_RESULT_MARKER.length).trim());
      } catch {
        meta = null;
      }
    }
    if (meta?.status === 'error') {
      await this.fail(
        runId,
        meta.error?.code ?? 'execution_error',
        meta.error?.message ?? 'The query failed.',
      );
      return;
    }
    await this.fail(
      runId,
      'no_result',
      exitCode === 0
        ? 'The query finished but its result never reached the API.'
        : `The query job ended with exit code ${exitCode}${
            /OOMKilled/.test(output) ? ' (out of memory)' : ''
          }.`,
    );
  }

  private async fail(
    runId: string,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    await this.prisma.queryRun
      .updateMany({
        where: { id: runId, status: { notIn: TERMINAL } },
        data: {
          status:
            code === 'timeout' ? QueryRunStatus.TIMEOUT : QueryRunStatus.ERROR,
          error: {
            code,
            message: message.slice(0, 4000),
            ...(details ? { details } : {}),
          } as Prisma.InputJsonObject,
          finishedAt: new Date(),
          callbackTokenHash: null,
        },
      })
      .catch(() => undefined);
  }

  /** Where the job of a workflow's read puts its rows, by the run's token. */
  async uploadTarget(
    runId: string,
    token: string | undefined,
    bytes: unknown,
  ): Promise<UploadTarget> {
    const run = await this.prisma.queryRun.findUnique({
      where: { id: runId },
      select: { callbackTokenHash: true, status: true, resultKey: true },
    });
    if (
      !run?.resultKey ||
      !this.results ||
      TERMINAL.includes(run.status) ||
      !isCallbackToken(run.callbackTokenHash, token)
    ) {
      throw new UnauthorizedException('Unknown query run or token.');
    }
    return this.results.uploadTarget(
      run.resultKey,
      announcedBytes(bytes),
      UPLOAD_LINK_SECONDS,
    );
  }

  /** The job's callback: an Arrow stream on success, JSON on failure. */
  async receiveResult(
    runId: string,
    token: string | undefined,
    body: Buffer | Record<string, unknown> | undefined,
    metaHeader: string | undefined,
  ): Promise<void> {
    const run = await this.prisma.queryRun.findUnique({
      where: { id: runId },
      select: {
        callbackTokenHash: true,
        status: true,
        error: true,
        sourceIds: true,
        actorRef: true,
        resultFormat: true,
        purpose: true,
        channel: true,
        connectionId: true,
        resultKey: true,
        metricQuery: true,
      },
    });
    if (!run || !isCallbackToken(run.callbackTokenHash, token)) {
      throw new UnauthorizedException('Unknown query run or token.');
    }
    // A run taken for lost whose result came after all is recorded (and its
    // read audited); any other settled run keeps what settled it.
    const lost = (run.error as { code?: string } | null)?.code === LOST_CODE;
    if (TERMINAL.includes(run.status) && !lost) return;
    // Checked again in the write itself: a cancel (or another replica's
    // result) that lands between the read above and this write wins, and
    // nothing is recorded or audited (review of 383fd5c4, P7).
    const settleable: Prisma.QueryRunWhereInput = {
      id: runId,
      OR: [
        { status: { notIn: TERMINAL } },
        { error: { path: ['code'], equals: LOST_CODE } },
      ],
    };

    if (
      !Buffer.isBuffer(body) &&
      body?.status === 'success' &&
      body.format === 'describe'
    ) {
      // A describe (§5.12): columns and lineage, no rows, nothing read.
      const meta = body as QueryCallbackMeta;
      const description: QueryDescription = {
        columns: meta.describe?.columns ?? meta.columns ?? [],
        lineage: meta.describe?.lineage ?? [],
        tables: (meta.tables ?? []).map((t) => t.toLowerCase()),
      };
      const bytes = Buffer.from(JSON.stringify(description), 'utf8');
      await this.prisma.queryRun.updateMany({
        where: settleable,
        data: {
          status: QueryRunStatus.SUCCESS,
          result: new Uint8Array(bytes),
          resultBytes: bytes.length,
          rowCount: 0,
          columns: description.columns,
          timings: meta.timings ?? {},
          finishedAt: new Date(),
          callbackTokenHash: null,
        },
      });
      return;
    }

    const inStorage =
      !Buffer.isBuffer(body) &&
      body?.status === 'success' &&
      body.format === 'file';
    if (inStorage) {
      try {
        if (!run.resultKey || !this.results) {
          throw new UploadRefused('This query was not asked for a file.');
        }
        await this.results.verify(run.resultKey, announcedBytes(body.bytes));
      } catch (error) {
        this.logger.warn(`Rows of query run ${runId}: ${String(error)}`);
        await this.fail(
          runId,
          'no_result',
          error instanceof UploadRefused
            ? error.message
            : 'The rows could not be read back from storage.',
        );
        return;
      }
    }

    if (Buffer.isBuffer(body) || inStorage) {
      let meta: QueryCallbackMeta;
      try {
        meta = inStorage ? body : metaHeader ? readMetaHeader(metaHeader) : {};
      } catch {
        meta = {};
      }
      const tables = (meta.tables ?? []).map((t) => t.toLowerCase());
      const scans = scanStatsOf(meta.scans);
      const assetIds = tables.length
        ? await this.assetIdsFor(tables)
        : undefined;
      const settled = await this.prisma.queryRun.updateMany({
        where: settleable,
        data: {
          status: QueryRunStatus.SUCCESS,
          ...(Buffer.isBuffer(body)
            ? { result: new Uint8Array(body), resultBytes: body.length }
            : {}),
          rowCount: meta.rowCount ?? null,
          truncated: Boolean(meta.truncated),
          truncatedReason: meta.truncatedReason ?? null,
          columns: meta.columns ?? [],
          timings: meta.timings ?? {},
          ...(scans.length
            ? { scanStats: scans as unknown as Prisma.InputJsonValue }
            : {}),
          ...(assetIds ? { assetIds } : {}),
          // The question becomes the SQL that ran.
          ...(run.metricQuery && meta.metric
            ? {
                ...(meta.metric.sql ? { sql: meta.metric.sql } : {}),
                metricQuery: {
                  ...(run.metricQuery as Prisma.JsonObject),
                  columns: meta.metric.columns ?? [],
                  notes: meta.metric.notes ?? [],
                  ...(meta.metric.explained
                    ? { explained: meta.metric.explained }
                    : {}),
                } as unknown as Prisma.InputJsonValue,
              }
            : {}),
          finishedAt: new Date(),
          callbackTokenHash: null,
        },
      });
      if (settled.count === 0) return;
      // R6: audit exactly the tables the job validated and read, attributed
      // to the run's actor. Refusals and failures read nothing, so they
      // record no per-table event; the run row itself keeps the attribution.
      // The SQL name goes along (`shop_lake.shop.orders`), so the trail
      // reads without resolving asset ids — and the per-table tab filters
      // on names, not just ids.
      if (assetIds?.length && run.actorRef) {
        const channel = asAuditChannel(run.channel);
        const actor: Actor = {
          id: null,
          displayName: null,
          kind: run.purpose ? 'system' : 'person',
          via: run.purpose ? 'none' : viaOfChannel(channel),
          ref: run.actorRef,
        };
        const tables = await this.tablesFor(assetIds);
        // A system measurement is not a person's export: it reads as itself,
        // and stays out of the table's usage (GOV §5.3).
        const isExport = Boolean(run.resultFormat) && !run.purpose;
        for (const assetId of assetIds) {
          void this.audit.record({
            actor,
            channel,
            capability: isExport ? 'data.export' : 'data.query',
            operation: run.purpose
              ? `${run.purpose}.read-table`
              : isExport
                ? `query-runs.export-table.${run.resultFormat}`
                : 'query-runs.read-table',
            entityType: 'asset',
            entityId: assetId,
            entityName: tables.get(assetId)?.sqlName ?? null,
            resources: tableReadResources({
              assetId,
              sourceId: tables.get(assetId)?.sourceId,
              connectionId: run.connectionId,
            }),
            fields: [],
          });
        }
        if (!run.purpose) {
          await this.auditDatasetInputs(assetIds, {
            actor,
            channel,
            isExport,
            format: run.resultFormat,
            connectionId: run.connectionId,
          });
          // One domain event per read, naming the tables, never the rows.
          await this.events?.record({
            type: 'data.read',
            actor,
            channel,
            subject: { id: runId },
            data: {
              tables: assetIds.map((assetId) => ({
                id: assetId,
                sqlName: tables.get(assetId)?.sqlName ?? null,
              })),
              rowCount: meta.rowCount ?? null,
              truncated: Boolean(meta.truncated),
              export: isExport ? run.resultFormat : null,
              connectionId: run.connectionId,
            },
          });
        }
      }
      return;
    }
    const error = (body?.error ?? {}) as Partial<RunError>;
    await this.fail(
      runId,
      error.code ?? 'execution_error',
      error.message ?? 'The query failed.',
      error.details,
    );
  }

  /**
   * A read of a Data Product Output Port reached its Input Ports (RFC-DP-001):
   * walks transitively across chained Data Products and records one event per
   * upstream input tagged with every Data Product and Output Port in the chain
   * so upstream table owners see accurate usage attribution.
   */
  private async auditDatasetInputs(
    assetIds: string[],
    context: {
      actor: Actor;
      channel: AuditChannel;
      isExport: boolean;
      format: string | null;
      connectionId: string | null;
    },
  ): Promise<void> {
    type PortRow = {
      id: string;
      backingAssetId: string;
      dataProductId: string;
      portName: string;
      inputs: string[];
      dataProduct: { slug: string };
    };

    const portsByBacking = new Map<string, PortRow>();
    const seen = new Set<string>(assetIds);
    let frontier = [...seen];
    while (frontier.length) {
      const rows = await this.prisma.dataProductOutputPort.findMany({
        where: { backingAssetId: { in: frontier } },
        select: {
          id: true,
          backingAssetId: true,
          dataProductId: true,
          portName: true,
          inputs: true,
          dataProduct: { select: { slug: true } },
        },
      });
      const next: string[] = [];
      for (const row of rows) {
        const { backingAssetId } = row;
        if (!backingAssetId) continue;
        portsByBacking.set(backingAssetId, { ...row, backingAssetId });
        for (const inputId of row.inputs) {
          if (!seen.has(inputId)) {
            seen.add(inputId);
            next.push(inputId);
          }
        }
      }
      frontier = next;
    }
    if (!portsByBacking.size) return;

    const allInputIds = [
      ...new Set([...portsByBacking.values()].flatMap((p) => p.inputs)),
    ];
    const tables = await this.tablesFor(allInputIds);

    for (const rootId of new Set(assetIds)) {
      const root = portsByBacking.get(rootId);
      if (!root) continue;
      const loggedForRoot = new Set<string>();
      const queue: { port: PortRow; chain: PortRow[] }[] = [
        { port: root, chain: [root] },
      ];
      while (queue.length) {
        const current = queue.shift()!;
        for (const inputId of current.port.inputs) {
          if (loggedForRoot.has(inputId)) continue;
          loggedForRoot.add(inputId);
          const via = current.chain
            .map((p) => `products.${p.dataProduct.slug}.${p.portName}`)
            .join(' -> ');
          const chainResources = [
            ...new Set(
              current.chain.flatMap((p) => [
                dataProductResource(p.dataProductId),
                outputPortResource(p.backingAssetId),
              ]),
            ),
          ];
          void this.audit.record({
            actor: context.actor,
            channel: context.channel,
            capability: context.isExport ? 'data.export' : 'data.query',
            operation: context.isExport
              ? `query-runs.export-table.${context.format}`
              : 'query-runs.read-table',
            entityType: 'asset',
            entityId: inputId,
            entityName: tables.get(inputId)?.sqlName ?? null,
            resources: [
              ...tableReadResources({
                assetId: inputId,
                sourceId: tables.get(inputId)?.sourceId,
                connectionId: context.connectionId,
              }),
              ...chainResources,
            ],
            fields: [],
            changes: [{ field: 'via', to: via }],
          });
          const upstreamPort = portsByBacking.get(inputId);
          if (
            upstreamPort &&
            !current.chain.some(
              (p) => p.backingAssetId === upstreamPort.backingAssetId,
            )
          ) {
            queue.push({
              port: upstreamPort,
              chain: [...current.chain, upstreamPort],
            });
          }
        }
      }
    }
  }

  private async assetIdsFor(sqlNames: string[]): Promise<string[]> {
    const { tables } = await this.catalog.tables();
    const wanted = new Set(sqlNames);
    return tables.filter((t) => wanted.has(t.sqlName)).map((t) => t.assetId);
  }

  /** SQL name and source of each table read, for its audit row. */
  private async tablesFor(
    assetIds: string[],
  ): Promise<Map<string, { sqlName: string; sourceId: string }>> {
    const { tables } = await this.catalog.tables();
    const wanted = new Set(assetIds);
    return new Map(
      tables
        .filter((t) => wanted.has(t.assetId))
        .map((t) => [t.assetId, { sqlName: t.sqlName, sourceId: t.sourceId }]),
    );
  }

  async get(runId: string): Promise<QueryRunView> {
    return this.view(await this.own(runId));
  }

  /** The bytes of a finished run: Arrow, or the exported file. */
  async result(
    runId: string,
  ): Promise<{ bytes: Buffer; format: string | null; createdAt: Date }> {
    const run = await this.own(runId);
    if (run.status !== QueryRunStatus.SUCCESS || !run.result) {
      throw new NotFoundException('This run has no result.');
    }
    return {
      bytes: Buffer.from(run.result),
      format: run.resultFormat,
      createdAt: run.createdAt,
    };
  }

  async list(limit = 20): Promise<QueryRunView[]> {
    const runs = await this.prisma.queryRun.findMany({
      // A person's own queries: describes (§5.12) and system runs are not history.
      where: { actorRef: this.actors.current().ref ?? null, purpose: null },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 100),
      select: {
        id: true,
        sql: true,
        status: true,
        actorRef: true,
        assetIds: true,
        rowCount: true,
        truncated: true,
        truncatedReason: true,
        columns: true,
        masks: true,
        rowFilters: true,
        timings: true,
        scanStats: true,
        error: true,
        resultBytes: true,
        resultFormat: true,
        createdAt: true,
        startedAt: true,
        finishedAt: true,
      },
    });
    return runs.map((run) => this.view(run));
  }

  async cancel(runId: string): Promise<QueryRunView> {
    const run = await this.own(runId);
    if (TERMINAL.includes(run.status)) return this.view(run);
    // Cancelled first, and only if nothing settled it meanwhile (a result
    // that arrived first stands); then the query stopped. Another replica
    // running it on the worker sees the status and drops its request.
    await this.prisma.queryRun.updateMany({
      where: { id: runId, status: { notIn: TERMINAL } },
      data: {
        status: QueryRunStatus.CANCELLED,
        finishedAt: new Date(),
        callbackTokenHash: null,
      },
    });
    await this.cliRunner.cancelQueryExecution(runId).catch(() => undefined);
    const current = await this.prisma.queryRun.findUnique({
      where: { id: runId },
    });
    return this.view(current ?? run);
  }

  /** Drop expired results; called by the scheduler. */
  async purgeExpired(): Promise<number> {
    const { count } = await this.prisma.queryRun.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });
    return count;
  }

  /** A run of the current actor; anyone else's answers 404. */
  private async own(runId: string) {
    const run = await this.prisma.queryRun.findUnique({ where: { id: runId } });
    if (!run || run.actorRef !== (this.actors.current().ref ?? null)) {
      throw new NotFoundException('No such query run.');
    }
    return run;
  }

  private view(run: {
    id: string;
    sql: string;
    status: QueryRunStatus;
    actorRef: string | null;
    assetIds: string[];
    rowCount: number | null;
    truncated: boolean;
    truncatedReason: string | null;
    columns: Prisma.JsonValue;
    masks: Prisma.JsonValue;
    rowFilters: Prisma.JsonValue;
    timings: Prisma.JsonValue;
    scanStats: Prisma.JsonValue;
    error: Prisma.JsonValue;
    metricQuery?: Prisma.JsonValue;
    resultBytes: number | null;
    resultFormat: string | null;
    createdAt: Date;
    startedAt: Date | null;
    finishedAt: Date | null;
  }): QueryRunView {
    return {
      id: run.id,
      sql: run.sql,
      status: run.status,
      actorRef: run.actorRef,
      assetIds: run.assetIds ?? [],
      rowCount: run.rowCount,
      truncated: run.truncated,
      truncatedReason: run.truncatedReason,
      columns: (run.columns as QueryRunView['columns']) ?? null,
      masks: parseRunMasks(run.masks),
      rowFilters: parseRunRowFilters(run.rowFilters),
      timings: (run.timings as QueryRunView['timings']) ?? null,
      scans: scanStatsOf(run.scanStats),
      error: (run.error as QueryRunView['error']) ?? null,
      metricQuery: metricView(run.metricQuery),
      resultBytes: run.resultBytes,
      resultFormat: run.resultFormat,
      createdAt: run.createdAt,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
    };
  }
}

/** The question as the run's first `sql`: a comment, never a statement. */
function metricComment(question: Record<string, unknown>): string {
  return `-- ${JSON.stringify(question)}`.slice(0, 100_000);
}

const metricFields = (metricQuery: MetricRunView | undefined) =>
  metricQuery
    ? { metricQuery: metricQuery as unknown as Prisma.InputJsonValue }
    : {};

/** Without `explained`: what a metric is made of is the owner's to see. */
function metricView(value: Prisma.JsonValue | undefined): MetricRunView | null {
  if (!value) return null;
  const { dataProductId, version, question, columns, notes } =
    value as unknown as MetricRunView;
  return { dataProductId, version, question, columns, notes };
}

function buildDatasetPayload(port: ResolvedOutputPort): {
  sql: string;
  inputs: Record<string, unknown>[];
} {
  return {
    sql: port.sql,
    inputs: port.inputs.map((inp: OutputPortInput) =>
      inp.nested
        ? buildOutputPortTableEntry(inp.source.sqlName, inp.table, inp.nested)
        : tableEntry(inp.source.sqlName, inp.table),
    ),
  };
}

function buildOutputPortTableEntry(
  entrySourceSqlName: string,
  table: CatalogTable,
  port: ResolvedOutputPort,
): Record<string, unknown> {
  return {
    ...tableEntry(
      entrySourceSqlName,
      withoutRepeatedMasks(table, port.premasked),
      port.columns,
    ),
    dataset: buildDatasetPayload(port),
  };
}

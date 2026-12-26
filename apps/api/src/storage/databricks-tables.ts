import { Readable } from 'stream';
import { Agent, request, type Dispatcher } from 'undici';
import { guardedLookup } from '../utils/network-guard';
import {
  RESULT_SCHEMA,
  ResultTables,
  type ResultColumn,
  type RunSql,
} from './result-tables';
import { StorageProblem, UploadRefused } from './storage-errors';

/** A Databricks source as it is kept (all_input_sources.json). */
export interface DatabricksConfig {
  required?: {
    auth_mode?: string;
    workspace_url?: string;
    warehouse_id?: string;
    client_id?: string;
    tenant_id?: string;
  };
  masked?: { token?: string; client_secret?: string };
  optional?: { scope?: { include_catalogs?: string[] } };
}

/** The volume a file waits in until it is a table. */
const VOLUME = 'incoming';
/** A stopped warehouse takes minutes to start; a large table, some more. */
const STATEMENT_MS = 20 * 60 * 1000;
const POLL_MS = 1500;
/** Databricks' own application in every Azure directory. */
const AZURE_RESOURCE = '2ff814a6-3304-4ab8-85cb-cd0e6f879c1d';
/** What Delta takes in no column name. */
const NOT_IN_NAMES = /[ ,;{}()\n\t=]/;

/** A Parquet file of one row: `ok` in the column `note`. */
const PROBE = Buffer.from(
  'UEFSMRUAFRgVGCwVAhUAFQYVBhwAAAACAAAAAgECAAAAb2sVBBksNQAYBnNjaGVtYRUCABUMJQIYBG5vdGUlAEwcAAAAFgIZHBkcJgAcFQwZJQYAGRgEbm90ZRUAFgIWPhY+JghJHBUAFQAVAgA8FgQZBhkmAAIAAAAWPhYCJggWPgAoIHBhcnF1ZXQtY3BwLWFycm93IHZlcnNpb24gMjYuMC4xGRwcAAAAiAAAAFBBUjE=',
  'base64',
);

const agent = new Agent({
  connect: { lookup: guardedLookup('private-allowed'), timeout: 10_000 },
  headersTimeout: 120_000,
  bodyTimeout: 120_000,
});

class DatabricksError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

interface Statement {
  statement_id?: string;
  status?: { state?: string; error?: { message?: string } };
  manifest?: { schema?: { columns?: { name: string }[] } };
  result?: { data_array?: (string | null)[][] };
}

/**
 * Results of workflows as managed tables of a Unity Catalog. Statements run on
 * the source's SQL warehouse; rows come as a Parquet file through a volume of
 * the same schema, from which the table is made.
 */
export class DatabricksResultTables extends ResultTables {
  readonly format = 'parquet' as const;
  protected readonly commentSql = 'comment';
  private token?: Promise<string>;

  constructor(
    private readonly config: DatabricksConfig,
    catalog: string,
    private readonly dispatcher: Dispatcher = agent,
  ) {
    super(catalog);
  }

  protected ident(name: string): string {
    return `\`${name.replaceAll('`', '``')}\``;
  }

  protected literal(value: string): string {
    return `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
  }

  protected path(table: string): string {
    return `${this.ident(this.database)}.${super.path(table)}`;
  }

  protected renamed(table: string): string {
    return this.path(table);
  }

  protected viewComment(view: string, comment: string): string {
    // There is no COMMENT ON VIEW: a view is a table to it.
    return `COMMENT ON TABLE ${view} IS ${this.literal(comment)}`;
  }

  protected listing(where: string): string {
    return (
      "SELECT table_name AS name, table_type = 'VIEW' AS is_view, comment" +
      ` FROM ${this.ident(this.database)}.information_schema.tables` +
      ` WHERE table_schema = '${RESULT_SCHEMA}' AND ${where}`
    );
  }

  protected session<T>(work: (run: RunSql) => Promise<T>): Promise<T> {
    return work((sql) => this.run(sql));
  }

  // -- HTTP ------------------------------------------------------------------

  private url(path: string): string {
    return `${this.config.required!.workspace_url!.replace(/\/+$/, '')}${path}`;
  }

  /** As the scan of the same source signs in (sources/databricks/source.py). */
  private signIn(): Promise<string> {
    const { required, masked } = this.config;
    if (masked?.token) return Promise.resolve(masked.token.trim());
    const azure = required!.auth_mode === 'AZURE_SERVICE_PRINCIPAL';
    const url = azure
      ? `https://login.microsoftonline.com/${encodeURIComponent(required!.tenant_id ?? '')}/oauth2/token`
      : this.url('/oidc/v1/token');
    // Asked once for this object, which lives for one operation.
    this.token ??= this.answer<{ access_token?: string }>(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: required!.client_id ?? '',
        client_secret: masked!.client_secret!,
        ...(azure ? { resource: AZURE_RESOURCE } : { scope: 'all-apis' }),
      }).toString(),
    }).then(({ access_token }) => {
      if (!access_token) {
        throw new StorageProblem('Databricks gave no token for this source.');
      }
      return access_token;
    });
    return this.token;
  }

  private async answer<T>(
    url: string,
    options: Omit<Dispatcher.RequestOptions, 'origin' | 'path'>,
  ): Promise<T> {
    const response = await request(url, {
      ...options,
      dispatcher: this.dispatcher,
    });
    const text = await response.body.text();
    let body: { message?: string; error_description?: string } = {};
    try {
      body = JSON.parse(text || '{}') as typeof body;
    } catch {
      // A proxy's page: the status says enough.
    }
    if (response.statusCode >= 300) {
      throw new DatabricksError(
        response.statusCode,
        body.message ?? body.error_description ?? `HTTP ${response.statusCode}`,
      );
    }
    return body as T;
  }

  private async call<T>(
    method: Dispatcher.HttpMethod,
    path: string,
    body?: object | Readable,
  ): Promise<T> {
    const file = body instanceof Readable;
    return this.answer<T>(this.url(path), {
      method,
      headers: {
        authorization: `Bearer ${await this.signIn()}`,
        ...(body
          ? {
              'content-type': file
                ? 'application/octet-stream'
                : 'application/json',
            }
          : {}),
      },
      body: file || !body ? body : JSON.stringify(body),
    });
  }

  private async run(sql: string): ReturnType<RunSql> {
    const statements = '/api/2.0/sql/statements';
    const until = Date.now() + STATEMENT_MS;
    let statement = await this.call<Statement>('POST', statements, {
      warehouse_id: this.config.required!.warehouse_id,
      statement: sql,
      wait_timeout: '30s',
      on_wait_timeout: 'CONTINUE',
      disposition: 'INLINE',
      format: 'JSON_ARRAY',
    });
    const id = statement.statement_id;
    while (['PENDING', 'RUNNING'].includes(statement.status?.state ?? '')) {
      if (Date.now() > until) {
        await this.call('POST', `${statements}/${id}/cancel`, {}).catch(
          () => undefined,
        );
        throw new StorageProblem(
          'The SQL warehouse did not finish within 20 minutes.',
        );
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      statement = await this.call<Statement>('GET', `${statements}/${id}`);
    }
    if (statement.status?.state !== 'SUCCEEDED') {
      throw new DatabricksError(
        400,
        statement.status?.error?.message ??
          `The statement ended as ${statement.status?.state ?? 'unknown'}.`,
      );
    }
    const columns = statement.manifest?.schema?.columns ?? [];
    return (statement.result?.data_array ?? []).map((row) =>
      Object.fromEntries(columns.map(({ name }, at) => [name, row[at]])),
    );
  }

  // -- rows ------------------------------------------------------------------

  protected assertColumns(columns: readonly ResultColumn[]): void {
    const wrong = columns.find(({ name }) => NOT_IN_NAMES.test(name));
    if (wrong) {
      throw new UploadRefused(
        `Databricks takes no spaces and none of ,;{}()= in column names. Rename "${wrong.name}".`,
      );
    }
  }

  protected async create(run: RunSql): Promise<void> {
    const schema = `${this.ident(this.database)}.${this.ident(RESULT_SCHEMA)}`;
    const [there] = await run(
      `SELECT 1 AS found FROM ${this.ident(this.database)}.information_schema.volumes` +
        ` WHERE volume_schema = '${RESULT_SCHEMA}' AND volume_name = '${VOLUME}'`,
    );
    if (there) return;
    await run(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
    await run(`CREATE VOLUME IF NOT EXISTS ${schema}.${this.ident(VOLUME)}`);
  }

  protected async fill(
    table: string,
    comment: string,
    rows: Readable,
  ): Promise<void> {
    const file = `/Volumes/${this.database}/${RESULT_SCHEMA}/${VOLUME}/${table}.parquet`;
    const path = `/api/2.0/fs/files${file.split('/').map(encodeURIComponent).join('/')}`;
    try {
      await this.call('PUT', `${path}?overwrite=true`, rows);
      await this.run(
        `CREATE OR REPLACE TABLE ${this.path(table)} COMMENT ${this.literal(comment)}` +
          ` AS SELECT * FROM parquet.${this.ident(file)}`,
      );
    } finally {
      await this.call('DELETE', path).catch(() => undefined);
    }
  }

  protected probe(): Readable {
    return Readable.from([PROBE]);
  }

  problem(error: unknown): string {
    if (error instanceof UploadRefused || error instanceof StorageProblem) {
      return error.message;
    }
    if (error instanceof DatabricksError) {
      if (error.status === 401) {
        return 'Databricks does not accept the credentials of this source.';
      }
      return `Databricks refused it: ${error.message}`;
    }
    const { code, message = String(error) } = error as {
      code?: string;
      message?: string;
    };
    return code === 'EBLOCKEDTARGET'
      ? message
      : `Databricks cannot be reached: ${code ?? message}.`;
  }
}
